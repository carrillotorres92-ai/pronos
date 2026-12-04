#!/usr/bin/env python3
"""Parlay de riesgo bajo de ayer, calificado, como historia de Instagram (30-nov-2026, a pedido del usuario).

  guardar   copia el parlay de riesgo bajo de hoy (fútbol y otros deportes) de public/datos-demo a
            herramientas/historial_parlays/AAAA-MM-DD.json, con lo que liquidar.py necesita para calificarlo.
            Solo la primera vez del día (la corrida de la mañana): es el parlay que se recomendó ese día.
  historia [--fecha AAAA-MM-DD]
            califica el parlay guardado de esa fecha (por defecto ayer, hora de México) con liquidar.py y escribe
            en herramientas/x_diario/<hoy>/: historia_futbol.png e historia_otros.png (1080×1920) y
            historias.json con la descripción de cada una.

Correr después de publicar_web.py --demo, con FUTBOL_DATA_DIR definido (y DEPORTES_DIR en la nube).
"""
import argparse, html, json, os, re, subprocess, sys
from datetime import datetime, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo

HERR = Path(__file__).resolve().parent
sys.path.insert(0, str(HERR))
import liquidar as LQ  # noqa: E402
from x_diario import CSS, CHROME, CIERRE, MESES, DIAS, peso_x  # noqa: E402

MAX_X = 280  # 4-dic-2026: los textos para X deben caber en 280 caracteres (peso de X: emojis cuentan 2)
CIERRE_X = "Lecturas de probabilidad, no garantías. +18"


def _corto(sel):
    """Versión breve de una selección para el texto de X."""
    t = sel.replace(" (si es titular)", "").replace(" (hándicap)", "")
    t = re.sub(r" o más (tiros a puerta|tiros|goles|córners|tarjetas)", r"+ \1", t)
    return t.replace("más de ", "+").replace("Más de ", "+").replace("menos de ", "-").replace("Menos de ", "-")


def _cabe(cab, lineas, pie, maximo=MAX_X):
    """Arma el post y, si no cabe, quita líneas del final y avisa cuántas quedan en la imagen."""
    lineas = list(lineas)
    quitadas = 0
    while True:
        extra = [f"…y {quitadas} más en la imagen"] if quitadas else []
        t = "\n\n".join(x for x in (cab, "\n".join(lineas + extra), pie) if x)
        if peso_x(t) <= maximo or not lineas:
            return t
        lineas.pop()
        quitadas += 1


D = HERR.parent / "public" / "datos-demo"
HIST = HERR / "historial_parlays"
MX = ZoneInfo("America/Mexico_City")
e = html.escape
SEP = " – "


def _leer(p, defecto=None):
    try:
        return json.loads(Path(p).read_text(encoding="utf-8"))
    except FileNotFoundError:
        return defecto


def _bajo(archivo):
    d = _leer(archivo, {}) or {}
    return next((p for p in d.get("parlays", []) if p.get("riesgo") == "bajo"), None), d.get("fecha")


def guardar():
    hoy = datetime.now(MX).date().isoformat()
    destino = HIST / f"{hoy}.json"
    if destino.exists():
        print(f"ya estaba guardado el parlay de {hoy}: no se toca")
        return
    partidos = {(f"{p['local']}{SEP}{p['visitante']}", p["fecha"]): p for p in _leer(D / "partidos.json", [])}
    juegos = _leer(D / "usa" / "juegos.json", [])
    out = {"fecha": hoy}
    for dep, archivo in (("futbol", D / "parlays.json"), ("usa", D / "usa" / "parlays.json")):
        p, _ = _bajo(archivo)
        if not p:
            continue
        for s in p["selecciones"]:
            s["dep"], s["mercado"] = dep, s["seleccion"]
            if dep == "futbol":
                x = partidos.get((s["partido"], s["fecha"]))
                if x:
                    s.update(partido_id=f"{x['clave']}|{x['fecha']}", local=x["local"], visitante=x["visitante"])
            else:
                for x in juegos:
                    # en otros deportes el partido se escribe «Visita @ Local»
                    if x["fecha"] == s["fecha"] and {x["local"], x["visitante"]} == set(re.split(r" @ | – ", s["partido"])):
                        s.update(partido_id=x["id"], local=x["local"], visitante=x["visitante"])
                        break
        out[dep] = p
    HIST.mkdir(exist_ok=True)
    destino.write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding="utf-8")
    sin = [s["partido"] for d in ("futbol", "usa") for s in (out.get(d) or {}).get("selecciones", []) if not s.get("partido_id")]
    print(f"guardado {destino.name}: fútbol {'sí' if 'futbol' in out else 'no'}, otros {'sí' if 'usa' in out else 'no'}"
          + (f"; sin id (no se podrán calificar): {sin}" if sin else ""))


