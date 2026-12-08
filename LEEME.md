# Sitio de suscripción en 8 bits

Sitio propio con cuentas de usuario y suscripción para el dashboard de pronósticos. Los cálculos se siguen haciendo
en tu PC con Claude Code; el sitio solo muestra los datos a quien tiene un plan activo.

```
public/                  el sitio (HTML, CSS y JS sin compilar)
  index.html             portada pública
  entrar.html            entrar y crear cuenta
  cuenta.html            plan, pago, administrar y prueba gratis
  app.html               área privada (partidos, análisis, parlays, resultados)
  js/config.js           URL y llave pública de Supabase (vacías = modo demo)
  datos-demo/            copia local de los datos para probar sin cuentas
supabase/
  schema.sql             tablas, reglas de acceso (RLS) y el bucket privado "datos"
  functions/             crear-checkout, portal, stripe-webhook, prueba-parlay
herramientas/
  publicar_web.py        arma los archivos del dashboard y los sube al bucket
```

## Probarlo ahora en tu PC (modo demo)

Con `js/config.js` vacío el sitio funciona sin cuentas ni pagos y lo dice en pantalla.

```powershell
C:\Users\cesar\AppData\Local\Python\bin\python.exe herramientas\publicar_web.py --demo
C:\Users\cesar\AppData\Local\Python\bin\python.exe -m http.server 8080 --directory public
```

Abre http://localhost:8080, entra con «Entrar a la demo» y recorre el dashboard.

## Ponerlo en línea, paso a paso

Las cuentas las creas tú; nunca me pases contraseñas ni llaves secretas por el chat.

### 1. Supabase (cuentas, base de datos y archivos privados)

1. Crea un proyecto en supabase.com (región: la más cercana a México, por ejemplo `us-east-1`).
2. SQL Editor > New query > pega todo `supabase/schema.sql` > Run.
3. Authentication > Providers > Email: activado, con «Confirm email».
4. Authentication > URL Configuration: Site URL = la dirección de tu sitio (paso 3).
5. Project Settings > API: copia la **Project URL** (https://<tu-proyecto>.supabase.co) y la llave **publishable** (`sb_publishable_...`) a `public/js/config.js`.
   Las llaves **secret** (`sb_secret_...`) y **service_role** son secretas: van solo en las variables del paso 5, nunca en el sitio.

### 2. Stripe (cobros)

1. Crea la cuenta en stripe.com y verifica tu negocio en México. Antes de activarla, revisa que sus condiciones
   permitan vender pronósticos deportivos; si no, la alternativa es Mercado Pago y hay que adaptar las funciones.
2. Catálogo de productos > «Pronósticos de Fútbol» con tres precios recurrentes en MXN (periodo personalizado en días):
   - Básica: $99 cada 15 días (código interno `basica`).
   - Avanzada: $149 cada 30 días (código `avanzada`).
   - VIP: $250 cada 30 días (código `vip`).
   (8-dic-2026: la Básica pasó de 7 a 15 días y la Avanzada de 15 a 30, con los mismos precios. En Stripe un precio
   no cambia de periodo: se crean precios nuevos y se actualizan STRIPE_PRICE_BASICA y STRIPE_PRICE_AVANZADA.)
   Copia el id de cada precio (`price_...`). La prueba gratis (1 parlay) no pasa por Stripe.
3. Configuración > Portal de clientes: actívalo (cambiar de plan, cancelar, actualizar tarjeta).
4. Desarrolladores > Webhooks > Añadir destino:
   `https://<tu-proyecto>.supabase.co/functions/v1/stripe-webhook`, con los eventos
   `checkout.session.completed`, `customer.subscription.created`, `customer.subscription.updated`,
   `customer.subscription.deleted`, `invoice.paid` e `invoice.payment_failed`. Copia el secreto de firma (`whsec_...`).
5. Haz todo primero en **modo de prueba** y paga con la tarjeta de prueba 4242 4242 4242 4242.

### 3. Hosting del sitio (Cloudflare Pages, gratis y con uso comercial)

1. Sube la carpeta `web` a un repositorio de GitHub (privado está bien).
2. Cloudflare > Workers & Pages > Create > Pages > conecta el repositorio.
   Build command: vacío. Output directory: `public`.
3. Conecta tu dominio en Custom domains.

### 4. Funciones del servidor

La CLI de Supabase se usa con `npx` (no se instala con `npm i -g`, Supabase no lo permite). Desde la carpeta `web`:

```powershell
npx.cmd supabase login
npx.cmd supabase link --project-ref <tu-proyecto>
npx.cmd supabase secrets set SITIO_URL=https://tu-dominio.com STRIPE_SECRET_KEY=sk_test_... STRIPE_WEBHOOK_SECRET=whsec_... STRIPE_PRICE_BASICA=price_... STRIPE_PRICE_AVANZADA=price_... STRIPE_PRICE_VIP=price_...
npx.cmd supabase functions deploy crear-checkout --no-verify-jwt --use-api
npx.cmd supabase functions deploy portal --no-verify-jwt --use-api
npx.cmd supabase functions deploy prueba-parlay --no-verify-jwt --use-api
npx.cmd supabase functions deploy stripe-webhook --no-verify-jwt --use-api
```

`SUPABASE_URL` y `SUPABASE_SERVICE_ROLE_KEY` ya las pone Supabase dentro de las funciones.

Todas van con `--no-verify-jwt`: los proyectos nuevos firman las sesiones con llaves ES256 que la verificación automática de Supabase rechaza. Cada función comprueba la sesión por su cuenta (`auth.getUser`), así que sigue protegida.

### 5. El puente con Claude Code

En tu PC, guarda las dos variables como variables de entorno de tu usuario (Configuración de Windows > Variables de
entorno), no en un archivo del proyecto:

- `SUPABASE_URL` = la Project URL
- `SUPABASE_SERVICE_ROLE_KEY` = la llave service_role

Prueba la subida:

```powershell
C:\Users\cesar\AppData\Local\Python\bin\python.exe herramientas\publicar_web.py --subir
```

Cuando funcione, pídeme agregar este paso al final de la tarea de cada 6 horas (`pronosticos-futbol`), justo después
de publicar el dashboard de claude.ai. Es un cambio en la tarea programada y necesita tu autorización.

## Textos del sitio

El sitio no menciona el dashboard ni los horarios de actualización: publicar_web.py quita del análisis las claves que
hablan de actualizaciones, y la página no muestra la hora de publicación. Planes: Básica ($50 MXN por 7 días), Avanzada ($99 MXN por 15 días), VIP ($150 MXN por 30 días) y 1 parlay gratis.

## Reglas que ya trae

- Solo quien tiene un plan activo (pagado y no vencido) puede leer los datos: la regla vive en la base de datos
  (`tiene_acceso()` + política del bucket), no solo en la página.
- La prueba gratis se entrega una sola vez por cuenta, en el servidor (`prueba_parlays`). Alguien podría abrir varias
  cuentas con correos distintos; si pasa, se puede exigir verificar el teléfono.
- Registro con casilla de 18 años o más y avisos de que son probabilidades, no consejo de apuesta.

## Pendiente tuyo

- Términos y condiciones y aviso de privacidad (LFPDPPP), idealmente revisados por un abogado.
- Facturación ante el SAT de lo que cobres.
- La actualización depende de que tu PC esté encendida con la app abierta.
