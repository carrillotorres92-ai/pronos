// Recibe los avisos de Stripe y mantiene al día la tabla suscripciones.
// Se despliega SIN verificación de JWT (Stripe no manda sesión de Supabase): supabase functions deploy stripe-webhook --no-verify-jwt
// La autenticidad se comprueba con la firma (STRIPE_WEBHOOK_SECRET).
import Stripe from "npm:stripe@17.7.0";
import { admin, stripe } from "../_shared/comun.ts";

const cripto = Stripe.createSubtleCryptoProvider();

async function guardar(sub: Stripe.Subscription) {
  const userId = sub.metadata?.user_id;
  const db = admin();
  const fila = {
    stripe_customer: typeof sub.customer === "string" ? sub.customer : sub.customer.id,
    stripe_subscription: sub.id,
    plan: sub.metadata?.plan ?? null,
    estado: sub.status,
    vence: new Date(((sub as unknown as { current_period_end?: number }).current_period_end ?? sub.items.data[0]?.current_period_end ?? 0) * 1000).toISOString(),
    actualizado: new Date().toISOString(),
  };
  if (userId) {
    await db.from("suscripciones").upsert({ user_id: userId, ...fila });
  } else {
    // Sin metadata (p. ej. creada a mano en Stripe): se busca por cliente.
    await db.from("suscripciones").update(fila).eq("stripe_customer", fila.stripe_customer);
  }
}

Deno.serve(async (req) => {
  const firma = req.headers.get("Stripe-Signature");
  const cuerpo = await req.text();
  let evento: Stripe.Event;
  try {
    evento = await stripe().webhooks.constructEventAsync(cuerpo, firma!, Deno.env.get("STRIPE_WEBHOOK_SECRET")!, undefined, cripto);
  } catch (e) {
    return new Response(`Firma inválida: ${(e as Error).message}`, { status: 400 });
  }

  const st = stripe();
  switch (evento.type) {
    case "checkout.session.completed": {
      const s = evento.data.object as Stripe.Checkout.Session;
      if (s.subscription) await guardar(await st.subscriptions.retrieve(s.subscription as string));
      break;
    }
    case "customer.subscription.created":
    case "customer.subscription.updated":
    case "customer.subscription.deleted":
      await guardar(evento.data.object as Stripe.Subscription);
      break;
    case "invoice.paid":
    case "invoice.payment_failed": {
      const inv = evento.data.object as Stripe.Invoice & { subscription?: string };
      if (inv.subscription) await guardar(await st.subscriptions.retrieve(inv.subscription));
      break;
    }
  }
  return new Response(JSON.stringify({ recibido: true }), { headers: { "Content-Type": "application/json" } });
});
