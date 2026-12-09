// «Mi parlay» (3-dic-2026): espacio personal donde cada usuario arma su parlay a mano con la información del modelo.
// Elige partido y mercado, ve la probabilidad, el momio justo y el de las casas (si lo hay), escribe cuánto quiere
// apostar y ve el pago y la ganancia posibles. El boleto se guarda en este navegador (por cuenta) y se descarga
// como imagen con el mismo diseño que los parlays del día.
import { el, pct, fechaCorta, americano } from './supa.js';
import { descargarParlayImagen } from './parlays_img.js';
import { CATEGORIAS, categoria } from './categorias.js';

const $ = (s, r = document) => r.querySelector(s);
const LIGAS_USA = { NBA: 'NBA', NFL: 'NFL', NHL: 'NHL', MLB: 'MLB', LMP: 'Liga Mexicana del Pacífico', LMB: 'Liga Mexicana de Beisbol', NCAAM: 'NCAA varonil', NCAAW: 'NCAA femenil' };
const nombreLiga = (l) => LIGAS_USA[l] ?? l;
const MAX_SEL = 15;
const LIMITE_BASICA = 4;
const DIAS = 7;
// nivel de riesgo del parlay completo según la probabilidad de acertar todas las selecciones
const RIESGOS = [[0.40, 'bajo', 'Riesgo bajo'], [0.15, 'medio', 'Riesgo medio'], [0, 'alto', 'Riesgo alto']];
const riesgoDe = (p) => RIESGOS.find(([lo]) => p >= lo);
const dinero = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN', maximumFractionDigits: 2 });
const decimal = (d) => (d ? d.toFixed(2) : '—');
const inicio = (fecha, hora) => new Date(`${fecha}T${hora || '23:59'}:00-06:00`).getTime();

let ctx = null; // { datos, plan, email }
export function iniciarArmador(c) { ctx = c; }

// ---------- boleto guardado en este navegador, uno por cuenta ----------
const llave = () => `mi-parlay:${(ctx?.email || 'demo').toLowerCase()}`;
const leer = () => { try { return JSON.parse(localStorage.getItem(llave())) || { sels: [], apuesta: 100 }; } catch { return { sels: [], apuesta: 100 }; } };
const guardar = () => { try { localStorage.setItem(llave(), JSON.stringify(boleto)); } catch { /* sin almacenamiento: el boleto vive mientras la página esté abierta */ } };
let boleto = null;
const claveSel = (s) => `${s.partido_id}|${s.mercado}`;

// ---------- catálogo: partidos que no han empezado (próximos 7 días) y sus mercados ----------
const catalogos = {};
async function catalogo(dep) {
  if (catalogos[dep]) return catalogos[dep];
  const ahora = Date.now(), hasta = ahora + DIAS * 864e5;
  const ok = (x) => { const t = inicio(x.fecha, x.hora); return t > ahora && t <= hasta; };
  const partidos = [], mercados = new Map();
  const agregar = (id, s) => mercados.set(id, [...(mercados.get(id) ?? []), s]);
  if (dep === 'futbol') {
    const [ps, ms, js] = await Promise.all([ctx.datos('partidos'), ctx.datos('mercados'), ctx.datos('jugadores').catch(() => [])]);
    for (const x of ps.filter(ok)) partidos.push({ dep, id: x.id, liga: x.liga, fecha: x.fecha, hora: x.hora, nombre: `${x.local} vs ${x.visitante}` });
    const porId = new Map(partidos.map((x) => [x.id, x]));
    for (const m of ms) if (porId.has(m.id) && m.prob != null) agregar(m.id, { grupo: m.grupo, mercado: m.mercado, prob: m.prob, cuota: m.cuota, caliente: m.caliente, playdoit: m.playdoit });
    for (const j of js) {
      if (!porId.has(j.id) || j.posicion === 'Portero' || (j.p_titular ?? 0) < 0.5) continue;
      const t = j.p_titular;
      if (j.p_anota != null) agregar(j.id, { grupo: 'Jugadores', mercado: `${j.jugador} anota (si es titular)`, prob: j.p_anota, titular: t });
      if (j.p_tiro_puerta != null) agregar(j.id, { grupo: 'Jugadores', mercado: `${j.jugador}: 1 o más tiros a puerta (si es titular)`, prob: j.p_tiro_puerta, titular: t });
      if (j.p_2_tiros_puerta != null) agregar(j.id, { grupo: 'Jugadores', mercado: `${j.jugador}: 2 o más tiros a puerta (si es titular)`, prob: j.p_2_tiros_puerta, titular: t });
    }
  } else {
    const [ju, mu] = await Promise.all([ctx.datos('usa/juegos'), ctx.datos('usa/mercados')]);
    for (const x of ju.filter(ok)) partidos.push({ dep, id: x.id, liga: x.liga, fecha: x.fecha, hora: x.hora, nombre: `${x.visitante} @ ${x.local}` });
    const porId = new Set(partidos.map((x) => x.id));
    for (const m of mu) if (porId.has(m.id) && m.prob != null) agregar(m.id, { grupo: m.grupo, mercado: m.mercado, prob: m.prob, cuota: m.cuota, caliente: m.caliente, playdoit: m.playdoit });
  }
  partidos.sort((a, b) => `${a.fecha}${a.hora || '99'}`.localeCompare(`${b.fecha}${b.hora || '99'}`) || a.nombre.localeCompare(b.nombre));
  catalogos[dep] = { partidos: partidos.filter((x) => mercados.has(x.id)), mercados };
  return catalogos[dep];
}

