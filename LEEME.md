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
5. Project Settings > API: copia la **Project URL** y la llave **anon public** a `public/js/config.js`.
   La llave **service_role** es secreta: va solo en las variables del paso 4, nunca en el sitio.

### 2. Stripe (cobros)

1. Crea la cuenta en stripe.com y verifica tu negocio en México. Antes de activarla, revisa que sus condiciones
   permitan vender pronósticos deportivos; si no, la alternativa es Mercado Pago y hay que adaptar las funciones.
2. Productos > «Pronósticos de Fútbol» con dos precios recurrentes en MXN:
   - $149 cada 30 días (intervalo personalizado; el código interno del plan es «mensual»).
   - $99 cada 15 días (intervalo personalizado; código «quincenal»).
   Copia el id de cada precio (`price_...`).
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

Instala la CLI de Supabase (`npm i -g supabase`), luego, desde la carpeta `web`:

```powershell
supabase login
supabase link --project-ref <tu-proyecto>
supabase secrets set SITIO_URL=https://tu-dominio.com STRIPE_SECRET_KEY=sk_test_... STRIPE_WEBHOOK_SECRET=whsec_... STRIPE_PRICE_MENSUAL=price_... STRIPE_PRICE_QUINCENAL=price_...
supabase functions deploy crear-checkout
supabase functions deploy portal
supabase functions deploy prueba-parlay
supabase functions deploy stripe-webhook --no-verify-jwt
```

`SUPABASE_URL` y `SUPABASE_SERVICE_ROLE_KEY` ya las pone Supabase dentro de las funciones.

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
hablan de actualizaciones, y la página no muestra la hora de publicación. Precios: «$149 MXN por 30 días», «$99 MXN por
15 días» y «1 prueba gratis».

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
