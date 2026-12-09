// 9-dic-2026 (pedido del usuario): las competiciones de fútbol se ordenan en tres grupos en los menús de liga:
// ligas profesionales (primera división), copas (UEFA, copas nacionales y Ligas de Naciones) y divisiones inferiores.
// Cada grupo trae además la opción «Todas: …» para ver de una vez, por ejemplo, todas las copas.
export const CATEGORIAS = [
  ['pro', 'Ligas profesionales'],
  ['copas', 'Copas'],
  ['inferiores', 'Divisiones inferiores'],
];
const COPAS = new Set(['Champions League', 'Europa League', 'Conference League', 'Copa del Rey', 'Carabao Cup', 'Copa Italia',
  'FA Cup', 'Copa de Escocia', 'Liga de Naciones UEFA', 'Liga de Naciones Concacaf', 'Copa Intercontinental', 'Mundial de Clubes']);
const INFERIORES = new Set(['2. Bundesliga', 'Championship', 'League One', 'League Two', 'Segunda División', 'Serie B', 'Ligue 2']);

export const categoria = (liga) => (COPAS.has(liga) ? 'copas' : INFERIORES.has(liga) ? 'inferiores' : 'pro');
const PREFIJO = '@';
const nombreCat = (c) => CATEGORIAS.find(([k]) => k === c)?.[1] ?? c;

/** ¿La liga entra en el filtro? Vacío o «todas» = todo; «@copas» = toda la categoría; si no, la liga exacta. */
export function enFiltro(filtro, liga, todas = '') {
  if (!filtro || filtro === todas) return true;
  if (filtro.startsWith(PREFIJO)) return categoria(liga) === filtro.slice(1);
  return filtro === liga;
}
export const esFiltroValido = (filtro, ligas) => (filtro.startsWith(PREFIJO)
  ? ligas.some((l) => categoria(l) === filtro.slice(1)) : ligas.includes(filtro));
/** Texto corto del filtro (para la nota de la vista): «Copas», «Premier League»… */
export const textoFiltro = (filtro) => (filtro.startsWith(PREFIJO) ? nombreCat(filtro.slice(1)) : filtro);

/**
 * Añade al <select> un <optgroup> por categoría con sus ligas (en orden alfabético).
 * cuenta(ligas) -> número opcional para mostrar entre paréntesis; nombre(l) -> texto de la liga;
 * conTodas: añade «Todas: Copas» al inicio de cada grupo (valor «@copas») cuando el grupo tiene más de una liga.
 */
export function opcionesPorCategoria(sl, ligas, { cuenta, nombre = (l) => l, conTodas = true } = {}) {
  const ponN = (txt, ls) => (cuenta ? `${txt} (${cuenta(ls)})` : txt);
  for (const [k, titulo] of CATEGORIAS) {
    const ls = ligas.filter((l) => categoria(l) === k).sort((a, b) => nombre(a).localeCompare(nombre(b), 'es'));
    if (!ls.length) continue;
    const og = document.createElement('optgroup'); og.label = titulo;
    if (conTodas && ls.length > 1) og.append(new Option(ponN(`Todas: ${titulo.toLowerCase()}`, ls), PREFIJO + k));
    ls.forEach((l) => og.append(new Option(ponN(nombre(l), [l]), l)));
    sl.append(og);
  }
}

// 9-dic-2026 (pedido del usuario): menús separados. Primero «Tipo de competencia», luego la liga o copa de ese
// tipo y después la fecha. El tipo vacío ('') es «Todas las competencias».
/** Llena el selector de tipo con las categorías que tienen ligas; conTodas añade «Todas las competencias». */
export function opcionesTipo(st, ligas, conTodas = true) {
  st.replaceChildren(...(conTodas ? [new Option('Todas las competencias', '')] : []),
    ...CATEGORIAS.filter(([k]) => ligas.some((l) => categoria(l) === k)).map(([k, t]) => new Option(t, k)));
}
export const ligasDeTipo = (ligas, tipo) => (tipo ? ligas.filter((l) => categoria(l) === tipo) : ligas)
  .slice().sort((a, b) => a.localeCompare(b, 'es'));
export const enTipo = (tipo, liga) => !tipo || categoria(liga) === tipo;
export const todasTxt = (tipo) => ({ pro: 'Todas las ligas profesionales', copas: 'Todas las copas',
  inferiores: 'Todas las divisiones inferiores' })[tipo] ?? 'Todas las ligas y copas';
/** Enlaces viejos con «@copas» en la liga: pasan a tipo = copas y liga vacía. */
export const deEnlaceViejo = (tipo, liga) => (liga?.startsWith('@') ? [liga.slice(1), ''] : [tipo, liga]);
