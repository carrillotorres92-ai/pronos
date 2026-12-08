// Portada: el resultado emblemático del día anterior y la tabla de récords.
// Lee portada.json del bucket público (lo sube publicar_web.py cada día); no necesita cuenta.
import { SUPABASE_URL } from './config.js';

const DEMO = !SUPABASE_URL;
const URL_PORTADA = DEMO ? 'datos-demo/portada.json' : `${SUPABASE_URL}/storage/v1/object/public/publico/portada.json`;
const pct = (p) => `${Math.round((p ?? 0) * 100)}%`;
const dia = (iso, op) => new Date(`${iso}T12:00:00`).toLocaleDateString('es-MX', op);
const $ = (s, r = document) => r.querySelector(s);
const el = (tag, cls, texto) => { const e = document.createElement(tag); if (cls) e.className = cls; if (texto != null) e.textContent = texto; return e; };
const paso = (r) => (r.real === 'Empate' ? 'empate' : r.real);
const probReal = (r) => ({ Local: r.p_local, Empate: r.p_empate, Visitante: r.p_visita }[r.resultado]);

function barra(hp, r) {
  const [s1, sx, s2] = hp.querySelectorAll('span');
  s1.style.setProperty('--w', `${(r.p_local * 100).toFixed(1)}%`);
  sx.style.setProperty('--w', `${(r.p_empate * 100).toFixed(1)}%`);
  s2.style.setProperty('--w', `${(r.p_visita * 100).toFixed(1)}%`);
  ({ Local: s1, Empate: sx, Visitante: s2 }[r.resultado])?.classList.add('hit');
  hp.setAttribute('aria-label', `Antes del partido: ${r.local} ${pct(r.p_local)}, ${r.p_empate ? `empate ${pct(r.p_empate)}, ` : ''}${r.visitante} ${pct(r.p_visita)}. Pasó: ${r.resultado === 'Empate' ? 'empate' : `gana ${r.real}`}.`);
}

// lo que el modelo esperaba y lo que pasó (igual que «Ver detalle» en Resultados)
const marca = (ok) => (ok == null ? '' : ok ? ' ✓' : ' ✗');
function cuadro(filas) {
  const dl = el('dl', 'figs figs--det');
  for (const [k, v] of filas) { if (v == null || v === '') continue; const d = el('div'); d.append(el('dt', null, k), el('dd', null, String(v))); dl.append(d); }
  return dl;
}
function detalle(d) {
  if (!d) return null;
  const caja = el('div', 'det');
  const fila = (k, v) => (v && v[1] != null ? [k, `esperado ${v[0] ?? '?'}, hubo ${v[1]}`] : [k, null]);
  caja.append(cuadro([fila('Goles', d.goles), fila('Amarillas', d.amarillas), fila('Tiros a puerta', d.tiros_puerta), fila('Córners', d.corners),
    ['Más de 2.5 goles', d.p_mas_2_5 != null ? `${pct(d.p_mas_2_5)}${marca(d.mas_2_5 == null ? null : !!d.mas_2_5 === d.p_mas_2_5 >= 0.5)}` : null],
    ['Ambos marcan', d.p_ambos != null ? `${pct(d.p_ambos)}${marca(d.ambos == null ? null : !!d.ambos === d.p_ambos >= 0.5)}` : null]]));
  if (d.anotadores_previstos || d.anotadores_reales) caja.append(cuadro([['Anotadores que daba el modelo', d.anotadores_previstos], ['Anotaron', d.anotadores_reales || 'Nadie']]));
  if (d.pronosticos?.length) {
    const ok = d.pronosticos.filter((x) => x.ok).length;
    caja.append(el('p', 'nota', `Pronósticos publicados antes del partido (60% o más): ${ok} de ${d.pronosticos.length} se cumplieron.`));
    const ul = el('ul', 'picks');
    d.pronosticos.forEach((x) => ul.append(el('li', x.ok ? 'si' : 'no', `${x.ok ? '✓' : '✗'} ${x.mercado}, ${pct(x.prob)}`)));
    caja.append(ul);
  }
  return caja;
}

