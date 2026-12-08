// Parlays del día como imagen tipo historia de Instagram (1080×1920), con el mismo diseño que las imágenes
// de picks de PixelPicksMx, y botón para descargarla. Solo se usa en la app (usuarios con plan activo);
// la prueba gratis de cuenta.html sigue con parlays.js, sin descarga.
import { el, pct, lineaMomios } from './supa.js';

const W = 1080, H = 1920;
const C = {
  bg: '#0f1029', bg2: '#181a3d', bg3: '#262955', ink: '#f4f2ea', ink2: '#c3c4d6', mut: '#9a9bb5',
  acc: '#f6c445', px: '#fbd75a', verde: '#6fd77d', rojo: '#f4776a', sombra: '#07081a', titulo2: '#7a3412',
};
const F = { disp: '"Outfit", sans-serif', body: '"Outfit", sans-serif', pix: '"Outfit", sans-serif' };
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const fechaTxt = (iso) => { const d = new Date(`${iso}T12:00:00`); return `${DIAS[d.getDay()]} ${d.getDate()} ${MESES[d.getMonth()]}`; };
// nivel de riesgo: color y pose de Pixi (bajo festeja, medio guiña con el pick, alto duda)
const RIESGO = { bajo: [C.verde, 'media/pixi-se-cumplio.png'], medio: [C.px, 'media/pixi-pick-del-dia.png'], alto: [C.rojo, 'media/pixi-analizando.png'] };
const IMGS = {};
const cargarImg = (src) => (IMGS[src] ??= new Promise((ok) => { const i = new Image(); i.onload = () => { IMGS[src].__img = i; ok(i); }; i.onerror = () => ok(null); i.src = src; }));
const colorProb = (p) => (p >= 0.7 ? C.verde : p >= 0.6 ? C.px : C.rojo);

let fuentes = null;
function cargarFuentes() {
  fuentes ??= Promise.all([`700 60px ${F.disp}`, `600 30px ${F.body}`, `400 30px ${F.body}`, `700 24px ${F.pix}`]
    .map((f) => document.fonts?.load(f).catch(() => null)).concat(Object.values(RIESGO).map(([, src]) => cargarImg(src)))).catch(() => null);
  return fuentes;
}

/** Corta un texto en líneas que quepan en `ancho` (máximo `max` líneas; la última lleva «…» si no cabe). */
function lineas(ctx, texto, ancho, max = 2) {
  const out = []; let linea = '';
  for (const p of String(texto).split(/\s+/)) {
    const prueba = linea ? `${linea} ${p}` : p;
    if (ctx.measureText(prueba).width <= ancho || !linea) linea = prueba;
    else { out.push(linea); linea = p; }
  }
  if (linea) out.push(linea);
  if (out.length > max) {
    const resto = out.slice(max - 1).join(' ');
    let u = resto;
    while (u.length > 1 && ctx.measureText(`${u}…`).width > ancho) u = u.slice(0, -1);
    return [...out.slice(0, max - 1), `${u}…`];
  }
  return out;
}

function caja(ctx, x, y, w, h, fondo, borde, grosor = 3) {
  ctx.fillStyle = C.sombra; ctx.fillRect(x + 6, y + 6, w, h);
  ctx.fillStyle = fondo; ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = borde; ctx.lineWidth = grosor; ctx.strokeRect(x + grosor / 2, y + grosor / 2, w - grosor, h - grosor);
}

/** Dibuja un parlay (1080 de ancho, tan largo como haga falta; mínimo 1920) y devuelve el canvas.
 * 26-nov-2026: cada selección es una tarjeta como las de las historias de picks: hora y liga, partido, pick principal
 * con su probabilidad, cuatro cajas del encuentro (resultado, goles, córners, tarjetas) y una línea de lectura. */
