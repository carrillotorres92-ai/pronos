"""Serie diaria para X (@PixelPicksMX), 29-nov-2026 a pedido del usuario.

Arma 3 imágenes PNG y sus textos (≤ 280 caracteres ponderados de X):
  1. Resultados de ayer: mejor pronóstico de cada partido de fútbol (✓/✗) y aciertos de otros deportes por liga.
  2. Picks de fútbol de hoy: mejor pronóstico de cada partido que empieza después de DESDE.
  3. Picks de otros deportes de hoy: los 12 de mayor probabilidad (máximo 3 por liga) después de DESDE.

Uso:  python x_diario.py [--desde HH:MM]
Antes refresca web/public/datos-demo con publicar_web.py --demo (necesita FUTBOL_DATA_DIR).
Escribe en web/herramientas/x_diario/AAAA-MM-DD/: resultados.png, futbol.png, otros.png y posts.json
([{clave, hora_publicar, texto, imagen, alt}]). Un post se omite si no tiene contenido (p. ej. sin partidos).
La subida a Typefully la hace la tarea programada «x-diario» con las herramientas de Typefully.
"""
import argparse, html, json, os, subprocess, sys
from collections import defaultdict
from datetime import datetime, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo

WEB = Path(__file__).resolve().parents[1]
D = WEB / "public" / "datos-demo"
# 30-nov-2026: en la nube (tarea diaria de Pronos-Fut, nube/TAREA.md) se pasan otras rutas por variable de entorno
PY = os.environ.get("XDIARIO_PYTHON", r"C:\Users\cesar\AppData\Local\Python\bin\python.exe")
CHROME = os.environ.get("XDIARIO_CHROME", r"C:\Program Files\Google\Chrome\Application\chrome.exe")
MX = ZoneInfo("America/Mexico_City")
LIGAS_USA = {"NCAAM": "NCAA varonil", "NCAAW": "NCAA femenil", "LMP": "Liga Mexicana del Pacífico"}
DIAS = ["lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"]
MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"]
CIERRE = "Son mis lecturas de probabilidad, no garantías. +18."
e = html.escape


def peso_x(s):
    """Caracteres ponderados de X: lo latino y la puntuación común cuentan 1; emojis y símbolos como ▶ cuentan 2."""
    return sum(1 if (c <= 4351 or 8192 <= c <= 8205 or 8208 <= c <= 8223 or 8242 <= c <= 8247) else 2 for c in map(ord, s))


def recorta(cab, lineas, pie, maximo=270):
    """Quita líneas del final de la lista hasta que el post quepa."""
    lineas = list(lineas)
    while True:
        t = "\n\n".join(x for x in (cab, "\n".join(lineas), pie) if x)
        if peso_x(t) <= maximo or not lineas:
            return t
        lineas.pop()


def americano(p):  # 13-dic-2026 (pedido del usuario): momio justo en decimal; conserva el nombre
    return f"{1 / p:.2f}"


def fecha_larga(d):
    return f"{DIAS[d.weekday()]} {d.day} de {MESES[d.month - 1]}"


