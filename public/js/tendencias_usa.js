// Tendencias de NBA, NFL, NHL, MLB, LMP, LMB y NCAA (6-dic-2026, plan VIP; reemplaza a la pestaña Props).
// Equipos (usa/tendencias.json): récord, puntos, hándicap cubierto y más/menos del total en los últimos 5 o 10,
// rachas vigentes y la línea de hoy. Jugadores (usa/props.json): promedio y veces que superó la línea de hoy.
// NHL (11-dic-2026): porteros de cada equipo (titular probable, back-to-back, % de atajadas y atajadas recientes).
import { el, pct, fechaCorta } from './supa.js';
import { alternarSeleccion, enMiParlay } from './armador.js';

const $ = (s) => document.querySelector(s);
const PAGINA = 30;
const inicio = (fecha, hora) => new Date(`${fecha}T${hora || '23:59'}:00-06:00`).getTime();
const r1 = (x) => (x == null ? '—' : (Math.round(x * 10) / 10).toString());
const sgn = (x) => (x == null ? '—' : x > 0 ? `+${x}` : String(x));

let ctx = null;
export function iniciarTendUsa(c) { ctx = c; }

let modo = 'equipos';
let n = 10;
let f = { liga: '', partido: '', equipo: '', mercado: '', buscar: '', orden: 'fuerza' };
let mostrar = PAGINA;
let base = null;

function pendiente(caja, e, reintentar) {
  if (!e.sinAcceso) { ctx.errorEn(caja, e, reintentar); return; }
  const v = el('div', 'vacio'); v.append(el('p', null, 'Las tendencias aparecen con la próxima actualización de datos del sitio. Vuelve a intentarlo en un rato.'));
  const b = el('button', 'btn btn--quiet', 'Reintentar'); b.type = 'button'; b.addEventListener('click', reintentar);
  v.append(b); caja.replaceChildren(v);
}

async function cargarTodo() {
  if (base) return base;
  const [tend, props, juegos, mercados] = await Promise.all([ctx.datos('usa/tendencias'),
    ctx.datos('usa/props').catch(() => ({ stats: {}, jugadores: [] })), ctx.datos('usa/juegos'), ctx.datos('usa/mercados').catch(() => [])]);
  const ahora = Date.now();
  const porId = new Map(juegos.filter((g) => inicio(g.fecha, g.hora) > ahora).map((g) => [g.id, g]));
  const textos = new Map();  // texto exacto del mercado de jugador, el mismo que usa Mi parlay
  for (const m of mercados) {
    if (!m.grupo.startsWith('Jugador · ') || !porId.has(m.id)) continue;
    const k = `${m.id}|${m.grupo}|${m.mercado.split(' (')[0]}`;
    textos.set(k, [...(textos.get(k) ?? []), m]);
  }
  base = { eq: tend.equipos || {}, por: tend.porteros || {}, svLiga: tend.sv_liga ?? null, stats: props.stats || {}, jugadores: (props.jugadores || []).filter((j) => porId.has(j.id)), porId, textos };
  return base;
}

