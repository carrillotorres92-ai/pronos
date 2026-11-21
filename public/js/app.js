import { DEMO, usuario, suscripcion, cargar, salir, el, pct, fechaCorta } from './supa.js';
import { dibujarParlays } from './parlays.js';

const $ = (s) => document.querySelector(s);

// acceso: sesión y plan activo (en producción, además, el bucket privado rechaza a quien no paga)
const u = await usuario();
if (!u) { location.replace('entrar.html?next=app.html'); await new Promise(() => {}); }
const sub = await suscripcion();
if (!sub?.activo) { location.replace('cuenta.html'); await new Promise(() => {}); }
if (DEMO) $('[data-demo]').hidden = false;
$('[data-salir]').addEventListener('click', async () => { await salir(); location.href = './'; });

// estado en la URL: vista, liga, día y partido
const estado = () => Object.fromEntries(new URLSearchParams(location.search));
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
  d.append(el('p', null, e.sinAcceso ? 'Tu plan no está activo, así que los datos no se pueden leer.' : `No se pudieron cargar los datos. ${e.message}`));
  const b = el('button', 'btn btn--quiet', e.sinAcceso ? 'Ir a mi cuenta' : 'Reintentar');
  b.type = 'button';
  b.addEventListener('click', () => (e.sinAcceso ? (location.href = 'cuenta.html') : reintentar()));
  d.append(b);
  caja.replaceChildren(d);
}

const cache = {};
const datos = (n) => (cache[n] ??= cargar(n).catch((e) => { delete cache[n]; throw e; }));


// ---------- partidos ----------
function elegir(id) {
  navegar({ p: id });
  if (matchMedia('(max-width: 60rem)').matches) requestAnimationFrame(() => [data-ficha].scrollIntoView({ block: 'start' }));
}

function hp(p1, px, p2, etiqueta) {
  const h = el('div', 'hp');
  h.setAttribute('role', 'img');
  h.setAttribute('aria-label', etiqueta);
  for (const [c, v] of [['p1', p1], ['px', px], ['p2', p2]]) { const s = el('span', c); s.style.setProperty('--w', `${(v * 100).toFixed(1)}%`); h.append(s); }
  return h;
}

async function vistaPartidos() {
  const caja = $('[data-lista]');
  let ps;
  try { ps = await datos('partidos'); } catch (e) { errorEn(caja, e, vistaPartidos); return; }
  const { liga = '', dia = '', p = '' } = estado();

  const sl = $('#f-liga'), sd = $('#f-dia');
  if (sl.options.length === 1) {
    [...new Set(ps.map((x) => x.liga))].sort().forEach((l) => sl.append(new Option(l, l)));
    [...new Set(ps.map((x) => x.fecha))].sort().forEach((d) => sd.append(new Option(fechaCorta(d), d)));
    sl.addEventListener('change', () => navegar({ liga: sl.value, p: '' }));
    sd.addEventListener('change', () => navegar({ dia: sd.value, p: '' }));
  }
  sl.value = liga; sd.value = dia;

  const lista = ps.filter((x) => (!liga || x.liga === liga) && (!dia || x.fecha === dia));
  $('[data-conteo]').textContent = `${lista.length} partidos`;
  if (!lista.length) {
    const v = el('div', 'vacio');
    v.append(el('p', null, 'No hay partidos con esos filtros en los próximos 7 días.'));
    const b = el('button', 'btn btn--quiet', 'Quitar filtros'); b.type = 'button';
    b.addEventListener('click', () => navegar({ liga: '', dia: '' }));
    v.append(b); caja.replaceChildren(v); return;
  }

  const t = el('table', 'lista');
  t.innerHTML = '<thead><tr><th scope="col">Cuándo</th><th scope="col">Partido</th><th scope="col" class="mini">1X2</th><th scope="col" class="num">Favorito</th><th scope="col" class="num">Momio justo</th></tr></thead>';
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
    tr.append(td1, th, tdm, el('td', 'num', `${fav[0]} ${pct(fav[1])}`), el('td', 'num fig', (1 / fav[1]).toFixed(2)));
    tr.addEventListener('click', (e) => { if (e.target.tagName !== 'BUTTON') elegir(x.id); });
    tb.append(tr);
  }
  t.append(tb); caja.replaceChildren(t);
  ficha(ps.find((x) => x.id === p));
}