/** Al abrir la vista, pone al día la probabilidad y los momios de lo que ya estaba en el boleto. */
async function refrescar() {
  for (const dep of new Set(boleto.sels.map((s) => s.dep))) {
    let c; try { c = await catalogo(dep); } catch { continue; }
    for (const s of boleto.sels.filter((x) => x.dep === dep)) {
      const m = (c.mercados.get(s.partido_id) || []).find((x) => x.mercado === s.mercado);
      if (m) Object.assign(s, { prob: m.prob, cuota: m.cuota, caliente: m.caliente, playdoit: m.playdoit });
    }
  }
  guardar();
}

// ---------- explorador: liga, partido y mercados ----------
// 5-dic-2026: un solo selector de liga con todos los deportes. Fútbol para todos los planes; con VIP, también
// NBA, NFL, NHL, MLB, LMP, LMB y NCAA, para armar un boleto mixto sin cambiar de deporte arriba.
// en fútbol, primero las ligas profesionales, luego copas y divisiones inferiores
const ordenCat = (d, l) => (d === 'futbol' ? CATEGORIAS.findIndex(([k]) => k === categoria(l)) : 0);
const esVip = () => ctx?.plan === 'vip';
const NOMBRE_DEP = { futbol: 'Fútbol', usa: 'NBA, NFL, NHL, MLB, LMP, LMB y NCAA' };
let estado = { dep: null, liga: '', partido: '', buscar: '' };
let depInicial = null;