// cintilla: los tres resultados destacados del día anterior, del mismo alto que el video
function cintilla(filas, fecha) {
  const c = $('[data-cintilla]');
  for (const r of filas) {
    const a = el('article', 'pantalla cint');
    a.append(el('p', 'cint__cuando', `${r.liga}, ${dia(fecha, { weekday: 'long', day: 'numeric', month: 'long' })}`));
    const eq = el('p', 'cint__equipos');
    eq.append(el('span', null, r.local), el('b', 'cint__final', r.marcador), el('span', null, r.visitante));
    const hp = el('div', 'hp'); hp.setAttribute('role', 'img'); hp.append(el('span', 'p1'), el('span', 'px'), el('span', 'p2')); barra(hp, r);
    const rec = el('p', 'cint__rec');
    rec.append(document.createTextNode('Recomendación: '), el('b', null, `${r.recomendacion} ${pct(r.p_recomendacion)}`),
      el('span', r.recomendacion_ok ? 'si' : 'no', r.recomendacion_ok ? ' ✓' : ' ✗'));
    a.append(eq, hp, rec);
    const det = detalle(r.detalle);
    if (det) {
      const id = `cint-det-${c.children.length}`;
      det.id = id; det.hidden = true;
      const b = el('button', 'linkbtn cint__mas', 'Mostrar más'); b.type = 'button';
      b.setAttribute('aria-expanded', 'false'); b.setAttribute('aria-controls', id);
      b.addEventListener('click', () => { det.hidden = !det.hidden; b.setAttribute('aria-expanded', String(!det.hidden)); b.textContent = det.hidden ? 'Mostrar más' : 'Mostrar menos'; });
      a.append(b, det);
    }
    c.append(a);
  }
  c.hidden = false;
}

// 10 pronósticos que se cumplieron: resultado, goles, tarjetas, tiros o jugadores
function records(filas) {
  const tb = $('[data-records]');
  for (const r of filas) {
    const tr = el('tr');
    const fe = el('td', 'nw', dia(r.fecha, { day: 'numeric', month: 'short' }).replace('.', '')); fe.dataset.label = 'Fecha';
    const th = el('th', null, `${r.local} ${r.sep || 'vs'} ${r.visitante}`); th.scope = 'row';
    th.append(el('small', null, r.liga));
    const mini = el('td', 'mini'); const hp = el('div', 'hp'); hp.setAttribute('role', 'img');
    hp.append(el('span', 'p1'), el('span', 'px'), el('span', 'p2'));
    barra(hp, { ...r, real: r.resultado === 'Local' ? r.local : r.resultado === 'Visitante' ? r.visitante : 'Empate' }); mini.append(hp);
    const fin = el('td', 'num fig nw', r.marcador); fin.dataset.label = 'Final';
    const ac = el('td', r.fallo ? 'rec no' : 'rec si', `${r.fallo ? '✗' : '✓'} ${r.acierto}, ${pct(r.prob)}`); ac.dataset.label = 'Pronóstico';
    if (r.fallo) { ac.append(el('small', null, 'No se cumplió')); tr.className = 'fallo'; }
    const real = el('td', null, r.real); real.dataset.label = 'Qué pasó';
    tr.append(fe, th, mini, fin, ac, real);
    tb.append(tr);
  }
}

// video del recorrido: sin reproducción automática si la persona pidió menos movimiento
const vid = $('[data-recorrido]');
if (vid && matchMedia('(prefers-reduced-motion: reduce)').matches) { vid.removeAttribute('autoplay'); vid.pause(); vid.controls = true; }

// 8-dic-2026: el video cambia cada semana (el partido más atractivo); sin él, el recorrido de siempre
function ponerVideo(v) {
  if (!vid) return;
  if (v?.src) {
    vid.poster = v.poster || vid.poster;
    if (v.descripcion) vid.setAttribute('aria-label', v.descripcion);
    vid.src = v.src;
  } else vid.src = vid.dataset.src;
  if (vid.autoplay) vid.play?.().catch(() => {});
}

try {
  const r = await fetch(URL_PORTADA, { cache: 'no-cache' });
  if (!r.ok) throw new Error(r.status);
  const d = await r.json();
  ponerVideo(d.video);
  const top = d.destacados?.length ? d.destacados : (d.emblematico ? [d.emblematico] : []);
  if (top.length) cintilla(top, d.dia);
  const filas = d.resultados?.length ? d.resultados : d.aciertos;
  if (filas?.length) {
    records(filas);
    // «del día de ayer» solo si de verdad fue ayer; si no, se dice la fecha
    const f = filas[0].fecha, ayer = new Date(Date.now() - 864e5).toLocaleDateString('en-CA');
    const lead = $('[data-records-lead]');
    if (lead && f !== ayer) lead.textContent = `Aciertos de fútbol y de otros deportes del ${dia(f, { weekday: 'long', day: 'numeric', month: 'long' })}, y también un pronóstico que falló.`;
  } else $('#records').hidden = true;
} catch {
  if (vid && !vid.src) ponerVideo(null);
  $('#records').hidden = true; // sin datos no se muestra una tabla vacía; el héroe queda oculto
}
