-- Esquema del sitio de suscripción de Pronósticos de Fútbol.
-- Se pega completo en Supabase > SQL Editor > New query > Run. Es idempotente: se puede volver a correr.
--
-- Quién escribe qué:
--   * El navegador del usuario solo LEE su propia fila de suscripciones y de prueba_parlays.
--   * Las funciones del servidor (con la llave service_role) escriben: el webhook de Stripe actualiza
--     suscripciones y la función prueba-parlay entrega la prueba gratis una sola vez.
--   * Los datos del dashboard viven en el bucket privado "datos"; solo los lee quien tiene acceso.

-- 1. Suscripciones (una fila por usuario) -------------------------------------------------------------
create table if not exists public.suscripciones (
  user_id             uuid primary key references auth.users (id) on delete cascade,
  stripe_customer     text unique,
  stripe_subscription text unique,
  plan                text,                               -- basica (15 días), avanzada (30 días) o vip (30 días); desde el 8-dic-2026
  estado              text not null default 'sin_plan',   -- active, trialing, past_due, canceled, sin_plan...
  vence               timestamptz,                        -- fin del periodo pagado
  actualizado         timestamptz not null default now()
);
alter table public.suscripciones enable row level security;
-- Planes vigentes (se puede volver a correr: quita la regla anterior de mensual/quincenal si existía).
alter table public.suscripciones drop constraint if exists suscripciones_plan_check;
alter table public.suscripciones add constraint suscripciones_plan_check check (plan is null or plan in ('basica', 'avanzada', 'vip'));

drop policy if exists "cada quien ve su suscripcion" on public.suscripciones;
create policy "cada quien ve su suscripcion" on public.suscripciones
  for select to authenticated using (user_id = (select auth.uid()));
-- Sin políticas de insert/update/delete: solo el servidor (service_role) escribe.

-- 2. Prueba gratis: 1 parlay, una sola vez --------------------------------------------------------------
create table if not exists public.prueba_parlays (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  entregados jsonb not null,                -- el parlay entregado, para volver a verlo
  fecha      date not null,                 -- el día de los partidos que se entregaron
  creado     timestamptz not null default now()
);
alter table public.prueba_parlays enable row level security;

drop policy if exists "cada quien ve su prueba" on public.prueba_parlays;
create policy "cada quien ve su prueba" on public.prueba_parlays
  for select to authenticated using (user_id = (select auth.uid()));

-- 3. ¿Tiene acceso al dashboard? ---------------------------------------------------------------------
-- Un periodo pagado vigente; incluye 'past_due' mientras Stripe reintenta el cobro y no ha vencido.
create or replace function public.tiene_acceso()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.suscripciones s
    where s.user_id = (select auth.uid())
      and s.estado in ('active', 'trialing', 'past_due')
      and (s.vence is null or s.vence > now())
  );
$$;
revoke all on function public.tiene_acceso() from public;
grant execute on function public.tiene_acceso() to authenticated;

-- 3b. Permisos de tabla. Los proyectos nuevos de Supabase no los dan solos: sin esto, ni el sitio (authenticated)
--     puede leer el plan ni las funciones del servidor (service_role) pueden escribir. Las reglas RLS de arriba
--     siguen limitando a cada quien a su propia fila.
grant usage on schema public to authenticated, service_role;
grant select on public.suscripciones, public.prueba_parlays to authenticated;
grant select, insert, update, delete on public.suscripciones, public.prueba_parlays to service_role;
grant execute on function public.tiene_acceso() to authenticated, service_role;

-- 4. Bucket privado con los datos del dashboard ------------------------------------------------------
insert into storage.buckets (id, name, public)
values ('datos', 'datos', false)
on conflict (id) do update set public = false;

drop policy if exists "suscriptores leen datos" on storage.objects;
create policy "suscriptores leen datos" on storage.objects
  for select to authenticated
  using (bucket_id = 'datos' and (storage.foldername(name))[1] = 'web' and public.tiene_acceso());
-- La carpeta datos/privado/ (los parlays de la prueba) solo la lee el servidor.

-- 4b. NBA, NFL, NHL, MLB y NCAA (carpeta datos/usa/): solo el plan VIP (desde el 22-nov-2026).
--     Básica y Avanzada siguen leyendo solo datos/web/ (fútbol).
create or replace function public.tiene_vip()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.suscripciones s
    where s.user_id = (select auth.uid())
      and s.plan = 'vip'
      and s.estado in ('active', 'trialing', 'past_due')
      and (s.vence is null or s.vence > now())
  );
$$;
revoke all on function public.tiene_vip() from public;
grant execute on function public.tiene_vip() to authenticated, service_role;

drop policy if exists "vip leen deportes de EEUU" on storage.objects;
create policy "vip leen deportes de EEUU" on storage.objects
  for select to authenticated
  using (bucket_id = 'datos' and (storage.foldername(name))[1] = 'usa' and public.tiene_vip());

