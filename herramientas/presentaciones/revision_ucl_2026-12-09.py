"""Revisión de un pronóstico externo de Champions (9 dic 2026) con el modelo: original y ajustado, 1080x1920."""
import re, pathlib, subprocess

BASE = pathlib.Path('/home/user/pronos/herramientas/x_diario/2026-12-09/picks_futbol.html').read_text()
CSS = BASE.split('<style>')[1].split('</style>')[0] + """
.fila{grid-template-columns:1fr 150px}
.ver{font-size:21px;margin-top:4px}.ver.si{color:var(--p1)}.ver.med{color:var(--acc)}.ver.nada{color:var(--mut)}
.pct.gris{color:var(--mut);font-size:44px}
.antes{font-size:20px;color:var(--mut);margin-top:4px}
.nota{font-size:21px;color:var(--mut);line-height:1.45;margin:0 4px 20px}
"""
OUT = pathlib.Path('/home/user/pronos/presentaciones_out')
OUT.mkdir(exist_ok=True)

def pagina(titulo, sub, filas, total, nota):
    fs = ''
    for f in filas:
        extra = f'<div class="ver {f["c"]}">{f["v"]}</div>' if f.get('v') else ''
        extra += f'<div class="antes">{f["antes"]}</div>' if f.get('antes') else ''
        pc = f'<div class="pct{" gris" if f["p"]=="—" else ""}">{f["p"]}</div><div class="just">{f.get("j","")}</div>'
        fs += (f'<div class="fila"><div><div class="meta">Champions League · 14:00</div><div class="par">{f["par"]}</div>'
               f'<div class="pick">{f["pick"]}</div>{extra}</div><div class="der">{pc}</div></div>')
    return (f'<!doctype html><html lang="es"><head><meta charset="utf-8">'
            f'<link href="https://fonts.googleapis.com/css2?family=Chakra+Petch:wght@400;600;700&family=Jersey+15&family=Press+Start+2P&display=swap" rel="stylesheet">'
            f'<style>{CSS}</style></head><body>'
            f'<div class="cab"><div class="marca">PIXELPICKS<b>MX</b></div><div class="fecha">miércoles 9 dic</div></div>'
            f'<img class="pixi" src="file:///home/user/pronos/public/media/pixi-pick-del-dia.png" width="140" height="170" alt="">'
            f'<h1>{titulo}</h1><div class="sub">{sub}</div><div class="lista">{fs}</div>'
            f'<div class="prob"><span>Probabilidad del parlay</span><b>{total}</b></div>'
            f'<div class="nota">{nota}</div><div class="relleno"></div>'
            f'<div class="pie">Son mis lecturas de probabilidad, no garantías. +18.</div></body></html>')

ORIG = [
 dict(par='Liverpool – Porto', pick='Liverpool o empate y Porto: menos de 1.5 goles', p='65%', v='✓ El modelo lo respalda', c='si'),
 dict(par='Stuttgart – Lille', pick='Más de 1.5 goles', p='85%', v='✓ El modelo lo respalda', c='si'),
 dict(par='Arsenal – Real Madrid', pick='Arsenal: menos de 17.5 tiros', p='~70%', j='estimado', v='≈ Estimación: no es un mercado del modelo', c='med'),
 dict(par='Lens – Bodo/Glimt', pick='Menos de 4.5 tarjetas', p='69%', v='✓ Razonable (amarillas: 71%)', c='si'),
 dict(par='PSV – Atlético de Madrid', pick='Atlético: más de 5.5 saques de meta', p='—', j='sin dato', v='✗ No medimos saques de meta', c='nada'),
 dict(par='LASK – Fenerbahce', pick='Más de 1.5 goles y más de 6.5 córners', p='70%', v='✓ Goles 86% · córners 81%', c='si'),
]
AJ = [
 dict(par='Liverpool – Porto', pick='Liverpool o empate', p='84%', antes='Antes: Liverpool o empate y Porto menos de 1.5 (65%)'),
 dict(par='Stuttgart – Lille', pick='Más de 1.5 goles', p='85%', antes='Sin cambio'),
 dict(par='Arsenal – Real Madrid', pick='Arsenal +1.5 (hándicap asiático)', p='87%', antes='Antes: Arsenal menos de 17.5 tiros (~70%, estimado)'),
 dict(par='Lens – Bodo/Glimt', pick='Menos de 5.5 amarillas', p='85%', antes='Antes: menos de 4.5 tarjetas (69%)'),
 dict(par='PSV – Atlético de Madrid', pick='Atlético de Madrid +1.5 (hándicap asiático)', p='87%', antes='Antes: más de 5.5 saques de meta (sin dato)'),
 dict(par='LASK – Fenerbahce', pick='Más de 1.5 goles', p='86%', antes='Antes: más de 1.5 goles y más de 6.5 córners (70%)'),
]
paginas = {
 'revision_1_original': pagina('Revisión', 'Pronóstico original · Champions League', ORIG, '19% · momio justo 5.3',
     'El 19% no incluye los saques de meta, porque no los medimos. Con esa selección, la probabilidad real es menor.'),
 'revision_2_ajustado': pagina('Ajustado', 'Mismos partidos · selecciones del modelo', AJ, '40% · momio justo 2.53',
     'Se cambiaron las selecciones que el modelo no mide o que pierden mucha probabilidad al combinarse.'),
}
for n, h in paginas.items():
    (OUT / f'{n}.html').write_text(h)
js = "const {chromium}=require('playwright');(async()=>{const b=await chromium.launch();const p=await b.newPage({viewport:{width:1080,height:1920},deviceScaleFactor:1});" + \
     "".join(f"await p.goto('file://{OUT}/{n}.html');await p.waitForTimeout(1500);await p.screenshot({{path:'{OUT}/{n}.png'}});" for n in paginas) + \
     "await b.close();})();"
subprocess.run(['node', '-e', js], check=True)
for n in paginas: print(OUT / f'{n}.png')
