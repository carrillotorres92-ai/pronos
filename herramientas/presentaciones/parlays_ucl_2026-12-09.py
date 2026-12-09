"""Tres láminas 1920×1080 (presentación) con los parlays de Champions del 9-dic-2026: tabla a la izquierda y
explicación no estadística de cada selección a la derecha. Uso: python parlays_ucl_2026-12-09.py <carpeta_salida>"""
import base64, json, subprocess, sys
from pathlib import Path

MARCA = Path(__file__).resolve().parents[1] / "marca_redes"
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else ".")
b64 = lambda p: base64.b64encode(p.read_bytes()).decode()

PARLAYS = [
 ("bajo", "Parlay 1 · Riesgo bajo", 0.506, "−103", "1.97", "#6fd77d", "pixi-se-cumplio.png", [
  ("14:00", "Liverpool – Porto", "Liverpool o empate", 0.847,
   "Liverpool juega en Anfield con la clasificación directa a octavos en la mano, pero llega sin Gravenberch ni Ekitike y Porto suma 9 partidos sin perder. Por eso cubrimos también el empate."),
  ("11:45", "Slovan – Shakhtar", "Slovan: menos de 2.5 goles", 0.923,
   "Slovan perdió sus cinco partidos de esta Champions, tiene poco peligro arriba y además no cuenta con Mustafic. Pedir que no meta tres es lo más firme de la jornada."),
  ("14:00", "PSV – Atlético", "Más de 1.5 goles", 0.855,
   "Los dos necesitan ganar. El PSV viene de recibir 5 del Madrid y tiene que salir a buscarlo; Simeone admitió que su defensa está recibiendo demasiados goles. Lo raro sería un 1-0."),
  ("14:00", "Arsenal – Real Madrid", "Real Madrid: menos de 2.5 goles", 0.856,
   "El Madrid llega perfecto, pero en la Emirates enfrenta a un Arsenal invicto en la Champions y sin Rodrygo ni Asencio. Mourinho lo llamó un partido decisivo: no es noche para partirse."),
  ("14:00", "Stuttgart – Lille", "Stuttgart +1.5", 0.885,
   "En casa y con la clasificación en juego, el Stuttgart difícilmente pierde por dos goles, aunque le falte Chabot atrás y el Lille venga de ganarle al Bayern."),
 ]),
 ("medio", "Parlay 2 · Riesgo medio", 0.196, "+411", "5.11", "#fbd75a", "pixi-pick-del-dia.png", [
  ("14:00", "Liverpool – Porto", "Gana Liverpool", 0.653,
   "Liverpool juega en casa por el lugar directo a octavos. Para Porto el empate ya es buen resultado: saldrá con cuidado y eso suele abrir espacios al final."),
  ("11:45", "Slovan – Shakhtar", "Shakhtar o empate", 0.814,
   "Shakhtar suma 6 partidos sin ganar, así que no le pedimos la victoria; pero enfrente está el peor equipo del torneo y perder ahí sería una sorpresa grande."),
  ("14:00", "PSV – Atlético", "Atlético o empate", 0.737,
   "Julián Álvarez arriba y la experiencia de Simeone en noches europeas, ante un PSV herido e irregular. Es la protección lógica."),
  ("14:00", "Dortmund – Inter", "Ambos marcan: sí", 0.674,
   "Al Inter le faltan Bastoni y Calhanoglu, su pilar atrás y quien ordena el medio; sin ellos le cuesta controlar. El Dortmund, en casa y con su gente, siempre empuja."),
  ("14:00", "Stuttgart – Lille", "Stuttgart o empate", 0.742,
   "En casa y con la clasificación en juego, el Stuttgart tiene más que perder que el Lille, que suma solo 4 puntos."),
 ]),
 ("alto", "Parlay 3 · Riesgo alto", 0.065, "+1444", "15.44", "#f4776a", "pixi-analizando.png", [
  ("11:45", "Slovan – Shakhtar", "Gana Shakhtar", 0.590,
   "La apuesta es que la necesidad le gane a la mala racha. Es la pieza más frágil del parlay: Shakhtar lleva 6 partidos sin ganar."),
  ("14:00", "PSV – Atlético", "Gana Atlético", 0.507,
   "El Atlético necesita ganar para subir en la tabla, y la defensa del PSV se ha visto frágil en las noches grandes."),
  ("14:00", "Liverpool – Porto", "Liverpool: más de 1.5 goles", 0.662,
   "Isak, Wirtz y Barcola en Anfield. Pedir dos goles es más razonable que pedir una goleada."),
  ("14:00", "Stuttgart – Lille", "Gana Stuttgart", 0.505,
   "En casa, obligado a sumar, ante un Lille que apenas tiene 4 puntos."),
  ("11:45", "Betis – Como", "Ambos marcan: sí", 0.649,
   "Dos equipos en zona de octavos que juegan para ganar. Al Betis le falta Bellerín atrás; Como pierde a Kean pero mantiene un ataque ofensivo."),
 ]),
]

