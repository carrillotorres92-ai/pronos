"""Evaluación de la NHL para un Excel vinculado (12-dic-2026, a pedido del usuario).

Se publica como JSON en el bucket público "publico" de Supabase (publico/evaluacion_nhl/), para que un libro de
Excel la lea con Power Query y se actualice solo. Solo lleva juegos ya jugados (nada de pronósticos por jugar, que
son del plan VIP). Cuatro tablas:

  juegos       un renglón por juego: lo que se publicó antes del juego y lo que pasó
  resumen      porcentaje de aciertos por tipo de pronóstico, por mercado, por semana y por rango de confianza
  calibracion  si lo que el modelo daba al 70 % de verdad pasó cerca del 70 % de las veces
  parlays      las selecciones de NHL que entraron en el parlay del día de otros deportes

Lo publicado sale de pronos-deportes/registro_pronosticos.csv (se escribe antes de cada juego) y los marcadores de
pronos-deportes/_datos/NHL.csv. Uso suelto (escribe las tablas en CSV):  python evaluacion_nhl.py --salida carpeta/
"""
import argparse, csv, io, json, os, sys
from collections import defaultdict
from datetime import date
from pathlib import Path

HERR = Path(__file__).resolve().parent
DEP = Path(os.environ.get("DEPORTES_DIR", HERR.parents[1] / "pronos-deportes" / "dashboard_datos")).parent
CARPETA = "publico/evaluacion_nhl"
TIPO = {"ml": "Ganador", "hc": "Hándicap", "tot": "Total de goles", "pts": "Goles por equipo", "eq": "Goles por equipo",
        "r3": "Resultado en tiempo regular", "ot": "Prórroga", "dc": "Doble oportunidad", "ba": "Ambos anotan",
        "wt": "Ganador y total", "pi": "Par o impar", "cs": "Marcador exacto", "mg": "Margen"}
RANGOS = [(0.5, 0.6), (0.6, 0.7), (0.7, 0.8), (0.8, 0.9), (0.9, 1.01)]


def _calificador():
    sys.path[:0] = [str(DEP), str(DEP / "_skill" / "scripts")]
    from deportes_menus import acierto_todo
    return acierto_todo


def _marcadores():
    """{id: (goles local, goles visita, prórroga)} de los juegos ya jugados."""
    out = {}
    with open(DEP / "_datos" / "NHL.csv", encoding="utf-8") as f:
        for r in csv.DictReader(f):
            if not r["hp"] or not r["ap"]:
                continue
            gid = f"nhl-{r['date'].replace('-', '')}-{r['away']}-{r['home']}".lower()
            ot = r.get("ot")
            out[gid] = (int(float(r["hp"])), int(float(r["ap"])), None if ot in ("", None) else bool(float(ot)))
    return out


def _f(x):
    return float(x) if x not in ("", None) else None


def _csv(filas, campos):
    b = io.StringIO()
    w = csv.DictWriter(b, fieldnames=campos, extrasaction="ignore", lineterminator="\r\n")
    w.writeheader()
    w.writerows(filas)
    return "﻿" + b.getvalue()  # con BOM, para que Excel lea bien los acentos


def _pct(a, n):
    return round(a / n, 4) if n else None


def juegos():
    califica, marc = _calificador(), _marcadores()
    filas = []
    with open(DEP / "registro_pronosticos.csv", encoding="utf-8") as f:
        reg = [r for r in csv.DictReader(f) if r["liga"] == "NHL"]
    for r in reg:
        m = marc.get(r["id"])
        if not m:
            continue
        hp, ap, ot = m
        pl = float(r["p_local"])
        fav_local = pl >= 0.5
        fila = {"fecha": r["fecha"], "semana": date.fromisoformat(r["fecha"]).strftime("%G-S%V"),
                "visitante": r["visitante"], "local": r["local"],
                "prob_local": round(pl, 4), "prob_visitante": round(1 - pl, 4),
                "goles_previstos_visitante": _f(r["pts_visita"]), "goles_previstos_local": _f(r["pts_local"]),
                "ganador_previsto": r["local"] if fav_local else r["visitante"], "prob_ganador": round(max(pl, 1 - pl), 4),
                "goles_visitante": ap, "goles_local": hp, "marcador": f"{ap}-{hp}",
                "prorroga": "" if ot is None else ("Sí" if ot else "No"),
                "ganador_real": r["local"] if hp > ap else r["visitante"],
                "acierto_ganador": int(fav_local == (hp > ap)),
                "total_previsto": round(_f(r["pts_local"]) + _f(r["pts_visita"]), 2), "total_real": hp + ap}
        fila["error_total"] = round(fila["total_real"] - fila["total_previsto"], 2)
        for pref, nombre in (("rec", "recomendacion"), ("ac", "alta_confianza")):
            code = r.get(f"{pref}_code")
            if code:
                a = califica(code, hp, ap, ot)
                fila[nombre] = r[f"{pref}_mercado"]
                fila[f"tipo_{nombre}"] = TIPO.get(code.split(":")[0], code.split(":")[0])
                fila[f"prob_{nombre}"] = round(float(r[f"{pref}_prob"]), 4)
                fila[f"acierto_{nombre}"] = "" if a is None else a
        filas.append(fila)
    filas.sort(key=lambda x: (x["fecha"], x["local"]))
    return filas