CSS = """
:root{--bg:oklch(17% 0.055 282);--bg2:oklch(22% 0.06 282);--bg3:oklch(28% 0.06 282);--ink:oklch(96% 0.012 95);--ink2:oklch(80% 0.02 280);--mut:oklch(68% 0.03 280);
--acc:oklch(84% 0.16 85);--px:oklch(88% 0.15 92);--p1:oklch(78% 0.17 145);--rojo:oklch(70% 0.17 25)}
*{box-sizing:border-box;margin:0;padding:0}html{background:var(--bg)}
body{width:1080px;background:var(--bg);color:var(--ink);font-family:'Chakra Petch',sans-serif;padding:70px 52px 60px;
background-image:radial-gradient(circle at 1px 1px, oklch(40% 0.06 282 / .45) 1px, transparent 0);background-size:22px 22px}
.cab{display:flex;justify-content:space-between;align-items:center;margin-bottom:26px}
.marca{font-family:'Press Start 2P';font-size:22px;color:var(--px)}.marca b{background:var(--px);color:var(--bg);padding:3px 6px;margin-left:6px;font-weight:400}
.fecha{font-size:24px;color:var(--ink2)}
h1{font-family:'Jersey 15';font-weight:400;font-size:96px;line-height:.9;color:var(--acc);text-shadow:5px 5px 0 oklch(40% 0.12 30);text-align:center;white-space:nowrap}
.sub{font-size:25px;color:var(--ink2);text-align:center;margin:14px 0 28px}
.top{border:4px solid var(--px);background:var(--bg2);padding:20px 28px;margin-bottom:24px;box-shadow:6px 6px 0 oklch(10% 0.04 282);display:flex;justify-content:space-between;align-items:center}
.top h2{font-family:'Jersey 15';font-weight:400;font-size:50px;color:var(--px)}.top p{font-size:23px;color:var(--ink2)}
.top .n{font-family:'Jersey 15';font-size:96px;color:var(--p1);line-height:1}
.lista{background:var(--bg2);border:2px solid var(--bg3);margin-bottom:24px}
.fila{display:grid;grid-template-columns:1fr auto;gap:4px 18px;padding:14px 22px;border-top:2px solid var(--bg3);align-items:center}
.fila:first-child{border-top:0}
.meta{font-size:19px;color:var(--mut)}.par{font-size:25px;font-weight:600}.pick{font-size:24px;color:var(--px)}
.der{text-align:right}.pct{font-family:'Jersey 15';font-size:52px;line-height:1;color:var(--p1)}.just{font-size:18px;color:var(--mut)}
.ok{color:var(--p1)}.no{color:var(--rojo)}
.ligas{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-bottom:24px}
.liga{background:var(--bg2);border:2px solid var(--bg3);padding:16px 20px;display:flex;justify-content:space-between;align-items:center;font-size:25px}
.liga b{font-family:'Jersey 15';font-weight:400;font-size:46px;color:var(--px)}
.pie{border-top:3px solid var(--bg3);padding-top:16px;font-size:22px;color:var(--mut);line-height:1.5}
"""


def pagina(ruta, cuerpo, fecha_txt):
    ruta.write_text(f"""<!doctype html><html lang="es"><head><meta charset="utf-8">
<link href="https://fonts.googleapis.com/css2?family=Chakra+Petch:wght@400;600;700&family=Jersey+15&family=Press+Start+2P&display=swap" rel="stylesheet">
<style>{CSS}</style></head><body>
<div class="cab"><div class="marca">PIXELPICKS<b>MX</b></div><div class="fecha">{fecha_txt}</div></div>
{cuerpo}
<div class="pie">Horario del centro de México.<br>{CIERRE}</div>
</body></html>""", encoding="utf-8")