function dibujar(p, nombreLiga) {
  const HMAX = 6000;
  const cv = document.createElement('canvas'); cv.width = W; cv.height = HMAX;
  const ctx = cv.getContext('2d');
  // fondo transparente: el fondo y los puntos se ponen debajo al recortar
  const M = 56, AN = W - 2 * M;
  let y = 130;
  // marca a la izquierda; nivel de riesgo con su color y Pixi arriba a la derecha
  const [colR, srcR] = RIESGO[p.riesgo] || [C.px, 'media/pixi-parlay.png'];
  ctx.textBaseline = 'alphabetic';
  // logo: P de pixeles (15 piezas + punto amarillo), PixelPicks y sello MX naranja
  const pz = 6.2, pg = 7.3, LOGO = [[0,0],[1,0],[2,0],[3,0],[4,1],[4,2],[3,3],[2,3],[1,3],[0,3],[0,1],[0,2],[0,4],[0,5],[0,6]];
  ctx.fillStyle = C.ink; LOGO.forEach(([c, r]) => { ctx.beginPath(); ctx.roundRect(M + c * pg, y - 18 + r * pg, pz, pz, 1.2); ctx.fill(); });
  ctx.fillStyle = C.acc; ctx.beginPath(); ctx.roundRect(M + 3 * pg - 1, y - 18 + 6 * pg, pz, pz, 1.2); ctx.fill();
  ctx.font = `700 40px ${F.disp}`; ctx.fillStyle = C.ink; ctx.fillText('PixelPicks', M + 50, y + 32);
  const wm = ctx.measureText('PixelPicks').width;
  ctx.save(); ctx.translate(M + 50 + wm + 12, y + 2); ctx.rotate(-0.07);
  ctx.fillStyle = '#3b1206'; ctx.strokeStyle = '#fd9320'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.roundRect(0, 0, 54, 34, 6); ctx.fill(); ctx.stroke();
  ctx.font = `700 22px ${F.disp}`; ctx.fillStyle = '#ffd9a8'; ctx.fillText('MX', 11, 25); ctx.restore();
  const AV_W = 176, AV_H = Math.round(AV_W * 272 / 224);
  const pixi = IMGS[srcR] && IMGS[srcR].__img;
  if (pixi) { ctx.imageSmoothingEnabled = true; ctx.drawImage(pixi, W - M - AV_W, y - 40, AV_W, AV_H); ctx.imageSmoothingEnabled = true; }
  ctx.textAlign = 'right';
  ctx.font = `400 26px ${F.body}`; ctx.fillStyle = C.mut; ctx.fillText('Nivel de riesgo', W - M - (pixi ? AV_W + 18 : 0), y + 66);
  ctx.font = `700 92px ${F.disp}`; ctx.fillStyle = colR;
  ctx.fillText((p.riesgo || p.nombre).toUpperCase(), W - M - (pixi ? AV_W + 18 : 0), y + 144);
  ctx.textAlign = 'left';
  y += AV_H - 20;
  // título centrado en una línea (se achica si no cabe)
  const titulo = p.titulo || 'Parlay del día';
  let tam = 104;
  ctx.font = `700 ${tam}px ${F.disp}`;
  while (ctx.measureText(titulo).width > AN && tam > 60) { tam -= 4; ctx.font = `700 ${tam}px ${F.disp}`; }
  ctx.textAlign = 'center';
  ctx.fillStyle = C.titulo2; ctx.fillText(titulo, W / 2 + 6, y + tam * 0.86 + 6);
  ctx.fillStyle = C.acc; ctx.fillText(titulo, W / 2, y + tam * 0.86);
  y += tam + 12;
  const fechas = [...new Set(p.selecciones.map((s) => s.fecha))].sort();
  ctx.font = `400 27px ${F.body}`; ctx.fillStyle = C.ink2;
  ctx.fillText(`${p.selecciones.length} selecciones · ${fechas.map(fechaTxt).join(' y ')}`, W / 2, y + 26);
  ctx.textAlign = 'left';
  y += 60;
  // una tarjeta por selección
  const total = p.selecciones.reduce((a, s) => a * s.prob, 1);
  const PAD = 30, IN = AN - 2 * PAD;
  for (const s of p.selecciones) {
    const y0 = y;
    ctx.font = `600 31px ${F.body}`;
    const ls = lineas(ctx, `▶ ${s.seleccion}`, IN - 190, 2);
    ctx.font = `400 22px ${F.body}`;
    const ln = s.nota ? lineas(ctx, s.nota, IN, 2) : [];
    const cajas = s.cajas || [];
    const filas = Math.ceil(cajas.length / 2);
    const mo = s.momios ?? lineaMomios(s.prob, s.caliente, s.playdoit);  // 27-nov-2026: momio justo y de casas, de referencia
    const hPick = 40 + 38 * ls.length + 16 + 34;
    const h = 24 + 34 + 62 + hPick + 14 + filas * 92 + (ln.length ? 12 + 30 * ln.length : 0) + 22;
    caja(ctx, M, y0, AN, h, C.bg2, C.bg3);
    let yy = y0 + 24 + 22;
    ctx.font = `400 22px ${F.body}`; ctx.fillStyle = C.mut;
    ctx.fillText(`${s.hora ?? ''}${s.hora ? ' · ' : ''}${nombreLiga(s.liga ?? '')}`, M + PAD, yy);
    yy += 58;
    let tp = 54; ctx.font = `700 ${tp}px ${F.disp}`;
    while (ctx.measureText(s.partido).width > IN && tp > 36) { tp -= 2; ctx.font = `700 ${tp}px ${F.disp}`; }
    ctx.fillStyle = C.ink; ctx.fillText(s.partido, M + PAD, yy);
    yy += 20;
    // pick principal
    ctx.fillStyle = C.bg3; ctx.fillRect(M + PAD, yy, IN, hPick);
    ctx.font = `400 18px ${F.body}`; ctx.fillStyle = C.mut; ctx.fillText('PICK PRINCIPAL', M + PAD + 18, yy + 30);
    ctx.font = `600 31px ${F.body}`; ctx.fillStyle = C.px;
    ls.forEach((l, i) => ctx.fillText(l, M + PAD + 18, yy + 30 + 38 * (i + 1)));
    ctx.font = `400 22px ${F.body}`; ctx.fillStyle = C.ink2; ctx.fillText(mo, M + PAD + 18, yy + 30 + 38 * ls.length + 40);
    ctx.font = `700 70px ${F.disp}`; ctx.fillStyle = colorProb(s.prob); ctx.textAlign = 'right';
    ctx.fillText(pct(s.prob), M + PAD + IN - 18, yy + hPick / 2 + 24); ctx.textAlign = 'left';
    yy += hPick + 14;
    // cajas del encuentro, dos por fila
    const cw = (IN - 12) / 2;
    cajas.forEach(([tit, mer, pr], i) => {
      const cx = M + PAD + (i % 2) * (cw + 12), cy = yy + Math.floor(i / 2) * 92;
      ctx.strokeStyle = C.bg3; ctx.lineWidth = 2; ctx.strokeRect(cx + 1, cy + 1, cw - 2, 80);
      ctx.font = `400 16px ${F.body}`; ctx.fillStyle = C.mut; ctx.fillText(String(tit).toUpperCase(), cx + 16, cy + 26);
      ctx.font = `400 22px ${F.body}`; ctx.fillStyle = C.ink;
      const ml = lineas(ctx, mer, cw - 32 - 96, 2);
      ml.forEach((l, k) => ctx.fillText(l, cx + 16, cy + 52 + 22 * k - (ml.length > 1 ? 8 : 0)));
      ctx.font = `700 40px ${F.disp}`; ctx.fillStyle = colorProb(pr); ctx.textAlign = 'right';
      ctx.fillText(pct(pr), cx + cw - 16, cy + 54); ctx.textAlign = 'left';
    });
    yy += filas * 92;
    if (ln.length) {
      yy += 12;
      ctx.font = `400 22px ${F.body}`; ctx.fillStyle = C.ink2;
      ln.forEach((l, i) => ctx.fillText(l, M + PAD, yy + 22 + 30 * i));
    }
    y = y0 + h + 18;
  }
  // si los juntas
  y += 6;
  caja(ctx, M, y, AN, 150, C.bg2, C.verde, 4);
  ctx.font = `700 50px ${F.disp}`; ctx.fillStyle = C.verde; ctx.fillText('Si los juntas', M + 30, y + 58);
  ctx.font = `400 26px ${F.body}`; ctx.fillStyle = C.ink2;
  ctx.fillText(`Probabilidad de acertar las ${p.selecciones.length}`, M + 30, y + 112);
  ctx.font = `700 76px ${F.disp}`; ctx.fillStyle = C.verde; ctx.textAlign = 'right';
  ctx.fillText(pct(total), W - M - 30, y + 108); ctx.textAlign = 'left';
  y += 150 + 18;
  // 3-dic-2026 («Mi parlay»): momio justo del parlay y lo que pagaría la cantidad que el usuario quiso calcular
  if (p.calculo) {
    const fs = p.calculo.filas || [];
    const hc = 64 + 58 + fs.length * 74 + 24;
    caja(ctx, M, y, AN, hc, C.bg2, C.acc, 4);
    ctx.font = `700 44px ${F.disp}`; ctx.fillStyle = C.acc; ctx.fillText(`Si apuestas ${p.calculo.apuesta}`, M + 30, y + 54);
    ctx.font = `400 24px ${F.body}`; ctx.fillStyle = C.ink2; ctx.textAlign = 'right';
    ctx.fillText(`Momio justo ${p.calculo.justo}`, W - M - 30, y + 52); ctx.textAlign = 'left';
    let yc = y + 64 + 40;
    ctx.font = `400 18px ${F.body}`; ctx.fillStyle = C.mut;
    ctx.fillText('CON MOMIO', M + 30, yc); ctx.textAlign = 'right'; ctx.fillText('GANANCIA', W - M - 30, yc); ctx.textAlign = 'left';
    yc += 18;
    for (const [n, det, gan] of fs) {
      ctx.fillStyle = C.bg3; ctx.fillRect(M + 30, yc, AN - 60, 2);
      ctx.font = `600 27px ${F.body}`; ctx.fillStyle = C.ink; ctx.fillText(n, M + 30, yc + 36);
      ctx.font = `400 21px ${F.body}`; ctx.fillStyle = C.ink2; ctx.fillText(det, M + 30, yc + 64);
      ctx.font = `700 50px ${F.disp}`; ctx.fillStyle = C.verde; ctx.textAlign = 'right';
      ctx.fillText(gan, W - M - 30, yc + 54); ctx.textAlign = 'left';
      yc += 74;
    }
    y += hc + 18;
  }
  y += 32;
  // pie (en historias largas va al final; en las cortas, arriba de la zona segura inferior)
  const alto = Math.max(H, y + 90 + 150);
  const yp = alto - 150 - 66;
  ctx.fillStyle = C.bg3; ctx.fillRect(M, yp - 22, AN, 3);
  ctx.font = `400 22px ${F.body}`; ctx.fillStyle = C.mut;
  ctx.fillText('Horario del centro de México.', M, yp + 10);
  ctx.fillText('Son mis lecturas de probabilidad, no garantías. +18.', M, yp + 42);
  // recorte al alto final y fondo de puntos
  const out = document.createElement('canvas'); out.width = W; out.height = alto;
  const o = out.getContext('2d');
  o.drawImage(cv, 0, 0);
  o.globalCompositeOperation = 'destination-over';
  o.fillStyle = 'rgba(80, 84, 140, 0.45)';
  for (let yy = 11; yy < alto; yy += 22) for (let x = 11; x < W; x += 22) o.fillRect(x, yy, 2, 2);
  o.fillStyle = C.bg; o.fillRect(0, 0, W, alto);
  return out;
}

