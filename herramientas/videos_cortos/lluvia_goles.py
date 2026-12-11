"""Serie "Lluvia de goles": arma el video del partido con más goles esperados en un rango de fechas.

Uso:
  python3 herramientas/videos_cortos/lluvia_goles.py [desde YYYY-MM-DD] [hasta YYYY-MM-DD]
  (por omisión: de mañana a 4 días después). Escribe salida/<desde>/lluvia_goles.html, la narración
  lluvia_goles.wav (voz Piper; --sin-voz para omitirla) y luego
  bash herramientas/videos_cortos/render.sh salida/<desde>/lluvia_goles.html  -> .mp4

Datos: pronos-fut/datos/dashboard/partidos.json (probabilidades del modelo) y pronos-fut/datos/<LIGA>.csv
(promedio de goles en casa y último partido en casa de la temporada). No inventa nada: si un dato falta,
la escena se omite.
"""
import json, sys, html, re, datetime as dt
from pathlib import Path
import pandas as pd

AQUI = Path(__file__).resolve().parent
FUT = AQUI.parents[2] / 'pronos-fut' / 'datos'
MEDIA = (AQUI.parents[1] / 'public' / 'media').as_uri()
DIAS = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo']
MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
e = html.escape

args = [a for a in sys.argv[1:] if not a.startswith('--')]
narrador = None
if '--sin-voz' not in sys.argv:
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    from voz import Narrador
    narrador = Narrador()
hoy = dt.date.today()
desde = args[0] if len(args) > 0 else str(hoy + dt.timedelta(days=1))
hasta = args[1] if len(args) > 1 else str(dt.date.fromisoformat(desde) + dt.timedelta(days=4))
P = [p for p in json.load(open(FUT / 'dashboard' / 'partidos.json')) if desde <= p['fecha'] <= hasta]
if not P:
    sys.exit(f'sin partidos entre {desde} y {hasta}')
p = max(P, key=lambda p: p['goles_total'])
cod = p['id'].split('-')[0]
L, V = p['local'], p['visitante']
f = dt.date.fromisoformat(p['fecha'])
fecha_txt = f"{DIAS[f.weekday()].capitalize()} {f.day} de {MESES[f.month-1]}"
pct = lambda x: round(x * 100)

# contexto de la temporada en casa del local
prom_casa = ult = None
try:
    d = pd.read_csv(FUT / f'{cod}.csv')
    d = d[(d.season == d.season.max()) & (d.home == L)].dropna(subset=['hg', 'ag'])
    if len(d) >= 4:
        prom_casa = d.hg.mean()
        u = d.sort_values('date').iloc[-1]
        if u.hg >= 3 and u.hg > u.ag:
            fu = dt.date.fromisoformat(str(u.date)[:10])
            ult = (int(u.hg), int(u.ag), u.away, f"{fu.day} de {MESES[fu.month-1]}")
except FileNotFoundError:
    pass

gl, gv, gt = p['goles_local'], p['goles_visita'], p['goles_total']
pl, pe, pv = pct(p['p_local_aj']), pct(p['p_empate_aj']), pct(p['p_visita_aj'])
ancho_v = max(8, round(100 * min(gl, gv) / max(gl, gv)))
fuerte_l = gl >= gv
escenas, t = [], 0.0

def oral(x):
    """Texto para la voz: nombres sin símbolos y decimales con 'punto'."""
    x = re.sub(r'[/\-]', ' ', str(x)).replace('ø', 'o').replace('Ø', 'O')
    return re.sub(r'(\d)\.(\d)', r'\1 punto \2', x)

def esc(dur, cuerpo, voz=None, entra=0.15):
    """Agrega una escena; si hay voz, la escena dura al menos lo que dura la frase."""
    global t
    if narrador and voz:
        d = narrador.decir(oral(voz), t + entra)
        dur = max(dur, round(d + entra + 0.45, 1))
    escenas.append(f'<section class="sc" data-s="{t}" data-dur="{dur}">{cuerpo}</section>')
    t = round(t + dur, 2)