async function ficha(x) {
  const f = $('[data-ficha]');
  if (!x) { f.replaceChildren(el('p', 'nota', 'Elige un partido de la lista para ver su ficha: el 1X2, los goles esperados y cada mercado con su momio justo.')); return; }
  f.replaceChildren(el('p', 'nota', `${x.liga}, ${fechaCorta(x.fecha)} ${x.hora ?? ''}`), el('h2', null, `${x.local} vs ${x.visitante}`),
    hp(x.p_local_aj, x.p_empate_aj, x.p_visita_aj, `${x.local} ${pct(x.p_local_aj)}, empate ${pct(x.p_empate_aj)}, ${x.visitante} ${pct(x.p_visita_aj)}`));
  const lab = el('div', 'hp__lab');
  lab.append(el('span', null, `${x.local} ${pct(x.p_local_aj)}`), el('span', null, `Empate ${pct(x.p_empate_aj)}`), el('span', null, `${x.visitante} ${pct(x.p_visita_aj)}`));
  const figs = el('dl', 'figs');
  for (const [k, v] of [['Goles esperados', `${x.goles_local?.toFixed(1)} a ${x.goles_visita?.toFixed(1)}`], ['Más de 2.5', pct(x.over_2_5)], ['Ambos marcan', pct(x.ambos_marcan)]]) {
    const d = el('div'); d.append(el('dt', null, k), el('dd', null, v)); figs.append(d);
  }
  f.append(lab, figs);
  if (x.nota) f.append(el('p', 'nota', x.nota));
  const sc = el('div', 'ficha__scroll'); sc.append(el('div', 'esqueleto'));
  f.append(sc);
  try {
    const ms = (await datos('mercados')).filter((m) => m.id === x.id);
    sc.replaceChildren();
    const grupos = Map.groupBy ? Map.groupBy(ms, (m) => m.grupo) : ms.reduce((g, m) => g.set(m.grupo, [...(g.get(m.grupo) ?? []), m]), new Map());
    for (const [g, filas] of grupos) {
      const box = el('div', 'grupo'); box.append(el('h3', null, g));
      const t = el('table'); const tb = el('tbody');
      for (const m of filas) {
        const tr = el('tr'); const th = el('th', null, m.mercado); th.scope = 'row';
        tr.append(th, el('td', 'num', pct(m.prob)), el('td', 'num fig', m.cuota_justa?.toFixed(2) ?? ''));
        tb.append(tr);
      }
      t.append(tb); box.append(t); sc.append(box);
    }
    if (!ms.length) sc.append(el('p', 'nota', 'Este partido todavía no tiene mercados calculados.'));
  } catch (e) { errorEn(sc, e, () => ficha(x)); }
}

// ---------- parlays ----------
async function vistaParlays() {
  const caja = $('[data-parlays]');
  try { const d = await datos('parlays'); dibujarParlays(caja, d.parlays); }
  catch (e) { errorEn(caja, e, vistaParlays); }
}

// ---------- resultados ----------
async function vistaResultados() {
  const ayer = $('[data-ayer]'), rend = $('[data-rendimiento]');
  try {
    const rs = await datos('resultados');
    if (!rs.length) { ayer.replaceChildren(el('div', 'vacio', 'Ayer no hubo partidos evaluados.')); }
    else {
      const t = el('table');
      t.innerHTML = '<thead><tr><th scope="col">Partido</th><th scope="col" class="num">Final</th><th scope="col">El modelo daba</th><th scope="col">¿Acertó?</th></tr></thead>';
      const tb = el('tbody');
      for (const r of rs) {
        const tr = el('tr'); const th = el('th', null, r.partido); th.scope = 'row';
        tr.append(th, el('td', 'num fig', r.marcador), el('td', null, `${r.ganador_previsto} ${pct(r.prob_ganador_previsto)}`), el('td', null, r.acierto_ganador ? 'Sí' : `No, ${r.ganador_real}`));
        tb.append(tr);
      }
      t.append(tb); ayer.replaceChildren(t);
    }
  } catch (e) { errorEn(ayer, e, vistaResultados); }
  try {
    const rd = (await datos('rendimiento')).filter((r) => r.partidos >= 15);
    const t = el('table');
    t.innerHTML = '<thead><tr><th scope="col">Liga</th><th scope="col" class="num">Partidos</th><th scope="col" class="num">Publicado</th><th scope="col" class="num">Casas</th></tr></thead>';
    const tb = el('tbody');
    for (const r of rd) {
      const tr = el('tr'); const th = el('th', null, r.liga); th.scope = 'row';
      tr.append(th, el('td', 'num', r.partidos), el('td', 'num fig', r.rps_final?.toFixed(3)), el('td', 'num', r.rps_mercado != null ? r.rps_mercado.toFixed(3) : 'sin cuotas'));
      tb.append(tr);
    }
    t.append(tb); rend.replaceChildren(t);
  } catch (e) { errorEn(rend, e, vistaResultados); }
}

