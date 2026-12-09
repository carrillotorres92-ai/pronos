// Generador de parlays con reglas por plan: Básica hasta 4 ligas de fútbol, Avanzada cualquier liga de fútbol,
// VIP cualquier liga de fútbol y de NBA, NFL, NHL, MLB, Liga Mexicana del Pacífico y NCAA. Arma 3 combinaciones (riesgo bajo, medio y alto)
// de 5 selecciones, una por partido (o varias del mismo partido si eliges pocos), con la mejor opción del modelo.
import { el, pct, fechaCorta, justo, lineaMomios } from './supa.js';
import { descargarParlayImagen } from './parlays_img.js';
import { CATEGORIAS, categoria } from './categorias.js';

const $ = (s, r = document) => r.querySelector(s);
const LIGAS_USA = { NBA: 'NBA', NFL: 'NFL', NHL: 'NHL', MLB: 'MLB', LMP: 'Liga Mexicana del Pacífico', NCAAM: 'NCAA varonil', NCAAW: 'NCAA femenil', LMP: 'Liga Mexicana del Pacífico' };
const BANDAS = [['Riesgo bajo', 'bajo', 0.78, 0.93], ['Riesgo medio', 'medio', 0.62, 0.78], ['Riesgo alto', 'alto', 0.48, 0.62]];
const GRUPOS_F = new Set(['Resultado', 'Doble oportunidad', 'Goles', 'Ambos marcan', 'Goles por equipo', 'Hándicap', 'Córners', 'Tiros a puerta', 'Amarillas', '1er tiempo', '2º tiempo', 'Córners por equipo']);
const GRUPOS_U = new Set(['Ganador', 'Hándicap', 'Total de puntos', 'Total de goles', 'Puntos por equipo']);
const LIMITE_BASICA = 4;
// Tipos de mercado que el usuario puede elegir (25-nov-2026): máximo 3, o «General» (todos).
const TIPOS_F = [['Resultado', ['Resultado', 'Doble oportunidad']], ['Hándicap', ['Hándicap']], ['Goles', ['Goles']],
  ['Ambos marcan', ['Ambos marcan']], ['Goles por equipo', ['Goles por equipo']], ['1er y 2º tiempo', ['1er tiempo', '2º tiempo']],
  ['Córners', ['Córners']], ['Córners por equipo', ['Córners por equipo']], ['Tarjetas', ['Amarillas']],
  ['Tiros a puerta', ['Tiros a puerta']], ['Jugadores', ['Jugadores']]];
const TIPOS_U = [['Ganador', ['Ganador']], ['Hándicap', ['Hándicap']], ['Totales', ['Total de puntos', 'Total de goles']],
  ['Por equipo', ['Puntos por equipo']]];
const MAX_TIPOS = 3;
let cache = null; // candidatos de la sesión (se leen una vez)

let ctx = null; // { datos, plan }
export function iniciarMis(c) { ctx = c; }

function reglas() {
  if (ctx.plan === 'basica') return { usa: false, max: LIMITE_BASICA, texto: `Plan Básica: elige hasta ${LIMITE_BASICA} ligas o competiciones de fútbol.` };
  if (ctx.plan === 'avanzada') return { usa: false, max: Infinity, texto: 'Plan Avanzada: cualquier liga o competición de fútbol.' };
  return { usa: true, max: Infinity, texto: 'Plan VIP: cualquier liga o competición, de fútbol y de NBA, NFL, NHL, MLB, Liga Mexicana del Pacífico y NCAA.' };
}

const sel = (dep, x, grupo, mercado, prob, base, partido, m = {}) =>
  ({ dep, partido_id: x.id, liga: x.liga, fecha: x.fecha, hora: x.hora, partido, grupo, mercado, prob, base, caliente: m.caliente, playdoit: m.playdoit });

