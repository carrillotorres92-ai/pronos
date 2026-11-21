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
  plan                text check (plan in ('mensual', 'quincenal')),
  estado              text not null default 'sin_plan',   -- active, trialing, past_due, canceled, sin_plan...
  vence               timestamptz,                        -- fin del periodo pagado
  actualizado         timestamptz not null default now()
);
alter table public.suscripciones enable row level security;

drop policy if exists "cada quien ve su suscripcion" on public.suscripciones;
create policy "cada quien ve su suscripcion" on public.suscripciones
  for select to authenticated using (user_id = (select auth.uid()));
-- Sin políticas de insert/update/delete: solo el servidor (service_role) escribe.

-- 2. Prueba gratis: 3 combinaciones de parlay, una sola vez ------------------------------------------
create table if not exists public.prueba_parlays (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  entregados jsonb not null,                -- las 3 combinaciones entregadas, para volver a verlas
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

-- 4. Bucket privado con los datos del dashboard ------------------------------------------------------
insert into storage.buckets (id, name, public)
values ('datos', 'datos', false)
on conflict (id) do update set public = false;

drop policy if exists "suscriptores leen datos" on storage.objects;
create policy "suscriptores leen datos" on storage.objects
  for select to authenticated
  using (bucket_id = 'datos' and (storage.foldername(name))[1] = 'web' and public.tiene_acceso());
-- La carpeta datos/privado/ (los parlays de la prueba) solo la lee el servidor.
