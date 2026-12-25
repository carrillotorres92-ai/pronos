// Menús deslizables en teléfonos: quita el desvanecido de la orilla cuando ya se llegó al final.
for (const nav of document.querySelectorAll('.tabs, .hud__nav')) {
  const marcar = () => nav.classList.toggle('al-final', nav.scrollLeft + nav.clientWidth >= nav.scrollWidth - 4);
  nav.addEventListener('scroll', marcar, { passive: true });
  addEventListener('resize', marcar);
  marcar();
}

// Alto real de la barra superior de la portada: la fila de planes de la tabla comparativa se pega justo debajo.
const hud = document.querySelector('.hud');
if (hud) {
  const medir = () => document.documentElement.style.setProperty('--hud-h', `${hud.offsetHeight}px`);
  addEventListener('resize', medir);
  medir();
}