async function candidatos() {
  if (cache) return cache;
  const ahora = Date.now(), hasta = ahora + 4 * 864e5;
  const enVentana = (x) => { const t = new Date(`${x.fecha}T${x.hora || '23:59'}:00-06:00`).getTime(); return t > ahora && t <= hasta; };
  const out = [];
  const [ps, ms, js] = await Promise.all([ctx.datos('partidos'), ctx.datos('mercados'), ctx.datos('jugadores').catch(() => [])]);
  const porId = new Map(ps.filter(enVentana).map((x) => [x.id, x]));
  const nombre = (x) => `${x.local} vs ${x.visitante}`;
  for (const m of ms) {
    const x = porId.get(m.id);
    if (x && GRUPOS_F.has(m.grupo) && m.base != null) out.push(sel('futbol', x, m.grupo, m.mercado, m.prob, m.base, nombre(x), m));
  }
  // jugadores con titularidad probable; la base es el promedio de ese mercado entre todos los jugadores
  const media = (k) => { const v = js.map((j) => j[k]).filter((p) => p != null); return v.reduce((a, b) => a + b, 0) / (v.length || 1); };
  const bA = media('p_anota'), bT = media('p_tiro_puerta');
  for (const j of js) {
    const x = porId.get(j.id);
    if (!x || (j.p_titular ?? 0) < 0.75 || j.posicion === 'Portero') continue;
    if (j.p_anota != null) out.push(sel('futbol', x, 'Jugadores', `${j.jugador} anota (si es titular)`, j.p_anota, bA, nombre(x)));
    if (j.p_tiro_puerta != null) out.push(sel('futbol', x, 'Jugadores', `${j.jugador}: 1 o más tiros a puerta (si es titular)`, j.p_tiro_puerta, bT, nombre(x)));
  }
  if (reglas().usa) {
    try {
      const [ju, mu] = await Promise.all([ctx.datos('usa/juegos'), ctx.datos('usa/mercados')]);
      const pj = new Map(ju.filter(enVentana).map((x) => [x.id, x]));
      for (const m of mu) {
        const x = pj.get(m.id);
        if (x && GRUPOS_U.has(m.grupo) && m.base != null) out.push(sel('usa', x, m.grupo, m.mercado, m.prob, m.base, `${x.visitante} @ ${x.local}`));
      }
    } catch { /* sin datos de EE. UU.: el generador sigue con fútbol */ }
  }
  cache = out;
  return out;
}

const ligasElegidas = () => new Set([...document.querySelectorAll('[data-gen-ligas] input:checked')].map((i) => i.value));
const partidosElegidos = () => new Set([...document.querySelectorAll('[data-gen-partidos] input:checked')].map((i) => i.value));
const tiposElegidos = () => [...document.querySelectorAll('[data-gen-mercados] input:checked')].map((i) => i.value);

/** Partidos de las ligas elegidas (próximos 4 días) y tipos de mercado; se rehace al cambiar de ligas. */
async function pintarFiltros() {
  const caja = $('[data-gen-filtros]'), cp = $('[data-gen-partidos]'), cm = $('[data-gen-mercados]');
  const ligas = ligasElegidas();
  if (!ligas.size) { caja.hidden = true; cp.replaceChildren(); cm.replaceChildren(); return; }
  let cands = [];
  try { cands = await candidatos(); } catch { /* sin datos */ }
  const antesP = partidosElegidos(), antesT = new Set(tiposElegidos());
  const porPartido = new Map();
  for (const c of cands) if (ligas.has(`${c.dep}|${c.liga}`) && !porPartido.has(c.partido_id)) porPartido.set(c.partido_id, c);
  const fsP = el('fieldset', 'gen__grupo gen__partidos');
  fsP.append(el('legend', null, 'Partidos (opcional)'),
    el('p', 'nota', porPartido.size ? 'Si no eliges ninguno, el parlay usa todos los partidos de las ligas elegidas.' : 'Las ligas elegidas no tienen partidos en los próximos 4 días.'));
  const lista = [...porPartido.values()].sort((a, b) => `${a.fecha}${a.hora}`.localeCompare(`${b.fecha}${b.hora}`) || a.liga.localeCompare(b.liga));
  for (const liga of [...new Set(lista.map((c) => c.liga))]) {
    const g = el('div', 'gen__liga-partidos');
    g.append(el('b', null, LIGAS_USA[liga] ?? liga));
    for (const c of lista.filter((x) => x.liga === liga)) {
      const lab = el('label', 'gen__liga'); const i = el('input'); i.type = 'checkbox'; i.value = c.partido_id; i.checked = antesP.has(c.partido_id);
      lab.append(i, document.createTextNode(` ${c.partido}`), el('small', null, ` ${fechaCorta(c.fecha)}${c.hora ? ` ${c.hora}` : ''}`));
      g.append(lab);
    }
    fsP.append(g);
  }
  cp.replaceChildren(fsP);
  const deps = new Set([...ligas].map((v) => v.split('|')[0]));
  const tipos = [...(deps.has('futbol') ? TIPOS_F : []), ...(deps.has('usa') ? TIPOS_U.filter(([n]) => !(deps.has('futbol') && n === 'Hándicap')) : [])];
  const fsM = el('fieldset', 'gen__grupo gen__tipos');
  fsM.append(el('legend', null, `Mercados (hasta ${MAX_TIPOS})`), el('p', 'nota', '«General» usa todos los mercados.'));
  const gen = el('label', 'gen__liga'); const ig = el('input'); ig.type = 'checkbox'; ig.value = 'General'; ig.checked = !antesT.size || antesT.has('General');
  gen.append(ig, document.createTextNode(' General')); fsM.append(gen);
  for (const [n] of tipos) {
    const lab = el('label', 'gen__liga'); const i = el('input'); i.type = 'checkbox'; i.value = n; i.checked = antesT.has(n) && !ig.checked;
    lab.append(i, document.createTextNode(` ${n}`)); fsM.append(lab);
  }
  const ajustar = (e) => {
    const t = e?.target;
    if (t?.value === 'General' && t.checked) fsM.querySelectorAll('input:not([value="General"])').forEach((i) => { i.checked = false; });
    if (t && t.value !== 'General' && t.checked) ig.checked = false;
    const n = fsM.querySelectorAll('input:not([value="General"]):checked').length;
    if (!n) ig.checked = true;
    fsM.querySelectorAll('input:not([value="General"]):not(:checked)').forEach((i) => { i.disabled = n >= MAX_TIPOS; });
  };
  fsM.addEventListener('change', ajustar); ajustar();
  cm.replaceChildren(fsM);
  caja.hidden = false;
}