esc(3.5, f'''<div class="t2 an sube" data-d="0">Este partido promete</div>
<div class="big an pop" data-d="0.15" style="font-size:380px"><span data-count="{gt:.1f}" data-dec="1" data-d="0.15" data-durc="1.4">0.0</span></div>
<div class="t1 an sube" data-d="0.5" style="color:var(--px)">GOLES</div>
<div class="t3 an sube" data-d="0.9" style="margin-top:20px">el partido con más goles esperados de los próximos días, según nuestro modelo</div>''',
    f'Este partido promete {gt:.1f} goles.')
lluvia_1 = (0, t)
esc(4, f'''<div class="chip an sube" data-d="0">{e(p['liga'].upper())}</div>
<div class="vs" style="margin:50px 0"><div class="eq an izq" data-d="0.2">{e(L)}</div><div class="t1 mut an pop" data-d="0.4">vs</div><div class="eq an der" data-d="0.2">{e(V)}</div></div>
<div class="t2 an sube" data-d="0.7">{fecha_txt}</div><div class="t3 an sube" data-d="0.9">{e(p.get('hora') or '')} hora del centro de México</div>''',
    f'{L} contra {V}. El {fecha_txt.lower()}' + (f', a las {int(p["hora"][:2])}{"" if p["hora"][3:5] == "00" else " " + p["hora"][3:5]}.' if p.get('hora') else '.'))
extra_casa = f'<div class="t2 an sube" data-d="1.6" style="margin-top:46px">En casa, {e(L)} promedia <span class="px">{prom_casa:.1f} goles</span> por partido esta temporada</div>' if prom_casa else ''
esc(5, f'''<div class="t1 an sube" data-d="0" style="margin-bottom:40px">¿Quién los mete?</div>
<div class="caja an sube" data-d="0.2"><div class="t3" style="text-align:left;margin-bottom:10px">Goles esperados</div>
<div class="barra"><div class="n">{e(L)}</div><div class="tr"><i class="an" data-d="0.5" style="width:{100 if fuerte_l else ancho_v}%{'' if fuerte_l else ';background:var(--ink2)'}"></i></div><div class="v {'px' if fuerte_l else ''}"><span data-count="{gl:.1f}" data-dec="1" data-d="0.5">0</span></div></div>
<div class="barra"><div class="n">{e(V)}</div><div class="tr"><i class="an" data-d="0.8" style="width:{ancho_v if fuerte_l else 100}%{';background:var(--ink2)' if fuerte_l else ''}"></i></div><div class="v {'' if fuerte_l else 'px'}"><span data-count="{gv:.1f}" data-dec="1" data-d="0.8">0</span></div></div></div>{extra_casa}''',
    f'¿Quién los mete? {L if fuerte_l else V}, {max(gl, gv):.1f} goles esperados.' + (f' En casa promedia {prom_casa:.1f} por partido.' if prom_casa else ''))
filas = [('Más de 1.5', p['over_1_5'], 0.4), ('Más de 2.5', p['over_2_5'], 1.0), ('Más de 3.5', p['over_3_5'], 1.6), ('Ambos anotan', p['ambos_marcan'], 2.2)]
barras = ''.join(f'<div class="barra"><div class="n">{n}</div><div class="tr"><i class="an" data-d="{d}" style="width:{pct(v)}%{";background:var(--p1)" if v >= .75 else ""}"></i></div><div class="v {"verde" if v >= .75 else "px"}"><span data-count="{pct(v)}" data-d="{d}" data-suf="%">0</span></div></div>' for n, v, d in filas)
cuatro = p.get('tot_4_mas') or p['over_3_5']
frase = '2 de cada 3 veces' if 0.6 <= cuatro < 0.7 else f'{pct(cuatro)}% de las veces'
esc(6.5, f'''<div class="t1 an sube" data-d="0" style="margin-bottom:34px">¿Cuántos caen?</div><div class="caja an sube" data-d="0.15">{barras}</div>
<div class="t3 an sube" data-d="3.2" style="margin-top:40px">{frase}, este partido tendría <b class="px">4 goles o más</b></div>''',
    f'Más de dos goles y medio: {pct(p["over_2_5"])} por ciento. Y {frase.replace("%", " por ciento")}, caerían cuatro o más.')
