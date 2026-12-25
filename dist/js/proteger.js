// Protección del contenido para suscriptores: no se puede seleccionar, copiar, cortar, arrastrar ni abrir el menú del
// clic derecho sobre los datos; al imprimir sale un aviso; y una marca de agua tenue con el correo de la cuenta deja
// rastro si alguien sube una captura. No es infalible (nada en un navegador lo es): disuade y permite saber quién filtró.
const AVISO = 'El contenido es solo para suscriptores.';
const libre = (t) => t instanceof Element && t.closest('input, textarea, select, [contenteditable="true"]');

let toastT;
function toast() {
  let t = document.querySelector('.toast-proteccion');
  if (!t) {
    t = document.createElement('div');
    t.className = 'toast-proteccion';
    t.setAttribute('role', 'status');
    t.setAttribute('aria-live', 'polite');
    document.body.append(t);
  }
  t.textContent = AVISO;
  t.dataset.visible = 'true';
  clearTimeout(toastT);
  toastT = setTimeout(() => { t.dataset.visible = 'false'; }, 2200);
}

function marcaDeAgua(texto) {
  const esc = (s) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="420" height="220"><text x="210" y="110" text-anchor="middle" dominant-baseline="middle" transform="rotate(-24 210 110)" font-family="sans-serif" font-size="15" fill="#ffffff">${esc(texto)}</text></svg>`;
  const url = `url("data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}")`;
  const poner = () => {
    let m = document.querySelector('.marca-agua');
    if (!m) { m = document.createElement('div'); m.className = 'marca-agua'; m.setAttribute('aria-hidden', 'true'); document.body.append(m); }
    m.style.backgroundImage = url;
  };
  poner();
  // si alguien la quita desde las herramientas del navegador, vuelve a aparecer
  new MutationObserver(() => { if (!document.querySelector('.marca-agua')) poner(); }).observe(document.body, { childList: true });
}

export function proteger(correo) {
  document.body.classList.add('protegido');
  for (const ev of ['copy', 'cut', 'contextmenu', 'dragstart', 'selectstart']) {
    document.addEventListener(ev, (e) => {
      if (libre(e.target)) return;
      e.preventDefault();
      if (ev !== 'selectstart' && ev !== 'dragstart') toast();
      if (ev === 'copy' || ev === 'cut') e.clipboardData?.setData('text/plain', AVISO);
    }, { capture: true });
  }
  // Ctrl/Cmd + A, C, X, P y S fuera de los campos de texto
  document.addEventListener('keydown', (e) => {
    if (!(e.ctrlKey || e.metaKey) || libre(e.target)) return;
    if (['a', 'c', 'x', 'p', 's'].includes(e.key.toLowerCase())) { e.preventDefault(); toast(); }
  }, { capture: true });
  // marca de agua con el correo: quitada el 22-nov-2026 a pedido del usuario (se veía poco estética)
  void correo; void marcaDeAgua;
}
