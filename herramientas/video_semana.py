"""Video de la portada que cambia cada semana (8-dic-2026, pedido del usuario).

Los lunes, en la primera corrida del día, se elige el partido de fútbol más atractivo de la semana (lunes a domingo)
y se graba un video 9:16 con sus datos: liga y fecha, los equipos, las probabilidades 1X2 del modelo y algunos datos
esperados. Se sube al bucket público y portada.json dice cuál mostrar. Igual que el parlay del día, queda congelado:
si el sitio se vuelve a publicar ese lunes o durante la semana, el video no cambia. Si la primera corrida del lunes
no pudo grabarlo, la siguiente lo intenta.

Lo que se registra por semana: herramientas/video_semana/<lunes>.json (se guarda en el repositorio).
Necesita node con Playwright y ffmpeg; si faltan, se conserva el video anterior.
"""
import base64, json, os, subprocess, tempfile
from datetime import date, datetime, timedelta
from html import escape
from pathlib import Path

AQUI = Path(__file__).resolve().parent
DIR = AQUI / "video_semana"
MARCA = AQUI / "marca_redes"

PESO_LIGA = {"Champions League": 3.0, "Liga MX": 3.0, "Premier League": 2.5, "LaLiga": 2.5, "Serie A": 2.0,
             "Bundesliga": 2.0, "Ligue 1": 1.5, "Europa League": 1.5, "Conference League": 1.0, "MLS": 1.0,
             "Primeira Liga": 1.0, "Eredivisie": 1.0}
FASE = (("final", 3.0), ("semifinal", 2.5), ("cuartos", 2.0), ("octavos", 1.5), ("vuelta", 1.0), ("ida", 0.8))
DIAS = ["lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"]
MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre",
         "noviembre", "diciembre"]


def lunes_de(d):
    return d - timedelta(days=d.weekday())


def atractivo(p, grandes):
    """Más alto = más atractivo: liga, fase (final, liguilla, eliminatoria), clubes grandes, clásico, nivel (Elo)
    de los dos y que el partido sea parejo."""
    s = PESO_LIGA.get(p.get("liga"), 0.4)
    fase = f"{p.get('jornada') or ''} {p.get('eliminatoria') or ''}".lower()
    s += max([v for k, v in FASE if k in fase] or [0])
    s += 1.5 * sum(x in grandes for x in (p.get("local"), p.get("visitante")))
    s += 2.0 if p.get("clasico") else 0
    elo = [x for x in (p.get("elo_local"), p.get("elo_visita")) if x]
    if elo:
        s += max(0, (sum(elo) / len(elo) - 1500) / 100) * 0.5
    if p.get("p_local") is not None and p.get("p_visita") is not None:
        s += 1 - abs(p["p_local"] - p["p_visita"])
    return s


def elegir(partidos, lunes, hoy, grandes):
    domingo = (lunes + timedelta(days=6)).isoformat()
    cands = [p for p in partidos if hoy <= p.get("fecha", "") <= domingo and p.get("p_local") is not None]
    return max(cands, key=lambda p: atractivo(p, grandes)) if cands else None


def _pct(x):
    return f"{round((x or 0) * 100)}%"


def _fecha_larga(f, hora):
    d = date.fromisoformat(f)
    return f"{DIAS[d.weekday()].capitalize()} {d.day} de {MESES[d.month - 1]}" + (f" · {hora} h (CDMX)" if hora else "")


def _b64(p):
    return base64.b64encode(Path(p).read_bytes()).decode()


