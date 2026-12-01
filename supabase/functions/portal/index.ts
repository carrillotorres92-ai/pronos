// Abre el portal de Stripe para que el suscriptor cambie de plan, actualice su tarjeta o cancele.
import { admin, cors, json, stripe, urlSitio, usuario, manejar } from "../_shared/comun.ts";

Deno.serve(manejar(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Método no permitido" }, 405);

  const user = await usuario(req);
  if (!user) return json({ error: "Inicia sesión." }, 401);

  const { data: fila } = await admin().from("suscripciones").select("stripe_customer").eq("user_id", user.id).maybeSingle();
  if (!fila?.stripe_customer) return json({ error: "Todavía no tienes un plan que administrar." }, 404);

  try {
    const sesion = await stripe().billingPortal.sessions.create({
      customer: fila.stripe_customer,
      return_url: urlSitio("/cuenta.html"),
    });
    return json({ url: sesion.url });
  } catch (e) {
    if (/no such customer/i.test((e as Error)?.message ?? "")) {
      return json({ error: "Tu plan no está ligado a un pago en Stripe, así que no hay nada que administrar aquí." }, 404);
    }
    throw e;
  }
}));
