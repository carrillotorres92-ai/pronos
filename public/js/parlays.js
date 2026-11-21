import { el, pct, fechaCorta } from './supa.js';

const COLOR = { bajo: 'scr-green', medio: 'scr-blue', alto: 'scr-red' };

/** Dibuja las combinaciones como cartuchos: probabilidad de acertar todas, momio justo y las selecciones. */
export function dibujarParlays(caja, parlays) {
  caja.replaceChildren();
  if (!parlays?.length) {
    const v = el('div', 'vacio');
    v.append(el('p', null, 'Hoy no hay partidos suficientes para armar las combinaciones. Vuelve más tarde.'));
    caja.append(v);
    return;
  }
  for (const p of parlays) {
    const c = el('article', 'cart parlay');
    const s = el('div', `cart__screen ${COLOR[p.riesgo] || 'scr-brown'}`);
    s.append(el('span', 'cart__num', pct(p.prob)), el('span', null, `de acertar las ${p.selecciones.length}. Momio justo ${p.momio_justo}`));
    const ol = el('ol');
    for (const x of p.selecciones) {
      const li = el('li', null, `${x.seleccion}, ${pct(x.prob)}`);
      li.append(el('small', null, `${x.partido}. ${fechaCorta(x.fecha)}, ${x.hora}. Momio justo ${x.momio_justo}`));
      ol.append(li);
    }
    c.append(s, el('p', 'cart__plate', p.nombre), ol);
    caja.append(c);
  }
  const n = el('p', 'nota', 'El momio justo es lo mínimo que debería pagar la casa para que la apuesta valga lo que arriesga. Son probabilidades, no consejo de apuesta.');
  n.style.gridColumn = '1 / -1';
  caja.append(n);
}
