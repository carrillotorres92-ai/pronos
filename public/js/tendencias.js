// Fútbol (6-dic-2026): pestaña Tendencias (rachas vigentes y porcentajes de la temporada) y la forma de cada equipo
// en la ficha del partido (últimos 5 y temporada actual contra la anterior). Datos: web/tendencias.json y web/equipos.json.
import { el, pct } from './supa.js';
import { opcionesTipo, ligasDeTipo, enTipo, todasTxt } from './categorias.js';

const $ = (s) => document.querySelector(s);
// archivo nuevo que aún no se sube: Supabase responde igual que sin permiso, pero el plan ya se revisó al entrar
function pendiente(caja, e, reintentar, texto) {
  if (!e.sinAcceso) { ctx.errorEn(caja, e, reintentar); return; }
  const v = el('div', 'vacio'); v.append(el('p', null, texto));
  const b = el('button', 'btn btn--quiet', 'Reintentar'); b.type = 'button'; b.addEventListener('click', reintentar);
  v.append(b); caja.replaceChildren(v);
}
const RES = { V: 'si', E: 'empate', D: 'no' };
const temp = (t) => (/^\d{4}$/.test(t ?? '') ? `20${t.slice(0, 2)}-${t.slice(2)}` : t);
const num = (x, d = 1) => (x == null ? '—' : x.toFixed(d));

let ctx = null;
export function iniciarTendencias(c) { ctx = c; }

function chipsForma(ps) {
  const s = el('span', 'forma');
  for (const p of ps) {
    const i = el('i', `forma__${RES[p.res] ?? 'x'}`, p.res);
    i.title = `${p.casa ? 'vs' : 'en casa de'} ${p.rival}: ${p.gf}-${p.gc}`;
    s.append(i);
  }
  s.setAttribute('aria-label', ps.map((p) => `${p.res === 'V' ? 'victoria' : p.res === 'E' ? 'empate' : 'derrota'} ${p.gf}-${p.gc} ${p.casa ? 'contra' : 'en casa de'} ${p.rival}`).join(', '));
  return s;
}

// rachas con un dato por partido en lugar de V/E/D: marcador (primer gol), rojas, amarillas o córners del partido
const NUEVAS = new Set(['primer_gol', 'roja', 'amarillas', 'corners']);
const QUE = { primer_gol: 'marcador final', roja: 'tarjetas rojas en el partido', amarillas: 'amarillas en el partido', corners: 'córners en el partido' };
function chipsValor(vals, codigo) {
  const s = el('span', 'forma forma--valor');
  for (const x of vals) {
    const i = el('i', 'forma__valor', x.v);
    i.title = `${x.casa ? 'vs' : 'en casa de'} ${x.rival}: ${x.v} (${QUE[codigo]})`;
    s.append(i);
  }
  s.setAttribute('aria-label', vals.map((x) => `${x.v} ${QUE[codigo]} ${x.casa ? 'contra' : 'en casa de'} ${x.rival}`).join(', '));
  return s;
}

// ---------- forma en la ficha del partido ----------
const FILAS = [
  ['Partidos', (t) => String(t.pj)],
  ['Ganados, empatados, perdidos', (t) => `${t.v}-${t.e}-${t.d}`],
  ['Puntos por partido', (t) => num(t.ppp, 2)],
  ['Goles a favor por partido', (t) => num(t.gf, 2)],
  ['Goles en contra por partido', (t) => num(t.gc, 2)],
  ['Más de 2.5 goles', (t) => pct(t.over25)],
  ['Ambos anotan', (t) => pct(t.btts)],
  ['Portería a cero', (t) => pct(t.cero)],
  ['Córners a favor / en contra', (t) => (t.cor_f == null ? '—' : `${num(t.cor_f)} / ${num(t.cor_c)}`)],
  ['Amarillas propias / del rival', (t) => (t.ama_f == null ? '—' : `${num(t.ama_f)} / ${num(t.ama_c)}`)],
];