async function pintarExplorador(dep) {
  const caja = $('[data-arm-explorador]');
  const deps = esVip() ? ['futbol', 'usa'] : ['futbol'];
  const cats = {};
  await Promise.all(deps.map(async (d) => { try { cats[d] = await catalogo(d); } catch { /* sin datos de ese deporte */ } }));
  if (!Object.keys(cats).length) {
    caja.replaceChildren(el('p', 'ayuda error', 'No se pudieron leer los pronósticos. Vuelve a intentarlo en un momento.'));
    return;
  }
  // ligas de cada deporte, con su valor «deporte|liga»
  const grupos = deps.filter((d) => cats[d]?.partidos.length).map((d) => [d, [...new Set(cats[d].partidos.map((x) => x.liga))].sort((a, b) => ordenCat(d, a) - ordenCat(d, b) || nombreLiga(a).localeCompare(nombreLiga(b)))]);
  if (!grupos.length) { caja.replaceChildren(el('p', 'nota', 'No hay partidos por empezar en los próximos días.')); return; }
  const valores = grupos.flatMap(([d, ls]) => ls.map((l) => `${d}|${l}`));
  // al entrar desde el selector de deporte de arriba, abre en la primera liga de ese deporte
  if (depInicial !== dep) { depInicial = dep; const g = grupos.find(([d]) => d === dep); if (g) estado = { dep, liga: g[1][0], partido: '', buscar: '' }; }
  if (!valores.includes(`${estado.dep}|${estado.liga}`)) { const [d, ls] = grupos[0]; estado = { dep: d, liga: ls[0], partido: '', buscar: '' }; }
  const c = cats[estado.dep];
  const deLiga = c.partidos.filter((x) => x.liga === estado.liga);
  if (!deLiga.some((x) => x.id === estado.partido)) estado.partido = deLiga[0]?.id ?? '';

  const ctl = el('div', 'controles armar__filtros');
  const campo = (id, texto, ctrl) => { const d = el('div', 'campo'); const l = el('label', null, texto); l.htmlFor = id; ctrl.id = id; d.append(l, ctrl); return d; };
  const sl = el('select', 'selector');
  for (const [d, ls] of grupos) {
    // fútbol: un grupo por categoría (ligas profesionales, copas, divisiones inferiores), 9-dic-2026
    const partes = d === 'futbol'
      ? CATEGORIAS.map(([k, t]) => [`Fútbol: ${t.toLowerCase()}`, ls.filter((l) => categoria(l) === k)]).filter(([, xs]) => xs.length)
      : [[NOMBRE_DEP[d], ls]];
    for (const [titulo, xs] of partes) {
      const og = document.createElement('optgroup'); og.label = titulo;
      xs.forEach((l) => og.append(new Option(nombreLiga(l), `${d}|${l}`)));
      sl.append(og);
    }
  }
  sl.value = `${estado.dep}|${estado.liga}`;
  const sp = el('select', 'selector');
  deLiga.forEach((x) => sp.append(new Option(`${fechaCorta(x.fecha)}${x.hora ? ` ${x.hora}` : ''} · ${x.nombre}`, x.id))); sp.value = estado.partido;
  const ib = el('input'); ib.type = 'search'; ib.value = estado.buscar; ib.autocomplete = 'off';
  ib.placeholder = estado.dep === 'usa' ? 'Ej. gana, total, hándicap' : 'Ej. goles, córners, Mbappé';
  ctl.append(campo('arm-liga', 'Liga', sl), campo('arm-partido', 'Partido', sp), campo('arm-buscar', 'Buscar mercado', ib));
  const lista = el('div', 'armar__mercados');
  sl.addEventListener('change', () => { const [d, ...l] = sl.value.split('|'); estado = { dep: d, liga: l.join('|'), partido: '', buscar: '' }; pintarExplorador(dep); });
  sp.addEventListener('change', () => { estado.partido = sp.value; pintarMercados(c, lista); });
  ib.addEventListener('input', () => { estado.buscar = ib.value; pintarMercados(c, lista); });
  const out = [ctl];
  if (!esVip()) {
    const p = el('p', 'nota armar__vip');
    const a = el('a', null, 'plan VIP'); a.href = 'cuenta.html?plan=vip';
    p.append('NBA, NFL, NHL, MLB, LMP, LMB y NCAA se pueden agregar a tu boleto con el ', a, '.');
    out.push(p);
  }
  caja.replaceChildren(...out, lista);
  pintarMercados(c, lista);
}