CAMPOS_JUEGOS = ["fecha", "semana", "visitante", "local", "prob_visitante", "prob_local", "goles_previstos_visitante",
                 "goles_previstos_local", "ganador_previsto", "prob_ganador", "marcador", "goles_visitante",
                 "goles_local", "prorroga", "ganador_real", "acierto_ganador", "recomendacion", "tipo_recomendacion",
                 "prob_recomendacion", "acierto_recomendacion", "alta_confianza", "tipo_alta_confianza",
                 "prob_alta_confianza", "acierto_alta_confianza", "total_previsto", "total_real", "error_total"]


def _selecciones(js):
    """(categoría, mercado, semana, prob, acierto) de todo lo publicado que se pudo calificar."""
    for j in js:
        yield "Ganador del juego", "Ganador", j["semana"], j["prob_ganador"], j["acierto_ganador"]
        for nombre, cat in (("recomendacion", "Recomendación"), ("alta_confianza", "Alta confianza")):
            if j.get(f"acierto_{nombre}") in (0, 1):
                yield cat, j[f"tipo_{nombre}"], j["semana"], j[f"prob_{nombre}"], j[f"acierto_{nombre}"]


def resumen(js):
    sel = list(_selecciones(js))
    grupos = defaultdict(list)
    for cat, merc, sem, p, a in sel:
        grupos[("Por tipo", cat, "Todos")].append((p, a))
        grupos[("Por mercado", cat, merc)].append((p, a))
        grupos[("Por semana", cat, sem)].append((p, a))
        for lo, hi in RANGOS:
            if lo <= p < hi:
                grupos[("Por confianza", cat, f"{lo:.0%}-{min(hi, 1):.0%}")].append((p, a))
    orden = {"Por tipo": 0, "Por mercado": 1, "Por confianza": 2, "Por semana": 3}
    filas = []
    for (vista, cat, det), v in sorted(grupos.items(), key=lambda kv: (orden[kv[0][0]], kv[0][1], kv[0][2])):
        n, ac = len(v), sum(a for _, a in v)
        esp = sum(p for p, _ in v) / n
        filas.append({"vista": vista, "pronostico": cat, "detalle": det, "juegos": n, "aciertos": ac, "fallos": n - ac,
                      "porcentaje_acierto": _pct(ac, n), "prob_media_modelo": round(esp, 4),
                      "diferencia": round(ac / n - esp, 4)})
    return filas


def calibracion(js):
    cubetas = defaultdict(list)
    for _, _, _, p, a in _selecciones(js):
        k = min(int(p * 20), 19) / 20  # de 5 en 5 puntos
        cubetas[k].append((p, a))
    return [{"rango": f"{k:.0%}-{k + 0.05:.0%}", "selecciones": len(v), "prob_media_modelo": round(sum(p for p, _ in v) / len(v), 4),
             "porcentaje_real": _pct(sum(a for _, a in v), len(v))} for k, v in sorted(cubetas.items())]


def parlays():
    import liquidar as LQ
    filas = []
    for f in sorted((HERR / "historial_parlays").glob("*.json")):
        d = json.loads(f.read_text(encoding="utf-8"))
        u = d.get("usa")
        if not u:
            continue
        for s in u.get("selecciones", []):
            if s.get("liga") != "NHL":
                continue
            res = LQ.liquidar(s)
            if res == "pendiente":
                continue
            filas.append({"fecha": d["fecha"], "partido": s.get("partido"), "seleccion": s.get("seleccion"),
                          "prob": s.get("prob"), "resultado": res, "parlay_prob": u.get("prob"),
                          "parlay_momio_justo": u.get("momio_justo")})
    return filas


def tablas():
    """{nombre: (filas, columnas)} de las cuatro tablas."""
    js = juegos()
    pl = []
    try:
        pl = parlays()
    except Exception as ex:  # el historial de parlays es un extra: si falla, lo demás se publica igual
        print(f"(evaluación NHL: parlays omitidos: {ex})")
    print(f"Evaluación NHL: {len(js)} juegos calificados, {len(pl)} selecciones de parlay")
    return {"juegos": (js, CAMPOS_JUEGOS),
            "resumen": (resumen(js), ["vista", "pronostico", "detalle", "juegos", "aciertos", "fallos",
                                      "porcentaje_acierto", "prob_media_modelo", "diferencia"]),
            "calibracion": (calibracion(js), ["rango", "selecciones", "prob_media_modelo", "porcentaje_real"]),
            "parlays": (pl, ["fecha", "partido", "seleccion", "prob", "resultado", "parlay_prob", "parlay_momio_justo"])}


def construir():
    """Para publicar_web.py. El bucket público solo acepta JSON (no CSV): cada tabla va como lista de renglones con
    todas las columnas en el mismo orden (vacías como null), que Excel convierte en tabla con Power Query."""
    return {f"{CARPETA}/{n}.json": [{c: (None if f.get(c) == "" else f.get(c)) for c in campos} for f in filas]
            for n, (filas, campos) in tablas().items()}


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--salida", default=".")
    a = ap.parse_args()
    for n, (filas, campos) in tablas().items():
        p = Path(a.salida) / f"{n}.csv"
        p.write_text(_csv(filas, campos), encoding="utf-8")
        print(f"  {p}")