def html(p):
    """Página de 540x960 con la animación; window.pinta(t) dibuja el segundo t (se graba cuadro por cuadro)."""
    tam = lambda n: 64 if len(n) <= 10 else 52 if len(n) <= 14 else 42 if len(n) <= 19 else 34
    loc, vis = escape(p["local"]), escape(p["visitante"])
    fase = escape(" · ".join(x for x in (p.get("jornada"), p.get("eliminatoria")) if x))
    gl, gv = p.get("goles_local"), p.get("goles_visita")
    datos = []
    if gl is not None and gv is not None:
        datos.append(("Goles esperados", f"{gl:.1f} – {gv:.1f}"))
    if p.get("ambos_marcan") is not None:
        datos.append(("Ambos marcan", _pct(p["ambos_marcan"])))
    if p.get("over_2_5") is not None:
        datos.append(("Más de 2.5 goles", _pct(p["over_2_5"])))
    if p.get("cor_local") is not None and p.get("cor_visita") is not None:
        datos.append(("Córners esperados", f"{p['cor_local'] + p['cor_visita']:.1f}"))
    tiles = "".join(f'<div class="tile" data-in="{11.9 + i * .18:.2f}" data-out="14.0" data-a="up"><span>{escape(k)}</span><b>{escape(v)}</b></div>'
                    for i, (k, v) in enumerate(datos[:4]))
    barras = "".join(
        f'<div class="fila" data-in="{7.9 + i * .2:.2f}" data-out="11.4" data-a="left"><div class="et"><span>{escape(n)}</span>'
        f'<b data-num="{round(v * 100)}" data-t0="{8.1 + i * .2:.2f}">0%</b></div>'
        f'<div class="pista"><i class="{c}" data-w="{v * 100:.1f}" data-t0="{8.1 + i * .2:.2f}"></i></div></div>'
        for i, (n, v, c) in enumerate(((p["local"], p["p_local"], "c1"), ("Empate", p.get("p_empate") or 0, "cx"),
                                       (p["visitante"], p["p_visita"], "c2"))))
    pixi = MARCA / "pixi-parlay.png"
    pixi_img = f'<img class="pixi" src="data:image/png;base64,{_b64(pixi)}" alt="">' if pixi.exists() else ""
    fuentes = "".join(f'@font-face{{font-family:"{f}";src:url(data:font/ttf;base64,{_b64(MARCA / a)});font-weight:{w}}}'
                      for f, a, w in (("Outfit", "Outfit-Regular.ttf", 400), ("Outfit", "Outfit-Bold.ttf", 700),
                                      ("Silkscreen", "Silkscreen-Regular.ttf", 400)) if (MARCA / a).exists())
    return f"""<!doctype html><html lang="es"><head><meta charset="utf-8"><style>{fuentes}
:root{{--bg:oklch(17% .055 282);--bg2:oklch(22% .06 282);--bg3:oklch(28% .06 282);--ink:oklch(96% .012 95);--ink2:oklch(88% .015 95);
--mut:oklch(76% .025 282);--t1:oklch(90% .15 95);--t2:oklch(76% .17 60);--sh:oklch(40% .13 35);--p1:oklch(78% .17 145);--px:oklch(88% .15 92);--p2:oklch(74% .12 235)}}
*{{box-sizing:border-box;margin:0}}html,body{{width:540px;height:960px;overflow:hidden;background:var(--bg);color:var(--ink);font-family:Outfit,sans-serif}}
.fondo{{position:absolute;inset:0;background:
 radial-gradient(120% 60% at 50% 0%,oklch(30% .09 282) 0%,transparent 60%),
 repeating-linear-gradient(0deg,transparent 0 23px,oklch(30% .06 282 / .35) 23px 24px),
 repeating-linear-gradient(90deg,transparent 0 23px,oklch(30% .06 282 / .35) 23px 24px)}}
.scan{{position:absolute;left:0;right:0;height:140px;background:linear-gradient(180deg,transparent,oklch(90% .15 95 / .06),transparent)}}
.marca{{position:absolute;top:34px;left:0;right:0;text-align:center;font-family:Silkscreen;font-size:20px;color:var(--px);letter-spacing:.04em}}
.marca b{{background:var(--px);color:var(--bg);padding:2px 7px;margin-left:4px;font-weight:400}}
.esc{{position:absolute;left:40px;right:40px;top:120px;bottom:120px;display:flex;flex-direction:column;justify-content:center;gap:22px;text-align:center}}
[data-in]{{opacity:0}}
.kick{{font-family:Silkscreen;font-size:22px;color:var(--mut);letter-spacing:.06em}}
.titulo{{font-weight:700;font-size:74px;line-height:.95;letter-spacing:-.03em;background:linear-gradient(180deg,var(--t1) 40%,var(--t2));
 -webkit-background-clip:text;background-clip:text;color:transparent;filter:drop-shadow(4px 4px 0 var(--sh))}}
.liga{{display:inline-block;align-self:center;border:2px solid var(--bg3);background:var(--bg2);border-radius:999px;padding:8px 22px;font-size:26px;font-weight:700}}
.fase{{font-size:24px;color:var(--px)}}.cuando{{font-size:26px;color:var(--ink2)}}
.eq{{font-weight:700;line-height:1;letter-spacing:-.02em}}.vs{{font-family:Silkscreen;font-size:40px;color:var(--px)}}
.e1{{color:var(--p1)}}.e2{{color:var(--p2)}}
.sub{{font-size:24px;color:var(--mut)}}
.h{{font-weight:700;font-size:40px;letter-spacing:-.02em}}
.fila{{text-align:left}}.et{{display:flex;justify-content:space-between;align-items:baseline;font-size:26px;font-weight:700;margin-bottom:8px}}
.et b{{font-size:44px;color:var(--px)}}
.pista{{height:26px;background:var(--bg2);border:2px solid var(--bg3);border-radius:8px;overflow:hidden}}
.pista i{{display:block;height:100%;width:0}}.c1{{background:var(--p1)}}.cx{{background:var(--px)}}.c2{{background:var(--p2)}}
.tiles{{display:grid;grid-template-columns:1fr 1fr;gap:16px}}
.tile{{background:var(--bg2);border:2px solid var(--bg3);border-radius:14px;padding:20px 12px;display:grid;gap:8px}}
.tile span{{font-size:20px;color:var(--mut)}}.tile b{{font-size:44px;color:var(--t1)}}
.pixi{{width:190px;align-self:center;image-rendering:pixelated}}
.cta{{font-weight:700;font-size:40px;line-height:1.1}}.cta em{{font-style:normal;color:var(--px)}}
.legal{{position:absolute;bottom:34px;left:0;right:0;text-align:center;font-size:17px;color:var(--mut)}}
</style></head><body><div class="fondo"></div><div class="scan" id="scan"></div>
<p class="marca" data-in="0" data-out="99" data-a="fade">PixelPicks<b>MX</b></p>
<section class="esc">
 <p class="kick" data-in=".3" data-out="3.6" data-a="up">PRONÓSTICO</p>
 <h1 class="titulo" data-in=".5" data-out="3.6" data-a="pop">El partido<br>de la semana</h1>
 <p class="liga" data-in="1.2" data-out="3.6" data-a="up">{escape(p['liga'])}</p>
 {f'<p class="fase" data-in="1.5" data-out="3.6" data-a="up">{fase}</p>' if fase else ''}
 <p class="cuando" data-in="1.8" data-out="3.6" data-a="up">{escape(_fecha_larga(p['fecha'], p.get('hora')))}</p>
</section>
<section class="esc">
 <p class="eq e1" style="font-size:{tam(p['local'])}px" data-in="3.9" data-out="7.5" data-a="left">{loc}</p>
 <p class="vs" data-in="4.4" data-out="7.5" data-a="pop">VS</p>
 <p class="eq e2" style="font-size:{tam(p['visitante'])}px" data-in="4.7" data-out="7.5" data-a="right">{vis}</p>
 <p class="sub" data-in="5.4" data-out="7.5" data-a="up">{escape(p['liga'])} · {escape(_fecha_larga(p['fecha'], p.get('hora')))}</p>
</section>
<section class="esc" style="gap:26px">
 <p class="h" data-in="7.6" data-out="11.4" data-a="up">¿Quién gana?</p>
 {barras}
 <p class="sub" data-in="9.2" data-out="11.4" data-a="up">Probabilidades del modelo antes del partido</p>
</section>
<section class="esc">
 <p class="h" data-in="11.6" data-out="14.0" data-a="up">Lo que espera el modelo</p>
 <div class="tiles">{tiles}</div>
</section>
<section class="esc">
 {pixi_img.replace('<img', '<img data-in="14.2" data-out="15.75" data-a="pop"')}
 <p class="cta" data-in="14.4" data-out="15.75" data-a="up">Todos los mercados y<br>parlays en <em>PixelPicksMX</em></p>
</section>
<p class="legal" data-in="0" data-out="99" data-a="fade">+18 · Son probabilidades, no consejo de apuesta</p>
<script>
const cl=(x)=>Math.max(0,Math.min(1,x)), ease=(x)=>1-Math.pow(1-x,3), back=(x)=>{{const c=1.6;return 1+(c+1)*Math.pow(x-1,3)+c*Math.pow(x-1,2)}};
const els=[...document.querySelectorAll('[data-in]')];
window.pinta=(t)=>{{
 document.getElementById('scan').style.top=((t*90)%1100-140)+'px';
 for(const e of els){{
  const a=e.dataset.a, i=cl((t-+e.dataset.in)/.5), o=cl((t-+e.dataset.out)/.35), p=ease(i);
  e.style.opacity=(a==='fade'?cl((t-+e.dataset.in)/.4):p)*(1-o);
  const d=(1-p)*40, s=a==='pop'?.6+.4*back(i):1;
  e.style.transform=a==='left'?`translateX(${{-d*2}}px)`:a==='right'?`translateX(${{d*2}}px)`:a==='up'?`translateY(${{d}}px)`:`scale(${{s}})`;
  if(o>0) e.style.transform+=` translateY(${{-o*20}}px)`;
 }}
 for(const b of document.querySelectorAll('[data-w]')) b.style.width=(+b.dataset.w*ease(cl((t-+b.dataset.t0)/1.2)))+'%';
 for(const b of document.querySelectorAll('[data-num]')) b.textContent=Math.round(+b.dataset.num*ease(cl((t-+b.dataset.t0)/1.2)))+'%';
}};
window.pinta(0);
</script></body></html>"""