def renderizar(html_path, png_path, filas=20):
    """Chrome headless a 1080 de ancho y recorte del fondo sobrante de abajo."""
    from PIL import Image
    crudo = png_path.with_suffix(".raw.png")
    perfil = Path(os.environ.get("TEMP", str(png_path.parent))) / f"chrome_xdiario_{png_path.stem}"
    subprocess.run([CHROME, "--headless=new", "--disable-gpu", "--hide-scrollbars", f"--user-data-dir={perfil}",
                    f"--window-size=1080,{1400 + 120 * filas}", "--virtual-time-budget=8000", f"--screenshot={crudo}",
                    html_path.resolve().as_uri()], check=True, capture_output=True, timeout=120)
    im = Image.open(crudo).convert("RGB")
    w, h = im.size
    px = im.load()
    bg = px[5, h - 1]
    y = h - 1
    while y > 0 and all(abs(px[x, y][0] - bg[0]) < 12 and abs(px[x, y][2] - bg[2]) < 12 for x in range(60, w - 60, 30)):
        y -= 1
    im.crop((0, 0, w, min(h, y + 60))).save(png_path)
    crudo.unlink(missing_ok=True)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--desde", default="10:15", help="solo partidos que empiezan desde esta hora (centro de México)")
    ap.add_argument("--sin-refrescar", action="store_true", help="no correr publicar_web.py --demo")
    a = ap.parse_args()
    ahora = datetime.now(MX)
    hoy, ayer = ahora.date(), ahora.date() - timedelta(days=1)
    HOY, AYER = hoy.isoformat(), ayer.isoformat()
    out = Path(__file__).with_name("x_diario") / HOY
    out.mkdir(parents=True, exist_ok=True)

    if not a.sin_refrescar:
        env = {**os.environ, "PYTHONIOENCODING": "utf-8"}
        env.setdefault("FUTBOL_DATA_DIR", r"C:\Users\cesar\.claude\skills\futbol-predictor\datos")
        subprocess.run([PY, str(Path(__file__).with_name("publicar_web.py")), "--demo"], check=True, env=env,
                       capture_output=True, timeout=900)

    posts = []
    hora = lambda hm: f"{HOY}T{hm}:00-06:00"

    # 1) resultados de ayer
    r = [x for x in json.load(open(D / "resultados.json", encoding="utf8")) if x["fecha"] == AYER and x.get("principal")
         and x["principal"].get("estado") in ("acierto", "fallo")]
    r.sort(key=lambda x: (x["principal"]["estado"] != "acierto", -x["principal"]["prob"]))
    ok = sum(x["principal"]["estado"] == "acierto" for x in r)
    try:
        u = [x for x in json.load(open(D / "usa" / "resultados.json", encoding="utf8"))
             if x.get("fecha") == AYER and x.get("rec_acierto") is not None]
    except FileNotFoundError:
        u = []
    por = defaultdict(lambda: [0, 0])
    for x in u:
        por[x["liga"]][0] += x["rec_acierto"]; por[x["liga"]][1] += 1
    uok, utot = sum(v[0] for v in por.values()), sum(v[1] for v in por.values())
    if r or utot:
        orden = ["NBA", "NFL", "NHL", "MLB", "LMP", "NCAAM", "NCAAW"] + sorted(set(por) - {"NBA", "NFL", "NHL", "MLB", "LMP", "NCAAM", "NCAAW"})
        cuerpo = f'<h1>Resultados de ayer</h1><div class="sub">Mejor pronóstico de cada partido · {fecha_larga(ayer)}</div>'
        if r:
            filas = "".join(
                f'<div class="fila"><div><div class="meta">{e(x["liga"])} · {e(str(x.get("marcador", "")))}</div><div class="par">{e(x["partido"])}</div>'
                f'<div class="pick">{e(x["principal"]["mercado"])} · {round(x["principal"]["prob"]*100)}%</div></div>'
                f'<div class="der pct {"ok" if x["principal"]["estado"]=="acierto" else "no"}">{"✓" if x["principal"]["estado"]=="acierto" else "✗"}</div></div>' for x in r)
            cuerpo += f'<div class="top"><div><h2>Fútbol</h2><p>Aciertos del mejor pronóstico</p></div><div class="n">{ok}/{len(r)}</div></div><div class="lista">{filas}</div>'
        if utot:
            ligas = "".join(f'<div class="liga"><span>{e(LIGAS_USA.get(l, l))}</span><b>{por[l][0]}/{por[l][1]}</b></div>' for l in orden if l in por)
            cuerpo += f'<div class="top"><div><h2>Otros deportes</h2><p>Mejor pronóstico de cada juego</p></div><div class="n">{uok}/{utot}</div></div><div class="ligas">{ligas}</div>'
        pagina(out / "resultados.html", cuerpo, f"{DIAS[ayer.weekday()].capitalize()} {ayer.day} {MESES[ayer.month-1][:3]}")
        renderizar(out / "resultados.html", out / "resultados.png", len(r) + len(por))
        lineas = []
        if r:
            lineas.append(f"⚽ Fútbol: {ok} de {len(r)} aciertos ({round(100*ok/len(r))}%)")
        if utot:
            lineas.append(f"🏀🏒 Otros deportes: {uok} de {utot} ({round(100*uok/utot)}%)")
            ncaa = [por.get("NCAAM", [0, 0]), por.get("NCAAW", [0, 0])]
            det = [f"{LIGAS_USA.get(l, l) if l != 'LMP' else 'LMP'} {por[l][0]}/{por[l][1]}" for l in orden if l in por and l not in ("NCAAM", "NCAAW")]
            if ncaa[0][1] + ncaa[1][1]:
                det.append(f"NCAA {ncaa[0][0]+ncaa[1][0]}/{ncaa[0][1]+ncaa[1][1]}")
            lineas.append(" · ".join(det))
        texto = recorta(f"📊 Resultados de ayer · {DIAS[ayer.weekday()]} {ayer.day}-{MESES[ayer.month-1][:3]}", lineas, CIERRE)
        posts.append({"clave": "resultados", "hora_publicar": hora("10:00"), "texto": texto, "imagen": str(out / "resultados.png"),
                      "alt": f"Resultados del {fecha_larga(ayer)}: fútbol {ok} de {len(r)}; otros deportes {uok} de {utot}."})

    # 2) fútbol de hoy
    p = [x for x in json.load(open(D / "partidos.json", encoding="utf8"))
         if x["fecha"] == HOY and (x.get("hora") or "") >= a.desde and x.get("recomendacion")]
    p.sort(key=lambda x: x["hora"])
    if p:
        filas = "".join(
            f'<div class="fila"><div><div class="meta">{e(x["hora"])} · {e(x["liga"])}</div><div class="par">{e(x["local"])} – {e(x["visitante"])}</div>'
            f'<div class="pick">▶ {e(x["recomendacion"])}</div></div><div class="der"><div class="pct">{round(x["p_recomendacion"]*100)}%</div>'
            f'<div class="just">justo {americano(x["p_recomendacion"])}</div></div></div>' for x in p)
        pagina(out / "futbol.html", f'<h1>Picks de fútbol</h1><div class="sub">Mejor pronóstico de cada partido · {fecha_larga(hoy)}</div><div class="lista">{filas}</div>',
               f"{DIAS[hoy.weekday()].capitalize()} {hoy.day} {MESES[hoy.month-1][:3]}")
        renderizar(out / "futbol.html", out / "futbol.png", len(p))
        top = sorted(p, key=lambda x: -x["p_recomendacion"])[:3]
        # el pick ya nombra al equipo casi siempre; si no (totales, amarillas…), se antepone el partido
        lineas = [f"· {x['recomendacion'] if (x['local'] in x['recomendacion'] or x['visitante'] in x['recomendacion']) else x['local'] + '–' + x['visitante'] + ': ' + x['recomendacion'][0].lower() + x['recomendacion'][1:]}"
                  f" {round(x['p_recomendacion']*100)}%" for x in top]
        texto = recorta(f"⚽ Picks de fútbol · {DIAS[hoy.weekday()]} {hoy.day}-{MESES[hoy.month-1][:3]}", lineas,
                        f"Los {len(p)} en la imagen. Horario del centro de México.\n{CIERRE}")
        posts.append({"clave": "futbol", "hora_publicar": hora("10:05"), "texto": texto, "imagen": str(out / "futbol.png"),
                      "alt": f"Picks de fútbol del {fecha_larga(hoy)}: mejor pronóstico de {len(p)} partidos con probabilidad y momio justo."})

    # 3) otros deportes de hoy
    try:
        j = [x for x in json.load(open(D / "usa" / "juegos.json", encoding="utf8"))
             if x["fecha"] == HOY and x.get("rec_mercado") and (x.get("hora") is None or x["hora"] >= a.desde)]
    except FileNotFoundError:
        j = []
    j.sort(key=lambda x: -x["rec_prob"])
    cuenta, sel = defaultdict(int), []
    for x in j:
        if cuenta[x["liga"]] < 3:
            sel.append(x); cuenta[x["liga"]] += 1
        if len(sel) == 12:
            break
    if sel:
        top = sel[:3]
        sel.sort(key=lambda x: (x.get("hora") or "99", x["liga"]))
        filas = "".join(
            f'<div class="fila"><div><div class="meta">{e(x["hora"] or "Hoy")} · {e(LIGAS_USA.get(x["liga"], x["liga"]))}</div><div class="par">{e(x["visitante"])} @ {e(x["local"])}</div>'
            f'<div class="pick">▶ {e(x["rec_mercado"])}</div></div><div class="der"><div class="pct">{round(x["rec_prob"]*100)}%</div>'
            f'<div class="just">justo {americano(x["rec_prob"])}</div></div></div>' for x in sel)
        pagina(out / "otros.html", f'<h1>Picks de otros deportes</h1><div class="sub">Los de mayor probabilidad · {fecha_larga(hoy)}</div><div class="lista">{filas}</div>',
               f"{DIAS[hoy.weekday()].capitalize()} {hoy.day} {MESES[hoy.month-1][:3]}")
        renderizar(out / "otros.html", out / "otros.png")
        lineas = [f"· {LIGAS_USA.get(x['liga'], x['liga'])}: {x['rec_mercado'][0].lower() + x['rec_mercado'][1:]} {round(x['rec_prob']*100)}%" for x in top]
        texto = recorta(f"🏀🏒 Picks de otros deportes · {DIAS[hoy.weekday()]} {hoy.day}-{MESES[hoy.month-1][:3]}", lineas,
                        f"Los {len(sel)} en la imagen. Horario del centro de México.\n{CIERRE}")
        posts.append({"clave": "otros", "hora_publicar": hora("10:10"), "texto": texto, "imagen": str(out / "otros.png"),
                      "alt": f"Picks de otros deportes del {fecha_larga(hoy)}: {len(sel)} juegos con probabilidad y momio justo."})

    for x in posts:
        assert peso_x(x["texto"]) <= 280, x["clave"]
        x["peso_x"] = peso_x(x["texto"])
    (out / "posts.json").write_text(json.dumps(posts, ensure_ascii=False, indent=1), encoding="utf-8")
    print(json.dumps(posts, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main()