def _marcador(s, R):
    try:
        if s["dep"] == "futbol":
            m = (R.futbol(s["partido_id"]) or {}).get("marcador")
            return m
        m = (R.usa(s["partido_id"]) or {}).get("marcador")
        if m:  # viene visitante-local, el mismo orden de «Visita @ Local»
            v, l = (int(float(x)) for x in m.split("-"))
            return f"{v}-{l}"
    except Exception:
        pass
    return None


def _fecha_txt(iso):
    d = datetime.fromisoformat(iso)
    return f"{DIAS[d.weekday()]} {d.day} {MESES[d.month - 1][:3]}"


CSS_HISTORIA = CSS + """
body{height:1920px;padding:96px 56px 70px;display:flex;flex-direction:column}
.estado{border:4px solid var(--px);background:var(--bg2);padding:22px 30px;margin:6px 0 26px;box-shadow:6px 6px 0 oklch(10% 0.04 282);
display:flex;justify-content:space-between;align-items:center}
.estado h2{font-family:'Jersey 15';font-weight:400;font-size:64px;line-height:1}.estado p{font-size:24px;color:var(--ink2);margin-top:6px}
.estado .n{font-family:'Jersey 15';font-size:110px;line-height:1}
.fila{padding:18px 24px}.par{font-size:28px}.pick{font-size:27px}.meta{font-size:21px}
.marc{font-family:'Jersey 15';font-size:40px;color:var(--ink)}.ico{font-family:'Jersey 15';font-size:64px;line-height:1}
.pend{color:var(--mut)}
.prob{display:flex;justify-content:space-between;font-size:25px;color:var(--ink2);margin:0 4px 20px}
.prob b{font-family:'Jersey 15';font-weight:400;font-size:40px;color:var(--px)}
.pixi{display:block;margin:0 auto 10px;image-rendering:pixelated}
.relleno{flex:1}
.resto{border:3px solid var(--bg3);background:var(--bg2);padding:18px 26px;margin-bottom:22px;display:grid;
grid-template-columns:1fr auto;align-items:center;gap:2px 16px}
.resto span{font-size:26px;color:var(--ink2)}.resto b{font-family:'Jersey 15';font-weight:400;font-size:56px;color:var(--p1);grid-row:span 2}
.resto p{font-size:21px;color:var(--mut)}
.hora{font-family:'Jersey 15';font-size:40px;color:var(--ink);line-height:1}
"""


def resto(fecha, dep, excluir):
    """(aciertos, total) del mejor pronóstico de cada partido de esa fecha fuera del parlay (resultados de la web)."""
    if dep == "futbol":
        filas = [x for x in (_leer(D / "resultados.json", []) or []) if x.get("fecha") == fecha and x.get("principal")
                 and x["principal"].get("estado") in ("acierto", "fallo") and x.get("partido_id") not in excluir]
        return sum(x["principal"]["estado"] == "acierto" for x in filas), len(filas)
    filas = [x for x in (_leer(D / "usa" / "resultados.json", []) or []) if x.get("fecha") == fecha
             and x.get("rec_acierto") is not None and x.get("id") not in excluir]
    return sum(int(x["rec_acierto"]) for x in filas), len(filas)