// ---------- cálculos de equipo ----------
const resDe = (p) => (p.pf > p.pc ? 'G' : p.pf < p.pc ? 'P' : 'E');
const atsDe = (p) => (p.sp == null ? null : p.pf + p.sp > p.pc ? 'C' : p.pf + p.sp < p.pc ? 'N' : 'X');
const ouDe = (p) => (p.tl == null ? null : p.pf + p.pc > p.tl ? 'M' : p.pf + p.pc < p.tl ? 'm' : 'X');
function resumen(ps) {
  const c = (fn, v) => ps.filter((p) => fn(p) === v).length;
  const con = (fn) => ps.filter((p) => fn(p) != null && fn(p) !== 'X').length;
  return { n: ps.length, g: c(resDe, 'G'), p: c(resDe, 'P'), e: c(resDe, 'E'),
    pf: ps.reduce((a, p) => a + p.pf, 0) / ps.length, pc: ps.reduce((a, p) => a + p.pc, 0) / ps.length,
    cubre: c(atsDe, 'C'), noCubre: c(atsDe, 'N'), conAts: con(atsDe), mas: c(ouDe, 'M'), menos: c(ouDe, 'm'), conOu: con(ouDe) };
}
/** Racha vigente desde el juego más reciente (ps viene del más reciente al más viejo). */
function racha(ps, fn) {
  const v = ps.length ? fn(ps[0]) : null;
  if (v == null || v === 'X') return { v, k: 0 };
  let k = 0;
  for (const p of ps) { if (fn(p) !== v) break; k++; }
  return { v, k };
}
const RACHAS = [
  ['Victorias seguidas', resDe, 'G'], ['Derrotas seguidas', resDe, 'P'],
  ['Cubren el hándicap', atsDe, 'C'], ['No cubren el hándicap', atsDe, 'N'],
  ['Más del total', ouDe, 'M'], ['Menos del total', ouDe, 'm'],
];
const CLASE = { G: 'si', P: 'no', E: 'empate', C: 'si', N: 'no', M: 'si', m: 'no', X: 'x' };
const LETRA = { G: 'G', P: 'P', E: 'E', C: 'C', N: 'N', M: '+', m: '−', X: '=' };
function chips(ps, fn, titulo) {
  const s = el('span', 'forma');
  for (const p of ps) {
    const v = fn(p);
    const i = el('i', `forma__${v ? CLASE[v] : 'x'}`, v ? LETRA[v] : '·');
    i.title = `${fechaCorta(p.fecha)} ${p.casa ? 'vs' : 'en'} ${p.rival}: ${p.pf}-${p.pc}${p.sp != null ? ` · hándicap ${sgn(p.sp)}` : ''}${p.tl != null ? ` · total ${p.tl}` : ''}`;
    s.append(i);
  }
  s.setAttribute('aria-label', titulo);
  return s;
}

// ---------- filtros ----------
function opciones(sel, lista, todas, valor) {
  sel.replaceChildren(new Option(todas, ''));
  for (const [v, t] of lista) sel.append(new Option(t, v));
  sel.value = lista.some(([v]) => v === valor) ? valor : '';
  return sel.value;
}
function campo(id, etiqueta, ctrl) {
  const c = el('div', 'campo'); const l = el('label', null, etiqueta); l.htmlFor = id; ctrl.id = id; c.append(l, ctrl); return c;
}
const juegosOrden = () => [...base.porId.values()].sort((a, b) => inicio(a.fecha, a.hora) - inicio(b.fecha, b.hora));