const nombreArchivo = (p) => p.archivo || `pixelpicks-parlay-${p.riesgo || 'dia'}-${[...p.selecciones.map((s) => s.fecha)].sort()[0] ?? ''}.png`;

function descargar(cv, nombre, boton) {
  const txt = boton.textContent;
  boton.disabled = true;
  cv.toBlob((blob) => {
    boton.disabled = false;
    if (!blob) { boton.textContent = 'No se pudo crear la imagen'; return; }
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = nombre; document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    boton.textContent = 'Descargada ✓'; setTimeout(() => { boton.textContent = txt; }, 2500);
  }, 'image/png');
}

const aBlob = (cv) => new Promise((ok) => cv.toBlob(ok, 'image/png'));
const textoParlay = (p) => `${p.nombre || 'Parlay del día'} de PixelPicksMX: ${p.selecciones.length} selecciones. Son probabilidades, no consejo de apuesta. +18`;
const SITIO = 'https://webpronos.carrillo-torres92.workers.dev/';
const MOVIL = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Macintosh/.test(navigator.userAgent));
// Enlaces oficiales para publicar: X y Facebook abren su ventana (o su app en el celular) con el texto y el enlace.
// Ninguna de las dos acepta una imagen por enlace, así que la imagen se descarga para adjuntarla.
// Instagram no tiene enlace para publicar desde la web: en el celular la imagen se manda con el menú de compartir
// del teléfono (ahí aparece Instagram); en la computadora se abre instagram.com y se descarga la imagen.
const REDES = {
  x: { nombre: 'X', url: (txt) => `https://x.com/intent/post?text=${encodeURIComponent(txt)}&url=${encodeURIComponent(SITIO)}` },
  facebook: { nombre: 'Facebook', url: (txt) => `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(SITIO)}&quote=${encodeURIComponent(txt)}` },
  instagram: { nombre: 'Instagram', url: () => 'https://www.instagram.com/' },
};