function pintarMercados(c, lista) {
  const x = c.partidos.find((p) => p.id === estado.partido);
  if (!x) { lista.replaceChildren(); return; }
  const q = estado.buscar.trim().toLowerCase();
  const ms = (c.mercados.get(x.id) || []).filter((m) => !q || `${m.grupo} ${m.mercado}`.toLowerCase().includes(q));
  const enBoleto = new Set(boleto.sels.map(claveSel));
  const out = [el('h2', 'armar__partido', x.nombre), el('p', 'nota', `${nombreLiga(x.liga)} · ${fechaCorta(x.fecha)}${x.hora ? ` · ${x.hora} (centro de México)` : ''}`)];
  if (!ms.length) out.push(el('p', 'nota', q ? 'Ningún mercado coincide con tu búsqueda.' : 'Este partido no tiene mercados publicados.'));
  const casas = ms.some((m) => m.cuota || m.caliente || m.playdoit);
  for (const grupo of [...new Set(ms.map((m) => m.grupo))]) {
    const g = el('section', 'grupo armar__grupo');
    g.append(el('h3', null, grupo));
    const t = el('table', 'lista momios armar__tabla');
    const th = el('thead'); const hr = el('tr');
    ['Selección', 'Modelo', 'Justo', ...(casas ? ['Casas'] : []), ''].forEach((h, i) => { const c2 = el('th', i ? 'num' : null, h); c2.scope = 'col'; hr.append(c2); });
    th.append(hr); t.append(th);
    const tb = el('tbody');
    for (const m of ms.filter((y) => y.grupo === grupo)) {
      const tr = el('tr');
      const td = el('td', 'rec'); td.append(el('span', null, m.mercado));
      if (m.titular != null) td.append(el('small', null, `Titular ${pct(m.titular)}`));
      tr.append(td, el('td', 'num fuerte', pct(m.prob)), el('td', 'num momio', americano(1 / m.prob)));
      if (casas) tr.append(el('td', 'num momio', casaTexto(m)));
      const sel = { dep: x.dep, partido_id: x.id, liga: x.liga, fecha: x.fecha, hora: x.hora, partido: x.nombre, ...m };
      const dentro = enBoleto.has(claveSel(sel));
      const b = el('button', `btn btn--chico ${dentro ? 'btn--quiet' : 'btn--primary'}`, dentro ? 'Quitar' : 'Agregar');
      b.type = 'button';
      b.setAttribute('aria-label', `${dentro ? 'Quitar' : 'Agregar'} ${m.mercado}`);
      b.addEventListener('click', () => (dentro ? quitar(claveSel(sel)) : agregar(sel)));
      const tdb = el('td', 'num'); tdb.append(b); tr.append(tdb);
      tb.append(tr);
    }
    t.append(tb); g.append(t); out.push(g);
  }
  lista.replaceChildren(...out);
}

/** Momio de las casas en americano: Caliente o Playdoit si están; si no, el de mercado. */
function casaTexto(m) {
  const v = [m.caliente && `Caliente ${americano(m.caliente)}`, m.playdoit && `Playdoit ${americano(m.playdoit)}`].filter(Boolean);
  if (v.length) return v.join(' · ');
  return m.cuota ? americano(m.cuota) : '—';
}

function agregar(s) {
  const ayuda = $('[data-arm-ayuda]');
  if (boleto.sels.length >= MAX_SEL) { ayuda.textContent = `Tu parlay ya tiene ${MAX_SEL} selecciones, el máximo.`; return; }
  if (ctx.plan === 'basica') {
    const ligas = new Set(boleto.sels.map((x) => x.liga));
    if (!ligas.has(s.liga) && ligas.size >= LIMITE_BASICA) { ayuda.textContent = `Con el plan Básica tu parlay puede combinar hasta ${LIMITE_BASICA} ligas.`; return; }
  }
  ayuda.textContent = '';
  boleto.sels.push(s);
  guardar(); repintar();
}
function quitar(k) { boleto.sels = boleto.sels.filter((s) => claveSel(s) !== k); $('[data-arm-ayuda]').textContent = ''; guardar(); repintar(); }

// ---------- cálculos ----------
/** Pago con momios de una casa: solo si todas las selecciones lo tienen. */
function pagoCasa(sels, k) { return sels.every((s) => s[k] > 1) ? sels.reduce((a, s) => a * s[k], 1) : null; }
function resumen() {
  const sels = boleto.sels;
  const prob = sels.reduce((a, s) => a * s.prob, 1);
  const apuesta = Math.max(0, Number(boleto.apuesta) || 0);
  const filas = [['Momio justo (modelo)', 1 / prob]];
  for (const [k, n] of [['caliente', 'Caliente'], ['playdoit', 'Playdoit'], ['cuota', 'Casas (momio de mercado)']]) {
    const d = pagoCasa(sels, k);
    if (d) filas.push([n, d]);
  }
  const conCasa = sels.filter((s) => s.cuota || s.caliente || s.playdoit).length;
  return { sels, prob, apuesta, riesgo: riesgoDe(prob), filas, conCasa, mismoPartido: new Set(sels.map((s) => s.partido_id)).size < sels.length };
}

