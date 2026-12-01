// Utilidades compartidas por las funciones del servidor (Supabase Edge Functions, Deno).
import { createClient, type SupabaseClient, type User } from "npm:@supabase/supabase-js@2.49.4";
import Stripe from "npm:stripe@17.7.0";

const SITIO = Deno.env.get("SITIO_URL") ?? "";

export const cors = {
  "Access-Control-Allow-Origin": SITIO || "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
}

/** Envuelve una función para que cualquier error vuelva como JSON con CORS (el navegador lo puede leer)
 * en lugar de un 500 sin cabeceras que el navegador reporta como «Failed to fetch». */
export function manejar(fn: (req: Request) => Promise<Response>) {
  return async (req: Request): Promise<Response> => {
    if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
    try {
      return await fn(req);
    } catch (e) {
      const m = (e as Error)?.message ?? String(e);
      console.error(m);
      if (/api key/i.test(m)) {
        // Stripe enmascara la llave en su mensaje (p. ej. «sk_test_****1234»): se puede mostrar sin exponerla
        const pista = /pk_(test|live)/i.test(m) ? " Pusiste la llave publicable (pk_…); va la secreta (sk_…)."
          : /rk_(test|live)/i.test(m) ? " Es una llave restringida (rk_…); usa la secreta estándar (sk_…) o dale permisos de Checkout, Customers y Billing Portal."
          : /did not provide|no api key/i.test(m) ? " El secreto está vacío." : "";
        return json({ error: `Stripe rechazó STRIPE_SECRET_KEY.${pista} Stripe dice: ${m}` }, 500);
      }
      if (/no such price/i.test(m)) {
        const pista = /live mode/i.test(m) ? " El precio está en modo real y la clave es de prueba: créalo en modo de prueba."
          : /test mode/i.test(m) ? " El precio está en modo de prueba y la clave es real: usa la clave de prueba."
          : /prod_/i.test(m) ? " Pusiste el id del producto (prod_…); va el id del precio (price_…)." : "";
        return json({ error: `Stripe no encuentra el precio de ese plan.${pista} Stripe dice: ${m}` }, 500);
      }
      return json({ error: `Error del servidor: ${m}` }, 500);
    }
  };
}

/** Cliente con la llave de servidor: ignora RLS. Solo vive aquí, nunca en el navegador. */
export function admin(): SupabaseClient {
  return createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false },
  });
}

/** El usuario que hace la petición, a partir de su token de sesión. */
export async function usuario(req: Request): Promise<User | null> {
  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!token) return null;
  const { data, error } = await admin().auth.getUser(token);
  return error ? null : data.user;
}

export function stripe(): Stripe {
  return new Stripe(Deno.env.get("STRIPE_SECRET_KEY")!, { httpClient: Stripe.createFetchHttpClient() });
}

// Desde el 22-nov-2026: Básica $99 MXN por 7 días y Avanzada $149 MXN por 15 días (solo fútbol);
// VIP $250 MXN por 30 días (fútbol + NBA, NFL, NHL, MLB y NCAA). Los ids de precio van en STRIPE_PRICE_*.
export const PRECIOS: Record<string, string | undefined> = {
  basica: Deno.env.get("STRIPE_PRICE_BASICA"),
  avanzada: Deno.env.get("STRIPE_PRICE_AVANZADA"),
  vip: Deno.env.get("STRIPE_PRICE_VIP"),
};

export function urlSitio(ruta: string): string {
  return SITIO.replace(/\/$/, "") + ruta;
}