function pintarControles() {
  const sLiga = el('select', 'selector'), sPart = el('select', 'selector'), sEq = el('select', 'selector'), sMer = el('select', 'selector'), sOrd = el('select', 'selector');
  const fuente = modo === 'jugadores' ? [...new Set(base.jugadores.map((j) => j.id))].map((id) => base.porId.get(id)) : juegosOrden();
  f.liga = opciones(sLiga, [...new Set(fuente.map((g) => g.liga))].sort().map((l) => [l, l]), 'Todas las ligas', f.liga);
  const partidos = juegosOrden().filter((g) => fuente.includes(g) && (!f.liga || g.liga === f.liga));
  f.partido = opciones(sPart, partidos.map((g) => [g.id, `${g.visitante} @ ${g.local} · ${fechaCorta(g.fecha)}${g.hora ? ` ${g.hora}` : ''}`]), 'Todos los partidos', f.partido);
  const equipos = [...new Set(partidos.filter((g) => !f.partido || g.id === f.partido).flatMap((g) => [g.local, g.visitante]))].sort();
  f.equipo = opciones(sEq, equipos.map((e) => [e, e]), 'Todos los equipos', f.equipo);
  const ctrls = [campo('tu-liga', 'Liga', sLiga), campo('tu-partido', 'Partido', sPart), campo('tu-equipo', 'Equipo', sEq)];
  if (modo === 'jugadores') {
    const mers = [...new Set(base.jugadores.filter((j) => partidos.some((g) => g.id === j.id)).flatMap((j) => j.props.map((p) => p.grupo)))].sort();
    f.mercado = opciones(sMer, mers.map((m) => [m, m]), 'Todos los mercados', f.mercado);
    sOrd.replaceChildren(...[['fuerza', 'Tendencia más marcada'], ['racha', 'Racha más larga'], ['hora', 'Hora del partido']].map(([v, t]) => new Option(t, v)));
    if (!['fuerza', 'racha', 'hora'].includes(f.orden)) f.orden = 'fuerza';
    sOrd.value = f.orden;
    const buscar = el('input'); buscar.type = 'search'; buscar.placeholder = 'Nombre del jugador'; buscar.value = f.buscar;
    buscar.addEventListener('input', () => { f.buscar = buscar.value; mostrar = PAGINA; pintarLista(); });
    ctrls.push(campo('tu-mercado', 'Mercado', sMer), campo('tu-buscar', 'Buscar', buscar), campo('tu-orden', 'Ordenar por', sOrd));
  }
  const cambia = (k, ctrl) => ctrl.addEventListener('change', () => {
    f[k] = ctrl.value; mostrar = PAGINA;
    if (k === 'liga') { f.partido = ''; f.equipo = ''; f.mercado = ''; }
    if (k === 'partido') f.equipo = '';
    pintarTodo();
  });
  [['liga', sLiga], ['partido', sPart], ['equipo', sEq], ['mercado', sMer], ['orden', sOrd]].forEach(([k, c]) => cambia(k, c));
  $('[data-tu-controles]').replaceChildren(...ctrls);
}

function juegosFiltrados() {
  return juegosOrden().filter((g) => (!f.liga || g.liga === f.liga) && (!f.partido || g.id === f.partido)
    && (!f.equipo || g.local === f.equipo || g.visitante === f.equipo));
}

// ---------- vista de equipos ----------
function filaEquipo(nombre, liga, rol) {
  const ps = (base.eq[`${liga}|${nombre}`] || []).slice(0, n);
  const tr = el('tr');
  const th = el('th', 'eq'); th.scope = 'row'; th.append(el('span', null, nombre), el('small', null, rol)); tr.append(th);
  if (!ps.length) { const td = el('td', 'nota', 'Sin juegos recientes en nuestros datos'); td.colSpan = 6; tr.append(td); return tr; }
  const s = resumen(ps);
  const tdF = el('td'); tdF.append(chips(ps, resDe, `Resultados, del más reciente al más viejo: ${ps.map(resDe).join(' ')}`));
  tr.append(tdF, el('td', 'num fuerte', `${s.g}-${s.p}${s.e ? `-${s.e}` : ''}`), el('td', 'num', `${r1(s.pf)} / ${r1(s.pc)}`));
  const tdA = el('td', 'num'); tdA.append(el('span', null, s.conAts ? `${s.cubre}-${s.noCubre}` : '—'));
  if (s.conAts) tdA.append(chips(ps, atsDe, 'Hándicap: C cubrió, N no cubrió'));
  const tdO = el('td', 'num'); tdO.append(el('span', null, s.conOu ? `${s.mas}-${s.menos}` : '—'));
  if (s.conOu) tdO.append(chips(ps, ouDe, 'Total: + más del total, − menos del total'));
  tr.append(tdA, tdO, el('td', 'num', r1(s.pf + s.pc)));
  return tr;
}