def html(nivel, titulo, p, am, dec, color, pixi, filas):
    ff = "".join(f'@font-face{{font-family:"{f}";src:url(data:font/ttf;base64,{b64(MARCA / a)});font-weight:{w}}}'
                 for f, a, w in (("Outfit", "Outfit-Regular.ttf", 400), ("Outfit", "Outfit-Bold.ttf", 700), ("Silkscreen", "Silkscreen-Regular.ttf", 400)))
    col = lambda x: "#6fd77d" if x >= .7 else "#fbd75a" if x >= .6 else "#f4776a"
    rows = "".join(f'''<div class="fila"><div class="izq"><div class="hora">{h}</div><div class="datos"><div class="partido">{pa}</div>
      <div class="sel">{s}</div></div><div class="prob"><b style="color:{col(x)}">{int(x*100+0.5)}%</b><i><u style="width:{x*100:.0f}%;background:{col(x)}"></u></i></div></div>
      <div class="der">{t}</div></div>''' for h, pa, s, x, t in filas)
    return f'''<!doctype html><html><head><meta charset="utf-8"><style>{ff}
*{{box-sizing:border-box;margin:0}}html,body{{width:1920px;height:1080px;overflow:hidden;background:#0f1029;color:#f4f2ea;font-family:Outfit,sans-serif}}
body{{padding:56px 80px 44px;display:flex;flex-direction:column;background:radial-gradient(1200px 600px at 85% -10%,#262955 0,transparent 60%),#0f1029}}
.cab{{display:flex;align-items:center;gap:32px}}.cab img{{height:150px}}
.kick{{font-family:Silkscreen;font-size:24px;color:#9a9bb5;letter-spacing:.06em}}
h1{{font-size:68px;font-weight:700;letter-spacing:-.02em;line-height:1.05;color:#f6c445}}
.tot{{margin-left:auto;text-align:right;border:3px solid {color};border-radius:16px;padding:16px 28px;background:#181a3d}}
.tot b{{display:block;font-size:56px;color:{color};line-height:1}}.tot span{{font-size:22px;color:#c3c4d6}}
.cols{{display:grid;grid-template-columns:820px 1fr;gap:40px;margin:30px 0 10px;font-family:Silkscreen;font-size:18px;color:#9a9bb5;letter-spacing:.06em}}
.filas{{display:flex;flex-direction:column;gap:14px;flex:1}}
.fila{{display:grid;grid-template-columns:820px 1fr;gap:40px;align-items:center;flex:1}}
.izq{{display:grid;grid-template-columns:90px 1fr 200px;align-items:center;gap:20px;background:#181a3d;border:2px solid #262955;border-left:8px solid {color};border-radius:14px;padding:18px 24px;height:100%}}
.hora{{font-family:Silkscreen;font-size:22px;color:#9a9bb5}}
.partido{{font-size:24px;color:#c3c4d6}}.sel{{font-size:31px;font-weight:700;line-height:1.15}}
.prob b{{font-size:44px;font-weight:700;display:block;text-align:right;line-height:1}}.prob i{{display:block;height:10px;background:#262955;border-radius:5px;margin-top:10px;overflow:hidden}}.prob u{{display:block;height:100%}}
.der{{font-size:25px;line-height:1.35;color:#e6e4dc;border-left:2px solid #262955;padding-left:28px}}
.pie{{display:flex;justify-content:space-between;margin-top:22px;font-size:20px;color:#9a9bb5}}.pie b{{font-family:Silkscreen;font-weight:400;color:#fbd75a}}
</style></head><body>
<div class="cab"><img src="data:image/png;base64,{b64(MARCA / pixi)}" alt=""><div><div class="kick">CHAMPIONS LEAGUE · MIÉRCOLES 9 DE DICIEMBRE · JORNADA 6</div><h1>{titulo}</h1></div>
<div class="tot"><span>Probabilidad de acertar las 5</span><b>{round(p*100,1)}%</b><span>Momio justo {am} · {dec}</span></div></div>
<div class="cols"><div>PARTIDO Y SELECCIÓN · PROBABILIDAD</div><div>POR QUÉ</div></div>
<div class="filas">{rows}</div>
<div class="pie"><span>Horarios del centro de México. Probabilidades del modelo con bajas al 8-dic; confirma alineaciones antes de apostar. +18. No es consejo de apuesta.</span><b>PIXELPICKS MX</b></div>
</body></html>'''

OUT.mkdir(parents=True, exist_ok=True)
for i, pl in enumerate(PARLAYS, 1):
    (OUT / f"parlay_{i}_{pl[0]}.html").write_text(html(*pl), encoding="utf-8")
js = """const {chromium}=require('playwright');(async()=>{const b=await chromium.launch();const p=await b.newPage({viewport:{width:1920,height:1080}});
for(const f of process.argv.slice(2)){await p.goto('file://'+f);await p.waitForTimeout(300);
const o=await p.evaluate(()=>[...document.querySelectorAll('.der,.izq')].some(e=>e.scrollHeight>e.clientHeight+2)||document.body.scrollHeight>1080);
await p.screenshot({path:f.replace('.html','.png')});console.log(f.split('/').pop(),o?'DESBORDA':'ok');}await b.close();})();"""
(OUT / "_r.js").write_text(js)
subprocess.run(["node", str(OUT / "_r.js"), *[str((OUT / f"parlay_{i}_{pl[0]}.html").resolve()) for i, pl in enumerate(PARLAYS, 1)]], check=True)