def picks(fecha, out):
    """Picks del día = selecciones del parlay de riesgo bajo guardado hoy (no se publican los demás)."""
    guardado = _leer(HIST / f"{fecha}.json")
    if not guardado:
        print(f"no hay parlay guardado del {fecha}: no se arman los picks")
        return []
    titulos = {"futbol": ("Fútbol", "⚽", "futbol"), "usa": ("Otros deportes", "🏀🏒", "otros")}
    res = []
    for dep in ("futbol", "usa"):
        p = guardado.get(dep)
        if not p:
            continue
        sels = sorted(p["selecciones"], key=lambda s: s.get("hora") or "99")
        nombre, emoji, archivo = titulos[dep]
        filas = "".join(
            f'<div class="fila"><div><div class="meta">{e(s["liga"])}</div><div class="par">{e(s["partido"])}</div>'
            f'<div class="pick">{e(s["seleccion"])} · {round(s["prob"] * 100)}%</div></div>'
            f'<div class="der hora">{e(s.get("hora") or "")}</div></div>' for s in sels)
        img = (HERR.parent / "public" / "media" / "pixi-pick-del-dia.png").resolve().as_uri()
        cuerpo = (f'<img class="pixi" src="{img}" width="168" height="204" alt="">'
                  f'<h1>Parlay del día</h1><div class="sub">{nombre} · riesgo bajo · {_fecha_txt(fecha)}</div>'
                  f'<div class="lista">{filas}</div>'
                  f'<div class="prob"><span>Probabilidad del parlay</span><b>{round(p["prob"] * 100)}% · momio justo {p["momio_justo"]}</b></div>'
                  f'<div class="relleno"></div>'
                  f'<div class="resto"><span>Mañana, los resultados</span><b>{len(sels)}</b><p>selecciones · horario del centro de México</p></div>')
        h = out / f"picks_{archivo}.html"
        h.write_text(f"""<!doctype html><html lang="es"><head><meta charset="utf-8">
<link href="https://fonts.googleapis.com/css2?family=Chakra+Petch:wght@400;600;700&family=Jersey+15&family=Press+Start+2P&display=swap" rel="stylesheet">
<style>{CSS_HISTORIA}</style></head><body>
<div class="cab"><div class="marca">PIXELPICKS<b>MX</b></div><div class="fecha">{_fecha_txt(fecha)}</div></div>
{cuerpo}
<div class="pie">{CIERRE}</div>
</body></html>""", encoding="utf-8")
        png = out / f"picks_{archivo}.png"
        _render(h, png)
        lineas = [f"{s.get('hora') or ''} {_corto(s['seleccion'])} {round(s['prob'] * 100)}%" for s in sels]
        texto = _cabe(f"{emoji} Parlay del día · {nombre} · {_fecha_txt(fecha)}", lineas,
                      f"Parlay {round(p['prob'] * 100)}% · momio justo {p['momio_justo']} · hora CDMX\n{CIERRE_X}")
        res.append({"clave": f"picks_{archivo}", "imagen": str(png), "texto": texto,
                    "alt": f"Parlay de riesgo bajo de {nombre.lower()} del {_fecha_txt(fecha)}: {len(sels)} selecciones con su probabilidad."})
        print(f"{png.name}: {len(sels)} selecciones")
    (out / "picks.json").write_text(json.dumps(res, ensure_ascii=False, indent=1), encoding="utf-8")
    return res


def _render(html_path, png_path):
    perfil = Path(os.environ.get("TEMP", "/tmp")) / f"chrome_historia_{png_path.stem}"
    subprocess.run([CHROME, "--headless=new", "--disable-gpu", "--hide-scrollbars", f"--user-data-dir={perfil}",
                    "--window-size=1080,1920", "--virtual-time-budget=8000", f"--screenshot={png_path}",
                    html_path.resolve().as_uri()], check=True, capture_output=True, timeout=120)


