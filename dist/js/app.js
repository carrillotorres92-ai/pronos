import { DEMO, usuario, suscripcion, cargar, salir, el, pct, fechaCorta, momio, justo, lineaMomios } from './supa.js';
import { dibujarParlaysImagen } from './parlays_img.js';
import { proteger } from './proteger.js';
import { categoria, opcionesTipo, ligasDeTipo, enTipo, todasTxt, deEnlaceViejo } from './categorias.js';
import { iniciarMis, vistaMis } from './misparlays.js';
import { iniciarArmador, vistaArmar } from './armador.js';
import { iniciarTendUsa, vistaTendUsa } from './tendencias_usa.js';
import { iniciarTendencias, vistaTendencias, formaEn } from './tendencias.js';

const $ = (s) => document.querySelector(s);

// acceso: sesión y plan activo (en producción, además, el bucket privado rechaza a quien no paga)
const u = await usuario();
if (!u) { location.replace('entrar.html?next=app.html'); await new Promise(() => {}); }
const sub = await suscripcion();
if (!sub?.activo) { location.replace('cuenta.html'); await new Promise(() => {}); }
if (DEMO) $('[data-demo]').hidden = false;
proteger(u?.email);
$('[data-salir]').addEventListener('click', async () => { await salir(); location.href = './'; });

// estado en la URL: vista, liga, día y partido
const estado = () => Object.fromEntries(new URLSearchParams(location.search));
const deporte = () => (estado().dep === 'usa' ? 'usa' : 'futbol');
const VIP = !!sub?.demo || sub?.plan === 'vip';
// 8-dic-2026 (pedido del usuario): qué secciones abre cada plan.
// Básica: partidos, análisis, parlays del día, resultados y generador (con su límite de ligas).
// Avanzada: todo lo de fútbol menos «Mi parlay». VIP: todo, también NBA, NFL, NHL, MLB, LMP y NCAA.
const PLAN = sub?.demo ? 'vip' : (sub?.plan || 'basica');
const NIVEL = { basica: 1, avanzada: 2, vip: 3 };
const PLAN_MIN = { posiciones: 'avanzada', tendencias: 'avanzada', armar: 'vip' };
const NOMBRE_PLAN = { avanzada: 'Avanzada', vip: 'VIP' };
const PRECIO_PLAN = { avanzada: '$149 MXN por 30 días', vip: '$250 MXN por 30 días, con NBA, NFL, NHL, MLB, LMP y NCAA incluidos' };
const QUE_ES = { posiciones: 'Las tablas de posiciones', tendencias: 'Las tendencias y rachas', armar: '«Mi parlay», para armar tu boleto a mano con la información del modelo,' };
const permitida = (v) => !PLAN_MIN[v] || (NIVEL[PLAN] ?? 1) >= NIVEL[PLAN_MIN[v]];
document.querySelectorAll('[data-plan-min]').forEach((s) => { s.hidden = (NIVEL[PLAN] ?? 1) >= NIVEL[s.dataset.planMin]; });
// selectores de filtro: tipo de competencia (solo fútbol, 9-dic-2026), liga o copa de ese tipo, y fecha.
// Las fechas se rellenan cuando cambia el deporte; tipo y liga a cada repintado (la liga depende del tipo).
function filtros(st, sl, sd, ligas, fechas, fmt, alCambiar, tipo = '') {
  const fut = deporte() === 'futbol';
  st.closest('.campo').hidden = !fut;
  if (fut) { opcionesTipo(st, ligas); st.value = tipo; st.onchange = () => alCambiar({ tipo: st.value, liga: '' }); }
  sl.replaceChildren(new Option(fut ? todasTxt(tipo) : 'Todas las ligas', ''),
    ...(fut ? ligasDeTipo(ligas, tipo) : ligas).map((l) => new Option(l, l)));
  if (sd.dataset.dep !== deporte()) {
    sd.dataset.dep = deporte();
    sd.length = 1;
    fechas.forEach((d) => sd.append(new Option(fmt(d), d)));
  }
  sl.onchange = () => alCambiar({ liga: sl.value });
  sd.onchange = () => alCambiar({ dia: sd.value });
}
const navegar = (cambios) => {
  const q = new URLSearchParams(location.search);
  for (const [k, v] of Object.entries(cambios)) v ? q.set(k, v) : q.delete(k);
  history.pushState(null, '', `?${q}`);
  pintar();
};
document.querySelectorAll('[data-vista]').forEach((a) => a.addEventListener('click', (e) => { e.preventDefault(); navegar({ vista: a.dataset.vista, p: '' }); }));
addEventListener('popstate', pintar);

function errorEn(caja, e, reintentar) {
  const d = el('div', 'error');
  const px = el('img', 'pixi pixi--chico'); px.src = 'media/pixi-fallo.png'; px.alt = ''; px.setAttribute('aria-hidden', 'true'); d.append(px);
  d.append(el('p', null, e.vip ? 'NBA, NFL, NHL, MLB, Liga Mexicana del Pacífico y NCAA son del plan VIP.' : e.sinAcceso ? 'Tu plan no está activo, así que los datos no se pueden leer.' : `No se pudieron cargar los datos. ${e.message}`));
  const b = el('button', 'btn btn--quiet', e.vip ? 'Pasarme a VIP' : e.sinAcceso ? 'Ir a mi cuenta' : 'Reintentar');
  b.type = 'button';
  b.addEventListener('click', () => (e.sinAcceso ? (location.href = e.vip ? 'cuenta.html?plan=vip' : 'cuenta.html') : reintentar()));
  d.append(b);
  caja.replaceChildren(d);
}

const cache = {};
// 9-dic-2026: las divisiones inferiores van aparte (datos/inferiores/, solo Avanzada y VIP). Para esos planes se
// unen a los archivos de fútbol; si aún no existen, la vista sigue con lo demás.
const CON_INFERIORES = new Set(['partidos', 'mercados', 'analisis', 'resultados', 'posiciones', 'jugadores', 'rendimiento', 'equipos']);
const VE_INFERIORES = (NIVEL[PLAN] ?? 1) >= NIVEL.avanzada;
async function cargarConInferiores(n) {
  const base = await cargar(n);
  if (!VE_INFERIORES || !CON_INFERIORES.has(n)) return base;
  const inf = await cargar(`inferiores/${n}`).catch(() => null);
  if (!inf) return base;
  if (!Array.isArray(base)) return { ...base, ...inf };
  const todo = base.concat(inf);
  if (n === 'partidos' || n === 'resultados') {  // mismo orden por fecha y hora (partidos ascendente, resultados descendente)
    const fh = (r) => `${r.fecha ?? ''}${r.hora ?? ''}`;
    const desc = n === 'resultados';
    todo.sort((a, b) => (desc ? fh(b).localeCompare(fh(a)) : fh(a).localeCompare(fh(b))));
  }
  return todo;
}
const datos = (n) => (cache[n] ??= cargarConInferiores(n).catch((e) => { delete cache[n]; throw e; }));
iniciarMis({ datos, plan: sub?.demo ? 'vip' : sub?.plan, admin: (u?.email ?? '').toLowerCase() === 'admin@admin.com' });
iniciarArmador({ datos, plan: sub?.demo ? 'vip' : sub?.plan, email: u?.email });
iniciarTendUsa({ datos, errorEn: (...a) => errorEn(...a) });
iniciarTendencias({ datos, errorEn: (...a) => errorEn(...a) });


// ---------- partidos ----------
function elegir(id) {
  navegar({ p: id });
  if (matchMedia('(max-width: 60rem)').matches) requestAnimationFrame(() => $('[data-ficha]').scrollIntoView({ block: 'start' }));
}

function hp(p1, px, p2, etiqueta) {
  const h = el('div', 'hp');
  h.setAttribute('role', 'img');
  h.setAttribute('aria-label', etiqueta);
  for (const [c, v] of [['p1', p1], ['px', px], ['p2', p2]]) { const s = el('span', c); s.style.setProperty('--w', `${(v * 100).toFixed(1)}%`); h.append(s); }
  return h;
}

/** Celda «Mejor pronóstico»: el mercado que mejor se sostiene (modelo + mercado + frecuencia de la liga) y su probabilidad. */
function celdaRec(mercado, prob, caliente, playdoit) {
  const td = el('td', 'rec');
  if (!mercado) { td.append(el('small', null, 'Sin pronóstico claro')); return td; }
  td.append(el('span', null, mercado), el('small', null, `${pct(prob)} · ${lineaMomios(prob, caliente, playdoit)}`));
  return td;
}

// 3-dic-2026: «Alta confianza», una selección de 80–90% por partido (acertó 84.6% en la prueba fuera de muestra)
function lineaAC(x) {
  if (!x?.alta_confianza) return null;
  return el('small', 'ac', `★ Alta confianza: ${x.alta_confianza} · ${pct(x.p_alta_confianza)}`);
}