def grabar(p, salida_mp4, salida_jpg, segundos=16):
    with tempfile.TemporaryDirectory() as tmp:
        pag = Path(tmp) / "video_semana.html"
        pag.write_text(html(p), encoding="utf-8")
        subprocess.run(["node", str(AQUI / "video_semana_render.js"), str(pag), str(salida_mp4), str(salida_jpg),
                        str(segundos), "30"], check=True, timeout=900)


def _subir_binario(ruta_obj, archivo, tipo):
    import requests
    url, llave = os.environ["SUPABASE_URL"].rstrip("/"), os.environ["SUPABASE_SERVICE_ROLE_KEY"]
    r = requests.post(f"{url}/storage/v1/object/publico/{ruta_obj}", data=Path(archivo).read_bytes(), timeout=120,
                      headers={"Authorization": f"Bearer {llave}", "apikey": llave, "Content-Type": tipo,
                               "x-upsert": "true", "Cache-Control": "max-age=604800"})
    if not r.ok:
        raise RuntimeError(f"{ruta_obj}: {r.status_code} {r.text[:200]}")
    return f"{url}/storage/v1/object/public/publico/{ruta_obj}"


def vigente():
    """El video de la semana más reciente que se haya grabado (o None)."""
    regs = sorted(DIR.glob("*.json")) if DIR.exists() else []
    for r in reversed(regs):
        try:
            return json.loads(r.read_text(encoding="utf-8"))["video"]
        except (ValueError, KeyError):
            continue
    return None


