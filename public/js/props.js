// Props de NBA, NFL, NHL, MLB, LMP y NCAA (6-dic-2026, plan VIP).
// Dos vistas: Jugadores (usa/props.json: línea, probabilidad del modelo, momio justo, típico, proyección y los
// últimos 10 juegos contra la línea) y Equipos (usa/mercados: puntos/goles/carreras por equipo, hándicap y totales).
// Filtros por liga, partido, equipo y mercado; orden por ventaja del modelo; botón para mandar a Mi parlay.
import { el, pct, americano, fechaCorta } from './supa.js';
import { alternarSeleccion, enMiParlay } from './armador.js';

const $ = (s) => document.querySelector(s);
// archivo nuevo que aún no se sube: Supabase responde igual que sin permiso, pero el plan ya se revisó al entrar
function pendiente(caja, e, reintentar, texto) {
  if (!e.sinAcceso) { ctx.errorEn(caja, e, reintentar); return; }
  const v = el('div', 'vacio'); v.append(el('p', null, texto));
  const b = el('button', 'btn btn--quiet', 'Reintentar'); b.type = 'button'; b.addEventListener('click', reintentar);
  v.append(b); caja.replaceChildren(v);
}
const PAGINA = 40;
const GRUPOS_EQUIPO = ['Puntos por equipo', 'Goles por equipo (con prórroga)', 'Hándicap', 'Total de puntos', 'Total de goles', 'Total de carreras'];
const inicio = (fecha, hora) => new Date(`${fecha}T${hora || '23:59'}:00-06:00`).getTime();
const signo = (x) => `${x > 0 ? '+' : ''}${Math.round(x * 100)}`;

let ctx = null;
export function iniciarProps(c) { ctx = c; }

let vista = 'jugadores';
let f = { liga: '', partido: '', equipo: '', mercado: '', buscar: '', orden: 'ventaja' };
let mostrar = PAGINA;
let base = null; // { props, juegos, mercados } ya cargados

async function cargarTodo() {
  if (base) return base;
  const [props, juegos, mercados] = await Promise.all([
    ctx.datos('usa/props').catch(() => ({ stats: {}, jugadores: [] })), ctx.datos('usa/juegos'), ctx.datos('usa/mercados')]);
  const ahora = Date.now();
  const porId = new Map(juegos.filter((g) => inicio(g.fecha, g.hora) > ahora).map((g) => [g.id, g]));
  // texto exacto de cada mercado de jugador (el mismo que usa Mi parlay) para que el boleto se actualice solo
  const textos = new Map();
  for (const m of mercados) {
    if (!m.grupo.startsWith('Jugador · ') || !porId.has(m.id)) continue;
    const k = `${m.id}|${m.grupo}|${m.mercado.split(' (')[0]}`;
    textos.set(k, [...(textos.get(k) ?? []), m]);
  }
  base = { stats: props.stats || {}, jugadores: (props.jugadores || []).filter((j) => porId.has(j.id)), porId, mercados, textos };
  return base;
}

/** Valores de los últimos juegos para una estadística (suma las columnas de los combinados). */
function serie(j, stat) {
  const cols = base.stats[j.liga.toLowerCase()]?.[stat] ?? [stat];
  if (!j.log) return [];
  return j.log.f.map((_, i) => cols.reduce((a, c) => (a == null || j.log[c]?.[i] == null ? null : a + j.log[c][i]), 0));
}

/** Una fila por prop de jugador, con sus dos lados. */
function filasJugadores() {
  const out = [];
  for (const j of base.jugadores) {
    for (const p of j.props) {
      const lados = [
        { lado: 'mas', txt: `Más de ${p.linea}`, p: p.p_mas, tipico: p.base, cuota: p.cuota_mas },
        { lado: 'menos', txt: `Menos de ${p.linea}`, p: p.p_menos, tipico: p.base == null ? null : 1 - p.base, cuota: p.cuota_menos },
      ].filter((l) => l.p != null);
      // sin momio de casa, la ventaja es la diferencia con lo típico, encogida cuando hay pocos juegos en la bitácora
      // (un típico de 0% o 100% con 5 juegos dice poco) y con lo típico acotado a 10%-90%
      const n = serie(j, p.stat).filter((v) => v != null).length;
      const peso = n / (n + 5);
      for (const l of lados) l.ventaja = l.cuota ? l.p * l.cuota - 1 : l.tipico != null ? (l.p - Math.min(0.9, Math.max(0.1, l.tipico))) * peso : 0;
      const mejor = lados.reduce((a, b) => (b.ventaja > a.ventaja ? b : a), lados[0]);
      out.push({ j, p, lados, mejor });
    }
  }
  return out;
}

