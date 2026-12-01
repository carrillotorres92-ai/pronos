// Prueba gratis: entrega UNA sola vez 1 parlay del día (el de riesgo bajo).
// La primera llamada lo guarda en prueba_parlays; las siguientes devuelven el mismo, nunca otro.
// Lee datos/privado/parlays.json, que sube herramientas/publicar_web.py y que el navegador no puede leer.
import { admin, cors, json, usuario, manejar } from "../_shared/comun.ts";

Deno.serve(manejar(async (req) => {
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

  // 1-dic-2026: solo se entrega el parlay de HOY (fecha de México) y con todos sus partidos por empezar.
  // Si el archivo es de otro día (una corrida no se publicó) o sus partidos ya arrancaron (entre corridas),
  // no se gasta la prueba: el usuario vuelve cuando se publique el siguiente.
  const hoyMX = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Mexico_City" }).format(new Date());
  if (datos.fecha !== hoyMX) {
    return json({ error: "El parlay de hoy todavía no se publica. Vuelve más tarde: tu prueba sigue disponible." }, 503);
  }
  type Leg = { fecha?: string; hora?: string };
  type Parlay = { riesgo?: string; selecciones?: Leg[] };
  const ahora = Date.now();
  // México centro no tiene horario de verano desde 2022: UTC-6 fijo
  const porJugar = (p: Parlay) => (p.selecciones ?? []).length > 0 && (p.selecciones ?? []).every((l) =>
    !!l.fecha && Date.parse(`${l.fecha}T${l.hora || "23:59"}:00-06:00`) > ahora);
  const vigentes = (datos.parlays as Parlay[]).filter(porJugar);
  if (vigentes.length === 0) {
    return json({ error: "Los partidos del parlay de hoy ya empezaron. Vuelve con el siguiente: tu prueba sigue disponible." }, 503);
  }
  // 1 parlay gratis: el de riesgo bajo (o el primero vigente)
  const parlays = [vigentes.find((p) => p.riesgo === "bajo") ?? vigentes[0]];
  // insert (no upsert): si dos pestañas piden a la vez, la segunda falla por la llave primaria y no duplica.
  const { error: e2 } = await db.from("prueba_parlays").insert({ user_id: user.id, entregados: parlays, fecha: datos.fecha });
  if (e2) {
    const { data: otra } = await db.from("prueba_parlays").select("entregados, fecha").eq("user_id", user.id).maybeSingle();
    if (otra) return json({ ya_usada: true, fecha: otra.fecha, parlays: otra.entregados });
    return json({ error: "No se pudo guardar tu prueba. Inténtalo en un minuto." }, 500);
  }
  return json({ ya_usada: false, fecha: datos.fecha, parlays });
}));