/** Una selección por partido, máximo 2 del mismo tipo, 5 en total, siempre dentro de la banda de riesgo.
 * 27-nov-2026: si el usuario eligió partidos y no alcanzan para 5 (p. ej. uno solo), se completan con otros mercados
 * de esos mismos partidos (parlay del mismo partido), sin repetir tipo de mercado dentro de un partido.
 * Cada clic sale distinto: se sortean los partidos y la opción de cada uno, con más peso a los de más ventaja
 * del modelo sobre lo normal, y se evita repetir la combinación anterior de ese nivel. */
const anteriores = {};
function armar(cands, lo, hi, riesgo, maxGrupo = 2, mismoPartido = false) {
  const porPartido = new Map();
  for (const c of cands) if (c.prob >= lo && c.prob < hi) porPartido.set(c.partido_id, [...(porPartido.get(c.partido_id) ?? []), c]);
  const ventaja = (c) => Math.max(0.005, c.prob - c.base + 0.03);
  const sorteo = (v) => -Math.log(Math.random()) / ventaja(v); // muestreo ponderado: más ventaja, más probable salir primero
  const intento = () => {
    // cada opción recibe un solo número al azar (ponderado), y con él se ordena: dentro del partido y entre partidos
    const conClave = (v) => v.map((c) => ({ c, k: sorteo(c) })).sort((a, b) => a.k - b.k);
    const partidos = [...porPartido.values()].map(conClave).sort((a, b) => a[0].k - b[0].k).map((v) => v.map((x) => x.c));
    const elegidas = [], porGrupo = {};
    for (const v of partidos) {
      const c = v.find((s) => (porGrupo[s.grupo] ?? 0) < maxGrupo);
      if (!c) continue;
      elegidas.push(c); porGrupo[c.grupo] = (porGrupo[c.grupo] ?? 0) + 1;
      if (elegidas.length === 5) break;
    }
    if (mismoPartido && elegidas.length < 5) {
      const tipoEn = new Set(elegidas.map((c) => `${c.partido_id}|${c.grupo}`));
      for (const v of partidos) {
        for (const c of v) {
          if (elegidas.length === 5) break;
          const k = `${c.partido_id}|${c.grupo}`;
          if (tipoEn.has(k)) continue;
          elegidas.push(c); tipoEn.add(k);
        }
      }
    }
    return elegidas;
  };
  const firma = (sels) => sels.map((s) => `${s.partido_id}|${s.mercado}`).sort().join('#');
  let mejor = intento();
  for (let i = 0; i < 12 && firma(mejor) === anteriores[riesgo]; i++) mejor = intento();
  anteriores[riesgo] = firma(mejor);
  return mejor;
}