async function vistaPartidos() {
  const caja = $('[data-lista]');
  let ps;
  try { ps = await datos('partidos'); } catch (e) { errorEn(caja, e, vistaPartidos); return; }
  const { dia = '', p = '' } = estado();
  const [tipo, liga] = deEnlaceViejo(estado().tipo ?? '', estado().liga ?? '');

  const st = $('#f-tipo'), sl = $('#f-liga'), sd = $('#f-dia');
  filtros(st, sl, sd, [...new Set(ps.map((x) => x.liga))].sort(), [...new Set(ps.map((x) => x.fecha))].sort(), fechaCorta,
    (c) => navegar({ ...c, p: '' }), tipo);
  sl.value = liga; sd.value = dia;

  const lista = ps.filter((x) => enTipo(tipo, x.liga) && (!liga || x.liga === liga) && (!dia || x.fecha === dia));
  $('[data-conteo]').textContent = `${lista.length} partidos`;
  if (!lista.length) {
    const v = el('div', 'vacio');
    v.append(el('p', null, 'No hay partidos con esos filtros en los próximos 7 días.'));
    const b = el('button', 'btn btn--quiet', 'Quitar filtros'); b.type = 'button';
    b.addEventListener('click', () => navegar({ tipo: '', liga: '', dia: '' }));
    v.append(b); caja.replaceChildren(v); return;
  }

  const t = el('table', 'lista');
  t.innerHTML = '<thead><tr><th scope="col">Cuándo</th><th scope="col">Partido</th><th scope="col" class="mini">1X2</th><th scope="col" class="num">Favorito</th><th scope="col" class="rec">Mejor pronóstico</th></tr></thead>';
  const tb = el('tbody');
  for (const x of lista) {
    const fav = [[x.local, x.p_local_aj], ['Empate', x.p_empate_aj], [x.visitante, x.p_visita_aj]].sort((a, b) => b[1] - a[1])[0];
    const tr = el('tr');
    tr.setAttribute('aria-selected', String(x.id === p));
    const td1 = el('td', null, `${fechaCorta(x.fecha)} ${x.hora ?? ''}`);
    const th = el('th', 'eq'); th.scope = 'row';
    const btn = el('button', 'fila', `${x.local} vs ${x.visitante}`); btn.type = 'button';
    btn.addEventListener('click', () => elegir(x.id));
    th.append(btn, el('small', null, x.liga + (x.solo_modelo ? ', solo modelo' : '')));
    const tdm = el('td', 'mini'); tdm.append(hp(x.p_local_aj, x.p_empate_aj, x.p_visita_aj, `${x.local} ${pct(x.p_local_aj)}, empate ${pct(x.p_empate_aj)}, ${x.visitante} ${pct(x.p_visita_aj)}`));
    const tdr = celdaRec(x.recomendacion, x.p_recomendacion, x.rec_caliente, x.rec_playdoit);
    const ac = lineaAC(x);
    if (ac) tdr.append(ac);
    tr.append(td1, th, tdm, el('td', 'num', `${fav[0]} ${pct(fav[1])}`), tdr);
    tr.addEventListener('click', (e) => { if (e.target.tagName !== 'BUTTON') elegir(x.id); });
    tb.append(tr);
  }
  t.append(tb); caja.replaceChildren(t);
  ficha(ps.find((x) => x.id === p));
}

async function ficha(x) {
  const f = $('[data-ficha]');
  if (!x) { f.replaceChildren(el('p', 'nota', 'Elige un partido de la lista para ver su ficha: el 1X2, los goles esperados y la probabilidad de cada mercado.')); return; }
  f.replaceChildren(el('p', 'nota', `${x.liga}, ${fechaCorta(x.fecha)} ${x.hora ?? ''}`), el('h2', null, `${x.local} vs ${x.visitante}`),
    hp(x.p_local_aj, x.p_empate_aj, x.p_visita_aj, `${x.local} ${pct(x.p_local_aj)}, empate ${pct(x.p_empate_aj)}, ${x.visitante} ${pct(x.p_visita_aj)}`));
  const lab = el('div', 'hp__lab');
  lab.append(el('span', null, `${x.local} ${pct(x.p_local_aj)}`), el('span', null, `Empate ${pct(x.p_empate_aj)}`), el('span', null, `${x.visitante} ${pct(x.p_visita_aj)}`));
  const figs = el('dl', 'figs');
  for (const [k, v] of [['Goles esperados', `${x.goles_local?.toFixed(1)} a ${x.goles_visita?.toFixed(1)}`], ['Más de 2.5', pct(x.over_2_5)], ['Ambos marcan', pct(x.ambos_marcan)]]) {
    const d = el('div'); d.append(el('dt', null, k), el('dd', null, v)); figs.append(d);
  }
  f.append(lab, figs);
  if (x.break_even_local != null && x.break_even_empate != null && x.break_even_visita != null) {
    const mkt = el('section', 'mercado-1x2');
    mkt.append(el('h3', null, 'Mercado 1X2'));
    const mt = el('table', 'momios');
    mt.innerHTML = '<thead><tr><th scope="col">Resultado</th><th scope="col" class="num">Cuota</th><th scope="col" class="num">Break-even</th><th scope="col" class="num">Sin margen</th><th scope="col" class="num">Final</th></tr></thead>';
    const mtb = el('tbody');
    const fila = (nombre, cuota, be, sm, fin) => {
      const tr = el('tr');
      tr.append(el('th', null, nombre),
        el('td', 'num momio', cuota != null ? momio(cuota) : '—'),
        el('td', 'num', be != null ? pct(be) : '—'),
        el('td', 'num', sm != null ? pct(sm) : '—'),
        el('td', 'num', fin != null ? pct(fin) : '—'));
      return tr;
    };
    mtb.append(
      fila(x.local, x.cuota_local, x.break_even_local, x.p_sin_margen_local, x.p_local_aj),
      fila('Empate', x.cuota_empate, x.break_even_empate, x.p_sin_margen_empate, x.p_empate_aj),
      fila(x.visitante, x.cuota_visita, x.break_even_visita, x.p_sin_margen_visita, x.p_visita_aj)
    );
    mt.append(mtb); mkt.append(mt);
    mkt.append(el('p', 'nota', 'Cuota: momio decimal del mercado. Break-even: 1 ÷ cuota (probabilidad mínima para no perder). Sin margen: probabilidad del mercado tras quitar el margen (Shin). Final: probabilidad publicada (modelo y mercado).'));
    f.append(mkt);
  }
  if (x.nota) f.append(el('p', 'nota', x.nota));
  enlaceAnalisis(f, x, 'analisis', (r) => r.tipo === 'partido' && r.liga === x.liga && r.local === x.local && r.visitante === x.visitante, (r) => `partido|${r.local}|${r.visitante}`);
  const sc = el('div', 'ficha__scroll'); sc.append(el('div', 'esqueleto'));
  f.append(sc);
  formaEn(f, x.local, x.visitante, sc);
  try {
    if (!await mercadosEn(sc, x.id, 'mercados')) sc.append(el('p', 'nota', 'Este partido todavía no tiene mercados calculados.'));
  } catch (e) { errorEn(sc, e, () => ficha(x)); return; }
  try { jugadoresDe(sc, x, (await datos('jugadores')).filter((j) => j.id === x.id)); } catch { /* sin jugadores: la ficha sigue igual */ }
}

/** Mercados de un partido, agrupados. Los usan la ficha de Partidos y Análisis.
 * 27-nov-2026 (a pedido del usuario): además de la probabilidad, el momio justo (decimal desde el 13-dic-2026) y, en fútbol, los momios
 * de Caliente y Playdoit como referencia, cuando la casa ofrece ese mercado. */
async function mercadosEn(sc, id, fuente) {
  const ms = (await datos(fuente)).filter((m) => m.id === id);
  sc.replaceChildren();
  const casas = ms.some((m) => m.caliente || m.playdoit);
  const grupos = ms.reduce((g, m) => g.set(m.grupo, [...(g.get(m.grupo) ?? []), m]), new Map());
  for (const [g, filas] of grupos) {
    const box = el('div', 'grupo'); box.append(el('h3', null, g));
    const t = el('table', 'momios');
    const cab = el('thead'); const trc = el('tr');
    for (const [txt, cls] of [['Mercado', null], ['%', 'num'], ['Justo', 'num'], ...(casas ? [['Caliente', 'num'], ['Playdoit', 'num']] : [])]) {
      const h = el('th', cls, txt); h.scope = 'col'; trc.append(h);
    }
    cab.append(trc); t.append(cab);
    const tb = el('tbody');
    for (const m of filas) {
      const tr = el('tr'); const th = el('th', null, m.mercado); th.scope = 'row';
      tr.append(th, el('td', 'num', pct(m.prob)), el('td', 'num momio', justo(m.prob)));
      if (casas) tr.append(el('td', 'num momio', m.caliente ? momio(m.caliente) : '—'), el('td', 'num momio', m.playdoit ? momio(m.playdoit) : '—'));
      tb.append(tr);
    }
    t.append(tb); box.append(t); sc.append(box);
  }
  if (ms.length) {
    sc.append(el('p', 'nota momios__nota', casas
      ? 'Momios decimales. «Justo» es el que corresponde a la probabilidad; Caliente y Playdoit son de referencia, tomados en la última actualización, y pueden haber cambiado. «—»: la casa no lo ofrece. Son probabilidades, no consejo de apuesta.'
      : 'Momios decimales. «Justo» es el que corresponde a la probabilidad. Son probabilidades, no consejo de apuesta.'));
  }
  return ms.length;
}