// ---------- boleto ----------
function pintarBoleto() {
  const caja = $('[data-arm-boleto]');
  const out = [el('h2', null, 'Mi boleto')];
  if (!boleto.sels.length) {
    out.push(el('p', 'nota', 'Todavía no tienes selecciones. Elige un partido y toca «Agregar» en los mercados que te gusten.'));
    caja.replaceChildren(...out); return;
  }
  const r = resumen();
  const ahora = Date.now();
  const ol = el('ol', 'armar__sels');
  for (const s of r.sels) {
    const li = el('li');
    const txt = el('div');
    txt.append(el('b', null, s.mercado), el('small', null, `${s.partido} · ${nombreLiga(s.liga)} · ${fechaCorta(s.fecha)}${s.hora ? ` ${s.hora}` : ''}`),
      el('small', 'armar__momios', [`Modelo ${pct(s.prob)}`, `Justo ${americano(1 / s.prob)}`, (s.cuota || s.caliente || s.playdoit) && `Casas ${casaTexto(s)}`].filter(Boolean).join(' · ')));
    if (inicio(s.fecha, s.hora) <= ahora) txt.append(el('small', 'armar__aviso', 'Este partido ya empezó: quítalo para calcular bien.'));
    const b = el('button', 'armar__quitar', '×'); b.type = 'button'; b.setAttribute('aria-label', `Quitar ${s.mercado}`);
    b.addEventListener('click', () => quitar(claveSel(s)));
    li.append(txt, b); ol.append(li);
  }
  out.push(ol);

  const [, nivel, nombre] = r.riesgo;
  const dl = el('dl', 'armar__totales');
  const par = (dt, dd, cls) => { const d = el('div'); d.append(el('dt', null, dt), el('dd', cls, dd)); dl.append(d); };
  par(`Probabilidad de acertar las ${r.sels.length}`, pct(r.prob));
  par('Momio justo del parlay', `${americano(1 / r.prob)} (${decimal(1 / r.prob)})`);
  par('Nivel de riesgo', nombre, `armar__riesgo armar__riesgo--${nivel}`);
  out.push(dl);

  const c = el('div', 'campo armar__apuesta');
  const l = el('label', null, '¿Cuánto quieres calcular? (pesos)'); l.htmlFor = 'arm-apuesta';
  const i = el('input'); i.id = 'arm-apuesta'; i.type = 'number'; i.min = '0'; i.step = '10'; i.inputMode = 'decimal'; i.value = String(boleto.apuesta ?? 100);
  i.addEventListener('input', () => { boleto.apuesta = i.value; guardar(); pintarGanancias(tabla); });
  c.append(l, i); out.push(c);
  const tabla = el('div', 'tablewrap armar__ganancias'); out.push(tabla);
  pintarGanancias(tabla);

  const notas = [];
  if (r.conCasa < r.sels.length) notas.push(r.conCasa ? `Solo ${r.conCasa} de ${r.sels.length} selecciones tienen momio de casas; el pago de las casas se calcula cuando todas lo tienen.` : 'Estas selecciones no tienen momio de casas publicado; el cálculo usa el momio justo del modelo.');
  if (r.mismoPartido) notas.push('Tienes varias selecciones del mismo partido: se relacionan entre sí, así que la probabilidad conjunta es aproximada.');
  notas.push('Riesgo bajo: 40% o más de acertar todas; medio: de 15% a 40%; alto: menos de 15%.');
  notas.push('Son probabilidades del modelo, no consejo de apuesta. Las de jugador cuentan solo si es titular. +18.');
  notas.forEach((n) => out.push(el('p', 'nota', n)));

  const ctl = el('div', 'controles');
  const bd = el('button', 'btn btn--primary', 'Descargar imagen'); bd.type = 'button';
  bd.addEventListener('click', () => descargar(bd));
  const bv = el('button', 'btn btn--quiet', 'Vaciar boleto'); bv.type = 'button';
  bv.addEventListener('click', () => { if (confirm('¿Quitar todas las selecciones de tu boleto?')) { boleto.sels = []; guardar(); repintar(); } });
  ctl.append(bd, bv); out.push(ctl);
  caja.replaceChildren(...out);
}

