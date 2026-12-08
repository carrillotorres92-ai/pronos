"""Aciertos del modelo para la tabla de récords de la portada (desde el 22-nov-2026).

Solo pronósticos que se cumplieron, de varios tipos: la recomendación del partido, goles, ambos marcan,
amarillas, tiros a puerta, córners y pronósticos por jugador (anota o tira a puerta).

- Recomendación, goles (más/menos de 2.5) y ambos marcan salen de evaluados.json.
- Amarillas, tiros a puerta y córners necesitan el pronóstico publicado ANTES del partido: publicar_web.py lo
  guarda cada corrida en historial_mercados.json (guardar_previas) y aquí se liquida con lo real de evaluados.json.
- Jugadores: registro_jugadores.csv (último pronóstico antes del partido) contra las estadísticas de ESPN,
  solo si el jugador fue titular (así se publican esos mercados).
"""
import json, os, re, sys
from datetime import timedelta
from pathlib import Path

import pandas as pd

SKILL = Path(r"C:\Users\cesar\.claude\skills\futbol-predictor")
DATOS = Path(os.environ.get("FUTBOL_DATA_DIR", SKILL / "datos"))
HIST = Path(__file__).resolve().parent / "historial_mercados.json"
GRUPOS_GUARDADOS = {"Amarillas", "Tiros a puerta", "Córners", "Goles", "Ambos marcan"}
P_MIN = 0.6      # solo se muestra un acierto si el modelo le daba al menos esto
P_MIN_ANOTA = 0.3
CAT = {"Recomendación": "rec", "Goles": "goles", "Ambos marcan": "goles", "Amarillas": "tarjetas",
       "Tiros a puerta": "tiros", "Córners": "corners", "Jugador": "jugador"}


def _leer(p, defecto):
    return json.loads(Path(p).read_text(encoding="utf-8")) if Path(p).exists() else defecto


def guardar_previas(partidos, mercados, t):
    """Guarda las selecciones de amarillas, tiros, córners, goles y ambos marcan de los partidos por jugar,
    para poder liquidarlas cuando termine el partido. Conserva 10 días."""
    hist = _leer(HIST, {})
    por_id = {p["id"]: p for p in partidos}
    nuevos = {}
    for m in mercados:
        p = por_id.get(m["id"])
        if not p or m["grupo"] not in GRUPOS_GUARDADOS or m["prob"] < P_MIN or not p.get("clave"):
            continue
        k = f"{p['clave']}|{p['fecha']}"
        nuevos.setdefault(k, {"local": p["local"], "visitante": p["visitante"], "sel": []})["sel"].append(
            {"grupo": m["grupo"], "mercado": m["mercado"], "prob": round(m["prob"], 4),
             "base": round(m["base"], 4) if m.get("base") is not None else None})
    hist.update(nuevos)  # la última publicación antes del partido es la que cuenta
    desde = (t.date() - timedelta(days=10)).isoformat()
    hist = {k: v for k, v in hist.items() if k[-10:] >= desde}
    HIST.write_text(json.dumps(hist, ensure_ascii=False), encoding="utf-8")


def _linea(mercado):
    """'Más de 3.5 amarillas' -> ('mas', 3.5, 'amarillas')."""
    m = re.match(r"(Más|Menos) de (\d+(?:\.\d+)?) (amarillas|tiros a puerta|córners|goles)$", mercado)
    return (m.group(1) == "Más", float(m.group(2)), m.group(3)) if m else None


REAL = {"amarillas": "ama_real", "tiros a puerta": "tap_real", "córners": "cor_real", "goles": "goles"}
UNIDAD = {"amarillas": "amarillas", "tiros a puerta": "tiros a puerta", "córners": "córners", "goles": "goles"}


def _de_mercados(e, sels):
    out = []
    for s in sels:
        if s["mercado"].startswith("Ambos marcan"):
            si = s["mercado"].endswith("sí")
            if e.get("ambos") is not None and bool(e["ambos"]) == si:
                out.append((s, "Marcaron los dos" if si else "Al menos uno no marcó"))
            continue
        ln = _linea(s["mercado"])
        if not ln:
            continue
        mas, linea, que = ln
        real = e.get(REAL[que])
        if real is None or (isinstance(real, float) and pd.isna(real)):
            continue
        if (real > linea) == mas:
            out.append((s, f"Hubo {int(real)} {UNIDAD[que]}"))
    return out