/** En la ficha de Partidos: botón al análisis del mismo partido, si ya está publicado. */
async function enlaceAnalisis(f, x, fuente, es, claveDe) {
  const hueco = el('div'); f.append(hueco);
  try {
    const r = (await datos(fuente)).find(es);
    if (!r) { hueco.remove(); return; }
    const b = el('button', 'btn btn--quiet btn--chico', 'Ver su análisis'); b.type = 'button';
    b.addEventListener('click', () => { navegar({ vista: 'analisis', aliga: r.liga, enc: claveDe(r) }); scrollTo({ top: 0 }); });
    hueco.replaceWith(b);
  } catch { hueco.remove(); }
}

/** En Análisis: el mejor pronóstico y todas las probabilidades por mercado del partido elegido (y sus jugadores). */
async function probabilidadesEn(c, x, usa) {
  const sec = el('section', 'probs');
  sec.append(el('h3', 'probs__tit', 'Probabilidades por mercado'));
  const mejor = usa ? x?.rec_mercado : x?.recomendacion;
  if (mejor) {
    const m = el('p', 'probs__mejor');
    const pr = usa ? x.rec_prob : x.p_recomendacion;
    m.append(el('span', null, 'Mejor pronóstico'), el('b', null, mejor), el('span', 'probs__p', pct(pr)),
      el('small', 'probs__momios', usa ? lineaMomios(pr) : lineaMomios(pr, x.rec_caliente, x.rec_playdoit)));
    sec.append(m);
  }
  if (!usa && x?.alta_confianza) {
    const m = el('p', 'probs__mejor');
    m.append(el('span', null, 'Alta confianza'), el('b', null, x.alta_confianza), el('span', 'probs__p', pct(x.p_alta_confianza)),
      el('small', 'probs__momios', lineaMomios(x.p_alta_confianza)));
    sec.append(m);
  }
  if (!usa && x?.perfil_texto) sec.append(el('p', 'nota', 'Perfil del partido: ' + x.perfil_texto));
  const sc = el('div', 'probs__grid'); sc.append(el('div', 'esqueleto'));
  sec.append(sc, el('p', 'nota', 'Probabilidad de que ocurra cada mercado según el modelo y el mercado.'));
  c.append(sec);
  if (!x) { sc.replaceChildren(el('p', 'nota', 'El partido ya empezó o terminó: las probabilidades por mercado se retiran al inicio.')); return; }
  try {
    if (!await mercadosEn(sc, x.id, usa ? 'usa/mercados' : 'mercados')) sc.append(el('p', 'nota', 'Este partido todavía no tiene mercados calculados.'));
  } catch (e) { errorEn(sc, e, () => probabilidadesEn(c, x, usa)); return; }
  if (!usa) { try { jugadoresDe(sc, x, (await datos('jugadores')).filter((j) => j.id === x.id)); } catch { /* sin jugadores */ } }
}

/** Botón «Ver probabilidades por mercado» en las fichas cuando se muestran todos los encuentros. */
function botonProbs(enc) {
  const b = el('button', 'btn btn--quiet btn--chico', 'Ver probabilidades por mercado'); b.type = 'button';
  b.addEventListener('click', () => { navegar({ enc }); $('[data-panel="analisis"]').scrollIntoView({ block: 'start' }); });
  return b;
}
function botonTodos() {
  const b = el('button', 'linkbtn volver', '← Todos los encuentros'); b.type = 'button';
  b.addEventListener('click', () => navegar({ enc: '' }));
  return b;
}

// pronósticos por jugador: anotar y tiros a puerta (si es titular); porteros, atajadas
function jugadoresDe(sc, x, js) {
  if (!js.length) return;
  for (const equipo of [x.local, x.visitante]) {
    const del = js.filter((j) => j.equipo === equipo);
    if (!del.length) continue;
    const box = el('div', 'grupo');
    box.append(el('h3', null, `Jugadores de ${equipo}`));
    const campo = del.filter((j) => j.p_anota != null && j.posicion !== 'Portero').sort((a, b) => b.p_anota - a.p_anota).slice(0, 8);
    if (campo.length) {
      const t = el('table', 'jug');
      t.innerHTML = '<thead><tr><th scope="col">Jugador</th><th scope="col" class="num">Titular</th><th scope="col" class="num">Anota</th><th scope="col" class="num">1+ tiro</th><th scope="col" class="num">2+ tiros</th></tr></thead>';
      const tb = el('tbody');
      for (const j of campo) {
        const tr = el('tr'); const th = el('th', null, j.jugador); th.scope = 'row';
        th.append(el('small', null, j.baja ? `${j.posicion ?? ''}. ${j.baja}` : `${j.posicion ?? ''}${j.duda ? ', en duda' : ''}`));
        tr.append(th, el('td', 'num', pct(j.p_titular)), el('td', 'num', pct(j.p_anota)), el('td', 'num', pct(j.p_tiro_puerta)), el('td', 'num', pct(j.p_2_tiros_puerta)));
        tb.append(tr);
      }
      t.append(tb); box.append(t);
    }
    const por = del.find((j) => j.p_atajadas_mas_2_5 != null);
    if (por) box.append(el('p', 'nota', `Portero ${por.jugador}: ${por.atajadas?.toFixed(1) ?? '?'} atajadas esperadas, más de 2.5 ${pct(por.p_atajadas_mas_2_5)}, más de 3.5 ${pct(por.p_atajadas_mas_3_5)}.`));
    sc.append(box);
  }
  sc.append(el('p', 'nota', 'Tiros = tiros a puerta. Anota y tiros: probabilidad si el jugador es titular. «Titular» es la probabilidad de que salga de inicio.'));
}

// ---------- parlays ----------
// 9-dic-2026 (pedido del usuario): además del parlay del día (todos los planes; ligas profesionales y Champions),
// tres parlays por categoría con riesgo bajo, medio y alto: ligas profesionales y copas desde Avanzada,
// divisiones inferiores solo VIP. El bucket aplica la misma regla (supabase/schema.sql, 4b3).
const CAT_PARLAYS = [['pro', 'ligas profesionales', 'avanzada'], ['copas', 'copas', 'avanzada'], ['inferiores', 'divisiones inferiores', 'vip']];
async function vistaParlays() {
  const caja = $('[data-parlays]');
  try { const d = await datos('parlays'); await dibujarParlaysImagen(caja, d.parlays); }
  catch (e) { errorEn(caja, e, vistaParlays); }
  const cat = $('[data-parlays-cat]');
  cat.replaceChildren();
  for (const [k, titulo, min] of CAT_PARLAYS) {
    const abre = (NIVEL[PLAN] ?? 1) >= NIVEL[min];
    const h = el('h2', 'dia');
    h.append(el('span', null, `Parlays de ${titulo}`), el('small', null, min === 'vip' ? 'Plan VIP' : 'Planes Avanzada y VIP'));
    const div = el('div', 'parlays');
    cat.append(h, div);
    if (!abre) {
      const p = el('p', 'nota');
      p.append(document.createTextNode(`Con el plan ${NOMBRE_PLAN[min]} recibes tres parlays más cada día (riesgo bajo, medio y alto) solo con ${titulo}. `));
      const a = el('a', null, 'Ver planes'); a.href = 'cuenta.html'; p.append(a);
      p.style.gridColumn = '1 / -1'; div.append(p);
      continue;
    }
    try { const d = await datos(`parlays_${k}`); await dibujarParlaysImagen(div, d.parlays); }
    catch (e) { errorEn(div, e, vistaParlays); }
  }
}