// ---------- análisis ----------
const limpio = (t) => String(t ?? '').replace(/\s·\s/g, ', ');
async function vistaAnalisis() {
  const caja = $('[data-analisis]');
  let rows;
  try { rows = await datos('analisis'); } catch (e) { errorEn(caja, e, vistaAnalisis); return; }
  const ms = rows.filter((r) => r.tipo === 'partido' || r.tipo === 'previa')
    .sort((a, b) => a.orden_liga - b.orden_liga || (a.tipo === b.tipo ? 0 : a.tipo === 'partido' ? -1 : 1) || `${a.fecha}${a.hora}`.localeCompare(`${b.fecha}${b.hora}`));
  if (!ms.length) { const v = el('div', 'vacio'); v.append(el('p', null, 'Todavía no hay análisis publicado para los próximos partidos.')); caja.replaceChildren(v); return; }
  const ligas = [...new Set(ms.map((r) => r.liga))];
  let { aliga = '', enc = '' } = estado();
  if (!ligas.includes(aliga)) aliga = ligas[0];
  const clave = (r) => `${r.tipo}|${r.local}|${r.visitante}`;
  const deLiga = ms.filter((r) => r.liga === aliga);
  if (enc && !deLiga.some((r) => clave(r) === enc)) enc = '';

  const sl = $('#a-liga'), se = $('#a-enc');
  sl.replaceChildren(...ligas.map((l) => { const o = new Option(`${l} (${ms.filter((r) => r.liga === l && r.tipo === 'partido').length})`, l); o.selected = l === aliga; return o; }));
  se.replaceChildren(new Option(`Todos los encuentros (${deLiga.length})`, ''));
  for (const j of [...new Set(deLiga.map((r) => r.jornada))]) {
    const g = document.createElement('optgroup'); g.label = limpio(j);
    deLiga.filter((r) => r.jornada === j).forEach((r) => { const o = new Option(`${fechaCorta(r.fecha)}, ${r.local} vs ${r.visitante}`, clave(r)); o.selected = clave(r) === enc; g.append(o); });
    se.append(g);
  }
  sl.onchange = () => navegar({ aliga: sl.value, enc: '' });
  se.onchange = () => navegar({ enc: se.value });

  const out = [];
  if (!enc) {
    const cl = rows.filter((r) => r.tipo === 'clave' && (!r.liga || r.liga === aliga)).sort((a, b) => (a.liga ? 1 : 0) - (b.liga ? 1 : 0) || a.orden - b.orden);
    if (cl.length) {
      const k = el('section', 'pantalla claves');
      k.append(el('h2', null, 'Claves de la semana'));
      const ul = el('ul');
      cl.forEach((r) => { const li = el('li'); li.append(el('b', null, r.titulo), document.createTextNode(` ${r.texto}`)); ul.append(li); });
      k.append(ul); out.push(k);
    }
  }
  const sel = enc ? deLiga.filter((r) => clave(r) === enc) : deLiga;
  const barra = (r) => {
    if (r.p_local == null) return [el('p', 'nota', 'Sin cuotas publicadas todavía.')];
    const lab = el('div', 'hp__lab');
    lab.append(el('span', null, `${r.local} ${pct(r.p_local)}`), el('span', null, `Empate ${pct(r.p_empate)}`), el('span', null, `${r.visitante} ${pct(r.p_visita)}`));
    return [hp(r.p_local, r.p_empate, r.p_visita, `${r.local} ${pct(r.p_local)}, empate ${pct(r.p_empate)}, ${r.visitante} ${pct(r.p_visita)}`), lab];
  };
  for (const r of sel.filter((x) => x.tipo === 'partido')) {
    const c = el('article', 'pantalla fichana');
    c.append(el('p', 'nota', `${fechaCorta(r.fecha)}${r.hora ? `, ${r.hora}` : ''}. ${limpio(r.jornada)}`), el('h2', null, `${r.local} vs ${r.visitante}`), el('p', 'fichana__tag', r.titular));
    const chips = el('div', 'chips');
    if (r.resultado) chips.append(el('span', 'chip chip--fin', `Final ${r.resultado}`));
    chips.append(el('span', `chip chip--${r.rotacion_nivel}`, `Rotación ${r.rotacion}`));
    if (r.parejo) chips.append(el('span', 'chip', 'Sin favorito claro'));
    if (r.clasico) chips.append(el('span', 'chip', 'Clásico o derbi'));
    if (r.fuente === 'modelo') chips.append(el('span', 'chip', 'Solo modelo, sin cuotas'));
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
    for (const [k, v, cls] of filas) { if (!v) continue; const d = el('div', cls ?? null); d.append(el('dt', null, k), el('dd', null, v)); dl.append(d); }
    c.append(dl); out.push(c);
  }
  const pv = sel.filter((x) => x.tipo === 'previa');
  if (pv.length) {
    out.push(el('h2', 'sub', 'Siguiente jornada'), el('p', 'nota', 'Probabilidades de las casas, sin su margen. El análisis completo llega cuando el partido se acerca.'));
    const g = el('div', 'minis');
    for (const r of pv) {
      const c = el('article', 'pantalla mini-a');
      c.append(el('p', 'nota', `${fechaCorta(r.fecha)}${r.hora ? `, ${r.hora}` : ''}`), el('h3', null, `${r.local} vs ${r.visitante}`), ...barra(r), el('p', 'nota', r.lectura || ''));
      g.append(c);
    }
    out.push(g);
  }
  caja.replaceChildren(...out);
}

function pintar() {
  const VISTAS = { partidos: vistaPartidos, analisis: vistaAnalisis, parlays: vistaParlays, resultados: vistaResultados };
  const v = VISTAS[estado().vista] ? estado().vista : 'partidos';
  document.querySelectorAll('[data-panel]').forEach((s) => { s.hidden = s.dataset.panel !== v; });
  document.querySelectorAll('[data-vista]').forEach((a) => (a.dataset.vista === v ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')));
  VISTAS[v]();
}
pintar();