async function pintarGenerador() {
  const caja = $('[data-gen-ligas]');
  const r = reglas();
  $('[data-gen-reglas]').textContent = r.texto;
  if (caja.dataset.listo) return;
  caja.dataset.listo = '1';
  let ligas = [];
  try { ligas = [...new Set((await ctx.datos('partidos')).map((x) => x.liga))].sort().map((l) => ['futbol', l, l]); } catch { /* sin datos */ }
  if (r.usa) { try { ligas.push(...[...new Set((await ctx.datos('usa/juegos')).map((x) => x.liga))].sort().map((l) => ['usa', l, LIGAS_USA[l] ?? l])); } catch { /* sin datos */ } }
  const grupo = (titulo, dep, cat) => {
    const fs = el('fieldset', 'gen__grupo'); fs.append(el('legend', null, titulo));
    for (const [d, l, nombre] of ligas.filter((x) => x[0] === dep && (!cat || categoria(x[1]) === cat))) {
      const lab = el('label', 'gen__liga'); const i = el('input'); i.type = 'checkbox'; i.value = `${d}|${l}`;
      lab.append(i, document.createTextNode(` ${nombre}`)); fs.append(lab);
    }
    return fs;
  };
  // fútbol en tres grupos: ligas profesionales, copas y divisiones inferiores (9-dic-2026)
  caja.replaceChildren(...CATEGORIAS.filter(([k]) => ligas.some((x) => x[0] === 'futbol' && categoria(x[1]) === k))
    .map(([k, titulo]) => grupo(`Fútbol: ${titulo.toLowerCase()}`, 'futbol', k)));
  if (r.usa) caja.append(grupo('NBA, NFL, NHL, MLB, Liga Mexicana del Pacífico y NCAA', 'usa'));
  caja.addEventListener('change', () => {
    const n = caja.querySelectorAll('input:checked').length;
    caja.querySelectorAll('input:not(:checked)').forEach((i) => { i.disabled = n >= r.max; });
    $('[data-gen-cuenta]').textContent = r.max < Infinity ? `${n} de ${r.max} elegidas` : `${n} elegidas`;
    pintarFiltros();
  });
  $('[data-gen-btn]').addEventListener('click', generar);
  // 27-nov-2026: «Seleccionar todas las ligas», solo para Avanzada y VIP (Básica tiene tope de ligas)
  if (r.max === Infinity) {
    const todas = el('button', 'btn btn--quiet', 'Seleccionar todas las ligas'); todas.type = 'button';
    todas.addEventListener('click', () => {
      caja.querySelectorAll('input').forEach((i) => { i.checked = true; i.disabled = false; });
      caja.dispatchEvent(new Event('change'));
    });
    $('[data-gen-limpiar]').before(todas);
  }
  $('[data-gen-limpiar]').addEventListener('click', () => {
    caja.querySelectorAll('input').forEach((i) => { i.checked = false; i.disabled = false; });
    $('[data-gen-cuenta]').textContent = '';
    $('[data-gen-ayuda]').textContent = '';
    $('[data-gen-out]').replaceChildren();
    for (const k of Object.keys(anteriores)) delete anteriores[k];
    pintarFiltros();
  });
}