function bloqueEquipo(nombre, e) {
  const s = el('section', 'forma-eq');
  const h = el('h3', null, nombre);
  s.append(h);
  if (!e) { s.append(el('p', 'nota', 'Sin historial en nuestros datos.')); return s; }
  const fila = el('div', 'forma-eq__ult');
  fila.append(el('span', 'nota', 'Últimos 5'), chipsForma(e.ult5));
  s.append(fila);
  const ul = el('ul', 'forma-eq__lista');
  for (const p of e.ult5) {
    const li = el('li', `forma-eq__${RES[p.res]}`);
    li.append(el('b', null, `${p.gf}-${p.gc}`), el('span', null, `${p.casa ? 'vs' : 'en'} ${p.rival}`), el('small', null, `${p.comp} · ${p.fecha.slice(8, 10)}/${p.fecha.slice(5, 7)}`));
    ul.append(li);
  }
  s.append(ul);
  if (e.temporada || e.anterior) {
    const wrap = el('div', 'tablewrap');
    const t = el('table', 'forma-eq__tabla');
    const cap = el('caption', null, `${e.liga ?? 'Liga'}: temporada actual contra la anterior`);
    const th = el('thead'); const tr = el('tr');
    [['', 'col'], [e.temporada ? `Actual (${temp(e.temporada.nombre)})` : 'Actual', 'col'], [e.anterior ? `Anterior (${temp(e.anterior.nombre)})` : 'Anterior', 'col']]
      .forEach(([x], i) => { const c = el('th', i ? 'num' : null, x); c.scope = 'col'; tr.append(c); });
    th.append(tr);
    const tb = el('tbody');
    for (const [k, fn] of FILAS) {
      const r = el('tr'); const c = el('th', null, k); c.scope = 'row';
      r.append(c, el('td', 'num', e.temporada ? fn(e.temporada) : '—'), el('td', 'num', e.anterior ? fn(e.anterior) : '—'));
      tb.append(r);
    }
    t.append(cap, th, tb); wrap.append(t); s.append(wrap);
  }
  return s;
}

/** Agrega a `caja` la forma de los dos equipos (si hay datos). No falla: sin datos, no agrega nada. */
export async function formaEn(caja, local, visitante, antes = null) {
  let eqs;
  try { eqs = await ctx.datos('equipos'); } catch { return; }
  if (!eqs[local] && !eqs[visitante]) return;
  const d = el('details', 'forma-partido');
  d.open = true;
  d.append(el('summary', null, 'Forma de los equipos'), bloqueEquipo(local, eqs[local]), bloqueEquipo(visitante, eqs[visitante]));
  if (!antes) caja.append(d); else if (antes.parentElement === caja) caja.insertBefore(d, antes);  // la ficha cambió: no se agrega
}

// ---------- pestaña Tendencias ----------
let t = null;
let f = { tipo: '', liga: '', racha: '', orden: 'over25' };
// equipo dentro del filtro de tipo de competencia y liga (9-dic-2026)
const pasa = (x) => enTipo(f.tipo, x.liga) && (!f.liga || x.liga === f.liga);
const COLS = [['pj', 'PJ', (x) => String(x.pj)], ['ppp', 'Pts/PJ', (x) => num(x.ppp, 2)], ['gf', 'GF/PJ', (x) => num(x.gf, 2)], ['gc', 'GC/PJ', (x) => num(x.gc, 2)],
  ['over25', '+2.5', (x) => pct(x.over25)], ['btts', 'Ambos', (x) => pct(x.btts)], ['cero', 'A cero', (x) => pct(x.cero)],
  ['cor_f', 'Córners', (x) => (x.cor_f == null ? '—' : num(x.cor_f + x.cor_c))], ['ama_f', 'Amarillas', (x) => (x.ama_f == null ? '—' : num(x.ama_f + x.ama_c))]];
const TITULO_COL = { pj: 'Partidos jugados', ppp: 'Puntos por partido', gf: 'Goles a favor por partido', gc: 'Goles en contra por partido', over25: 'Partidos con más de 2.5 goles',
  btts: 'Partidos en que ambos anotan', cero: 'Partidos con portería a cero', cor_f: 'Córners totales por partido', ama_f: 'Amarillas totales por partido' };

function pintarControles() {
  const caja = $('[data-tend-controles]');
  const st = el('select', 'selector'); st.id = 'td-tipo';
  opcionesTipo(st, t.ligas); st.value = f.tipo;
  const sl = el('select', 'selector'); sl.id = 'td-liga';
  sl.append(new Option(todasTxt(f.tipo), ''), ...ligasDeTipo(t.ligas, f.tipo).map((l) => new Option(l, l)));
  sl.value = f.liga;
  st.onchange = () => { f.tipo = st.value; f.liga = ''; pintarTendencias(); };
  const sr = el('select', 'selector'); sr.id = 'td-racha';
  sr.append(new Option('Todas las rachas', ''));
  t.rachas.forEach((r) => sr.append(new Option(r.titulo, r.codigo)));
  sr.value = f.racha;
  sl.onchange = () => { f.liga = sl.value; pintarTendencias(); };
  sr.onchange = () => { f.racha = sr.value; pintarTendencias(); };
  const c0 = el('div', 'campo'), c1 = el('div', 'campo'), c2 = el('div', 'campo');
  const l0 = el('label', null, 'Tipo de competencia'); l0.htmlFor = 'td-tipo';
  const l1 = el('label', null, 'Liga o copa'); l1.htmlFor = 'td-liga'; const l2 = el('label', null, 'Racha'); l2.htmlFor = 'td-racha';
  c0.append(l0, st); c1.append(l1, sl); c2.append(l2, sr);
  caja.replaceChildren(c0, c1, c2);
}