function filasEquipos() {
  const out = [];
  for (const m of base.mercados) {
    if (!GRUPOS_EQUIPO.includes(m.grupo) || m.prob == null) continue;
    const g = base.porId.get(m.id);
    if (!g) continue;
    const ventaja = m.cuota ? m.prob * m.cuota - 1 : m.base != null ? m.prob - m.base : 0;
    out.push({ m, g, ventaja });
  }
  return out;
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

function pintarControles() {
  const caja = $('[data-props-controles]');
  const juegos = [...base.porId.values()];
  const deLiga = (g) => !f.liga || g.liga === f.liga;
  const sLiga = el('select', 'selector'), sPart = el('select', 'selector'), sEq = el('select', 'selector'), sMer = el('select', 'selector'), sOrd = el('select', 'selector');
  const fuente = vista === 'jugadores' ? base.jugadores.map((j) => base.porId.get(j.id)) : juegos;
  f.liga = opciones(sLiga, [...new Set(fuente.map((g) => g.liga))].sort().map((l) => [l, l]), 'Todas las ligas', f.liga);
  const partidos = [...new Map(fuente.filter(deLiga).map((g) => [g.id, g])).values()]
    .sort((a, b) => `${a.fecha}${a.hora || '99'}`.localeCompare(`${b.fecha}${b.hora || '99'}`));
  f.partido = opciones(sPart, partidos.map((g) => [g.id, `${g.visitante} @ ${g.local} · ${fechaCorta(g.fecha)}${g.hora ? ` ${g.hora}` : ''}`]), 'Todos los partidos', f.partido);
  const enPartido = (g) => deLiga(g) && (!f.partido || g.id === f.partido);
  const equipos = [...new Set(partidos.filter(enPartido).flatMap((g) => [g.local, g.visitante]))].sort();
  f.equipo = opciones(sEq, equipos.map((e) => [e, e]), 'Todos los equipos', f.equipo);
  const mercados = vista === 'jugadores'
    ? [...new Set(base.jugadores.filter((j) => enPartido(base.porId.get(j.id))).flatMap((j) => j.props.map((p) => p.grupo)))].sort()
    : GRUPOS_EQUIPO.filter((g) => base.mercados.some((m) => m.grupo === g && base.porId.has(m.id) && enPartido(base.porId.get(m.id))));
  f.mercado = opciones(sMer, mercados.map((m) => [m, m]), 'Todos los mercados', f.mercado);
  sOrd.replaceChildren(...[['ventaja', 'Ventaja del modelo'], ['prob', 'Probabilidad más alta'], ['hora', 'Hora del partido']].map(([v, t]) => new Option(t, v)));
  sOrd.value = f.orden;
  const buscar = el('input'); buscar.type = 'search'; buscar.placeholder = vista === 'jugadores' ? 'Nombre del jugador' : 'Equipo o mercado'; buscar.value = f.buscar;
  const cambia = (k, ctrl) => ctrl.addEventListener(ctrl === buscar ? 'input' : 'change', () => {
    f[k] = ctrl.value; mostrar = PAGINA;
    if (k === 'liga') { f.partido = ''; f.equipo = ''; f.mercado = ''; }
    if (k === 'partido') f.equipo = '';
    if (ctrl === buscar) pintarLista(); else pintarProps();
  });
  [['liga', sLiga], ['partido', sPart], ['equipo', sEq], ['mercado', sMer], ['orden', sOrd], ['buscar', buscar]].forEach(([k, c]) => cambia(k, c));
  caja.replaceChildren(campo('pr-liga', 'Liga', sLiga), campo('pr-partido', 'Partido', sPart), campo('pr-equipo', 'Equipo', sEq),
    campo('pr-mercado', 'Mercado', sMer), campo('pr-buscar', 'Buscar', buscar), campo('pr-orden', 'Ordenar por', sOrd));
}

// ---------- lista ----------
function botonParlay(sel, ayuda) {
  const b = el('button', 'btn btn--chico');
  const pinta = () => {
    const d = enMiParlay(sel);
    b.className = `btn btn--chico ${d ? 'btn--quiet' : 'btn--primary'}`;
    b.textContent = d ? 'En Mi parlay ✓' : 'Agregar a Mi parlay';
    b.setAttribute('aria-label', `${d ? 'Quitar de' : 'Agregar a'} Mi parlay: ${sel.mercado}`);
  };
  b.type = 'button'; pinta();
  b.addEventListener('click', () => { const r = alternarSeleccion(sel); ayuda.textContent = r.aviso; pinta(); });
  return b;
}

/** Barras de los últimos juegos contra la línea. */
function racha(valores, linea, fechas, rivales) {
  const caja = el('div', 'racha');
  const vs = valores.filter((v) => v != null);
  if (!vs.length) { caja.append(el('span', 'nota', 'Sin juegos recientes')); return caja; }
  const max = Math.max(linea * 1.6, ...vs, 1);
  const barras = el('div', 'racha__barras');
  barras.style.setProperty('--linea', `${Math.min(100, (linea / max) * 100)}%`);
  valores.forEach((v, i) => {
    const b = el('span', v == null ? 'racha__x' : v > linea ? 'racha__si' : 'racha__no');
    b.style.height = `${v == null ? 6 : Math.max(6, (v / max) * 100)}%`;
    b.title = `${fechas[i] ?? ''} vs ${rivales[i] ?? ''}: ${v ?? 'sin dato'}`;
    barras.append(b);
  });
  const sobre = vs.filter((v) => v > linea).length;
  caja.append(barras, el('small', null, `${sobre}/${vs.length} sobre ${linea}`));
  caja.setAttribute('role', 'img');
  caja.setAttribute('aria-label', `Últimos ${vs.length} juegos: ${vs.join(', ')}. ${sobre} por encima de ${linea}.`);
  return caja;
}

function filaJugador({ j, p, lados, mejor }, ayuda) {
  const g = base.porId.get(j.id);
  const art = el('article', 'prop');
  const cab = el('div', 'prop__quien');
  cab.append(el('strong', null, j.jugador), el('small', null, `${j.equipo}${j.estado ? ` · ${j.estado}` : ''} · ${j.liga}`),
    el('small', null, `${g.visitante} @ ${g.local} · ${fechaCorta(g.fecha)}${g.hora ? ` ${g.hora}` : ''}`));
  const mer = el('div', 'prop__mer');
  mer.append(el('span', 'prop__grupo', p.grupo), el('b', 'prop__linea', String(p.linea)));
  if (p.proy != null) mer.append(el('small', null, `Proyección ${p.proy}`));
  art.append(cab, mer, racha(serie(j, p.stat), p.linea, j.log?.f ?? [], j.log?.rival ?? []));
  const ls = el('div', 'prop__lados');
  for (const l of lados) {
    const d = el('div', `prop__lado${l === mejor && l.ventaja > 0.02 ? ' prop__lado--mejor' : ''}`);
    d.append(el('span', null, l.txt), el('b', null, pct(l.p)));
    const det = [`Justo ${americano(1 / l.p)}`];
    if (l.tipico != null) det.push(`Típico ${pct(l.tipico)}`);
    if (l.cuota) det.push(`Casa ${americano(l.cuota)}`);
    d.append(el('small', null, det.join(' · ')));
    if (l === mejor && l.ventaja > 0.02) d.append(el('small', 'prop__ventaja', l.cuota ? `Valor ${signo(l.ventaja)}% contra la casa` : `Modelo ${signo(l.p - l.tipico)} pts sobre lo típico`));
    const reales = base.textos.get(`${j.id}|Jugador · ${p.grupo}|${j.jugador}`) ?? [];
    const real = reales.find((m) => Math.abs(m.prob - l.p) < 1e-6);
    const sel = { dep: 'usa', partido_id: j.id, liga: g.liga, fecha: g.fecha, hora: g.hora, partido: `${g.visitante} @ ${g.local}`,
      grupo: `Jugador · ${p.grupo}`, mercado: real?.mercado ?? `${j.jugador} (${j.equipo}): ${l.txt.toLowerCase()} · ${p.grupo.toLowerCase()}`,
      prob: l.p, cuota: l.cuota ?? null };
    d.append(botonParlay(sel, ayuda));
    ls.append(d);
  }
  art.append(ls);
  return art;
}

function filaEquipo({ m, g, ventaja }, ayuda) {
  const art = el('article', 'prop prop--eq');
  const cab = el('div', 'prop__quien');
  cab.append(el('strong', null, `${g.visitante} @ ${g.local}`), el('small', null, `${g.liga} · ${fechaCorta(g.fecha)}${g.hora ? ` ${g.hora}` : ''}`));
  const mer = el('div', 'prop__mer');
  mer.append(el('span', 'prop__grupo', m.grupo), el('span', null, m.mercado));
  const d = el('div', `prop__lado${ventaja > 0.02 ? ' prop__lado--mejor' : ''}`);
  d.append(el('span', null, 'Modelo'), el('b', null, pct(m.prob)));
  const det = [`Justo ${americano(1 / m.prob)}`];
  if (m.base != null) det.push(`Típico ${pct(m.base)}`);
  if (m.cuota) det.push(`Casa ${americano(m.cuota)}`);
  d.append(el('small', null, det.join(' · ')));
  if (ventaja > 0.02) d.append(el('small', 'prop__ventaja', m.cuota ? `Valor ${signo(ventaja)}% contra la casa` : `${signo(ventaja)} pts sobre lo típico`));
  d.append(botonParlay({ dep: 'usa', partido_id: g.id, liga: g.liga, fecha: g.fecha, hora: g.hora, partido: `${g.visitante} @ ${g.local}`,
    grupo: m.grupo, mercado: m.mercado, prob: m.prob, cuota: m.cuota ?? null }, ayuda));
  const ls = el('div', 'prop__lados'); ls.append(d);
  art.append(cab, mer, ls);
  return art;
}

function pintarLista() {
  const caja = $('[data-props-lista]');
  const ayuda = $('[data-props-ayuda]');
  const q = f.buscar.trim().toLowerCase();
  const ok = (g) => (!f.liga || g.liga === f.liga) && (!f.partido || g.id === f.partido);
  let filas;
  if (vista === 'jugadores') {
    filas = filasJugadores().filter(({ j, p }) => ok(base.porId.get(j.id)) && (!f.equipo || j.equipo === f.equipo)
      && (!f.mercado || p.grupo === f.mercado) && (!q || j.jugador.toLowerCase().includes(q)));
    const clave = { ventaja: (r) => -r.mejor.ventaja, prob: (r) => -Math.max(...r.lados.map((l) => l.p)), hora: () => 0 };
    filas.sort((a, b) => clave[f.orden](a) - clave[f.orden](b) || inicio(base.porId.get(a.j.id).fecha, base.porId.get(a.j.id).hora) - inicio(base.porId.get(b.j.id).fecha, base.porId.get(b.j.id).hora));
  } else {
    filas = filasEquipos().filter(({ m, g }) => ok(g) && (!f.equipo || m.mercado.includes(f.equipo) || ((m.grupo.startsWith('Total')) && (g.local === f.equipo || g.visitante === f.equipo)))
      && (!f.mercado || m.grupo === f.mercado) && (!q || `${m.grupo} ${m.mercado} ${g.local} ${g.visitante}`.toLowerCase().includes(q)));
    const clave = { ventaja: (r) => -r.ventaja, prob: (r) => -r.m.prob, hora: () => 0 };
    filas.sort((a, b) => clave[f.orden](a) - clave[f.orden](b) || inicio(a.g.fecha, a.g.hora) - inicio(b.g.fecha, b.g.hora));
  }
  $('[data-props-conteo]').textContent = `${filas.length} ${vista === 'jugadores' ? 'props de jugadores' : 'mercados de equipo'}`;
  if (!filas.length) {
    const v = el('div', 'vacio');
    v.append(el('p', null, base.jugadores.length || vista === 'equipos' ? 'Ningún prop coincide con los filtros.' : 'Todavía no hay props de jugadores para los próximos juegos.'));
    caja.replaceChildren(v); return;
  }
  const out = filas.slice(0, mostrar).map((r) => (vista === 'jugadores' ? filaJugador(r, ayuda) : filaEquipo(r, ayuda)));
  if (filas.length > mostrar) {
    const b = el('button', 'btn btn--quiet', `Ver ${Math.min(PAGINA, filas.length - mostrar)} más`);
    b.type = 'button'; b.addEventListener('click', () => { mostrar += PAGINA; pintarLista(); });
    out.push(b);
  }
  caja.replaceChildren(...out);
}

function pintarProps() {
  document.querySelectorAll('[data-props-vista]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.propsVista === vista)));
  $('[data-props-leyenda]').hidden = vista !== 'jugadores';
  pintarControles();
  pintarLista();
}

export async function vistaProps() {
  const caja = $('[data-props-lista]');
  document.querySelectorAll('[data-props-vista]').forEach((b) => {
    b.onclick = () => { vista = b.dataset.propsVista; f = { ...f, partido: '', equipo: '', mercado: '', buscar: '' }; mostrar = PAGINA; pintarProps(); };
  });
  if (!base) caja.replaceChildren(Object.assign(el('div', 'esqueleto'), { innerHTML: '<span></span><span></span><span></span>' }));
  try { await cargarTodo(); } catch (e) { pendiente(caja, e, vistaProps, 'Los props aparecen con la próxima actualización de datos del sitio. Vuelve a intentarlo en un rato.'); return; }
  pintarProps();
}