// ---------- resultados ----------
// fila desplegable con lo que el modelo esperaba y lo que pasó
function detalleFila(th, contenido, cols) {
  if (!contenido) return [];
  const tr = el('tr', 'detalle'); tr.hidden = true;
  const td = el('td'); td.colSpan = cols; td.append(contenido); tr.append(td);
  const b = el('button', 'linkbtn', 'Ver detalle'); b.type = 'button'; b.setAttribute('aria-expanded', 'false');
  b.addEventListener('click', () => { tr.hidden = !tr.hidden; b.setAttribute('aria-expanded', String(!tr.hidden)); b.textContent = tr.hidden ? 'Ver detalle' : 'Ocultar'; });
  th.append(b);
  return [tr];
}
const marca = (ok) => (ok == null ? '' : ok ? ' ✓' : ' ✗');
function cuadro(filas) {
  const dl = el('dl', 'figs figs--det');
  for (const [k, v, cls] of filas) { if (v == null || v === '') continue; const d = el('div', cls ?? null); d.append(el('dt', null, k), el('dd', null, String(v))); dl.append(d); }
  return dl;
}
function detalleFutbol(r) {
  const d = r.detalle;
  if (!d) return null;
  const caja = el('div', 'det');
  const fila = (k, v) => (v && v[1] != null ? [k, `esperado ${v[0] ?? '?'}, hubo ${v[1]}`] : [k, null]);
  caja.append(cuadro([fila('Goles', d.goles), fila('Amarillas', d.amarillas), fila('Tiros a puerta', d.tiros_puerta), fila('Córners', d.corners),
    ['Más de 2.5 goles', d.p_mas_2_5 != null ? `${pct(d.p_mas_2_5)}${marca(d.mas_2_5 == null ? null : !!d.mas_2_5 === d.p_mas_2_5 >= 0.5)}` : null],
    ['Ambos marcan', d.p_ambos != null ? `${pct(d.p_ambos)}${marca(d.ambos == null ? null : !!d.ambos === d.p_ambos >= 0.5)}` : null]]));
  if (d.anotadores_previstos || d.anotadores_reales) {
    caja.append(cuadro([['Anotadores que daba el modelo', d.anotadores_previstos], ['Anotaron', d.anotadores_reales || 'Nadie']]));
  }
  if (d.pronosticos?.length) {
    const ok = d.pronosticos.filter((x) => x.ok).length;
    caja.append(el('p', 'nota', `Pronósticos publicados antes del partido (60% o más): ${ok} de ${d.pronosticos.length} se cumplieron.`));
    const ul = el('ul', 'picks');
    d.pronosticos.forEach((x) => ul.append(el('li', x.ok ? 'si' : 'no', `${x.ok ? '✓' : '✗'} ${x.mercado}, ${pct(x.prob)}`)));
    caja.append(ul);
  }
  return caja;
}
function detalleUsa(r) {
  if (r.total_real == null && r.margen_real == null) return null;
  const caja = el('div', 'det');
  const signo = (v) => (v == null ? '?' : `${v > 0 ? '+' : ''}${Math.round(v * 10) / 10}`);
  const ats = r.ats_pick ? `${r.ats_pick}${marca(r.ats_acierto == null ? null : !!r.ats_acierto)}` : 'Sin línea de las casas para este juego';
  caja.append(cuadro([
    ['Total', `esperado ${r.total_previsto ?? '?'}, hubo ${r.total_real ?? '?'}`],
    [`Margen de ${r.local}`, `esperado ${signo(r.margen_previsto)}, fue ${signo(r.margen_real)}`],
    ['Contra el spread', ats],
    ['Recomendación', r.rec_mercado ? `${r.rec_mercado}, ${pct(r.rec_prob)}${marca(r.rec_acierto == null ? null : !!r.rec_acierto)}` : null]]));
  return caja;
}
const fechaLarga = (iso) => new Date(`${iso}T12:00:00`).toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'long' });
async function vistaResultados() {
  const ayer = $('[data-ayer]'), rend = $('[data-rendimiento]');
  try {
    const todos = await datos('resultados');
    const { rdia = '' } = estado();
    const [rtipo, rliga] = deEnlaceViejo(estado().rtipo ?? '', estado().rliga ?? '');
    const st = $('#r-tipo'), sl = $('#r-liga'), sd = $('#r-dia');
    filtros(st, sl, sd, [...new Set(todos.map((r) => r.liga))].sort(), [...new Set(todos.map((r) => r.fecha))].sort().reverse(), fechaLarga,
      (c) => navegar({ rtipo: c.tipo ?? rtipo, rliga: c.liga ?? sl.value, rdia: c.dia ?? sd.value }), rtipo);
    sl.value = rliga; sd.value = rdia;
    const rs = todos.filter((r) => enTipo(rtipo, r.liga) && (!rliga || r.liga === rliga) && (!rdia || r.fecha === rdia));
    const cuenta = (xs) => { const c = xs.filter((r) => ['acierto', 'fallo'].includes(r.principal?.estado)); return [c.filter((r) => r.principal.estado === 'acierto').length, c.length]; };
    const [okT, nT] = cuenta(rs);
    $('[data-r-conteo]').textContent = rs.length ? `${rs.length} partidos, pronóstico principal cumplido en ${okT} de ${nT}${nT ? ` (${pct(okT / nT)})` : ''}` : '';
    if (!rs.length) {
      const v = el('div', 'vacio');
      v.append(el('p', null, todos.length ? 'No hay partidos con esos filtros.' : 'En los últimos 7 días no hubo partidos evaluados.'));
      if (todos.length) { const b = el('button', 'btn btn--quiet', 'Quitar filtros'); b.type = 'button'; b.addEventListener('click', () => navegar({ rtipo: '', rliga: '', rdia: '' })); v.append(b); }
      ayer.replaceChildren(v);
    }
    else {
      const out = [];
      for (const dia of [...new Set(rs.map((r) => r.fecha))]) {
        const del = rs.filter((r) => r.fecha === dia);
        const [ok, n] = cuenta(del);
        const cab = el('h3', 'dia');
        cab.append(el('span', null, fechaLarga(dia)), el('small', null, `${del.length} partidos, pronóstico principal cumplido en ${ok} de ${n}`));
        const t = el('table');
        t.innerHTML = '<thead><tr><th scope="col">Partido</th><th scope="col" class="num">Final</th><th scope="col">Pronóstico principal</th><th scope="col">Ganador según el modelo</th></tr></thead>';
        const tb = el('tbody');
        for (const r of del) {
          const tr = el('tr'); const th = el('th', null, r.partido); th.scope = 'row';
          th.append(el('small', null, r.liga));
          const p = r.principal;
          const EST = { acierto: ['si', '✓'], fallo: ['no', '✗'], anulada: [null, '–'], pendiente: [null, '…'] };
          const [cls, ic] = EST[p?.estado] ?? [null, ''];
          const rec = el('td', cls, p ? `${ic} ${p.mercado} ${pct(p.prob)}` : 'Sin pronóstico');
          if (p?.estado === 'anulada') rec.append(el('small', 'est', 'No contó: el jugador no fue titular o no hay estadística'));
          else if (p?.estado === 'pendiente') rec.append(el('small', 'est', 'Falta la estadística oficial'));
          else if (p?.tipo === 'modelo') rec.append(el('small', 'est', 'Recomendación del modelo'));
          const g = el('td', r.acierto ? 'si' : 'no', `${r.acierto ? '✓' : '✗'} ${r.favorito} ${pct(r.p_favorito)}${r.acierto ? '' : `, pasó: ${r.real === 'Empate' ? 'empate' : `gana ${r.real}`}`}`);
          tr.append(th, el('td', 'num fig', r.marcador), rec, g);
          tb.append(tr, ...detalleFila(th, detalleFutbol(r), 4));
        }
        t.append(tb); out.push(cab, t);
      }
      ayer.replaceChildren(...out);
    }
  } catch (e) { errorEn(ayer, e, vistaResultados); }
  try {
    const [rd, ic] = await Promise.all([
      datos('rendimiento'),
      datos('rendimiento_ic').catch(() => null),
    ]);
    const rd2 = rd.filter((r) => r.partidos >= 15);
    const icligas = ic?.ligas ?? {};
    const t = el('table');
    t.innerHTML = '<thead><tr><th scope="col">Liga</th><th scope="col" class="num">Partidos</th><th scope="col" class="num">Publicado</th><th scope="col" class="num">IC 95 %</th><th scope="col" class="num">Casas</th></tr></thead>';
    const tb = el('tbody');
    for (const r of rd2) {
      const tr = el('tr'); const th = el('th', null, r.liga); th.scope = 'row';
      const icLiga = icligas[r.liga]?.rps;
      const icTxt = icLiga?.ic95_lo != null && icLiga?.ic95_hi != null ? `[${icLiga.ic95_lo.toFixed(3)}, ${icLiga.ic95_hi.toFixed(3)}]` : '—';
      tr.append(th, el('td', 'num', r.partidos), el('td', 'num fig', r.rps_final?.toFixed(3)), el('td', 'num', icTxt), el('td', 'num', r.rps_mercado != null ? r.rps_mercado.toFixed(3) : 'sin cuotas'));
      tb.append(tr);
    }
    t.append(tb); rend.replaceChildren(t);
    rend.append(el('p', 'nota', 'IC 95 %: intervalo de confianza bootstrap por semana para el RPS publicado. «—»: menos de 3 semanas de datos.'));
  } catch (e) { errorEn(rend, e, vistaResultados); }
}

