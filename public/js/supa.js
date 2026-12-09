// Acceso a Supabase (cuentas, suscripción, datos y funciones) con un modo demo honesto para probar en local.
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './config.js';

export const DEMO = !SUPABASE_URL || !SUPABASE_ANON_KEY;
let _c = null;

const guardado = {
  leer(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } },
  poner(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* sin almacenamiento: la demo no recuerda */ } },
  quitar(k) { try { localStorage.removeItem(k); } catch { /* nada */ } },
};

export async function cliente() {
  if (DEMO) return null;
  if (!_c) {
    const { createClient } = await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.49.4/+esm');
    _c = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
  }
  return _c;
}

export async function usuario() {
  if (DEMO) return guardado.leer('demo-usuario');
  const { data } = await (await cliente()).auth.getSession();
  return data.session?.user ?? null;
}

export async function entrar(correo, clave) {
  if (DEMO) throw new Error('demo');
  const { error } = await (await cliente()).auth.signInWithPassword({ email: correo, password: clave });
  if (error) throw error;
}

export async function registrar(correo, clave) {
  if (DEMO) throw new Error('demo');
  const { data, error } = await (await cliente()).auth.signUp({
    email: correo, password: clave, options: { emailRedirectTo: new URL('cuenta.html', location.href).href },
  });
  if (error) throw error;
  return data;
}

export async function recuperar(correo) {
  if (DEMO) throw new Error('demo');
  const { error } = await (await cliente()).auth.resetPasswordForEmail(correo, { redirectTo: new URL('cuenta.html', location.href).href });
  if (error) throw error;
}

export async function salir() {
  if (DEMO) { guardado.quitar('demo-usuario'); return; }
  await (await cliente()).auth.signOut();
}

export function entrarDemo() { guardado.poner('demo-usuario', { email: 'demo@ejemplo.com', demo: true }); }

/** { plan, estado, vence, activo } de la persona con sesión. */
export async function suscripcion() {
  if (DEMO) return { plan: null, estado: 'demo', vence: null, activo: true, demo: true };
  const u = await usuario();
  if (!u) return null;
  const { data } = await (await cliente()).from('suscripciones').select('plan, estado, vence').eq('user_id', u.id).maybeSingle();
  const s = data ?? { plan: null, estado: 'sin_plan', vence: null };
  s.activo = ['active', 'trialing', 'past_due'].includes(s.estado) && (!s.vence || new Date(s.vence) > new Date());
  return s;
}

/** Un archivo del dashboard: web/<nombre>.json en el bucket privado (solo suscriptores) o datos-demo/. */
export async function cargar(nombre) {
  if (DEMO) {
    const r = await fetch(`datos-demo/${nombre}.json`, { cache: 'no-cache' });
    if (!r.ok) throw new Error(`No se pudo leer ${nombre} (${r.status}).`);
    return r.json();
  }
  // fútbol en datos/web/ (todos los planes); NBA, NFL, NHL, MLB y NCAA en datos/usa/ (solo VIP)
  // divisiones inferiores en datos/inferiores/ (Avanzada y VIP, desde el 9-dic-2026)
  const ruta = nombre.startsWith('usa/') || nombre.startsWith('inferiores/') ? `${nombre}.json` : `web/${nombre}.json`;
  const { data, error } = await (await cliente()).storage.from('datos').download(ruta);
  if (error) {
    const e = new Error('Sin acceso a los datos. Revisa que tu plan esté activo.');
    e.sinAcceso = true;
    e.vip = nombre.startsWith('usa/');
    throw e;
  }
  return JSON.parse(await data.text());
}

/** Llama una función del servidor con la sesión de la persona. */
export async function funcion(nombre, cuerpo = {}) {
  if (DEMO) throw new Error('demo');
  const { data } = await (await cliente()).auth.getSession();
  const r = await fetch(`${SUPABASE_URL}/functions/v1/${nombre}`, {
    // sin respuesta (función caída o sin publicar) el navegador solo dice «Failed to fetch»
    signal: AbortSignal.timeout(30000),
    method: 'POST',
    headers: { Authorization: `Bearer ${data.session?.access_token ?? ''}`, apikey: SUPABASE_ANON_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify(cuerpo),
  }).catch(() => { throw new Error('No se pudo conectar con el servidor. Si el problema sigue, la función puede no estar publicada o configurada.'); });
  const js = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(js.error || `Error ${r.status}`);
  return js;
}

/** Prueba gratis en la demo: las mismas reglas (una sola vez), guardada en este navegador. */
export async function pruebaDemo() {
  const previa = guardado.leer('demo-prueba');
  if (previa) return { ...previa, ya_usada: true };
  const d = await (await fetch('datos-demo/prueba-parlays.json', { cache: 'no-cache' })).json();
  const out = { fecha: d.fecha, parlays: [d.parlays.find((p) => p.riesgo === 'bajo') ?? d.parlays[0]] };
  guardado.poner('demo-prueba', out);
  return { ...out, ya_usada: false };
}

export const pct = (p) => `${Math.round(p * 100)}%`;
/** 27-nov-2026: momio americano a partir del decimal; el «justo» sale de la probabilidad (1 / p). */
export const americano = (d) => (!d || d <= 1) ? '—' : d >= 2 ? `+${Math.round((d - 1) * 100)}` : `${Math.round(-100 / (d - 1))}`;
export const justo = (p) => (p > 0 && p < 1 ? americano(1 / p) : '—');
/** «Justo −233 · Caliente −210 · Playdoit −200», solo con las casas que lo ofrecen. */
export function lineaMomios(prob, caliente, playdoit) {
  return [`Justo ${justo(prob)}`, caliente && `Caliente ${americano(caliente)}`, playdoit && `Playdoit ${americano(playdoit)}`].filter(Boolean).join(' · ');
}
export const fechaCorta = (iso) => new Date(`${iso}T12:00:00`).toLocaleDateString('es-MX', { weekday: 'short', day: 'numeric', month: 'short' });
export function el(tag, cls, texto) { const e = document.createElement(tag); if (cls) e.className = cls; if (texto != null) e.textContent = texto; return e; }