function pintarRachas() {
  const caja = $('[data-tend-rachas]');
  const out = [];
  for (const r of t.rachas) {
    if (f.racha && r.codigo !== f.racha) continue;
    const eqs = r.equipos.filter(pasa).slice(0, f.racha ? 40 : t.top);
    // con una liga elegida, las rachas nuevas (primer gol, rojas, amarillas, córners) salen aunque estén vacías
    if (!eqs.length && !(f.liga && NUEVAS.has(r.codigo))) continue;
    const s = el('section', 'pantalla racha-caja');
    s.append(el('h3', null, r.titulo));
    if (!eqs.length) {
      s.append(el('p', 'nota', 'Ningún equipo de esta liga llega con esta racha.'));
      out.push(s);
      continue;
    }
    const ol = el('ol', 'racha-caja__lista');
    for (const e of eqs) {
      const li = el('li');
      const n = el('b', 'racha-caja__n', String(e.n));
      n.title = `${e.n} ${e.n === 1 ? 'partido' : 'partidos seguidos'}`;
      const q = el('span', 'racha-caja__eq'); q.append(el('span', null, e.equipo), el('small', null, e.liga));
      li.append(n, q, e.vals ? chipsValor(e.vals.slice(0, 5), r.codigo) : chipsForma(e.ult.slice(0, 5)));
      ol.append(li);
    }
    s.append(ol);
    out.push(s);
  }
  if (!out.length) { const v = el('div', 'vacio'); v.append(el('p', null, 'No hay rachas vigentes con esos filtros.')); caja.replaceChildren(v); return; }
  caja.replaceChildren(...out);
}

function pintarTabla() {
  const caja = $('[data-tend-tabla]');
  const filas = t.temporada.filter(pasa)
    .sort((a, b) => (b[f.orden] ?? -1) - (a[f.orden] ?? -1) || a.equipo.localeCompare(b.equipo));
  const tope = f.liga ? filas.length : 30;
  const wrap = el('div', 'tablewrap');
  const tab = el('table', 'tabla-pos tabla-tend');
  const th = el('thead'); const tr = el('tr');
  const c0 = el('th', 'eq', 'Equipo'); c0.scope = 'col'; tr.append(c0);
  for (const [k, txt] of COLS) {
    const c = el('th', 'num'); c.scope = 'col';
    const b = el('button', 'linkbtn', txt); b.type = 'button'; b.title = `Ordenar por ${TITULO_COL[k].toLowerCase()}`;
    if (f.orden === k) { c.setAttribute('aria-sort', 'descending'); b.classList.add('activo'); }
    b.addEventListener('click', () => { f.orden = k; pintarTabla(); });
    c.append(b); tr.append(c);
  }
  th.append(tr);
  const tb = el('tbody');
  for (const x of filas.slice(0, tope)) {
    const r = el('tr');
    const c = el('th', 'eq'); c.scope = 'row'; c.append(el('span', null, x.equipo)); if (!f.liga) c.append(el('small', null, ` ${x.liga}`));
    r.append(c);
    for (const [k, , fn] of COLS) r.append(el('td', `num${k === f.orden ? ' fuerte' : ''}`, fn(x)));
    tb.append(r);
  }
  tab.append(th, tb); wrap.append(tab);
  const nota = el('p', 'nota', f.liga ? `${filas.length} equipos con ${5} o más partidos esta temporada.` : `Los 30 primeros de ${f.tipo ? todasTxt(f.tipo).toLowerCase() : 'todas las ligas y copas'}. Elige una liga o copa para verla completa.`);
  caja.replaceChildren(wrap, nota);
}

function pintarTendencias() { pintarControles(); pintarRachas(); pintarTabla(); }

export async function vistaTendencias() {
  const caja = $('[data-tend-rachas]');
  if (!t) {
    caja.replaceChildren(Object.assign(el('div', 'esqueleto'), { innerHTML: '<span></span><span></span><span></span>' }));
    try { t = await ctx.datos('tendencias'); } catch (e) { pendiente(caja, e, vistaTendencias, 'Las tendencias aparecen con la próxima actualización de datos del sitio. Vuelve a intentarlo en un rato.'); return; }
  }
  if (f.liga && !t.ligas.includes(f.liga)) f.liga = '';
  if (f.tipo && !t.ligas.some((l) => enTipo(f.tipo, l))) { f.tipo = ''; f.liga = ''; }
  pintarTendencias();
}
