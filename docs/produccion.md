# Abrir DevDogs en producción

Los pasos, en orden. **Tú** haces los de las consolas (Supabase, Cloudflare, Didit, Resend, Meta). **Claude** corre los comandos, cada uno después de un "sí" tuyo. `<dominio>` es la dirección que va a escribir la gente.

- Producción es el proyecto `agutaluxzruuthbbagkh` de Supabase. Hoy tiene la base vieja y la página no está publicada: todo lo nuevo se ha probado solo en el ambiente de pruebas.
- Mientras no haya usuarios reales, la base se puede borrar y volver a crear. Desde el primero, los errores se corrigen con cambios nuevos ([README](../supabase/README.md#rollback-two-modes)).
- Las claves se pegan en la consola que las pide o en un archivo de tu PC, nunca en el chat ni en el repositorio, que es público.
- Los comandos de Cloudflare (`wrangler`) piden Node 22.19 o más nuevo: con el Node 20 del proyecto no arrancan.

## A. Antes: lo que bloquea

### 1. Empresa y abogado · Tú

- Entrega lo que falta en los textos legales: los datos de la empresa y las decisiones del abogado. Está marcado `[COMPLETAR]` y `[CONFIRMAR]`; Claude te da la lista con `grep -rn "COMPLETAR\|CONFIRMAR" src`.
- Pídele al abogado que confirme tres plazos que hoy son propuesta nuestra (en `supabase/migrations/`): 10 años para el expediente de una cuenta eliminada (`20261208170001_evidencia.sql`, línea 113), 24 meses para la historia de riesgo (`20261209130001_riesgo.sql`, línea 211) y 2 años para los registros de WhatsApp (`20261222100001_whatsapp.sql`, línea 377).
- La política debe nombrar a Cloudflare, que aloja la página, y a Resend, que envía los correos. También dice que la base está en `us-west-2`: compáralo con la región de producción, en [Settings > General](https://supabase.com/dashboard/project/agutaluxzruuthbbagkh/settings/general).
- **Claude** pasa los textos aprobados a la app y sube su versión, antes del paso 10: `src/lib/politica.js` y una migración que la registra ([cómo](../supabase/README.md#production-reset-human-task-h6), en "Changing the policy text"). Los demás textos que la gente acepta tienen su propia versión en ese archivo.
- **Listo si** esa búsqueda ya no encuentra textos que vea la gente. **Volver atrás:** publicar otra versión; las anteriores se conservan como prueba.

### 2. Dominio · Tú

- Cómpralo en Cloudflare, en [Register domains](https://dash.cloudflare.com/?to=/:account/registrar/register) ([guía](https://developers.cloudflare.com/registrar/get-started/register-domain/)). Si lo compras en otra parte, agrégalo en [Domains > Onboard a domain](https://dash.cloudflare.com/?to=/:account/domains/overview) y cambia los "nameservers" donde lo compraste ([guía](https://developers.cloudflare.com/fundamentals/manage-domains/add-site/)): la página solo puede usar un dominio que esté en tu cuenta de Cloudflare.
- **Listo si** aparece activo en Cloudflare > Domains.

### 3. Cuentas · Tú

- Enciende la verificación en dos pasos en Supabase, Cloudflare, Didit, Resend, Meta y GitHub: con cualquiera de ellas se llega a los datos o a la página.
- Decide el plan de Supabase ([precios](https://supabase.com/pricing)). El gratis no trae copias ([guía](https://supabase.com/docs/guides/platform/backups)) y pausa un proyecto que casi no se usa en 7 días ([guía](https://supabase.com/docs/guides/platform/free-project-pausing)). El Pro cuesta 25 USD al mes y guarda 7 días de copias. El paso 14 cubre las copias, pero no evita la pausa.
- **Listo si** el proyecto de producción abre y no está pausado.

### 4. Correo: Resend · Tú

- [Domains](https://resend.com/domains) > Add Domain: un subdominio, por ejemplo `correo.<dominio>`. Copia los registros que te da en Cloudflare > `<dominio>` > DNS; si alguno es CNAME, con la nube en gris ([guía](https://resend.com/docs/add-a-domain)).
- [API Keys](https://resend.com/api-keys): una clave con permiso "Sending access" solo para ese dominio. Se ve una sola vez ([guía](https://resend.com/docs/create-an-api-key)).
- Deja apagado el seguimiento de clics, como viene: puede dañar los enlaces de los correos ([guía](https://supabase.com/docs/guides/deployment/going-into-prod)).
- El plan gratis envía 100 correos al día y ahí para hasta el día siguiente ([límites](https://resend.com/docs/knowledge-base/account-quotas-and-limits)).
- **Listo si** el dominio dice "Verified": suele tardar 15 minutos y puede llegar a 72 horas. **Volver atrás:** borrar la clave.

### 5. Ingreso y correos en Supabase · Tú

En este orden: con el correo que trae Supabase solo le llegan mensajes a tu equipo ([guía](https://supabase.com/docs/guides/auth/auth-smtp)) y puede que no deje cambiar las plantillas ([guía](https://supabase.com/docs/guides/auth/auth-email-templates)).

| Dónde | Qué poner |
|---|---|
| [SMTP](https://supabase.com/dashboard/project/agutaluxzruuthbbagkh/auth/smtp) | Host `smtp.resend.com`, puerto `465`, usuario `resend`, contraseña: la clave del paso 4 ([guía](https://resend.com/docs/send-with-supabase-smtp)). Remitente: `avisos@correo.<dominio>`, nombre `DevDogs` |
| [Templates](https://supabase.com/dashboard/project/agutaluxzruuthbbagkh/auth/templates) | "Magic link or OTP" debe llevar `{{ .Token }}`: es el código que pide la app antes de marcar un cobro, dar permisos o dar de baja a alguien. Las demás pueden ir en español, sin quitarles `{{ .ConfirmationURL }}` |
| [Sign In / Providers](https://supabase.com/dashboard/project/agutaluxzruuthbbagkh/auth/providers) > Email | Encender "Confirm email" (hoy apagado en producción), "Secure email change" y "Secure password change". Dejar apagado "Require current password when changing password": la app no la envía así y el cambio fallaría. Contraseña: 6 caracteres o más, con letras y números, que la app ya exige; si pides más, primero se cambia la app |
| [URL Configuration](https://supabase.com/dashboard/project/agutaluxzruuthbbagkh/auth/url-configuration) | Site URL: `https://<dominio>`. Redirect URLs: `https://<dominio>/login` y `https://<dominio>/nueva-clave` |
| [Rate Limits](https://supabase.com/dashboard/project/agutaluxzruuthbbagkh/auth/rate-limits) | Con SMTP propio arranca en 30 correos por hora. Súbelo si vas a invitar a muchos el mismo día |

- Google, Apple y Microsoft: nada que hacer, están apagados en el código.
- **Listo si** pasan "Registro", "Código" y "Contraseña" en la parte C. **Volver atrás:** poner el valor anterior.

### 6. Didit real · Tú

En la [consola](https://business.didit.me), en la aplicación real, no en la de pruebas ("sandbox"):

1. Dos flujos ("workflows"): uno que pida solo el documento, y otro con documento, prueba de vida y comparación del rostro. Guarda el id de cada uno.
2. Developers > API keys: una clave. Las reales empiezan por `sk_live_` ([guía](https://docs.didit.me/getting-started/api-authentication)).
3. Developers > Webhooks: un destino a `https://agutaluxzruuthbbagkh.supabase.co/functions/v1/didit-webhook`, versión v3, con `status.updated` y `data.updated` ([guía](https://docs.didit.me/integration/webhooks)). Guarda su secreto.
4. Organization Settings > General > Privacy and data use: apaga "Allow Didit to use my organization's verification data to improve models" y confirma. Viene encendido, y apagarlo vale también para lo ya enviado ([aviso de Didit](https://didit.me/terms/verification-privacy-notice)).
5. Application settings > Data and privacy > Data retention: 1 año, lo que promete la política ([guía](https://docs.didit.me/console/data-retention)). Puede ser menos, si antes se cambia el texto.

- Verificar un documento cuesta 0,15 USD, y con rostro 0,33; Didit da 10 USD gratis al mes ([precios](https://docs.didit.me/getting-started/pricing)). Nuestro tope también es 10: unas 66 personas al mes. Después nadie nuevo puede verificarse ni entrar a su portal. Para subirlo, recarga en Didit y, en el editor SQL: `update public.didit_presupuesto set tope_usd = <usd> where id;`.
- **Listo si** pasa "Verificación" en la parte C. **Volver atrás:** borrar la clave y el destino.

### 7. Almacén de archivos · Claude, con tu aprobación

Desde `worker/`:

```bash
npx wrangler@4 r2 bucket create devdogs                # solo si no sale en `r2 bucket list`
npx wrangler@4 r2 bucket lifecycle add devdogs expire-30d-f f/ --expire-days 30
npx wrangler@4 r2 bucket lifecycle add devdogs expire-30d-respaldos respaldos/ --expire-days 30
npx wrangler@4 r2 bucket lock list devdogs-staging     # la regla de sellos/ que ya se probó
npx wrangler@4 r2 bucket lock add devdogs <nombre> sellos/ <la misma duración>
npx wrangler@4 r2 object get devdogs-staging/m/colombia-20261102.pmtiles --remote --file mapa.pmtiles   # mapa del paseador, 233 MB
npx wrangler@4 r2 object put devdogs/m/colombia-20261102.pmtiles --remote --file mapa.pmtiles
```

- Solo las fotos de paseos (`f/`) y las copias (`respaldos/`) se borran a los 30 días. Si `r2 bucket lifecycle list devdogs` muestra una regla sin carpeta, se quita después de agregar estas: borraría la evidencia de los incidentes ([README](../supabase/README.md)).
- El candado de `sellos/` impide cambiar o borrar la prueba diaria de que nadie alteró la bitácora ([guía](https://developers.cloudflare.com/r2/buckets/bucket-locks/)).
- **Listo si** `lifecycle list` y `lock list` muestran esas reglas. **Volver atrás:** `lifecycle remove` y `lock remove`.

### 8. Código · Claude, con tu aprobación

- Entorno de producción en `worker/wrangler.toml`: bucket `devdogs`, Supabase de producción, `ALLOWED_ORIGINS = "https://<dominio>"`, `workers_dev = true`, el `cron` diario y `name = "devdogs-fotos"`. Sin ese nombre, Cloudflare le suma el del entorno ([guía](https://developers.cloudflare.com/workers/wrangler/environments/)) y la app no lo encuentra. No lleva `ALLOW_LOCALHOST`.
- Entorno de producción en `sitio/wrangler.toml`, con `<dominio>` como `custom_domain` ([guía](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/)).
- En el mismo PR se cambian las pruebas que hoy prohíben a propósito esos entornos (`worker-secrets`, `csp-build`) y las que exigen los `[COMPLETAR]` (`policy-photos`, `politicas`, `consent`).
- `didit-sesion`, `didit-webhook` y `whatsapp-webhook` leen las claves viejas ("legacy") de Supabase, que quedan obsoletas a comienzos de 2027 ([aviso](https://supabase.com/docs/guides/api/api-keys)). Conviene cambiarlas antes de abrir; mientras tanto, no las apagues en [Settings > API Keys](https://supabase.com/dashboard/project/agutaluxzruuthbbagkh/settings/api-keys).
- **Listo si** las pruebas pasan contra el ambiente de pruebas y tú fusionas en `main` este PR y todo lo pendiente: de `main` sale la base del paso 10. **Volver atrás:** revertir el PR.

## B. El día de la apertura

### 9. Nadie real adentro · Tú

Mira [Authentication > Users](https://supabase.com/dashboard/project/agutaluxzruuthbbagkh/auth/users). Si hay una sola persona real, no sigas: el paso 10 borra a todos, también las cuentas de prueba que quedaron ahí.

### 10. Crear la base · Tú, con Claude al lado

- Copia la cadena de [Connect > Session pooler](https://supabase.com/dashboard/project/agutaluxzruuthbbagkh?showConnect=true&method=session) y ponle la contraseña. Si no la tienes, o tiene símbolos, crea ahí mismo una de letras y números ("Reset database password").
- En una terminal tuya, en la carpeta del proyecto y con `main` al día:

  ```bash
  npx supabase@3 db reset --db-url "<cadena>" --no-seed
  ```

- Borra las tablas y los usuarios de producción y crea la base completa: lee otra vez que la cadena diga `agutaluxzruuthbbagkh` y solo entonces responde `y`. Lo escribes tú porque está prohibido usar `--yes` ([README](../supabase/README.md#production-reset-human-task-h6)), y sin eso el programa no le acepta la orden a Claude ([guía](https://supabase.com/docs/reference/cli/supabase-db-reset)).
- En Storage, vacía y borra el bucket viejo `paseos`: el comando no borra archivos.
- El plazo de gracia para cuentas sin verificar (`verificacion_gracia`) no se toca: solo cubre cuentas anteriores a la base, y aquí no hay.
- **Listo si** termina sin errores y, en el [editor SQL](https://supabase.com/dashboard/project/agutaluxzruuthbbagkh/sql), `select count(*) from auth.users;` da 0 y `select jobname from cron.job;` muestra los trabajos `dd_…`.
- **Volver atrás:** repetirlo el mismo día, antes de las 11:55 p. m. A esa hora se cierra el primer sello, y su copia ya no se puede borrar. Lo de los pasos 11 y 12 no se pierde.

### 11. Claves y funciones · Tú pegas, Claude despliega

Tú, en [Edge Functions > Secrets](https://supabase.com/dashboard/project/agutaluxzruuthbbagkh/functions/secrets):

| Nombre | Valor | La usan |
|---|---|---|
| `ALLOWED_ORIGINS` | `https://<dominio>`, sin `/` al final | `check-email`, `didit-sesion` |
| `DIDIT_API_KEY` | Paso 6 | `didit-sesion`, `didit-webhook` |
| `DIDIT_WORKFLOW_ID` | Flujo de solo documento | `didit-sesion` |
| `DIDIT_WORKFLOW_FACIAL_ID` | Flujo con rostro | `didit-sesion` |
| `DIDIT_WEBHOOK_SECRET` | Secreto del destino | `didit-webhook` |
| `WHATSAPP_APP_SECRET`, `WHATSAPP_VERIFY_TOKEN`, `WHATSAPP_TOKEN` | Paso 15; pueden esperar | `whatsapp-webhook` |

Claude (las que empiezan por `SUPABASE_` las pone Supabase; aquí `--yes` es tu aprobación en el chat):

```bash
npx supabase@3 functions deploy check-email didit-sesion --project-ref agutaluxzruuthbbagkh --yes
npx supabase@3 functions deploy didit-webhook whatsapp-webhook --no-verify-jwt --project-ref agutaluxzruuthbbagkh --yes
```

**Listo si** las cuatro aparecen en [Edge Functions](https://supabase.com/dashboard/project/agutaluxzruuthbbagkh/functions). **Volver atrás:** Claude despliega la versión anterior.

### 12. Worker de fotos · Claude despliega, tú pegas

Va antes que la página: sin él no se suben fotos ni se puede quitar un perro que tenga una.

- **Claude**, desde `worker/`: `npx wrangler@4 deploy --env <producción>`.
- **Tú**, en [Workers & Pages](https://dash.cloudflare.com/?to=/:account/workers-and-pages) > `devdogs-fotos` > Settings > Variables and Secrets > Add, tipo "Secret" ([guía](https://developers.cloudflare.com/workers/configuration/secrets/)):
  - `R2_DRENAR_SECRETO`: lo que devuelve en el editor SQL `select decrypted_secret from vault.decrypted_secrets where name = 'dd_r2_drenar';`.
  - `RESPALDO_SECRETO`: una clave larga al azar, la misma del paso 14.
- **Listo si** `https://devdogs-fotos.devdogsco.workers.dev` responde `no_encontrado`. **Volver atrás:** el Worker > Deployments > Rollback ([guía](https://developers.cloudflare.com/workers/versions-and-deployments/rollbacks/)).

### 13. La página · Claude, con tu aprobación

- `npm run build` y `npx wrangler@4 deploy --config sitio/wrangler.toml --env <producción>`. Cloudflare crea solo el registro del dominio y el certificado.
- **Listo si** `https://<dominio>` abre desde un celular con datos y no dice "Sitio de prueba". **Volver atrás:** Rollback, como en el paso 12, o quitar el dominio en Settings > Domains & Routes.

### 14. Copia diaria · Tú y Claude

- **Tú** creas en la carpeta del proyecto el archivo `.env.produccion.local`, con ese nombre exacto: Git lo ignora, y `.env.produccion` no. Lleva `RESPALDO_DB_URL` (la cadena del paso 10), `RESPALDO_CLAVE` (nueva y guardada en tu gestor de contraseñas: sin ella la copia no se abre), `RESPALDO_SECRETO` (la del paso 12) y `RESPALDO_URL=https://devdogs-fotos.devdogsco.workers.dev`.
- **Claude** cambia la tarea de Windows: `powershell -ExecutionPolicy Bypass -File scripts/respaldo-tarea.ps1 -Env .env.produccion.local`. Hay una sola tarea: el ambiente de pruebas deja de copiarse.
- **Listo si** pasa "Copia y restauración" en la parte C. **Volver atrás:** el mismo comando con `-Env .env.test`.

## C. Comprobar antes de avisarle a nadie

Hacen falta dos personas, cada una con su correo y su documento (un documento sirve para una sola cuenta): una abre un negocio como paseador independiente y la otra es su cliente.

| Qué | Cómo | Bien si |
|---|---|---|
| Registro | El paseador se registra y abre el enlace del correo en el mismo navegador | Llega un enlace, no un código. Al entrar, la app pide los datos otra vez: hoy es así |
| Verificación | Verifica su cédula real en Didit. Repetir con un PPT cuando haya uno | Entra a su portal, y en Mis datos está el número correcto |
| Código | Guarda los datos legales del negocio (sin ellos nadie le puede reservar) | Llega un código al correo y se guardan |
| Reserva | Crea un servicio con precio y una salida, e invita al cliente: el código se ve una sola vez y se lo pasa a mano. El cliente se registra con ese correo (después del enlace, la app le pide el código otra vez), se verifica y reserva para hoy | Sale en la agenda del paseador y suena la campana |
| Foto | El paseador inicia el paseo y sube una foto; el cliente sube la de su perro | El cliente ve las dos |
| Contraseña | "¿Olvidaste tu contraseña?" | El enlace abre `/nueva-clave` y la clave nueva sirve |
| Copia y restauración | Al final, porque se guarda una sola copia por día: Claude corre `node scripts/respaldo.mjs .env.produccion.local` y la [restaura](soporte.md#restaurar-una-copia-de-seguridad) en un proyecto nuevo. El plan gratis permite dos activos ([límite](https://supabase.com/docs/guides/platform/billing-on-supabase)): pausa el de pruebas mientras tanto | `respaldos.log` termina en una línea `ok`, y la base restaurada tiene las mismas personas, perros y reservas. Nunca se ha hecho completa |
| Sello | Al día siguiente, en Cloudflare > R2 > `devdogs` > `sellos/`, abre el archivo nuevo | `select public.auditoria_sello_confirmar('<hash>');` da `true` |
| Trabajos de la noche | Al día siguiente: `select * from public.trabajos_errores;` | No trae nada |
| WhatsApp, si se conectó | El paseador escribe `salió <perro de hoy>` | Responde "✅ Salió hoy: …" y suena la campana |

Si quieres empezar sin estos datos, repite el paso 10 ese mismo día. No borres usuarios desde el panel: cada borrado deja un expediente guardado 10 años.

## D. Después

### 15. WhatsApp · opcional, cuando el negocio ya exista

- Los pasos están en [soporte](soporte.md#conectar-el-whatsapp-de-un-negocio-bot-de-asistencia-y-programación); `<ref>` es `agutaluxzruuthbbagkh`.
- Un número propio exige publicar la app de Meta con enlaces que abran: privacidad (`https://<dominio>/privacidad`), cómo borrar los datos (`https://<dominio>/privacidad#derechos`) y términos (`https://<dominio>/politicas`). También ícono, categoría, propósito y correo ([publicar](https://developers.facebook.com/documentation/development/create-an-app/whatsapp-use-case), [ajustes](https://developers.facebook.com/documentation/development/create-an-app/app-dashboard/basic-settings)).
- La app de Meta manda todo a una sola dirección. Al ponerle la de producción, el número de prueba puede seguir en el ambiente de pruebas con una dirección propia ([guía](https://developers.facebook.com/documentation/business-messaging/whatsapp/webhooks/override)).

### 16. Lo que se vence o hay que mirar

| Cuándo | Qué |
|---|---|
| Cada semana | [Solicitudes de datos](../supabase/README.md#data-rights-requests-ley-1581-how-staff-process-them): vencen a los 10 o 15 días hábiles y nada avisa. `respaldos.log`: una línea `ok` por día; tampoco avisa si falta. `trabajos_errores` vacía. [Riesgo y alertas](soporte.md#señales-de-riesgo-solo-devdogs) |
| Cada mes | Gasto de Didit: `select public.didit_gasto_mes();` |
| Cada 3 meses (sugerido) | Repetir la restauración de la parte C |
| Cada año | El dominio: se renueva solo mientras la tarjeta sirva |
| 2027-02-23 | Vence el token de WhatsApp del ambiente de pruebas ([paso 4](soporte.md#pasos-con-el-número-de-prueba-o-uno-solo-para-el-bot)). El de producción vence según lo que elijas al crearlo: anótalo aquí |

## E. Publicar el sitio de prueba

Está listo y sin publicar. No depende de nada de lo anterior: usa el ambiente de pruebas (`ruutxrqocwphzufenzti`) y cualquiera con el enlace lo puede abrir.

1. **Claude**, desde `worker/`: `npx wrangler@4 deploy --env staging`.
2. **Tú**, en [Secrets](https://supabase.com/dashboard/project/ruutxrqocwphzufenzti/functions/secrets): `ALLOWED_ORIGINS` = `https://devdogs-pruebas.devdogsco.workers.dev`. Sirve para `check-email` y `didit-sesion`, sin volver a desplegarlas ([guía](https://supabase.com/docs/guides/functions/secrets)).
3. **Tú**, en [URL Configuration](https://supabase.com/dashboard/project/ruutxrqocwphzufenzti/auth/url-configuration) > Redirect URLs, agrega tres: esa dirección sola, con `/login` y con `/nueva-clave`. La primera hace que el enlace de registro vuelva a este sitio ([guía](https://supabase.com/docs/guides/auth/redirect-urls)).
4. **Claude**, con Node 22.19 o más nuevo: `npm run publicar:pruebas`.
5. **Comprobar** desde un celular con datos: dice "Sitio de prueba", entra una cuenta de demostración y se ven una foto y el mapa. **Volver atrás:** borrar el Worker `devdogs-pruebas` en Cloudflare.

Sin SMTP propio, los correos de este ambiente solo le llegan a tu equipo, y pocos por hora: otra persona no puede registrarse ahí.

## F. Por confirmar

- La región de la base de producción, si sus claves "legacy" siguen encendidas y si ya existe el bucket `devdogs`.
- Cuánto dura el candado de `sellos/` en pruebas: no está escrito en el repositorio.
- La política dice que el código del correo vale 15 minutos. Supabase lo deja valer una hora ([guía](https://supabase.com/docs/guides/auth/auth-email-passwordless)) y los 15 minutos cuentan desde que se escribe. O se corrige el texto, o se baja "Email OTP expiration" a 900, que acorta igual los enlaces de registro y de contraseña.
- Con qué campo y tipo devuelve Didit una cédula real y un PPT: solo se ha probado con datos simulados.
- El máximo de 3 verificaciones por persona al día (`supabase/functions/didit-sesion/handler.js`): es propuesta nuestra.
- Si Meta deja crear un token de producción que no venza.