// ---------- análisis ----------
const limpio = (t) => String(t ?? '').replace(/\s·\s/g, ', ');
// claves de la semana: en la columna de los filtros, debajo de Liga y Encuentro
function pintarClaves(titulo, cl) {
  const caja = $('[data-claves]');
  if (!cl.length) { caja.replaceChildren(); return; }
  const k = el('section', 'pantalla claves');
  k.append(el('h2', null, titulo));
  const ul = el('ul');
  cl.forEach((r) => { const li = el('li'); li.append(el('b', null, r.titulo), document.createTextNode(` ${r.texto}`)); ul.append(li); });
  k.append(ul); caja.replaceChildren(k);
}

// filtros de Análisis (24-nov-2026): liga (con «Todas las ligas»), fecha y encuentro. Con todas las ligas y sin fecha
// elegida se abre en el día más próximo para no cargar cientos de fichas; «Todas las fechas» sigue disponible.
const TODAS = 'todas';
function filtrosAnalisis(ms, { nomL = (l) => l, claveDe, textoEnc, grupoEnc, todosTxt, agrupar = false }) {
  const ligas = [...new Set(ms.map((r) => r.liga))];
  const q = estado();
  let aliga = q.aliga ?? '', enc = q.enc ?? '', afecha = q.afecha, atipo = agrupar ? (q.atipo ?? '') : '';
  if (aliga.startsWith('@')) { atipo = aliga.slice(1); aliga = TODAS; }  // enlaces viejos con «@copas»
  // fútbol (9-dic-2026): primero el tipo de competencia; la liga o copa se elige entre las de ese tipo
  const visibles = agrupar ? ligas.filter((l) => enTipo(atipo, l)) : ligas;
  if (aliga !== TODAS && !visibles.includes(aliga)) aliga = atipo ? TODAS : visibles[0];
  const deTipo = ms.filter((r) => enTipo(atipo, r.liga));
  const deLiga = aliga === TODAS ? deTipo : deTipo.filter((r) => r.liga === aliga);
  const varias = aliga === TODAS;
  const fechas = [...new Set(deLiga.map((r) => r.fecha))].sort();
  if (afecha === undefined || (afecha !== TODAS && !fechas.includes(afecha))) afecha = varias ? (fechas[0] ?? TODAS) : TODAS;
  const deFecha = afecha === TODAS ? deLiga : deLiga.filter((r) => r.fecha === afecha);
  if (enc && !deFecha.some((r) => claveDe(r) === enc)) enc = '';
  const sl = $('#a-liga'), sf = $('#a-fecha'), se = $('#a-enc');
  const st = $('#a-tipo');
  st.closest('.campo').hidden = !agrupar;
  if (agrupar) {
    opcionesTipo(st, ligas);
    [...st.options].forEach((o) => { o.text += ` (${ms.filter((r) => enTipo(o.value, r.liga)).length})`; });
    st.value = atipo;
    st.onchange = () => navegar({ atipo: st.value, aliga: TODAS, afecha: '', enc: '' });
  }
  sl.replaceChildren(new Option(`${agrupar ? todasTxt(atipo) : 'Todas las ligas'} (${deTipo.length})`, TODAS),
    ...visibles.map((l) => new Option(`${nomL(l)} (${ms.filter((r) => r.liga === l).length})`, l)));
  sl.value = aliga;
  sf.replaceChildren(new Option(`Todas las fechas (${deLiga.length})`, TODAS),
    ...fechas.map((d) => new Option(`${fechaLarga(d)} (${deLiga.filter((r) => r.fecha === d).length})`, d)));
  sf.value = afecha;
  se.replaceChildren(new Option(`${todosTxt} (${deFecha.length})`, ''));
  const grupo = varias ? (r) => nomL(r.liga) : grupoEnc;
  for (const g of [...new Set(deFecha.map(grupo))]) {
    const og = document.createElement('optgroup'); og.label = g;
    deFecha.filter((r) => grupo(r) === g).forEach((r) => { const o = new Option(textoEnc(r), claveDe(r)); o.selected = claveDe(r) === enc; og.append(o); });
    se.append(og);
  }
  sl.onchange = () => navegar({ aliga: sl.value, afecha: '', enc: '' });
  sf.onchange = () => navegar({ afecha: sf.value, enc: '' });
  se.onchange = () => navegar({ enc: se.value });
  // navegar() borra los parámetros vacíos: «afecha» ausente vuelve al día por defecto
  return { aliga, afecha, enc, deFecha, todas: varias };
}