function bajar(blob, nombre) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = nombre; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

/** Lleva directo a la red elegida. Todo pasa dentro del clic (la imagen ya está lista), para que el navegador
 *  no bloquee la ventana nueva ni el menú de compartir. */
function compartir(listo, p, red, aviso) {
  const r = REDES[red];
  const txt = textoParlay(p);
  const { blob, archivo } = listo;
  if (red === 'instagram' && MOVIL && archivo && navigator.canShare?.({ files: [archivo] })) {
    navigator.share({ files: [archivo] }).catch(() => {});
    aviso.textContent = 'Elige Instagram en el menú para publicar la imagen (publicación o historia).';
    return;
  }
  if (blob) bajar(blob, archivo?.name || 'pixelpicks-parlay.png');
  const v = window.open(r.url(txt), '_blank');  // con 'noopener' siempre regresa null; se corta a mano
  if (v) v.opener = null;
  else location.href = r.url(txt);  // ventana bloqueada: se va en la misma pestaña
  aviso.textContent = red === 'instagram'
    ? 'Descargamos la imagen; en Instagram pulsa «Crear» y súbela.'
    : `Descargamos la imagen; adjúntala en la publicación de ${r.nombre} que se abrió.`;
}

function botonesCompartir(cv, p) {
  const caja = el('div', 'compartir');
  const aviso = el('p', 'ayuda');
  aviso.setAttribute('aria-live', 'polite');
  caja.append(el('span', 'compartir__titulo', 'Compartir en'));
  const listo = {};  // la imagen se prepara desde ya para no esperar dentro del clic
  aBlob(cv).then((blob) => { if (blob) { listo.blob = blob; listo.archivo = new File([blob], nombreArchivo(p), { type: 'image/png' }); } });
  for (const [red, r] of Object.entries(REDES)) {
    const b = el('button', 'btn btn--quiet', r.nombre); b.type = 'button';
    b.setAttribute('aria-label', `Compartir imagen en ${r.nombre}`);
    b.addEventListener('click', () => compartir(listo, p, red, aviso));
    caja.append(b);
  }
  return [caja, aviso];
}