function tarjetaJuego(g) {
  const art = el('article', 'pantalla tu-juego');
  const cab = el('div', 'tu-juego__cab');
  cab.append(el('h3', null, `${g.visitante} @ ${g.local}`), el('p', 'nota', `${g.liga} · ${fechaCorta(g.fecha)}${g.hora ? ` · ${g.hora}` : ''}`));
  const hoy = [];
  if (g.spread != null) hoy.push(`Hándicap hoy: ${g.local} ${sgn(g.spread)}`);
  if (g.total_mercado != null) hoy.push(`Total hoy: ${g.total_mercado}`);
  if (g.total != null) hoy.push(`Modelo: ${r1(g.pts_visita)} a ${r1(g.pts_local)}`);
  if (hoy.length) cab.append(el('p', 'tu-juego__hoy', hoy.join(' · ')));
  const wrap = el('div', 'tablewrap');
  const t = el('table', 'tabla-pos tu-tabla');
  const th = el('thead'); const hr = el('tr');
  [['Equipo', 'eq'], [`Últimos ${n}`, null], ['G-P', 'num'], ['Pts a favor / en contra', 'num'], ['Hándicap cubierto', 'num'], ['Total más-menos', 'num'], ['Total prom.', 'num']]
    .forEach(([x, c]) => { const h = el('th', c, x); h.scope = 'col'; hr.append(h); });
  th.append(hr);
  const tb = el('tbody');
  tb.append(filaEquipo(g.visitante, g.liga, 'visita'), filaEquipo(g.local, g.liga, 'local'));
  t.append(th, tb); wrap.append(t);
  art.append(cab, wrap);
  if (g.liga === 'NHL') { const p = bloquePorteros(g); if (p) art.append(p); }
  // total de hoy contra lo que han sumado los dos equipos
  const pv = (base.eq[`${g.liga}|${g.visitante}`] || []).slice(0, n), pl = (base.eq[`${g.liga}|${g.local}`] || []).slice(0, n);
  if (g.total_mercado != null && pv.length && pl.length) {
    const tot = (ps) => ps.reduce((a, p) => a + p.pf + p.pc, 0) / ps.length;
    const sobre = [...pv, ...pl].filter((p) => p.pf + p.pc > g.total_mercado).length;
    art.append(el('p', 'nota', `Sus últimos ${n} juegos promediaron ${r1(tot(pv))} y ${r1(tot(pl))} puntos totales; ${sobre} de ${pv.length + pl.length} pasaron de ${g.total_mercado}, el total de hoy.`));
  }
  return art;
}

// ---------- porteros (NHL) ----------
const LINEA_ATAJ = 24.5;  // línea de referencia de atajadas (la más común en las casas)
const svp = (sv, sa) => (sa ? sv / sa : null);
const f3 = (x) => (x == null ? '—' : x.toFixed(3).replace(/^0/, ''));
const ayer = (fecha) => { const d = new Date(`${fecha}T12:00:00Z`); d.setUTCDate(d.getUTCDate() - 1); return d.toISOString().slice(0, 10); };

function barrasAtaj(log, k) {
  const vs = log.sv.slice(-k), fs = log.f.slice(-k), rv = log.rival.slice(-k), ti = log.tit.slice(-k);
  const caja = el('div', 'racha racha--mini');
  const max = Math.max(LINEA_ATAJ * 1.6, ...vs, 1);
  const bs = el('div', 'racha__barras');
  bs.style.setProperty('--linea', `${(LINEA_ATAJ / max) * 100}%`);
  vs.forEach((v, i) => {
    const b = el('span', v > LINEA_ATAJ ? 'racha__si' : 'racha__no');
    b.style.height = `${Math.max(6, (v / max) * 100)}%`;
    if (!ti[i]) b.style.opacity = '.45';
    b.title = `${fs[i]} vs ${rv[i]}: ${v} atajadas${ti[i] ? '' : ' (entró de relevo)'}`;
    bs.append(b);
  });
  caja.append(bs);
  caja.setAttribute('role', 'img');
  caja.setAttribute('aria-label', `Atajadas en sus últimos ${vs.length} juegos: ${vs.join(', ')}; línea de referencia ${LINEA_ATAJ}.`);
  return caja;
}