async function vistaAnalisis() {
  const caja = $('[data-analisis]');
  let rows;
  try { rows = await datos('analisis'); } catch (e) { errorEn(caja, e, vistaAnalisis); return; }
  // probabilidades de la pestaña Partidos para el mismo encuentro (si no cargan, el análisis sale igual)
  let ps = [];
  try { ps = await datos('partidos'); } catch { /* sin partidos: solo el análisis */ }
  const deP = (r) => ps.find((x) => x.liga === r.liga && x.local === r.local && x.visitante === r.visitante && x.fecha === r.fecha)
    ?? ps.find((x) => x.liga === r.liga && x.local === r.local && x.visitante === r.visitante);
  // partidos sin ficha de análisis (p. ej. Copa del Rey): entran como vista previa con los datos del modelo
  const conFicha = new Set(rows.filter((r) => r.tipo === 'partido' || r.tipo === 'previa').map((r) => `${r.liga}|${r.local}|${r.visitante}`));
  const extra = ps.filter((x) => !conFicha.has(`${x.liga}|${x.local}|${x.visitante}`))
    .map((x) => ({ tipo: 'previa', liga: x.liga, orden_liga: 999, fecha: x.fecha, hora: x.hora, local: x.local, visitante: x.visitante, jornada: x.jornada || 'Próximos partidos', lectura: '' }));
  const ms = [...rows, ...extra].filter((r) => r.tipo === 'partido' || r.tipo === 'previa')
    .sort((a, b) => a.orden_liga - b.orden_liga || (a.tipo === b.tipo ? 0 : a.tipo === 'partido' ? -1 : 1) || `${a.fecha}${a.hora}`.localeCompare(`${b.fecha}${b.hora}`));
  if (!ms.length) { const v = el('div', 'vacio'); v.append(el('p', null, 'Todavía no hay análisis publicado para los próximos partidos.')); caja.replaceChildren(v); return; }
  const clave = (r) => `${r.tipo}|${r.local}|${r.visitante}`;
  const { aliga, enc, deFecha, todas } = filtrosAnalisis(ms, { agrupar: true, claveDe: clave, todosTxt: 'Todos los encuentros',
    textoEnc: (r) => `${fechaCorta(r.fecha)}, ${r.local} vs ${r.visitante}`, grupoEnc: (r) => limpio(r.jornada) });
  const lig = (r) => (todas ? `${r.liga}. ` : '');
  const out = [];
  pintarClaves('Claves de la semana', rows.filter((r) => r.tipo === 'clave' && (!r.liga || (!todas && r.liga === aliga))).sort((a, b) => (a.liga ? 1 : 0) - (b.liga ? 1 : 0) || a.orden - b.orden));
  const sel = enc ? deFecha.filter((r) => clave(r) === enc) : deFecha;
  // 1X2 vigente: el de Partidos (puede venir de una cuota más reciente); si no está, el del análisis
  const barra = (r) => {
    const x = deP(r);
    const [a, b, c] = x ? [x.p_local_aj, x.p_empate_aj, x.p_visita_aj] : [r.p_local, r.p_empate, r.p_visita];
    if (a == null) return [el('p', 'nota', 'Sin cuotas publicadas todavía.')];
    const lab = el('div', 'hp__lab');
    lab.append(el('span', null, `${r.local} ${pct(a)}`), el('span', null, `Empate ${pct(b)}`), el('span', null, `${r.visitante} ${pct(c)}`));
    return [hp(a, b, c, `${r.local} ${pct(a)}, empate ${pct(b)}, ${r.visitante} ${pct(c)}`), lab];
  };
  if (enc) out.push(botonTodos());
  // un encuentro de la siguiente jornada elegido: su 1X2, la lectura breve y todas las probabilidades
  for (const r of enc ? sel.filter((x) => x.tipo === 'previa') : []) {
    const c = el('article', 'pantalla fichana');
    c.append(el('p', 'nota', `${lig(r)}${fechaCorta(r.fecha)}${r.hora ? `, ${r.hora}` : ''}. ${limpio(r.jornada)}`), el('h2', null, `${r.local} vs ${r.visitante}`),
      el('p', 'nota', 'Todavía sin noticias revisadas: lectura del modelo y del mercado.'), ...barra(r));
    const x = deP(r);
    if (x) {
      const fav = [[x.local, x.p_local_aj], ['Empate', x.p_empate_aj], [x.visitante, x.p_visita_aj]].sort((a, b) => b[1] - a[1])[0];
      const st = el('dl', 'figs figs--5');
      [['Goles esperados', `${x.goles_local?.toFixed(1)} a ${x.goles_visita?.toFixed(1)}`], ['Más de 2.5', pct(x.over_2_5)], ['Ambos marcan', pct(x.ambos_marcan)],
        ['Más probable', fav[0] === 'Empate' ? `Empate ${pct(fav[1])}` : `Gana ${fav[0]} ${pct(fav[1])}`], ['Córners esperados', x.cor_local != null ? (x.cor_local + x.cor_visita).toFixed(1) : '']]
        .forEach(([k, v]) => { const d = el('div'); d.append(el('dt', null, k), el('dd', null, v)); st.append(d); });
      c.append(st);
    }
    const dl = el('dl', 'textos');
    const lect = r.lectura || (x ? `El modelo espera ${x.goles_local?.toFixed(1)} goles de ${x.local} y ${x.goles_visita?.toFixed(1)} de ${x.visitante}: más de 2.5 goles tiene ${pct(x.over_2_5)} y ambos marcan ${pct(x.ambos_marcan)}.` : '');
    if (lect) { const d = el('div', 'lectura'); d.append(el('dt', null, 'Lectura'), el('dd', null, lect)); dl.append(d); }
    if (x?.nota) { const d = el('div'); d.append(el('dt', null, 'Nota'), el('dd', null, x.nota)); dl.append(d); }
    if (dl.children.length) c.append(dl);
    out.push(c);
    const fz = el('div'); c.append(fz); formaEn(fz, r.local, r.visitante);
    probabilidadesEn(c, deP(r), false);
  }
  for (const r of sel.filter((x) => x.tipo === 'partido')) {
    const c = el('article', 'pantalla fichana');
    c.append(el('p', 'nota', `${lig(r)}${fechaCorta(r.fecha)}${r.hora ? `, ${r.hora}` : ''}. ${limpio(r.jornada)}`), el('h2', null, `${r.local} vs ${r.visitante}`), el('p', 'fichana__tag', r.titular));
    const chips = el('div', 'chips');
    if (r.resultado) chips.append(el('span', 'chip chip--fin', `Final ${r.resultado}`));
    chips.append(el('span', `chip chip--${r.rotacion_nivel}`, `Rotación ${r.rotacion}`));
    if (r.parejo) chips.append(el('span', 'chip', 'Sin favorito claro'));
    if (r.clasico) chips.append(el('span', 'chip', 'Clásico o derbi'));
    if (r.fuente === 'modelo') chips.append(el('span', 'chip', 'Solo modelo, sin cuotas'));
    if (r.automatica) chips.append(el('span', 'chip', 'Lectura del modelo, sin noticias revisadas'));
    if (r.cruce?.some((x) => x.especula)) chips.append(el('span', 'chip chip--alta', 'Ganar le complica el cruce'));
    if (r.revisado) chips.append(el('span', 'chip', `Noticias al ${r.revisado}`));
    c.append(chips, ...barra(r));
    const st = el('dl', 'figs figs--5');
    [['Goles esperados', `${r.goles_local?.toFixed(1)} a ${r.goles_visita?.toFixed(1)}`], ['Más de 2.5', pct(r.over_2_5)], ['Ambos marcan', pct(r.ambos_marcan)], [`${r.favorito} gana por 2+`, pct(r.p_gana_2_mas)], ['Marcador más probable', r.marcador_probable]]
      .forEach(([k, v]) => { const d = el('div'); d.append(el('dt', null, k), el('dd', null, v)); st.append(d); });
    c.append(st);
    const dl = el('dl', 'textos');
    const filas = [];
    if (r.resultado_nota) filas.push(['Resultado', r.resultado_nota, 'fin']);
    if (r.novedades) filas.push([`Última hora${r.actualizado ? `, ${r.actualizado}` : ''}`, r.novedades, 'nuevo']);
    filas.push(['Contexto', r.contexto], ['Bajas y dudas', r.bajas], ['Lectura', r.lectura, 'lectura'], ['Riesgo', r.riesgo, 'riesgo']);
    if (r.cruce?.length) filas.push(['Lo que se juega para la siguiente ronda', r.cruce.map((x) => x.texto).join(' '), 'cruce']);
    for (const [k, v, cls] of filas) { if (!v) continue; const d = el('div', cls ?? null); d.append(el('dt', null, k), el('dd', null, v)); dl.append(d); }
    c.append(dl); out.push(c);
    const x = deP(r);
    if (enc) { const fz = el('div'); c.append(fz); formaEn(fz, r.local, r.visitante); probabilidadesEn(c, x, false); }
    else if (x) c.append(botonProbs(clave(r)));
    else c.append(el('p', 'nota', 'El partido ya empezó o terminó: sus probabilidades por mercado se retiran al inicio.'));
  }
  const pv = enc ? [] : sel.filter((x) => x.tipo === 'previa');
  if (pv.length) {
    out.push(el('h2', 'sub', 'Siguiente jornada'), el('p', 'nota', 'Probabilidades de las casas, sin su margen. El análisis completo llega cuando el partido se acerca.'));
    const g = el('div', 'minis');
    for (const r of pv) {
      const c = el('article', 'pantalla mini-a');
      c.append(el('p', 'nota', `${lig(r)}${fechaCorta(r.fecha)}${r.hora ? `, ${r.hora}` : ''}`), el('h3', null, `${r.local} vs ${r.visitante}`), ...barra(r), el('p', 'nota', r.lectura || ''));
      if (deP(r)) c.append(botonProbs(clave(r)));
      g.append(c);
    }
    out.push(g);
  }
  caja.replaceChildren(...out);
}

// ================================================================ NBA, NFL, NHL, MLB, LMP y NCAA (plan VIP)
const LIGA_USA = { NBA: 'NBA', NFL: 'NFL', NHL: 'NHL', MLB: 'MLB', LMP: 'Liga Mexicana del Pacífico', NCAAM: 'NCAA varonil', NCAAW: 'NCAA femenil', LMP: 'Liga Mexicana del Pacífico' };
const nomLiga = (l) => LIGA_USA[l] ?? l;
const hp2 = (x) => hp(x.p_local, 0, x.p_visita, `${x.local} ${pct(x.p_local)}, ${x.visitante} ${pct(x.p_visita)}`);

async function partidosUsa() {
  const caja = $('[data-lista]');
  let js;
  try { js = await datos('usa/juegos'); } catch (e) { errorEn(caja, e, partidosUsa); return; }
  const { liga = '', dia = '', p = '' } = estado();
  const sl = $('#f-liga'), sd = $('#f-dia');
  filtros($('#f-tipo'), sl, sd, [...new Set(js.map((x) => x.liga))].sort(), [...new Set(js.map((x) => x.fecha))].sort(), fechaCorta,
    (c) => navegar({ ...c, p: '' }));
  [...sl.options].forEach((o) => { if (o.value) o.text = nomLiga(o.value); });
  sl.value = liga; sd.value = dia;
  const lista = js.filter((x) => (!liga || x.liga === liga) && (!dia || x.fecha === dia));
  $('[data-conteo]').textContent = `${lista.length} juegos`;
  if (!lista.length) {
    const v = el('div', 'vacio'); v.append(el('p', null, 'No hay juegos con esos filtros en los próximos días.'));
    const b = el('button', 'btn btn--quiet', 'Quitar filtros'); b.type = 'button'; b.addEventListener('click', () => navegar({ liga: '', dia: '' }));
    v.append(b); caja.replaceChildren(v); fichaUsa(null); return;
  }
  const t = el('table', 'lista');
  t.innerHTML = '<thead><tr><th scope="col">Cuándo</th><th scope="col">Juego</th><th scope="col" class="mini">Ganador</th><th scope="col" class="num">Favorito</th><th scope="col" class="rec">Mejor pronóstico</th></tr></thead>';
  const tb = el('tbody');
  for (const x of lista) {
    const tr = el('tr'); tr.setAttribute('aria-selected', String(x.id === p));
    const th = el('th', 'eq'); th.scope = 'row';
    const btn = el('button', 'fila', `${x.visitante} @ ${x.local}`); btn.type = 'button'; btn.addEventListener('click', () => elegir(x.id));
    th.append(btn, el('small', null, nomLiga(x.liga)));
    const tdm = el('td', 'mini'); tdm.append(hp2(x));
    tr.append(el('td', null, `${fechaCorta(x.fecha)} ${x.hora ?? ''}`), th, tdm, el('td', 'num', `${x.favorito} ${pct(x.p_favorito)}`), celdaRec(x.rec_mercado, x.rec_prob));
    tr.addEventListener('click', (e) => { if (e.target.tagName !== 'BUTTON') elegir(x.id); });
    tb.append(tr);
  }
  t.append(tb); caja.replaceChildren(t);
  fichaUsa(js.find((x) => x.id === p));
}