/** Dibuja un parlay suelto (p. ej. del generador) y lo descarga como PNG. */
export async function descargarParlayImagen(p, nombreLiga, boton) {
  await cargarFuentes();
  descargar(dibujar(p, nombreLiga), nombreArchivo(p), boton);
}

/** Pinta cada parlay como imagen 9:16 con su botón «Descargar imagen». */
export async function dibujarParlaysImagen(caja, parlays, nombreLiga = (l) => l) {
  caja.replaceChildren();
  if (!parlays?.length) {
    const v = el('div', 'vacio');
    v.append(el('p', null, 'Hoy no hay partidos suficientes para armar las combinaciones. Vuelve más tarde.'));
    caja.append(v);
    return;
  }
  await cargarFuentes();
  for (const p of parlays) {
    const cv = dibujar(p, nombreLiga);
    const fig = el('figure', 'parlay-img');
    const img = el('img');
    img.src = cv.toDataURL('image/png');
    img.width = 540; img.height = Math.round(540 * cv.height / cv.width);
    img.alt = `${p.nombre}: ${p.selecciones.map((s) => `${s.seleccion} (${s.partido}) ${pct(s.prob)}`).join('; ')}. Probabilidad de acertar todas: ${pct(p.selecciones.reduce((a, s) => a * s.prob, 1))}.`;
    img.draggable = false;
    const b = el('button', 'btn btn--primary', 'Descargar imagen'); b.type = 'button';
    b.addEventListener('click', () => descargar(cv, nombreArchivo(p), b));
    fig.append(img, b, ...botonesCompartir(cv, p));
    caja.append(fig);
  }
  const n = el('p', 'nota', 'Cada imagen mide 1080 de ancho; las más largas se pueden recortar para historias. Son probabilidades, no consejo de apuesta. +18.');
  n.style.gridColumn = '1 / -1';
  caja.append(n);
}