function filaPortero(x, ult, rol) {
  const tr = el('tr');
  const th = el('th', 'eq'); th.scope = 'row';
  const inicios = ult.filter((j) => j.tit === x.pid).length;
  th.append(el('span', null, x.nombre), el('small', null, `${rol} · inició ${inicios} de los últimos ${ult.length}`));
  const t = x.temp, l = x.log, k = Math.min(5, l.f.length);
  const sv5 = svp(l.sv.slice(-k).reduce((a, v) => a + v, 0), l.sa.slice(-k).reduce((a, v) => a + v, 0));
  const svT = svp(t.sv, t.sa);
  const tdT = el('td', 'num', f3(svT));
  if (svT != null && base.svLiga) tdT.classList.add(svT >= base.svLiga ? 'tu-arriba' : 'tu-abajo');
  const td5 = el('td', 'num', f3(sv5));
  if (sv5 != null && base.svLiga) td5.classList.add(sv5 >= base.svLiga ? 'tu-arriba' : 'tu-abajo');
  const nA = Math.min(n, l.sv.length);
  const sobre = l.sv.slice(-nA).filter((v) => v > LINEA_ATAJ).length;
  const prom = l.sv.slice(-nA).reduce((a, v) => a + v, 0) / (nA || 1);
  const tdB = el('td'); tdB.append(barrasAtaj(l, nA));
  tr.append(th, el('td', 'num', `${t.g}-${t.p}-${t.ot}`), tdT, td5,
    el('td', 'num', r1(l.ga.slice(-k).reduce((a, v) => a + v, 0) / (k || 1))), tdB,
    el('td', 'num', nA ? `${r1(prom)} · ${sobre}/${nA}` : '—'));
  return tr;
}

function bloquePorteros(g) {
  const lados = [[g.visitante, 'visita'], [g.local, 'local']].map(([e, r]) => [e, r, base.por[`NHL|${e}`]]).filter((x) => x[2]?.lista?.length);
  if (!lados.length) return null;
  const sec = el('div', 'tu-porteros');
  sec.append(el('h4', null, 'Porteros'));
  const avisos = [];
  const wrap = el('div', 'tablewrap');
  const t = el('table', 'tabla-pos tu-tabla');
  const th = el('thead'); const hr = el('tr');
  [['Portero', 'eq'], ['G-P-OT', 'num'], ['% atajadas temporada', 'num'], ['% atajadas últ. 5', 'num'], ['Goles en contra últ. 5', 'num'], [`Atajadas últ. ${n}`, null], [`Prom. · más de ${LINEA_ATAJ}`, 'num']]
    .forEach(([x, c]) => { const h = el('th', c, x); h.scope = 'col'; hr.append(h); });
  th.append(hr);
  const tb = el('tbody');
  for (const [e, rol, d] of lados) {
    const [tit, sup] = d.lista;
    const sep = el('tr', 'tu-porteros__eq'); const c = el('th', null, `${e} (${rol})`); c.colSpan = 7; c.scope = 'colgroup'; sep.append(c); tb.append(sep);
    tb.append(filaPortero(tit, d.ult, 'Titular probable'));
    if (sup) tb.append(filaPortero(sup, d.ult, 'Suplente'));
    const u = d.ult[0];
    if (u && u.fecha === ayer(g.fecha)) {
      const quien = d.lista.find((x) => x.pid === u.tit);
      avisos.push(u.tit === tit.pid && sup
        ? `${e} jugó ayer con ${tit.nombre}: en back-to-back es común que inicie ${sup.nombre}.`
        : `${e} jugó ayer${quien ? ` con ${quien.nombre}` : ''}: viene de back-to-back.`);
    }
    if (u && tit && u.tit && u.tit !== tit.pid && !(u.fecha === ayer(g.fecha))) {
      const q = d.lista.find((x) => x.pid === u.tit);
      if (q) avisos.push(`${e}: su último juego lo inició ${q.nombre}, no ${tit.nombre}.`);
    }
  }
  t.append(th, tb); wrap.append(t);
  sec.append(wrap);
  for (const a of avisos) sec.append(el('p', 'tu-aviso', a));
  sec.append(el('p', 'nota', `Titular probable = quien más inició en los últimos 10 juegos del equipo; confírmalo el día del juego. Verde: arriba del promedio de la liga (${f3(base.svLiga)}). Barras: atajadas por juego contra la línea de referencia ${LINEA_ATAJ}; las tenues son juegos en que entró de relevo.`));
  return sec;
}

