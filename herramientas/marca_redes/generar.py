"""Identidad para redes (TikTok, X, Instagram) con la marca de dic-2026: P de pixeles, Pixi, Outfit + Silkscreen.
Escribe un HTML por pieza; render.js los convierte en PNG al tamaño exacto."""
from pathlib import Path
A = Path(__file__).parent
CSS = """
@font-face{font-family:Outfit;src:url(Outfit-Regular.ttf);font-weight:400}
@font-face{font-family:Outfit;src:url(Outfit-Bold.ttf);font-weight:700}
@font-face{font-family:Silk;src:url(Silkscreen-Regular.ttf)}
:root{--bg:#0d0b26;--bg2:#17153a;--bg3:#221f4d;--ink:#f4f2e9;--ink2:#d9d6e8;--mut:#a9a6c8;--rule:#3a3770;
--oro:#fac131;--oro2:#f59b2b;--ladrillo:#7a2a12;--mx:#fd9320;--mxbg:#3b1206;--mxink:#ffd9a8;--verde:#5fd38a;--azul:#6fb0ef}
*{margin:0;padding:0;box-sizing:border-box}
html,body{background:var(--bg);color:var(--ink);font-family:Outfit,sans-serif;overflow:hidden}
.lienzo{position:relative;overflow:hidden;background:
 radial-gradient(circle at 1px 1px, rgba(244,242,233,.07) 1.2px, transparent 1.6px) 0 0/28px 28px, var(--bg)}
.word{display:flex;align-items:center;gap:.32em;font-weight:700;letter-spacing:-.03em;color:var(--ink)}
.word img{height:1.15em}
.mx{display:inline-block;font-size:.5em;padding:.1em .3em;background:var(--mxbg);color:var(--mxink);border:.06em solid var(--mx);border-radius:.18em;transform:rotate(-4deg);letter-spacing:0;line-height:1.15;margin-left:.08em}
.titulo{font-weight:700;letter-spacing:-.035em;line-height:.95;background:linear-gradient(180deg,var(--oro) 40%,var(--oro2));-webkit-background-clip:text;background-clip:text;color:transparent;filter:drop-shadow(.05em .05em 0 var(--ladrillo))}
.lema{font-family:Silk;text-transform:uppercase;letter-spacing:.3em;color:var(--mut)}
.chip{display:inline-flex;align-items:center;border:2px solid var(--rule);border-radius:999px;padding:.25em .8em;color:var(--ink2);background:rgba(23,21,58,.8)}
.pixel{position:absolute;border-radius:18%}
"""
def page(w, h, body, extra=""):
    return f"""<!doctype html><html><head><meta charset="utf-8"><style>{CSS}{extra}body{{width:{w}px;height:{h}px}}.lienzo{{width:{w}px;height:{h}px}}</style></head><body><div class="lienzo">{body}</div></body></html>"""

def pixeles(lista):
    return "".join(f'<div class="pixel" style="left:{x}px;top:{y}px;width:{s}px;height:{s}px;background:{c};opacity:{o}"></div>' for x, y, s, c, o in lista)

piezas = {}
# 1. Avatar: la P sola, centrada y segura para el recorte circular (todas las redes)
piezas["avatar_p"] = (1080, 1080, page(1080, 1080, """
<div style="position:absolute;inset:0;background:radial-gradient(circle at 50% 45%,#221f4d 0,#0d0b26 62%)"></div>
<img src="pixelpicks-isotipo.svg" style="position:absolute;height:560px;left:50%;top:50%;transform:translate(-46%,-50%)">"""))
# 2. Avatar alterno: Pixi saludando sobre oro (más reconocible en TikTok)
piezas["avatar_pixi"] = (1080, 1080, page(1080, 1080, """
<div style="position:absolute;inset:0;background:radial-gradient(circle at 50% 40%,#fac131 0,#f59b2b 70%)"></div>
<div style="position:absolute;left:50%;top:52%;transform:translate(-50%,-50%);width:720px;height:720px;border-radius:50%;background:#0d0b26"></div>
<img src="pixi-hola.png" style="position:absolute;height:600px;left:50%;top:53%;transform:translate(-50%,-50%)">"""))
# 3. Encabezado de X 1500x500 (la foto de perfil tapa la esquina inferior izquierda: el contenido va al centro-derecha)
piezas["x_encabezado"] = (1500, 500, page(1500, 500, pixeles([(96,60,34,'#fac131',.9),(150,60,34,'#3a3770',1),(96,114,34,'#3a3770',1),(1420,40,30,'#fac131',.8),(1440,420,26,'#3a3770',1),(40,420,26,'#3a3770',.6)]) + """
<div style="position:absolute;left:380px;top:92px;width:720px">
 <div class="word" style="font-size:78px"><img src="pixelpicks-isotipo.svg">PixelPicks<span class="mx">MX</span></div>
 <div style="font-size:34px;color:var(--ink2);margin-top:22px;line-height:1.25">Pronósticos con datos, <b style="color:var(--oro)">no corazonadas</b>.</div>
 <div style="display:flex;gap:12px;margin-top:28px;font-size:21px;flex-wrap:nowrap"><span class="chip">⚽ Fútbol</span><span class="chip">🏀 NBA</span><span class="chip">🏈 NFL</span><span class="chip">🏒 NHL</span><span class="chip">⚾ MLB · LMP</span></div>
</div>
<img src="pixi-pick-del-dia.png" style="position:absolute;right:60px;bottom:40px;height:360px">"""))
# 4. Portadas de historias destacadas de Instagram (1080x1920; IG recorta un círculo al centro)
dest = [("picks", "pixi-pick-del-dia.png", "Picks", "#fac131"), ("parlay", "pixi-parlay.png", "Parlay", "#fd9320"),
        ("resultados", "pixi-se-cumplio.png", "Resultados", "#5fd38a"), ("analisis", "pixi-analizando.png", "Análisis", "#6fb0ef"),
        ("hola", "pixi-hola.png", "Info", "#f4f2e9")]