def _jugadores(E, desde):
    """Aciertos por jugador de titulares: anotó (con p ≥ 30%) o tiró a puerta (con p ≥ 60%)."""
    reg = DATOS / "registro_jugadores.csv"
    if not reg.exists():
        return {}
    sys.path.insert(0, str(SKILL / "scripts"))
    import jugadores as J
    cols = ["fecha_prediccion", "liga", "fecha_partido", "local", "visitante", "equipo_es", "pid", "jugador",
            "posicion", "p_tiro_puerta", "p_anota"]
    R = pd.read_csv(reg, usecols=cols)
    R = R[(R.fecha_partido >= desde) & (R.posicion != "Portero")]
    R = R[pd.to_datetime(R.fecha_prediccion).dt.strftime("%Y-%m-%d") <= R.fecha_partido]
    R = R.sort_values("fecha_prediccion").groupby(["pid", "fecha_partido"]).tail(1)
    R = R[(R.p_tiro_puerta >= P_MIN) | (R.p_anota >= P_MIN_ANOTA)]
    if R.empty:
        return {}
    L = J.load_all(sorted(R.liga.unique()), DATOS)
    if L.empty:
        return {}
    L = L.assign(pid=L.pid.astype(str))
    R = R.assign(pid=R.pid.astype(str), fp=pd.to_datetime(R.fecha_partido))
    games = L.groupby(["eid", "team_es"], as_index=False).date.first()
    m = R.merge(games, left_on="equipo_es", right_on="team_es")
    m = m[(m.date - m.fp).dt.days.abs() <= 1].drop_duplicates(["pid", "fecha_partido"])
    m = m.merge(L[["eid", "pid", "starter", "g", "sot"]], on=["eid", "pid"], how="inner")
    m = m[m.starter.fillna(False).astype(bool)]
    out = {}
    for r in m.itertuples():
        k = f"{r.liga}|{r.local}|{r.visitante}|{r.fecha_partido}"
        if r.p_anota >= P_MIN_ANOTA and r.g > 0:
            s = {"grupo": "Jugador", "mercado": f"{r.jugador} anota", "prob": round(r.p_anota, 4), "base": 0.2}
            out.setdefault(k, []).append((s, f"Anotó {int(r.g)}" if r.g > 1 else "Anotó"))
        if r.p_tiro_puerta >= P_MIN and r.sot >= 1:
            s = {"grupo": "Jugador", "mercado": f"{r.jugador}: 1 o más tiros a puerta", "prob": round(r.p_tiro_puerta, 4), "base": 0.46}
            out.setdefault(k, []).append((s, f"Tuvo {int(r.sot)} a puerta"))
    return out


def ultimo_dia(t):
    """El último día con partidos de fútbol evaluados antes de hoy (normalmente ayer)."""
    hoy = t.date().isoformat()
    desde = (t.date() - timedelta(days=4)).isoformat()
    F = [e["fecha"] for e in _leer(DATOS / "dashboard" / "evaluados.json", []) if desde <= e.get("fecha", "") < hoy]
    return max(F) if F else None


def fallo_futbol(dia):
    """La recomendación del modelo con más probabilidad que NO se cumplió ese día (para ser honestos en la portada)."""
    E = [e for e in _leer(DATOS / "dashboard" / "evaluados.json", [])
         if e.get("fecha") == dia and e.get("recomendacion_ok") == 0 and e.get("recomendacion_ok") is not None and e.get("p_recomendacion")]
    if not E:
        return None
    e = max(E, key=lambda e: e["p_recomendacion"])
    loc, _, vis = e["partido"].partition(" – ")
    return {"fecha": e["fecha"], "liga": e["liga"], "local": loc.strip(), "visitante": vis.strip(),
            "marcador": e["marcador"], "resultado": e["resultado"], "p_local": e["p_local"],
            "p_empate": e["p_empate"], "p_visita": e["p_visita"], "tipo": "Recomendación",
            "acierto": e["recomendacion"], "prob": round(e["p_recomendacion"], 4), "real": f"Final {e['marcador']}",
            "fallo": True}