function pintarRachas(juegos) {
  const caja = el('div', 'rachas');
  // cada equipo una vez, con su juego más próximo
  const vistos = new Set();
  const eqs = juegos.flatMap((g) => [[g.visitante, g], [g.local, g]])
    .filter(([e, g]) => (!f.equipo || e === f.equipo) && !vistos.has(`${g.liga}|${e}`) && vistos.add(`${g.liga}|${e}`));
  for (const [titulo, fn, v] of RACHAS) {
    const lista = eqs.map(([e, g]) => ({ e, g, ps: (base.eq[`${g.liga}|${e}`] || []).slice(0, n) }))
      .map((x) => ({ ...x, r: racha(x.ps, fn) })).filter((x) => x.r.v === v && x.r.k >= 3)
      .sort((a, b) => b.r.k - a.r.k || a.e.localeCompare(b.e)).slice(0, 10);
    if (!lista.length) continue;
    const s = el('section', 'pantalla racha-caja');
    s.append(el('h3', null, titulo));
    const ol = el('ol', 'racha-caja__lista');
    for (const x of lista) {
      const li = el('li');
      const k = el('b', 'racha-caja__n', `${x.r.k}${x.r.k === x.ps.length ? '+' : ''}`);
      k.title = `${x.r.k} juegos seguidos${x.r.k === x.ps.length ? ' (o más)' : ''}`;
      const q = el('span', 'racha-caja__eq'); q.append(el('span', null, x.e), el('small', null, `${x.g.liga} · juega ${fechaCorta(x.g.fecha)}`));
      li.append(k, q, chips(x.ps.slice(0, 5), fn, titulo));
      ol.append(li);
    }
    s.append(ol);
    caja.append(s);
  }
  return caja.children.length ? caja : null;
}

function pintarEquipos() {
  const lista = $('[data-tu-lista]');
  const juegos = juegosFiltrados();
  $('[data-tu-conteo]').textContent = `${juegos.length} juegos por jugar`;
  if (!juegos.length) { const v = el('div', 'vacio'); v.append(el('p', null, 'No hay juegos por jugar con esos filtros.')); lista.replaceChildren(v); return; }
  const out = [];
  const rs = pintarRachas(juegos);
  if (rs) out.push(el('h2', 'sub', `Rachas vigentes (de 3 o más, en los últimos ${n})`), rs);
  out.push(el('h2', 'sub', 'Juego por juego'),
    el('p', 'nota', 'G-P: ganados y perdidos. Hándicap: C lo cubrió, N no. Total: + pasó del total del juego, − se quedó debajo. Del más reciente (izquierda) al más viejo. Hándicap y total son las líneas de cierre que tenemos; en LMP, LMB y NCAA no siempre hay.'));
  for (const g of juegos.slice(0, mostrar)) out.push(tarjetaJuego(g));
  if (juegos.length > mostrar) out.push(masBoton(juegos.length - mostrar));
  lista.replaceChildren(...out);
}

function masBoton(resto) {
  const b = el('button', 'btn btn--quiet tu-mas', `Ver ${Math.min(PAGINA, resto)} más`);
  b.type = 'button'; b.addEventListener('click', () => { mostrar += PAGINA; pintarLista(); });
  return b;
}

// ---------- vista de jugadores ----------
function serie(j, stat) {
  const cols = base.stats[j.liga.toLowerCase()]?.[stat] ?? [stat];
  if (!j.log) return [];
  return j.log.f.map((_, i) => cols.reduce((a, c) => (a == null || j.log[c]?.[i] == null ? null : a + j.log[c][i]), 0));
}