for clave, img, nom, col in dest:
    piezas[f"ig_destacada_{clave}"] = (1080, 1920, page(1080, 1920, f"""
<div style="position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);width:900px;height:900px;border-radius:50%;background:radial-gradient(circle at 50% 38%,#221f4d,#0d0b26 70%);border:22px solid {col}"></div>
<img src="{img}" style="position:absolute;left:50%;top:50%;transform:translate(-50%,-54%);height:560px">
<div class="lema" style="position:absolute;left:0;right:0;top:1500px;text-align:center;font-size:44px;color:{col}">{nom}</div>"""))
# 5. Portada de video vertical (TikTok / Reels) con zonas seguras: arriba 250, abajo 420, derecha 160 libres
piezas["portada_video"] = (1080, 1920, page(1080, 1920, pixeles([(80,300,44,'#fac131',.9),(140,300,44,'#3a3770',1),(900,1300,40,'#3a3770',1)]) + """
<div style="position:absolute;left:80px;top:400px;width:820px">
 <div class="word" style="font-size:52px"><img src="pixelpicks-isotipo.svg">PixelPicks<span class="mx">MX</span></div>
 <div class="titulo" style="font-size:150px;margin-top:60px">Parlay<br>del día</div>
 <div style="font-size:46px;color:var(--ink2);margin-top:34px">Fútbol · lunes 7 dic</div>
 <div class="chip" style="font-size:36px;margin-top:40px;border-color:var(--oro);color:var(--oro)">5 selecciones · 50%</div>
</div>
<img src="pixi-parlay.png" style="position:absolute;left:340px;top:930px;height:420px">
<div style="position:absolute;left:80px;right:160px;bottom:440px;font-size:26px;color:var(--mut)">Lecturas de probabilidad, no garantías. +18</div>"""))
# 6. Plantilla de publicación de Instagram 1080x1350 (presentación de la cuenta)
piezas["ig_post_presentacion"] = (1080, 1350, page(1080, 1350, pixeles([(70,70,40,'#fac131',.9),(122,70,40,'#3a3770',1)]) + """
<div style="position:absolute;left:80px;top:170px;right:80px">
 <div class="lema" style="font-size:26px">Hola, soy Pixi</div>
 <div class="titulo" style="font-size:118px;margin-top:26px">Picks con<br>datos, no<br>corazonadas</div>
 <div style="font-size:38px;color:var(--ink2);margin-top:40px;line-height:1.3;max-width:560px">Cada día: el parlay de riesgo bajo, la probabilidad de cada selección y, al día siguiente, cómo nos fue.</div>
</div>
<img src="pixi-hola.png" style="position:absolute;right:70px;bottom:150px;height:440px">
<div style="position:absolute;left:80px;bottom:80px;right:80px;display:flex;justify-content:space-between;align-items:center">
 <div class="word" style="font-size:44px"><img src="pixelpicks-isotipo.svg">PixelPicks<span class="mx">MX</span></div>
 <div style="font-size:24px;color:var(--mut)">+18 · juega con responsabilidad</div>
</div>"""))
for n, (w, h, html) in piezas.items():
    (A / f"{n}.html").write_text(html, encoding="utf-8")
(A / "piezas.txt").write_text("\n".join(f"{n} {w} {h}" for n, (w, h, _) in piezas.items()), encoding="utf-8")
print(len(piezas), "piezas")