async function fichaUsa(x) {
  const f = $('[data-ficha]');
  if (!x) { f.replaceChildren(el('p', 'nota', 'Elige un juego de la lista para ver su ficha: quién gana, el marcador esperado, la línea y el total justos, y la probabilidad de cada mercado.')); return; }
  f.replaceChildren(el('p', 'nota', `${nomLiga(x.liga)}, ${fechaCorta(x.fecha)} ${x.hora ?? ''}`), el('h2', null, `${x.visitante} @ ${x.local}`), hp2(x));
  const lab = el('div', 'hp__lab');
  lab.append(el('span', null, `${x.local} ${pct(x.p_local)}`), el('span', null, `${x.visitante} ${pct(x.p_visita)}`));
  const figs = el('dl', 'figs');
  for (const [k, v] of [['Marcador esperado', `${x.pts_local?.toFixed(0)} a ${x.pts_visita?.toFixed(0)}`], ['Total justo', x.total_justo ?? x.total], ['Línea justa', x.linea_justa != null ? `${x.favorito} -${Math.abs(x.linea_justa)}` : '']]) {
    const d = el('div'); d.append(el('dt', null, k), el('dd', null, String(v ?? ''))); figs.append(d);
  }
  f.append(lab, figs);
  if (x.rec_mercado) f.append(el('p', 'nota', `Recomendación del modelo: ${x.rec_mercado} (${pct(x.rec_prob)}).`));
  if (x.contexto) f.append(el('p', 'nota', x.contexto));
  enlaceAnalisis(f, x, 'usa/analisis', (r) => r.tipo === 'partido' && r.id === x.id, (r) => r.id);
  const sc = el('div', 'ficha__scroll'); sc.append(el('div', 'esqueleto')); f.append(sc);
  try {
    if (!await mercadosEn(sc, x.id, 'usa/mercados')) sc.append(el('p', 'nota', 'Este juego todavía no tiene mercados calculados.'));
  } catch (e) { errorEn(sc, e, () => fichaUsa(x)); }
}

async function analisisUsa() {
  const caja = $('[data-analisis]');
  let rows;
  try { rows = await datos('usa/analisis'); } catch (e) { errorEn(caja, e, analisisUsa); return; }
  const ms = rows.filter((r) => r.tipo === 'partido').sort((a, b) => (a.orden_liga ?? 0) - (b.orden_liga ?? 0) || `${a.fecha}${a.hora}`.localeCompare(`${b.fecha}${b.hora}`));
  if (!ms.length) { const v = el('div', 'vacio'); v.append(el('p', null, 'Todavía no hay análisis para los próximos juegos.')); caja.replaceChildren(v); return; }
  const { aliga, enc, deFecha, todas } = filtrosAnalisis(ms, { nomL: nomLiga, claveDe: (r) => r.id, todosTxt: 'Todos los juegos',
    textoEnc: (r) => `${r.visitante} @ ${r.local}`, grupoEnc: (r) => fechaLarga(r.fecha) });
  let js = [];
  try { js = await datos('usa/juegos'); } catch { /* sin juegos: solo el análisis */ }
  const deJ = (r) => js.find((x) => x.id === r.id) ?? js.find((x) => x.liga === r.liga && x.local === r.local && x.visitante === r.visitante && x.fecha === r.fecha);
  const out = [];
  if (enc) out.push(botonTodos());
  pintarClaves('Claves', rows.filter((r) => r.tipo === 'clave' && (!r.liga || (!todas && r.liga === aliga))));
  for (const r of enc ? deFecha.filter((x) => x.id === enc) : deFecha) {
    const c = el('article', 'pantalla fichana');
    c.append(el('p', 'nota', `${fechaCorta(r.fecha)}${r.hora ? `, ${r.hora}` : ''}. ${nomLiga(r.liga)}`), el('h2', null, `${r.visitante} @ ${r.local}`), el('p', 'fichana__tag', r.titular));
    if (r.revisado) { const ch = el('div', 'chips'); ch.append(el('span', 'chip', `Noticias al ${r.revisado}`)); c.append(ch); }
    const lab = el('div', 'hp__lab');
    lab.append(el('span', null, `${r.local} ${pct(r.p_local)}`), el('span', null, `${r.visitante} ${pct(r.p_visita)}`));
    c.append(hp2(r), lab);
    const st = el('dl', 'figs');
    [['Marcador esperado', r.marcador], ['Total', r.total], ['Línea justa', r.linea_justa != null ? `${r.favorito} -${Math.abs(r.linea_justa)}` : '']]
      .forEach(([k, v]) => { const d = el('div'); d.append(el('dt', null, k), el('dd', null, String(v ?? ''))); st.append(d); });
    c.append(st);
    const dl = el('dl', 'textos');
    for (const [k, v, cls] of [['Contexto', r.contexto], ['Bajas', r.bajas], ['Lectura', r.lectura, 'lectura'], ['Riesgo', r.riesgo, 'riesgo']]) {
      if (!v) continue; const d = el('div', cls ?? null); d.append(el('dt', null, k), el('dd', null, v)); dl.append(d);
    }
    c.append(dl); out.push(c);
    const x = deJ(r);
    if (enc) probabilidadesEn(c, x, true);
    else if (x) c.append(botonProbs(r.id));
  }
  caja.replaceChildren(...out);
}

async function parlaysUsa() {
  const caja = $('[data-parlays]');
  try { const d = await datos('usa/parlays'); await dibujarParlaysImagen(caja, d.parlays, nomLiga); } catch (e) { errorEn(caja, e, parlaysUsa); }
}

async function resultadosUsa() {
  const ayer = $('[data-ayer]'), rend = $('[data-rendimiento]');
  try {
    const todos = await datos('usa/resultados');
    const { rliga = '', rdia = '' } = estado();
    const sl = $('#r-liga'), sd = $('#r-dia');
    filtros($('#r-tipo'), sl, sd, [...new Set(todos.map((r) => r.liga))].sort(), [...new Set(todos.map((r) => r.fecha))].sort().reverse(), fechaLarga,
      (c) => navegar({ rliga: c.liga ?? sl.value, rdia: c.dia ?? sd.value }));
    [...sl.options].forEach((o) => { if (o.value) o.text = nomLiga(o.value); });
    sl.value = rliga; sd.value = rdia;
    const rs = todos.filter((r) => (!rliga || r.liga === rliga) && (!rdia || r.fecha === rdia));
    const con = rs.filter((r) => r.rec_mercado != null), ok = con.filter((r) => r.rec_acierto).length;
    $('[data-r-conteo]').textContent = rs.length ? `${rs.length} juegos, recomendación cumplida en ${ok} de ${con.length}${con.length ? ` (${pct(ok / con.length)})` : ''}` : '';
    if (!rs.length) { ayer.replaceChildren(el('div', 'vacio', todos.length ? 'No hay juegos con esos filtros.' : 'Todavía no hay juegos evaluados.')); }
    else {
      const out = [];
      for (const dia of [...new Set(rs.map((r) => r.fecha))]) {
        const del = rs.filter((r) => r.fecha === dia);
        const cab = el('h3', 'dia'); cab.append(el('span', null, fechaLarga(dia)), el('small', null, `${del.length} juegos, recomendación cumplida en ${del.filter((r) => r.rec_acierto).length}`));
        const t = el('table');
        t.innerHTML = '<thead><tr><th scope="col">Juego</th><th scope="col" class="num">Final</th><th scope="col">El modelo daba</th><th scope="col">Recomendación</th></tr></thead>';
        const tb = el('tbody');
        for (const r of del) {
          const tr = el('tr'); const th = el('th', null, r.partido); th.scope = 'row'; th.append(el('small', null, nomLiga(r.liga)));
          const rec = r.rec_mercado ? el('td', r.rec_acierto ? 'si' : 'no', `${r.rec_acierto ? '✓' : '✗'} ${r.rec_mercado} ${pct(r.rec_prob)}`) : el('td', null, 'Sin recomendación');
          tr.append(th, el('td', 'num fig', r.marcador), el('td', null, `${r.ganador_previsto} ${pct(r.prob_ganador_previsto)}${r.acierto_ganador ? '' : `, ganó ${r.ganador_real}`}`), rec);
          tb.append(tr, ...detalleFila(th, detalleUsa(r), 4));
        }
        t.append(tb); out.push(cab, t);
      }
      ayer.replaceChildren(...out);
    }
  } catch (e) { errorEn(ayer, e, resultadosUsa); }
  try {
    const fb = await datos('usa/fiabilidad');
    const t = el('table');
    t.innerHTML = '<thead><tr><th scope="col">Liga</th><th scope="col" class="num">Juegos</th><th scope="col" class="num">Acierto</th><th scope="col" class="num">Recomendación</th></tr></thead>';
    const tb = el('tbody');
    for (const r of fb) { const tr = el('tr'); const th = el('th', null, nomLiga(r.liga)); th.scope = 'row'; tr.append(th, el('td', 'num', r.juegos), el('td', 'num fig', pct(r.acierto_modelo)), el('td', 'num', r.rec_acierto != null ? pct(r.rec_acierto) : '')); tb.append(tr); }
    t.append(tb); rend.replaceChildren(t);
  } catch (e) { errorEn(rend, e, resultadosUsa); }
}