def semanal(t, partidos, grandes, subir=True):
    """Devuelve lo que portada.json necesita del video ({src, poster, partido, ...}).
    Graba una sola vez por semana (lunes a domingo), en la primera corrida que lo logre; luego devuelve ese."""
    hoy = t.date()
    lun = lunes_de(hoy)
    reg = DIR / f"{lun.isoformat()}.json"
    if reg.exists():
        print(f"(video de la semana: se conserva el del lunes {lun.isoformat()})")
        return json.loads(reg.read_text(encoding="utf-8"))["video"]
    if not subir:
        return vigente()
    # normalmente es la primera corrida del lunes; si esa falló, la siguiente de la semana lo intenta
    p = elegir(partidos, lun, hoy.isoformat(), grandes)
    if not p:
        print("(video de la semana: no hay partidos esta semana; se conserva el anterior)")
        return vigente()
    with tempfile.TemporaryDirectory() as tmp:
        mp4, jpg = Path(tmp) / "v.mp4", Path(tmp) / "v.jpg"
        grabar(p, mp4, jpg)
        base = f"video_semana/{lun.isoformat()}"
        src = _subir_binario(f"{base}.mp4", mp4, "video/mp4")
        poster = _subir_binario(f"{base}.jpg", jpg, "image/jpeg")
        print(f"  video de la semana: {p['local']} vs {p['visitante']} ({p['liga']}), {mp4.stat().st_size:,} bytes")
    video = {"src": src, "poster": poster, "semana": lun.isoformat(), "liga": p["liga"], "fecha": p["fecha"],
             "partido": f"{p['local']} vs {p['visitante']}",
             "descripcion": f"Video del partido de la semana: {p['local']} contra {p['visitante']}, {p['liga']}, "
                            f"{_fecha_larga(p['fecha'], p.get('hora'))}. Probabilidades del modelo: {p['local']} "
                            f"{_pct(p['p_local'])}, empate {_pct(p.get('p_empate'))}, {p['visitante']} {_pct(p['p_visita'])}."}
    DIR.mkdir(exist_ok=True)
    reg.write_text(json.dumps({"creado": t.isoformat(timespec="minutes"), "id": p.get("id"), "video": video},
                              ensure_ascii=False, indent=1), encoding="utf-8")
    return video


if __name__ == "__main__":  # prueba local: python video_semana.py salida.mp4 salida.jpg [id]
    import sys
    from publicar_web import DASH, CLUBES_GRANDES, MX
    P = json.loads((DASH / "partidos.json").read_text(encoding="utf-8"))
    hoy = datetime.now(MX).date()
    p = next((x for x in P if x.get("id") == sys.argv[3]), None) if len(sys.argv) > 3 else \
        elegir(P, lunes_de(hoy), hoy.isoformat(), CLUBES_GRANDES)
    print("elegido:", p["liga"], p["local"], "vs", p["visitante"], p["fecha"])
    grabar(p, sys.argv[1], sys.argv[2])