if ult:
    esc(4, f'''<div class="t3 an sube" data-d="0">Su último partido en casa</div>
<div class="big an pop sacude" data-d="0.3" style="font-size:300px;margin:20px 0">{ult[0]}-{ult[1]}</div>
<div class="t2 an sube" data-d="0.7">contra {e(ult[2])}, el {ult[3]}</div>''',
    f'Su último partido en casa: {ult[0]} a {ult[1]}.' if ult[1] else f'Su último partido en casa: {ult[0]} a cero.')
    lluvia_2 = (round(t - float(escenas[-1].split('data-dur="')[1].split('"')[0]), 2), t)
else:
    lluvia_2 = (-1, -1)
menor = min(pl, pv)
sorpresa = f'<div class="t3 an sube" data-d="1.4" style="margin-top:40px">Un {menor}% no es cero: las sorpresas existen</div>' if 3 <= menor <= 25 else ''
esc(4.5, f'''<div class="t1 an sube" data-d="0" style="margin-bottom:40px">¿Y quién gana?</div><div class="esc">
<div class="an pop" data-d="0.3"><b class="{'verde' if pl >= pv else 'rojo'}"><span data-count="{pl}" data-d="0.3" data-suf="%">0</span></b><em>{e(L)}</em></div>
<div class="an pop" data-d="0.5"><b class="mut"><span data-count="{pe}" data-d="0.5" data-suf="%">0</span></b><em>Empate</em></div>
<div class="an pop" data-d="0.7"><b class="{'verde' if pv > pl else 'rojo'}"><span data-count="{pv}" data-d="0.7" data-suf="%">0</span></b><em>{e(V)}</em></div></div>{sorpresa}''',
    f'¿Y quién gana? {L if pl >= pv else V}, {max(pl, pv)} por ciento.' + (f' Pero {menor} no es cero.' if sorpresa else ''))
esc(3.5, f'''<img class="pixi an pop" data-d="0" src="{MEDIA}/pixi-analizando.png" width="200" alt="">
<div class="t1 an sube" data-d="0.2" style="margin-top:20px">¿Cuántos goles crees que caen?</div>
<div class="t2 px an sube" data-d="0.5" style="margin-top:24px">Deja tu marcador 👇</div>
<div class="t3 an sube" data-d="0.8" style="margin-top:30px">El modelo dice {gt:.1f}...</div>''',
    '¿Cuántos goles crees que caen? Deja tu marcador.')

plantilla = (AQUI / 'plantillas' / 'lluvia_goles.html').read_text()
out_dir = AQUI / 'salida' / desde
out_dir.mkdir(parents=True, exist_ok=True)
doc = (plantilla.replace('{{TOTAL}}', str(t)).replace('{{ESCENAS}}', '\n'.join(escenas))
       .replace('{{BASE}}', AQUI.as_uri()).replace('{{LLUVIA2}}', json.dumps(lluvia_2))
       .replace('{{LLUVIA1}}', json.dumps(lluvia_1)))
(out_dir / 'lluvia_goles.html').write_text(doc)
wav = out_dir / 'lluvia_goles.wav'
if narrador:
    narrador.guardar(wav, t)
elif wav.exists():
    wav.unlink()
copy = (f"¿{gt:.1f} goles en un solo partido? {L} vs {V}, {fecha_txt.lower()}. Esto dice el modelo 👀\n"
        f"#futbol #pronosticos #datos #{p['liga'].replace(' ', '').replace('.', '')}"
        + ("\nVoz sintética" if narrador else ''))
(out_dir / 'lluvia_goles.txt').write_text(copy)
print(out_dir / 'lluvia_goles.html'); print(copy)