async function generar() {
  const out = $('[data-gen-out]'), ayuda = $('[data-gen-ayuda]');
  const elegidas = new Set([...document.querySelectorAll('[data-gen-ligas] input:checked')].map((i) => i.value));
  if (!elegidas.size) { ayuda.textContent = 'Elige al menos una liga o competición.'; return; }
  ayuda.textContent = 'Armando tus combinaciones…';
  let cands;
  try { cands = (await candidatos()).filter((c) => elegidas.has(`${c.dep}|${c.liga}`)); }
  catch { ayuda.textContent = 'No se pudieron leer los pronósticos.'; return; }
  const partidos = partidosElegidos();
  if (partidos.size) cands = cands.filter((c) => partidos.has(c.partido_id));
  const tipos = tiposElegidos().filter((t) => t !== 'General');
  if (tipos.length) {
    const grupos = new Set([...TIPOS_F, ...TIPOS_U].filter(([n]) => tipos.includes(n)).flatMap(([, g]) => g));
    cands = cands.filter((c) => grupos.has(c.grupo));
  }
  // con mercados elegidos, el tope «2 del mismo tipo» no aplica (si eliges solo córners, todas son de córners)
  const maxGrupo = tipos.length ? 5 : 2;
  const res = BANDAS.map(([nombre, riesgo, lo, hi]) => ({ nombre, riesgo, sels: armar(cands, lo, hi, riesgo, maxGrupo, partidos.size > 0) })).filter((p) => p.sels.length >= 2);
  out.replaceChildren();
  if (!res.length) { ayuda.textContent = partidos.size || tipos.length ? 'Con esos partidos y mercados no hay selecciones suficientes en ningún nivel de riesgo. Agrega partidos o mercados.' : 'Con esas ligas no hay partidos suficientes en los próximos 4 días. Agrega otra liga.'; return; }
  ayuda.textContent = res.some((p) => p.sels.length < 5) ? 'Algunas combinaciones tienen menos de 5 selecciones: no hay más opciones para ese nivel de riesgo.' : '';
  for (const p of res) {
    const c = el('article', `pantalla generado generado--${p.riesgo}`);
    const pr = p.sels.reduce((a, s) => a * s.prob, 1);
    c.append(el('h3', null, p.nombre), el('p', 'boleto__total', `${pct(pr)} de acertar las ${p.sels.length}. Momio justo ${justo(pr)}.`));
    const ol = el('ol', 'boleto__lista');
    for (const s of p.sels) {
      const li = el('li');
      li.append(el('span', 'sel', `${s.mercado}, ${pct(s.prob)}`),
        el('small', null, `${s.partido}. ${LIGAS_USA[s.liga] ?? s.liga}, ${fechaCorta(s.fecha)}${s.hora ? ` ${s.hora}` : ''}. ${lineaMomios(s.prob, s.caliente, s.playdoit)}`));
      ol.append(li);
    }
    c.append(ol);
    if (new Set(p.sels.map((s) => s.partido_id)).size < p.sels.length) {
      c.append(el('p', 'nota', 'Incluye varias selecciones del mismo partido: se relacionan entre sí, así que la probabilidad conjunta es aproximada.'));
    }
    if (ctx.admin) c.append(botonImagen(p));
    out.append(c);
  }
  out.append(el('p', 'nota', 'Cada vez que tocas «Generar Parlay» salen combinaciones nuevas dentro del mismo nivel de riesgo. Probabilidades del modelo, no consejo de apuesta. Las selecciones de jugador cuentan solo si es titular.'));
}

// 27-nov-2026: descarga en imagen (formato de los parlays del día) solo para la cuenta admin@admin.com.
const CAJAS = {
  futbol: [['Resultado', ['Resultado', 'Doble oportunidad']], ['Goles', ['Goles', 'Goles por equipo', 'Ambos marcan']],
    ['Córners', ['Córners', 'Córners por equipo']], ['Tarjetas', ['Amarillas']]],
  usa: [['Ganador', ['Ganador']], ['Hándicap', ['Hándicap']], ['Total', ['Total de puntos', 'Total de goles']], ['Por equipo', ['Puntos por equipo']]],
};
/** Mismas cajas que los parlays del día: la mejor opción (55–93 %) de cada tipo en el partido, sin repetir la principal. */
function cajasDe(s) {
  const ms = (cache || []).filter((c) => c.partido_id === s.partido_id && c.mercado !== s.mercado && c.prob >= 0.55 && c.prob <= 0.93
    && !c.mercado.startsWith('Total de goles'));
  const punt = (c) => [c.prob - c.base >= 0.03 ? 1 : 0, 2 * c.prob - c.base];
  const mejor = (a, b) => { const x = punt(a), y = punt(b); return x[0] !== y[0] ? x[0] > y[0] : x[1] >= y[1]; };
  const out = [];
  for (const [titulo, grupos] of CAJAS[s.dep] || []) {
    const c = ms.filter((m) => grupos.includes(m.grupo)).reduce((a, b) => (a && mejor(a, b) ? a : b), null);
    if (c) out.push([titulo, c.mercado, c.prob]);
  }
  return out;
}
function botonImagen(p) {
  const b = el('button', 'btn btn--quiet', 'Descargar imagen'); b.type = 'button';
  b.addEventListener('click', () => descargarParlayImagen({
    nombre: p.nombre, riesgo: p.riesgo, titulo: 'Mi parlay',
    // nombre propio y con hora para que no se confunda con la imagen del parlay del día ni se sobrescriba
    archivo: `pixelpicks-mi-parlay-${p.riesgo}-${new Date().toISOString().slice(0, 19).replace(/[-:T]/g, '')}.png`,
    selecciones: p.sels.map((s) => ({ partido: s.partido, liga: s.liga, fecha: s.fecha, hora: s.hora, seleccion: s.mercado, prob: s.prob, caliente: s.caliente, playdoit: s.playdoit, cajas: cajasDe(s) })),
  }, (l) => LIGAS_USA[l] ?? l, b));
  return b;
}

export function vistaMis() { pintarGenerador(); }