def historia(fecha, out):
    guardado = _leer(HIST / f"{fecha}.json")
    if not guardado:
        print(f"no hay parlay guardado del {fecha}: no se arma la historia")
        return []
    R = LQ.Reales()
    titulos = {"futbol": ("Fútbol", "⚽", "futbol"), "usa": ("Otros deportes", "🏀🏒", "otros")}
    res = []
    for dep in ("futbol", "usa"):
        p = guardado.get(dep)
        if not p:
            continue
        sels = p["selecciones"]
        for s in sels:
            s["estado"] = LQ.liquidar(s, R) if s.get("partido_id") else "pendiente"
            s["marcador"] = _marcador(s, R) if s.get("partido_id") else None
        est = [s["estado"] for s in sels]
        ok, total = est.count("acierto"), len([x for x in est if x != "anulada"])
        if "fallo" in est:
            veredicto, clase, pixi = "No se cumplió", "no", "pixi-fallo.png"
        elif "pendiente" in est:
            veredicto, clase, pixi = "Aún en juego", "pend", "pixi-analizando.png"
        else:
            veredicto, clase, pixi = "¡Se cumplió!", "ok", "pixi-se-cumplio.png"
        nombre, emoji, archivo = titulos[dep]
        icono = {"acierto": ("✓", "ok"), "fallo": ("✗", "no"), "anulada": ("–", "pend"), "pendiente": ("…", "pend")}
        # 1-dic-2026: aciertos del resto de la jornada (mejor pronóstico de cada partido que NO está en el parlay),
        # solo como total: no se muestran esos picks
        r_ok, r_tot = resto(fecha, dep, {s.get("partido_id") for s in sels})
        resto_html = (f'<div class="resto"><span>Resto de la jornada</span><b>{r_ok} de {r_tot}</b>'
                      f'<p>aciertos con nuestro mejor pronóstico en los demás partidos</p></div>') if r_tot else ""
        filas = "".join(
            f'<div class="fila"><div><div class="meta">{e(s["liga"])}</div><div class="par">{e(s["partido"])}'
            f'{" · <span class=marc>" + e(s["marcador"]) + "</span>" if s.get("marcador") else ""}</div>'
            f'<div class="pick">{e(s["seleccion"])} · {round(s["prob"] * 100)}%</div></div>'
            f'<div class="der ico {icono[s["estado"]][1]}">{icono[s["estado"]][0]}</div></div>' for s in sels)
        img = (HERR.parent / "public" / "media" / pixi).resolve().as_uri()
        cuerpo = (f'<img class="pixi" src="{img}" width="168" height="204" alt="">'
                  f'<h1>Parlay de ayer</h1><div class="sub">{nombre} · riesgo bajo · {_fecha_txt(fecha)}</div>'
                  f'<div class="estado"><div><h2 class="{clase}">{veredicto}</h2><p>{ok} de {total} selecciones acertadas</p></div>'
                  f'<div class="n {clase}">{ok}/{total}</div></div>'
                  f'<div class="lista">{filas}</div>'
                  f'<div class="prob"><span>Probabilidad del parlay</span><b>{round(p["prob"] * 100)}% · momio justo {p["momio_justo"]}</b></div>'
                  f'<div class="relleno"></div>{resto_html}')
        h = out / f"historia_{archivo}.html"
        h.write_text(f"""<!doctype html><html lang="es"><head><meta charset="utf-8">
<link href="https://fonts.googleapis.com/css2?family=Chakra+Petch:wght@400;600;700&family=Jersey+15&family=Press+Start+2P&display=swap" rel="stylesheet">
<style>{CSS_HISTORIA}</style></head><body>
<div class="cab"><div class="marca">PIXELPICKS<b>MX</b></div><div class="fecha">{_fecha_txt(fecha)}</div></div>
{cuerpo}
<div class="pie">{CIERRE}</div>
</body></html>""", encoding="utf-8")
        png = out / f"historia_{archivo}.png"
        _render(h, png)
        lineas = [f"{'✅' if s['estado'] == 'acierto' else '❌' if s['estado'] == 'fallo' else '⏳' if s['estado'] == 'pendiente' else '➖'} "
                  f"{_corto(s['seleccion'])}" for s in sels]
        pie = (f"📊 Resto de la jornada: {r_ok} de {r_tot}\n" if r_tot else "") + CIERRE_X
        texto = _cabe(f"{emoji} Parlay de ayer · {nombre}\n{veredicto} {ok}/{total}", lineas, pie)
        res.append({"clave": f"historia_{archivo}", "imagen": str(png), "texto": texto,
                    "alt": f"Parlay de riesgo bajo de {nombre.lower()} del {_fecha_txt(fecha)}: {ok} de {total} selecciones acertadas, {veredicto.lower().strip('¡!')}."})
        print(f"{png.name}: {veredicto} {ok}/{total}")
    (out / "historias.json").write_text(json.dumps(res, ensure_ascii=False, indent=1), encoding="utf-8")
    return res


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    sp = ap.add_subparsers(dest="cmd", required=True)
    sp.add_parser("guardar")
    h = sp.add_parser("historia")
    h.add_argument("--fecha")
    sp.add_parser("picks")
    a = ap.parse_args()
    if a.cmd == "guardar":
        guardar()
    else:
        ahora = datetime.now(MX).date()
        out = HERR / "x_diario" / ahora.isoformat()
        out.mkdir(parents=True, exist_ok=True)
        if a.cmd == "picks":
            picks(ahora.isoformat(), out)
        else:
            historia(a.fecha or (ahora - timedelta(days=1)).isoformat(), out)
