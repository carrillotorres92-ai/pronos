// Crea la sesión de pago de Stripe Checkout para el plan elegido (básica, avanzada o VIP).
// Llamada desde cuenta.html con la sesión del usuario. Devuelve { url } para redirigir.
import { admin, cors, json, PRECIOS, stripe, urlSitio, usuario, manejar } from "../_shared/comun.ts";

Deno.serve(manejar(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Método no permitido" }, 405);

  const user = await usuario(req);
  if (!user) return json({ error: "Inicia sesión para suscribirte." }, 401);

  const { plan } = await req.json().catch(() => ({}));
  const precio = PRECIOS[plan as string];
  if (!precio) return json({ error: "Plan desconocido. Elige básica, avanzada o VIP." }, 400);

  const db = admin();
  const st = stripe();
  const { data: fila } = await db.from("suscripciones").select("stripe_customer, estado, vence").eq("user_id", user.id).maybeSingle();

  if (fila && ["active", "trialing"].includes(fila.estado) && (!fila.vence || new Date(fila.vence) > new Date())) {
    return json({ error: "Ya tienes una suscripción activa. Puedes cambiarla desde «Administrar mi plan»." }, 409);
  }

  let cliente = fila?.stripe_customer as string | undefined;
  if (cliente) {
    // El cliente guardado pudo crearse con otra clave (otra cuenta o modo de Stripe) o haberse borrado:
    // si Stripe ya no lo encuentra, se crea uno nuevo en lugar de fallar con «No such customer».
    const existe = await st.customers.retrieve(cliente).then((c) => !(c as { deleted?: boolean }).deleted).catch((e) => {
      if ((e as { code?: string })?.code === "resource_missing" || /no such customer/i.test((e as Error)?.message ?? "")) return false;
      throw e;
    });
    if (!existe) cliente = undefined;
  }
  if (!cliente) {
    const c = await st.customers.create({ email: user.email, metadata: { user_id: user.id } });
    cliente = c.id;
    await db.from("suscripciones").upsert({ user_id: user.id, stripe_customer: cliente, actualizado: new Date().toISOString() });
  }

  const sesion = await st.checkout.sessions.create({
    mode: "subscription",
    customer: cliente,
    line_items: [{ price: precio, quantity: 1 }],
    client_reference_id: user.id,
    subscription_data: { metadata: { user_id: user.id, plan } },
    locale: "es",
    allow_promotion_codes: true,
    success_url: urlSitio("/cuenta.html?pago=ok"),
    cancel_url: urlSitio("/cuenta.html?pago=cancelado"),
  });
  return json({ url: sesion.url });
}));