function filasJugadores() {
  const out = [];
  const q = f.buscar.trim().toLowerCase();
  const ok = new Set(juegosFiltrados().map((g) => g.id));
  for (const j of base.jugadores) {
    if (!ok.has(j.id) || (f.equipo && j.equipo !== f.equipo) || (q && !j.jugador.toLowerCase().includes(q))) continue;
    for (const p of j.props) {
      if (f.mercado && p.grupo !== f.mercado) continue;
      const todos = serie(j, p.stat);
      const idx = todos.map((v, i) => i).filter((i) => todos[i] != null).slice(-n);
      if (idx.length < Math.ceil(n * 0.7)) continue;  // pocos juegos: no hay tendencia que mostrar
      const vs = idx.map((i) => todos[i]);
      const sobre = vs.filter((v) => v > p.linea).length;
      const prom = vs.reduce((a, v) => a + v, 0) / vs.length;
      let k = 0; const arriba = vs[vs.length - 1] > p.linea;
      for (let i = vs.length - 1; i >= 0 && (vs[i] > p.linea) === arriba; i--) k++;
      // a igual tendencia, primero las menos obvias: las que el modelo no da casi por hechas
      const pLado = sobre * 2 >= vs.length ? p.p_mas : p.p_menos;
      out.push({ j, p, vs, idx, sobre, prom, racha: { arriba, k }, fuerza: Math.abs(sobre / vs.length - 0.5), obvia: pLado ?? 0.5 });
    }
  }
  const cl = { fuerza: (r) => -r.fuerza * 100 + r.obvia, racha: (r) => -r.racha.k * 10 - r.fuerza + r.obvia / 10, hora: () => 0 };
  const hora = (r) => inicio(base.porId.get(r.j.id).fecha, base.porId.get(r.j.id).hora);
  return out.sort((a, b) => cl[f.orden](a) - cl[f.orden](b) || hora(a) - hora(b));
}

function barras(r) {
  const caja = el('div', 'racha');
  const max = Math.max(r.p.linea * 1.6, ...r.vs, 1);
  const bs = el('div', 'racha__barras');
  bs.style.setProperty('--linea', `${Math.min(100, (r.p.linea / max) * 100)}%`);
  r.vs.forEach((v, i) => {
    const b = el('span', v > r.p.linea ? 'racha__si' : 'racha__no');
    b.style.height = `${Math.max(6, (v / max) * 100)}%`;
    b.title = `${r.j.log.f[r.idx[i]]} vs ${r.j.log.rival[r.idx[i]]}: ${v}`;
    bs.append(b);
  });
  caja.append(bs, el('small', null, 'Más viejo → más reciente'));
  caja.setAttribute('role', 'img');
  caja.setAttribute('aria-label', `Últimos ${r.vs.length}: ${r.vs.join(', ')}; línea ${r.p.linea}.`);
  return caja;
}

