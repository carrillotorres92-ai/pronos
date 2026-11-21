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

export const PRECIOS: Record<string, string | undefined> = {
  mensual: Deno.env.get("STRIPE_PRICE_MENSUAL"),
  quincenal: Deno.env.get("STRIPE_PRICE_QUINCENAL"),
};

export function urlSitio(ruta: string): string {
  return SITIO.replace(/\/$/, "") + ruta;
}