-- 4b2. Posiciones y tendencias de fútbol: solo Avanzada y VIP (desde el 8-dic-2026). La Básica abre partidos,
--      análisis, parlays del día, resultados y el generador; «Mi parlay» (VIP) se guarda en el navegador.
create or replace function public.tiene_avanzada()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.suscripciones s
    where s.user_id = (select auth.uid())
      and s.plan in ('avanzada', 'vip')
      and s.estado in ('active', 'trialing', 'past_due')
      and (s.vence is null or s.vence > now())
  );
$$;
revoke all on function public.tiene_avanzada() from public;
grant execute on function public.tiene_avanzada() to authenticated, service_role;

drop policy if exists "suscriptores leen datos" on storage.objects;
create policy "suscriptores leen datos" on storage.objects
  for select to authenticated
  using (bucket_id = 'datos' and (storage.foldername(name))[1] = 'web' and public.tiene_acceso()
         and name not in ('web/posiciones.json', 'web/tendencias.json', 'web/parlays_pro.json', 'web/parlays_copas.json',
                          'web/parlays_inferiores.json'));

-- 4b3. Parlays por categoría (desde el 9-dic-2026), además del parlay del día que ven todos los planes:
--      ligas profesionales y copas para Avanzada y VIP; divisiones inferiores solo para VIP.
drop policy if exists "avanzada leen posiciones y tendencias" on storage.objects;
create policy "avanzada leen posiciones y tendencias" on storage.objects
  for select to authenticated
  using (bucket_id = 'datos' and name in ('web/posiciones.json', 'web/tendencias.json', 'web/parlays_pro.json',
                                          'web/parlays_copas.json') and public.tiene_avanzada());

-- 4b4. Divisiones inferiores (Championship, League One, League Two, 2. Bundesliga…; desde el 9-dic-2026): sus
--      partidos, mercados, análisis, resultados, posiciones, jugadores y forma van en datos/inferiores/,
--      solo para Avanzada y VIP. La Básica no los ve.
drop policy if exists "avanzada leen divisiones inferiores" on storage.objects;
create policy "avanzada leen divisiones inferiores" on storage.objects
  for select to authenticated
  using (bucket_id = 'datos' and (storage.foldername(name))[1] = 'inferiores' and public.tiene_avanzada());

drop policy if exists "vip leen parlays de divisiones inferiores" on storage.objects;
create policy "vip leen parlays de divisiones inferiores" on storage.objects
  for select to authenticated
  using (bucket_id = 'datos' and name = 'web/parlays_inferiores.json' and public.tiene_vip());

-- 4c. Parlays guardados por cada usuario (desde el 22-nov-2026). Cada quien ve, guarda y borra solo los suyos;
--     el estado de cada selección (acierto, fallo, anulada) lo escribe el servidor al revisar los resultados.
create table if not exists public.mis_parlays (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  creado       timestamptz not null default now(),
  nombre       text check (char_length(nombre) <= 60),
  origen       text not null default 'armado' check (origen in ('armado', 'generado')),
  selecciones  jsonb not null check (jsonb_typeof(selecciones) = 'array' and jsonb_array_length(selecciones) between 2 and 12),
  estado       text not null default 'pendiente' check (estado in ('pendiente', 'ganado', 'perdido', 'anulado')),
  liquidado    timestamptz
);
create index if not exists mis_parlays_usuario on public.mis_parlays (user_id, creado desc);
alter table public.mis_parlays enable row level security;
drop policy if exists "cada quien ve sus parlays" on public.mis_parlays;
create policy "cada quien ve sus parlays" on public.mis_parlays for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists "suscriptores guardan parlays" on public.mis_parlays;
create policy "suscriptores guardan parlays" on public.mis_parlays for insert to authenticated
  with check (user_id = (select auth.uid()) and estado = 'pendiente' and public.tiene_acceso()
              and (select count(*) from public.mis_parlays m where m.user_id = (select auth.uid())) < 200);
drop policy if exists "cada quien borra sus parlays" on public.mis_parlays;
create policy "cada quien borra sus parlays" on public.mis_parlays for delete to authenticated using (user_id = (select auth.uid()));
grant select, insert, delete on public.mis_parlays to authenticated;
grant select, insert, update, delete on public.mis_parlays to service_role;

-- 5. Bucket público con lo que muestra la portada sin cuenta (portada.json: resultado del día y récords).
-- 8-dic-2026: también el video semanal de la portada (video_semana/<lunes>.mp4 y su imagen .jpg).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('publico', 'publico', true, 5242880, array['application/json', 'video/mp4', 'image/jpeg'])
on conflict (id) do update set public = true, file_size_limit = 5242880,
  allowed_mime_types = array['application/json', 'video/mp4', 'image/jpeg'];