function pintarGanancias(caja) {
  const r = resumen();
  const t = el('table', 'lista');
  const th = el('thead'); const hr = el('tr');
  ['Con momio', 'Momio', 'Pago total', 'Ganancia'].forEach((h, k) => { const c = el('th', k ? 'num' : null, h); c.scope = 'col'; hr.append(c); });
  th.append(hr);
  const tb = el('tbody');
  for (const [n, d] of r.filas) {
    const tr = el('tr'); const h = el('th', null, n); h.scope = 'row';
    tr.append(h, el('td', 'num momio', `${americano(d)} (${decimal(d)})`), el('td', 'num', dinero.format(r.apuesta * d)), el('td', 'num fuerte', dinero.format(r.apuesta * (d - 1))));
    tb.append(tr);
  }
  t.append(th, tb);
  caja.replaceChildren(t);
}

// ---------- imagen ----------
async function descargar(boton) {
  const r = resumen();
  const [, nivel, nombre] = r.riesgo;
  await descargarParlayImagen({
    titulo: 'Mi parlay', nombre, riesgo: nivel,
    archivo: `pixelpicks-mi-parlay-${new Date().toISOString().slice(0, 19).replace(/[-:T]/g, '')}.png`,
    selecciones: r.sels.map((s) => ({
      partido: s.partido, liga: s.liga, fecha: s.fecha, hora: `${fechaCorta(s.fecha)}${s.hora ? ` ${s.hora}` : ''}`, seleccion: s.mercado, prob: s.prob, cajas: [],
      momios: [`Justo ${americano(1 / s.prob)}`, (s.cuota || s.caliente || s.playdoit) && `Casas ${casaTexto(s)}`].filter(Boolean).join(' · '),
    })),
    calculo: {
      justo: `${americano(1 / r.prob)} (${decimal(1 / r.prob)})`,
      apuesta: dinero.format(r.apuesta),
      filas: r.filas.map(([n, d]) => [n, `${americano(d)} · paga ${dinero.format(r.apuesta * d)}`, dinero.format(r.apuesta * (d - 1))]),
    },
  }, nombreLiga, boton);
}

// ---------- vista ----------
function repintar() {
  pintarBoleto();
  const c = catalogos[estado.dep];
  const lista = $('.armar__mercados');  // catálogo del deporte de la liga elegida
  if (c && lista) pintarMercados(c, lista);
}

export async function vistaArmar(dep) {
  if (!boleto) { boleto = leer(); await refrescar(); }
  pintarBoleto();
  pintarExplorador(dep);
}

// ---------- desde otras pestañas (Props): agregar o quitar una selección sin abrir Mi parlay ----------
// 6-dic-2026: el botón «Agregar a Mi parlay» de Props usa estas dos; el boleto es el mismo de esta pestaña.
export function enMiParlay(sel) {
  if (!boleto) boleto = leer();
  return boleto.sels.some((s) => claveSel(s) === claveSel(sel));
}
/** Devuelve { dentro, aviso }: dentro = si quedó en el boleto; aviso = por qué no se pudo agregar. */
export function alternarSeleccion(sel) {
  if (!boleto) boleto = leer();
  const k = claveSel(sel);
  if (boleto.sels.some((s) => claveSel(s) === k)) {
    boleto.sels = boleto.sels.filter((s) => claveSel(s) !== k); guardar();
    return { dentro: false, aviso: '' };
  }
  if (boleto.sels.length >= MAX_SEL) return { dentro: false, aviso: `Tu parlay ya tiene ${MAX_SEL} selecciones, el máximo.` };
  if (boleto.sels.some((s) => s.partido_id === sel.partido_id && s.grupo === sel.grupo && s.mercado.split(':')[0] === sel.mercado.split(':')[0]))
    return { dentro: false, aviso: 'Ya tienes el otro lado de este mismo prop en tu parlay.' };
  boleto.sels.push(sel); guardar();
  return { dentro: true, aviso: '' };
}