// ================================================================ posiciones (fútbol: todos los planes; EE. UU.: VIP)
const FORMA = { G: ['si', 'Ganó'], E: ['empate', 'Empató'], P: ['no', 'Perdió'] };
function forma(txt) {
  const s = el('span', 'forma');
  s.setAttribute('aria-label', `Últimos partidos: ${[...(txt || '')].map((c) => FORMA[c]?.[1] ?? c).join(', ')}`);
  for (const c of (txt || '')) s.append(el('i', `forma__${FORMA[c]?.[0] ?? 'x'}`, c));
  return s;
}
async function vistaPosiciones() {
  const usa = deporte() === 'usa';
  const caja = $('[data-posiciones]');
  let rows;
  try { rows = await datos(usa ? 'usa/posiciones' : 'posiciones'); } catch (e) { errorEn(caja, e, vistaPosiciones); return; }
  const ligas = [...new Set(rows.map((r) => r.liga))].sort((a, b) => (usa ? (nomLiga(a)).localeCompare(nomLiga(b)) : a.localeCompare(b)));
  if (!ligas.length) { caja.replaceChildren(el('div', 'vacio', 'Todavía no hay tablas de posiciones.')); return; }
  let { pliga = '', ptipo = '' } = estado();
  // fútbol (9-dic-2026): tipo de competencia y luego la liga o copa de ese tipo (una tabla a la vez, sin «Todas»)
  const st = $('#p-tipo');
  st.closest('.campo').hidden = usa;
  if (!usa && ptipo && !ligas.some((l) => categoria(l) === ptipo)) ptipo = '';
  const visibles = usa || !ptipo ? ligas : ligasDeTipo(ligas, ptipo);
  if (!visibles.includes(pliga)) pliga = usa ? (ligas.includes('NBA') ? 'NBA' : ligas[0]) : (visibles.includes('Liga MX') ? 'Liga MX' : visibles[0]);
  if (!usa) {
    ptipo = categoria(pliga);
    opcionesTipo(st, ligas, false); st.value = ptipo;
    st.onchange = () => navegar({ ptipo: st.value, pliga: '' });
  }
  const sl = $('#p-liga');
  sl.replaceChildren(...(usa ? ligas : ligasDeTipo(ligas, ptipo)).map((l) => { const o = new Option(usa ? nomLiga(l) : l, l); o.selected = l === pliga; return o; }));
  sl.onchange = () => navegar({ pliga: sl.value });
  const de = rows.filter((r) => r.liga === pliga);
  const out = [];
  const grupos = [...new Set(de.map((r) => r.grupo || ''))];
  const hay = (k) => de.some((r) => r[k] != null && r[k] !== 0 && r[k] !== '');
  const cols = usa
    ? [['PJ', 'pj'], ['G', 'g'], ['P', 'p'], ...(hay('e') ? [['E', 'e']] : []), ...(hay('otl') ? [['PT', 'otl']] : []),
       ...(hay('pts') ? [['Pts', 'pts', true]] : [['%', 'pct', true]]), ...(hay('conf_rec') ? [['Conf.', 'conf_rec']] : []),
       ['PF', 'pf'], ['PC', 'pc'], ['Dif', 'dif'], ...(hay('jd') ? [['JD', 'jd']] : [])]
    : [['PJ', 'pj'], ['G', 'g'], ['E', 'e'], ['P', 'p'], ['GF', 'gf'], ['GC', 'gc'], ['DG', 'dg'], ['Pts', 'pts', true]];
  const valor = (r, k) => (k === 'pct' ? (r.pct ?? 0).toFixed(3).replace(/^0/, '') : k === 'dif' || k === 'dg' ? `${r[k] > 0 ? '+' : ''}${r[k]}` : r[k] ?? '');
  for (const gr of grupos) {
    if (gr) out.push(el('h2', 'dia', gr));
    const wrap = el('div', 'tablewrap');
    const t = el('table', 'tabla-pos');
    const head = el('tr');
    head.append(el('th', 'num', '#'), el('th', null, 'Equipo'), ...cols.map(([n, , f]) => el('th', `num${f ? ' fuerte' : ''}`, n)), el('th', 'col-forma', 'Forma'));
    head.querySelectorAll('th').forEach((x) => { x.scope = 'col'; });
    const thead = el('thead'); thead.append(head);
    const tb = el('tbody');
    for (const r of de.filter((x) => (x.grupo || '') === gr).sort((a, b) => a.pos - b.pos)) {
      const tr = el('tr');
      const th = el('th', 'eq'); th.scope = 'row';
      const z = el('span', 'zona'); if (r.zona_color) z.style.setProperty('--z', r.zona_color); if (r.zona) z.title = r.zona; else z.classList.add('zona--sin');
      const dentro = el('span', 'eq__in'); dentro.append(z, document.createTextNode(r.equipo)); th.append(dentro);
      const tdF = el('td', 'col-forma'); tdF.append(forma(r.forma));
      tr.append(el('td', 'num', r.pos), th, ...cols.map(([, k, f]) => el('td', `num${f ? ' fuerte' : ''}`, valor(r, k))), tdF);
      tb.append(tr);
    }
    t.append(thead, tb); wrap.append(t); out.push(wrap);
  }
  const zonas = [...new Map(de.filter((r) => r.zona).map((r) => [r.zona, r.zona_color])).entries()];
  if (zonas.length) {
    const ley = el('ul', 'leyenda-zonas');
    zonas.forEach(([n, c]) => { const li = el('li'); const z = el('span', 'zona'); z.style.setProperty('--z', c); li.append(z, document.createTextNode(n)); ley.append(li); });
    out.push(ley);
  }
  $('[data-p-meta]').textContent = `${de.length} equipos`;
  caja.replaceChildren(...out);
}

function pintar() {
  const dep = deporte();
  document.querySelectorAll('[data-dep]').forEach((a) => (a.dataset.dep === dep ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')));
  const bloqueado = dep === 'usa' && !VIP && estado().vista !== 'mis';
  $('[data-bloqueo]').hidden = !bloqueado;
  $('.tabs').hidden = bloqueado;
  $('[data-h-rend]').textContent = dep === 'usa' ? 'Acierto por liga' : 'Error por liga';
  $('[data-p-rend]').textContent = dep === 'usa' ? 'Acierto del favorito y de la recomendación del día en la temporada.' : 'RPS de lo publicado antes de cada partido. Menos es mejor.';
  const VISTAS = dep === 'usa'
    ? { partidos: partidosUsa, analisis: analisisUsa, parlays: parlaysUsa, resultados: resultadosUsa, posiciones: vistaPosiciones, mis: vistaMis, armar: () => vistaArmar('usa'), tendencias: vistaTendUsa }
    : { partidos: vistaPartidos, analisis: vistaAnalisis, parlays: vistaParlays, resultados: vistaResultados, posiciones: vistaPosiciones, mis: vistaMis, armar: () => vistaArmar('futbol'), tendencias: vistaTendencias };
  $('[data-tend-fut]').hidden = dep === 'usa'; $('[data-tend-usa]').hidden = dep !== 'usa';
  const v = VISTAS[estado().vista] ? estado().vista : 'partidos';
  const sinPlan = !bloqueado && !permitida(v);
  const pb = $('[data-plan-bloqueo]');
  pb.hidden = !sinPlan;
  if (sinPlan) {
    const min = PLAN_MIN[v];
    $('[data-plan-bloqueo-titulo]').textContent = `Solo con el plan ${NOMBRE_PLAN[min]}${min === 'avanzada' ? ' o VIP' : ''}`;
    $('[data-plan-bloqueo-texto]').textContent = `${QUE_ES[v]} vienen en el plan ${NOMBRE_PLAN[min]}: ${PRECIO_PLAN[min]}.`;
    $('[data-plan-bloqueo-boton]').href = `cuenta.html?plan=${min}`;
    $('[data-plan-bloqueo-boton]').textContent = `Pasarme a ${NOMBRE_PLAN[min]}`;
  }
  document.querySelectorAll('[data-panel]').forEach((s) => { s.hidden = bloqueado || sinPlan || s.dataset.panel !== v; });
  document.querySelectorAll('[data-vista]').forEach((a) => (a.dataset.vista === v ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')));
  const actual = document.querySelector('.tabs [aria-current="page"]');
  const tabs = actual?.parentElement;
  if (tabs && tabs.scrollWidth > tabs.clientWidth) tabs.scrollTo({ left: actual.offsetLeft - tabs.offsetLeft - 16, behavior: 'instant' });
  if (!bloqueado && !sinPlan) VISTAS[v]();
}
document.querySelectorAll('[data-dep]').forEach((a) => a.addEventListener('click', (e) => {
  e.preventDefault();
  navegar({ dep: a.dataset.dep === 'usa' ? 'usa' : '', liga: '', dia: '', p: '', aliga: '', afecha: '', enc: '', rliga: '', rdia: '', pliga: '', tipo: '', rtipo: '', atipo: '', ptipo: '' });
}));
pintar();