function filaJugador(r, ayuda) {
  const { j, p } = r;
  const g = base.porId.get(j.id);
  const art = el('article', 'prop tu-jug');
  const cab = el('div', 'prop__quien');
  cab.append(el('strong', null, j.jugador), el('small', null, `${j.equipo}${j.estado ? ` · ${j.estado}` : ''} · ${j.liga}`),
    el('small', null, `${g.visitante} @ ${g.local} · ${fechaCorta(g.fecha)}${g.hora ? ` ${g.hora}` : ''}`));
  const mer = el('div', 'prop__mer');
  mer.append(el('span', 'prop__grupo', p.grupo), el('b', 'prop__linea', String(p.linea)), el('small', null, 'línea de hoy'));
  const dat = el('div', 'tu-jug__datos');
  const mayoria = r.sobre * 2 >= r.vs.length;
  dat.append(el('b', mayoria ? 'tu-arriba' : 'tu-abajo', `${mayoria ? 'Superó' : 'No superó'} la línea en ${mayoria ? r.sobre : r.vs.length - r.sobre} de ${r.vs.length}`),
    el('span', null, `Promedio: ${r1(r.prom)}${p.proy != null ? ` · Proyección del modelo: ${p.proy}` : ''}`),
    el('span', null, `Racha: ${r.racha.k} seguido${r.racha.k === 1 ? '' : 's'} ${r.racha.arriba ? 'por encima' : 'por debajo'}`));
  const lado = mayoria ? { txt: `Más de ${p.linea}`, p: p.p_mas, cuota: p.cuota_mas } : { txt: `Menos de ${p.linea}`, p: p.p_menos, cuota: p.cuota_menos };
  if (lado.p != null) dat.append(el('small', null, `Modelo: ${lado.txt.toLowerCase()} ${pct(lado.p)}`));
  art.append(cab, mer, barras(r), dat);
  if (lado.p != null) {
    const real = (base.textos.get(`${j.id}|Jugador · ${p.grupo}|${j.jugador}`) ?? []).find((m) => Math.abs(m.prob - lado.p) < 1e-6);
    const sel = { dep: 'usa', partido_id: j.id, liga: g.liga, fecha: g.fecha, hora: g.hora, partido: `${g.visitante} @ ${g.local}`, grupo: `Jugador · ${p.grupo}`,
      mercado: real?.mercado ?? `${j.jugador} (${j.equipo}): ${lado.txt.toLowerCase()} · ${p.grupo.toLowerCase()}`, prob: lado.p, cuota: lado.cuota ?? null };
    const b = el('button', 'btn btn--chico');
    const pinta = () => { const d = enMiParlay(sel); b.className = `btn btn--chico ${d ? 'btn--quiet' : 'btn--primary'}`; b.textContent = d ? 'En Mi parlay ✓' : `${lado.txt} a Mi parlay`; };
    b.type = 'button'; pinta();
    b.addEventListener('click', () => { const x = alternarSeleccion(sel); ayuda.textContent = x.aviso; pinta(); });
    const w = el('div', 'tu-jug__btn'); w.append(b); art.append(w);
  }
  return art;
}

function pintarJugadores() {
  const lista = $('[data-tu-lista]');
  const filas = filasJugadores();
  $('[data-tu-conteo]').textContent = `${filas.length} tendencias de jugadores`;
  if (!filas.length) {
    const v = el('div', 'vacio');
    v.append(el('p', null, base.jugadores.length ? 'Ninguna tendencia coincide con los filtros.' : 'Todavía no hay datos de jugadores para los próximos juegos (NBA, NHL y NFL).'));
    lista.replaceChildren(v); return;
  }
  const out = [el('p', 'nota', `Contra la línea de hoy, en sus últimos ${n} juegos. Jugadores de NBA, NHL y NFL.`)];
  out.push(...filas.slice(0, mostrar).map((r) => filaJugador(r, $('[data-tu-ayuda]'))));
  if (filas.length > mostrar) out.push(masBoton(filas.length - mostrar));
  lista.replaceChildren(el('div', 'props', null));
  lista.firstChild.append(...out);
}

function pintarLista() { if (modo === 'equipos') pintarEquipos(); else pintarJugadores(); }
function pintarTodo() {
  document.querySelectorAll('[data-tu-modo]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.tuModo === modo)));
  document.querySelectorAll('[data-tu-n]').forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.tuN) === n)));
  $('[data-tu-ayuda]').textContent = '';
  pintarControles();
  pintarLista();
}

export async function vistaTendUsa() {
  const caja = $('[data-tu-lista]');
  document.querySelectorAll('[data-tu-modo]').forEach((b) => { b.onclick = () => { modo = b.dataset.tuModo; f = { ...f, mercado: '', buscar: '' }; mostrar = PAGINA; pintarTodo(); }; });
  document.querySelectorAll('[data-tu-n]').forEach((b) => { b.onclick = () => { n = Number(b.dataset.tuN); mostrar = PAGINA; pintarTodo(); }; });
  if (!base) caja.replaceChildren(Object.assign(el('div', 'esqueleto'), { innerHTML: '<span></span><span></span><span></span>' }));
  try { await cargarTodo(); } catch (e) { pendiente(caja, e, vistaTendUsa); return; }
  pintarTodo();
}
