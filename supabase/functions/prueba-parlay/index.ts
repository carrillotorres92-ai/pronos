// Prueba gratis: entrega UNA sola vez las 3 combinaciones de parlay del día (riesgo bajo, medio y alto).
// La primera llamada las guarda en prueba_parlays; las siguientes devuelven las mismas, nunca otras.
// Lee datos/privado/parlays.json, que sube herramientas/publicar_web.py y que el navegador no puede leer.
import { admin, cors, json, usuario } from "../_shared/comun.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Método no permitido" }, 405);

  const user = await usuario(req);
  if (!user) return json({ error: "Crea tu cuenta o inicia sesión para usar la prueba gratis." }, 401);

  const db = admin();
  const { data: previa } = await db.from("prueba_parlays").select("entregados, fecha").eq("user_id", user.id).maybeSingle();
  if (previa) return json({ ya_usada: true, fecha: previa.fecha, parlays: previa.entregados });

  const { data: archivo, error } = await db.storage.from("datos").download("privado/parlays.json");
  if (error || !archivo) return json({ error: "Todavía no hay parlays publicados. Vuelve más tarde." }, 503);
  const datos = JSON.parse(await archivo.text());
  if (!Array.isArray(datos.parlays) || datos.parlays.length === 0) {
    return json({ error: "Hoy no hay partidos suficientes para armar los parlays. Vuelve mañana: tu prueba sigue disponible." }, 503);
  }

  const parlays = datos.parlays.slice(0, 3);
  // insert (no upsert): si dos pestañas piden a la vez, la segunda falla por la llave primaria y no duplica.
  const { error: e2 } = await db.from("prueba_parlays").insert({ user_id: user.id, entregados: parlays, fecha: datos.fecha });
  if (e2) {
    const { data: otra } = await db.from("prueba_parlays").select("entregados, fecha").eq("user_id", user.id).maybeSingle();
    if (otra) return json({ ya_usada: true, fecha: otra.fecha, parlays: otra.entregados });
    return json({ error: "No se pudo guardar tu prueba. Inténtalo en un minuto." }, 500);
  }
  return json({ ya_usada: false, fecha: datos.fecha, parlays });
});