def aciertos(t, principales, n=10, dia=None):
    """Lista de hasta n aciertos de un día (por omisión el último con partidos), uno por partido,
    variados por tipo, para la portada."""
    dia = dia or ultimo_dia(t)
    desde = (t.date() - timedelta(days=4)).isoformat()
    E = [e for e in _leer(DATOS / "dashboard" / "evaluados.json", []) if e.get("fecha") == dia]
    hist = _leer(HIST, {})
    try:
        jug = _jugadores(E, desde)
    except Exception as ex:  # sin alineaciones (sin red, caché vacía): la tabla sigue con lo demás
        print(f"(aciertos por jugador omitidos: {ex})")
        jug = {}
    cands = []
    for e in E:
        k = e["partido_id"]
        hits = []
        if e.get("recomendacion_ok") and (e.get("p_recomendacion") or 0) >= 0.55:
            hits.append(({"grupo": "Recomendación", "mercado": e["recomendacion"], "prob": e["p_recomendacion"], "base": None},
                         f"Final {e['marcador']}"))
        p25 = e.get("p_mas_2_5")
        if p25 is not None and e.get("mas_2_5") is not None:
            if p25 >= P_MIN and e["mas_2_5"]:
                hits.append(({"grupo": "Goles", "mercado": "Más de 2.5 goles", "prob": p25, "base": 0.52}, f"Hubo {e['goles']} goles"))
            if 1 - p25 >= P_MIN and not e["mas_2_5"]:
                hits.append(({"grupo": "Goles", "mercado": "Menos de 2.5 goles", "prob": 1 - p25, "base": 0.48}, f"Hubo {e['goles']} goles"))
        pa = e.get("p_ambos")
        if pa is not None and e.get("ambos") is not None:
            if pa >= P_MIN and e["ambos"]:
                hits.append(({"grupo": "Ambos marcan", "mercado": "Ambos marcan: sí", "prob": pa, "base": 0.5}, "Marcaron los dos"))
            if 1 - pa >= P_MIN and not e["ambos"]:
                hits.append(({"grupo": "Ambos marcan", "mercado": "Ambos marcan: no", "prob": 1 - pa, "base": 0.5}, "Al menos uno no marcó"))
        h = hist.get(k, [])
        hits += _de_mercados(e, h["sel"] if isinstance(h, dict) else h)
        hits += jug.get(k[: k.rindex("|")] + "|" + e["fecha"], [])
        for s, real in hits:
            cands.append((e, s, real))
    if not cands:
        return []
    # por partido, el acierto con más ventaja sobre lo normal; luego variedad de tipos y recencia
    ventaja = lambda s: s["prob"] - (s["base"] if s.get("base") is not None else 0.5)
    mejor = {}
    for e, s, real in cands:
        k = e["partido_id"]
        mejor.setdefault(k, []).append((e, s, real))
    elegidas, por_cat = [], {}
    orden = sorted(mejor.values(), key=lambda v: (v[0][0]["fecha"], v[0][0]["liga"] in principales,
                                                  max(ventaja(s) for _, s, _ in v)), reverse=True)
    tope = max(3, n // 3)
    for ronda in (tope, n):  # primero con tope por tipo (variedad); si faltan, sin tope
        for v in orden:
            if len(elegidas) == n:
                break
            if any(x[0]["partido_id"] == v[0][0]["partido_id"] for x in elegidas):
                continue
            for e, s, real in sorted(v, key=lambda x: -ventaja(x[1])):
                c = CAT[s["grupo"]]
                if por_cat.get(c, 0) < ronda:
                    elegidas.append((e, s, real)); por_cat[c] = por_cat.get(c, 0) + 1
                    break
    elegidas.sort(key=lambda x: (x[0]["fecha"], x[0]["liga"] in principales), reverse=True)
    out = []
    for e, s, real in elegidas:
        loc, _, vis = e["partido"].partition(" – ")
        out.append({"fecha": e["fecha"], "liga": e["liga"], "local": loc.strip(), "visitante": vis.strip(),
                    "marcador": e["marcador"], "resultado": e["resultado"], "p_local": e["p_local"],
                    "p_empate": e["p_empate"], "p_visita": e["p_visita"], "tipo": s["grupo"],
                    "acierto": s["mercado"], "prob": round(s["prob"], 4), "real": real})
    return out
