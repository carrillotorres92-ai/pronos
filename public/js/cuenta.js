import { DEMO, usuario, suscripcion, funcion, salir, pruebaDemo, fechaCorta } from './supa.js';
import { dibujarParlays } from './parlays.js';
import { proteger } from './proteger.js';

const $ = (s) => document.querySelector(s);
const u = await usuario();
if (!u) { location.replace(`entrar.html?next=cuenta.html${location.hash}`); await new Promise(() => {}); }

$('[data-correo]').textContent = u?.email ?? '';
proteger(u?.email);
$('[data-salir]').addEventListener('click', async () => { await salir(); location.href = './'; });

const aviso = (t) => { const a = $('[data-aviso]'); a.textContent = t; a.hidden = !t; };
const q = new URLSearchParams(location.search);
if (DEMO) aviso('Modo demo: los pagos y las cuentas todavía no están conectados. Nada se cobra ni se guarda en un servidor.');
if (q.get('pago') === 'cancelado') aviso('Cancelaste el pago. No se hizo ningún cargo.');

const NOMBRE = { basica: 'Básica, 15 días (solo fútbol)', avanzada: 'Avanzada, 30 días (solo fútbol)', vip: 'VIP, 30 días (todos los deportes)' };
const ESTADO = { active: 'Activo', trialing: 'Activo', past_due: 'Pago pendiente', canceled: 'Cancelado', unpaid: 'Sin pago', incomplete: 'Pago incompleto', sin_plan: 'Sin plan', demo: 'Demo' };

async function pintar() {
  const s = await suscripcion();
  $('[data-plan]').textContent = s?.plan ? NOMBRE[s.plan] : (s?.demo ? 'Demo' : 'Ninguno');
  $('[data-estado]').textContent = ESTADO[s?.estado] ?? s?.estado ?? 'Sin plan';
  $('[data-vence]').textContent = s?.vence ? new Date(s.vence).toLocaleDateString('es-MX', { day: 'numeric', month: 'long', year: 'numeric' }) : 'Sin fecha';
  $('[data-activo]').hidden = !s?.activo;
  // con Básica o Avanzada activa se sigue mostrando el VIP para pasar a todos los deportes
  $('[data-elegir]').hidden = !!s?.activo && !s?.demo && s?.plan === 'vip';
  if (s?.activo && !s?.demo && s?.plan !== 'vip') document.querySelectorAll('[data-cart]').forEach((c) => { c.hidden = c.dataset.cart !== 'vip'; });
  return s;
}
let s = await pintar();

// tras pagar: el webhook de Stripe activa el plan en segundos; se consulta unas veces sin inventar el resultado
if (q.get('pago') === 'ok' && !DEMO) {
  aviso('Pago recibido por Stripe. Activando tu plan…');
  for (let i = 0; i < 10 && !s?.activo; i++) { await new Promise((r) => setTimeout(r, 2000)); s = await pintar(); }
  aviso(s?.activo ? 'Tu plan está activo.' : 'Stripe aún no confirma el pago. Recarga esta página en un minuto.');
}

// elegir plan
const pedido = q.get('plan');
if (pedido && NOMBRE[pedido]) $(`[data-cart="${pedido}"]`)?.classList.add('cart--sel');
document.querySelectorAll('[data-plan-btn]').forEach((b) => b.addEventListener('click', async () => {
  const ayuda = $('[data-plan-ayuda]');
  if (DEMO) { ayuda.textContent = 'Modo demo: el pago no está conectado, no se cobró nada.'; return; }
  b.disabled = true; b.setAttribute('aria-busy', 'true'); ayuda.textContent = 'Abriendo el pago seguro de Stripe…';
  try { const { url } = await funcion('crear-checkout', { plan: b.dataset.planBtn }); location.href = url; }
  catch (e) { ayuda.textContent = e.message; b.disabled = false; b.setAttribute('aria-busy', 'false'); }
}));

$('[data-portal]').addEventListener('click', async (ev) => {
  const ayuda = $('[data-portal-ayuda]'), b = ev.currentTarget;
  if (DEMO) { ayuda.textContent = 'Modo demo: no hay plan que administrar.'; return; }
  b.disabled = true;
  try { const { url } = await funcion('portal'); location.href = url; }
  catch (e) { ayuda.textContent = e.message; b.disabled = false; }
});

// prueba gratis
$('[data-prueba]').addEventListener('click', async (ev) => {
  const b = ev.currentTarget, ayuda = $('[data-prueba-ayuda]');
  b.disabled = true; b.setAttribute('aria-busy', 'true'); ayuda.textContent = 'Cargando tu parlay…';
  try {
    const r = DEMO ? await pruebaDemo() : await funcion('prueba-parlay');
    ayuda.textContent = r.ya_usada ? `Ya usaste tu prueba: este es tu parlay del ${fechaCorta(r.fecha)}.` : `Tu parlay gratis del ${fechaCorta(r.fecha)}. Solo se entrega una vez.`;
    dibujarParlays($('[data-parlays]'), r.parlays);
  } catch (e) { ayuda.textContent = e.message; }
  finally { b.disabled = false; b.setAttribute('aria-busy', 'false'); }
});
if (location.hash === '#prueba') $('#prueba').scrollIntoView();
