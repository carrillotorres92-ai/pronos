import { DEMO, entrar, registrar, recuperar, usuario, suscripcion, entrarDemo } from './supa.js';

const destino = new URLSearchParams(location.search).get('next');
const ir = async () => {
  if (destino && /^[\w-]+\.html$/.test(destino)) { location.href = destino; return; }
  const s = await suscripcion();
  location.href = s?.activo ? 'app.html' : 'cuenta.html';
};

if (DEMO) {
  document.querySelector('[data-demo]').hidden = false;
  const b = document.querySelector('[data-demo-entrar]');
  b.hidden = false;
  b.classList.replace('btn--quiet', 'btn--primary');
  document.querySelector('[data-demo]').after(b);
  document.querySelectorAll('form .btn--primary').forEach((x) => x.classList.replace('btn--primary', 'btn--quiet'));
  b.addEventListener('click', () => { entrarDemo(); location.href = destino || 'app.html'; });
} else if (await usuario()) {
  await ir();
}

// pestañas
const tabs = [...document.querySelectorAll('[role="tab"]')];
const mostrar = (t) => tabs.forEach((x) => {
  const on = x === t;
  x.setAttribute('aria-selected', on); x.tabIndex = on ? 0 : -1;
  document.getElementById(x.getAttribute('aria-controls')).hidden = !on;
});
tabs.forEach((t, i) => {
  t.addEventListener('click', () => mostrar(t));
  t.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { const n = tabs[(i + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length]; mostrar(n); n.focus(); }
  });
});
if (location.hash === '#crear') mostrar(tabs[1]);

const mensaje = (form, texto, error = false) => { const p = form.querySelector('.ayuda'); p.textContent = texto; p.classList.toggle('error', error); };
const validar = (form) => {
  for (const i of form.querySelectorAll('input')) {
    const ok = i.checkValidity(); i.setAttribute('aria-invalid', String(!ok));
    if (!ok) { i.focus(); return false; }
  }
  return true;
};
const ocupado = (form, si) => { const b = form.querySelector('button[type="submit"]'); b.disabled = si; b.setAttribute('aria-busy', String(si)); };
const traducir = (e) => {
  const m = String(e?.message || e);
  if (m === 'demo') return 'En modo demo no hay cuentas: usa «Entrar a la demo».';
  if (/Invalid login/i.test(m)) return 'Correo o contraseña incorrectos.';
  if (/Email not confirmed/i.test(m)) return 'Confirma tu correo con el enlace que te enviamos.';
  if (/already registered/i.test(m)) return 'Ese correo ya tiene cuenta. Entra con tu contraseña.';
  if (/rate limit|too many|security purposes/i.test(m)) return 'Demasiados intentos o correos enviados en poco tiempo. Espera una hora e inténtalo de nuevo.';
  if (/sending (confirmation|recovery|magic)|error sending/i.test(m)) return 'No se pudo enviar el correo de confirmación. Revisa la configuración de correo del proyecto.';
  if (/password/i.test(m)) return `La contraseña no cumple las reglas: ${m}`;
  if (/signups not allowed|signup.*disabled/i.test(m)) return 'El registro de cuentas nuevas está desactivado.';
  if (/Failed to fetch|NetworkError/i.test(m)) return 'No hay conexión con el servidor. Revisa tu internet e inténtalo de nuevo.';
  console.error('Supabase auth:', e);
  return `No se pudo completar (${m}). Inténtalo en un minuto.`;
};

document.getElementById('f-entrar').addEventListener('submit', async (ev) => {
  ev.preventDefault(); const f = ev.currentTarget;
  if (!validar(f)) { mensaje(f, 'Revisa el correo y la contraseña (8 caracteres o más).', true); return; }
  ocupado(f, true);
  try { await entrar(f.email.value.trim(), f.password.value); await ir(); }
  catch (e) { mensaje(f, traducir(e), true); }
  finally { ocupado(f, false); }
});

document.getElementById('f-crear').addEventListener('submit', async (ev) => {
  ev.preventDefault(); const f = ev.currentTarget;
  if (!validar(f)) { mensaje(f, 'Necesitas un correo válido, una contraseña de 8 caracteres o más y tener 18 años o más.', true); return; }
  ocupado(f, true);
  try {
    const d = await registrar(f.email.value.trim(), f.password.value);
    if (d.user && Array.isArray(d.user.identities) && d.user.identities.length === 0) mensaje(f, 'Ese correo ya tiene cuenta. Entra con tu contraseña o usa «Olvidé mi contraseña».', true);
    else if (d.session) await ir();
    else mensaje(f, `Te mandamos un correo a ${f.email.value.trim()}. Abre el enlace para confirmar tu cuenta.`);
  } catch (e) { mensaje(f, traducir(e), true); }
  finally { ocupado(f, false); }
});

document.querySelector('[data-recuperar]').addEventListener('click', async () => {
  const f = document.getElementById('f-entrar'); const c = f.email.value.trim();
  if (!c || !f.email.checkValidity()) { mensaje(f, 'Escribe tu correo arriba y vuelve a pulsar «Olvidé mi contraseña».', true); f.email.focus(); return; }
  try { await recuperar(c); mensaje(f, `Si ${c} tiene cuenta, le llegará un enlace para cambiar la contraseña.`); }
  catch (e) { mensaje(f, traducir(e), true); }
});
