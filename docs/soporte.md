# Soporte: buscar casos, evidencia y señales de riesgo

Todo esto se corre en el **SQL Editor del panel de Supabase**. Ninguna clave de la API puede leer estos datos, a
propósito: no hay pantalla en la app. Cada búsqueda pide un **motivo** y **quién la hace**; los dos quedan en la
bitácora (auditoría, operación `LECTURA`), así que escribe el motivo real.

## Encontrar a una persona

Por documento, correo o id de cuenta. Deja en `null` lo que no tengas. Encuentra también cuentas ya borradas,
por su expediente.

```sql
select * from public.caso_buscar('CC', '1234567890', null, null, 'Reclamo de cobro #123', 'Ana (soporte)');
select * from public.caso_buscar(null, null, 'persona@correo.com', null, 'Solicitud de la Fiscalía', 'Ana (soporte)');
```

`estado` es `activa`, `congelada` o `borrada`.

## Qué hizo en el tiempo

```sql
select at, operacion, tabla, fila, columnas, valores, ip, sesion
  from public.caso_linea_tiempo(array['<user_id>']::uuid[], '2026-01-01', now(), 'Reclamo de cobro #123', 'Ana (soporte)');
```

## Paquete de evidencia

Las filas con su hash, si la cadena está íntegra (`cadena_integra`), el primer eslabón roto si lo hay y los sellos
diarios del periodo. Guárdalo como archivo `.json` y entrégalo tal cual.

```sql
select public.caso_evidencia(array['<user_id>']::uuid[], '2026-01-01', now(), 'Solicitud de la Fiscalía', 'Ana (soporte)');
```

Abrir los datos personales del expediente de una cuenta borrada (documento, nombre, correo descifrados):

```sql
select * from public.expediente_abrir('<user_id>', 'Solicitud de la Fiscalía', 'Ana (soporte)');
```

Revisar toda la cadena de la bitácora: devuelve `null` si está íntegra, o el id de la primera fila alterada.

```sql
select public.auditoria_verificar();
```

Con los años la cadena completa tarda. Para revisar solo un tramo, pasa el primer y el último id (el paquete de evidencia ya revisa solo el tramo de su período):

```sql
select public.auditoria_verificar(<id desde>, <id hasta>);
```

## Señales de riesgo (solo DevDogs)

Se recalculan cada noche a las 5:10. **No se muestran a negocios ni paseadores y no deciden nada solas**: son
para que una persona mire con cuidado. Una señal puede estar equivocada; lee siempre la `explicacion`.

```sql
-- Lo más alto de hoy
select tipo, nivel, puntaje, explicacion, negocio_id, sujeto
  from riesgo.senales where nivel = 'alto' order by puntaje desc limit 50;

-- Todo lo de una persona
select tipo, nivel, puntaje, explicacion from riesgo.senales where sujeto = '<user_id>';

-- Cómo ha cambiado (24 meses de historia)
select dia, tipo, nivel, puntaje from riesgo.historial where sujeto = '<user_id>' order by dia desc;

-- Segmentos de clientes de un negocio
select datos ->> 'segmento' segmento, count(*) from riesgo.senales
 where tipo = 'segmento' and negocio_id = '<negocio_id>' group by 1;
```

| tipo | qué mira |
|---|---|
| `pago` | servicios cobrables sin pagar y la antigüedad del más viejo (180 días) |
| `cuidado` | inasistencias e incidentes de pelea o lesión con sus perros (180 días) |
| `abandono` | días sin servicio frente a su ritmo habitual |
| `segmento` | grupo del cliente dentro del negocio: `fiel`, `nuevo`, `en_riesgo`, `ocasional` (90 días) |
| `paseador` | incidentes graves por cada 100 servicios; no prueba culpa (180 días) |
| `negocio` | caída de perros atendidos y parte sin pagar (90 días) |

## Alertas de seguridad

Posible toma de cuenta, borrado masivo y horario inusual. Revisa las pendientes y márcalas al terminar:

```sql
select id, tipo, actor, dia, explicacion, datos from riesgo.alertas where revisada_at is null order by creada_at desc;

update riesgo.alertas set revisada_por = 'Ana (soporte)', revisada_at = now(), nota = 'Era la persona: cambió de celular'
 where id = <id>;
```

Si una alerta resulta ser fraude, el congelamiento lo decide una persona:

```sql
select public.cuenta_congelar('<user_id>', 'Toma de cuenta confirmada, alerta #<id>', 'Ana (soporte)');
```

## Eliminar una cuenta por solicitud (sin selfie)

Para eliminar una cuenta con documento verificado, la app pide una selfie. Es un dato biométrico y nadie está obligado a darlo, así que quien no quiera hacerla pide la **Supresión de la cuenta** desde Mis datos, y soporte la ejecuta. Antes de ejecutarla, confirma por el correo de la cuenta que la pidió esa persona: la selfie existía para frenar una sesión robada.

Busca la solicitud y ejecútala. Hace lo mismo que el botón de la app: revisa que no tenga pendientes, rechaza sus propuestas, responde la solicitud, deja la cuenta 30 días en espera y cierra sus sesiones.

```sql
select id, user_id, detalle, created_at from public.solicitudes_datos
 where tipo = 'supresion' and estado <> 'respondida' order by created_at;

do $$
declare
  v_uid    uuid := '<user_id>';
  v_sol    uuid := '<id de la solicitud>';
  v_motivo text := public.cuenta_bloqueo(v_uid);
  v_cuando timestamptz := now() + interval '30 days';
begin
  if v_motivo is not null then raise exception 'cuenta_pendiente:%', v_motivo; end if;
  if not exists (select 1 from public.solicitudes_datos where id = v_sol and user_id = v_uid and tipo = 'supresion') then
    raise exception 'la solicitud no es de esa cuenta';
  end if;
  update public.propuestas set estado = 'rechazada'
   where estado = 'pendiente' and perro_id in (select public.perros_solo_mios(v_uid));
  update public.solicitudes_datos set estado = 'respondida', respondida_at = now(),
         respuesta = 'Cuenta desactivada: se elimina el ' || to_char(v_cuando at time zone 'America/Bogota', 'DD/MM/YYYY')
                     || ' si no vuelves a entrar.'
   where id = v_sol;
  insert into public.cuenta_eliminaciones (user_id, eliminar_at, solicitud_id) values (v_uid, v_cuando, v_sol);
  delete from auth.sessions where user_id = v_uid;
end $$;
```

Si sale `cuenta_pendiente:<motivo>`, la persona tiene deuda, paseos o es dueña de un negocio; respóndele qué falta. El cierre de un negocio no entra en este paso.

## Restaurar una copia de seguridad

Cada día a las 9:00 p. m., una tarea programada de Windows en tu PC ("DevDogs respaldo diario", creada con `scripts/respaldo-tarea.ps1`) corre `scripts/respaldo.mjs`, que guarda una copia cifrada de la base en R2, en `respaldos/<día>.gpg`. Si el PC estaba apagado a esa hora, la copia corre apenas se enciende. Corre sin abrir ninguna ventana. Cada copia deja una línea en `respaldos.log`: `ok`, `ERROR` con el motivo, o `CORTADO` si una copia anterior no alcanzó a terminar (por ejemplo, porque se apagó el PC). Conviene mirarlo de vez en cuando: nada avisa si faltan días. Las copias se borran solas a los 30 días. La contraseña de la base no sale de tu PC. Incluye los secretos del Vault: sin ellos no se podrían leer los documentos cifrados después de restaurar.

Para abrirla hace falta `RESPALDO_CLAVE`, que está en tu gestor de contraseñas. Sin esa clave la copia no se puede abrir.

```bash
npx wrangler@4 r2 object get devdogs/respaldos/<día>.gpg --remote --file respaldo.gpg
gpg --decrypt respaldo.gpg > respaldo.tar      # pide la clave
tar -xf respaldo.tar                            # base.dump y vault.json
pg_restore --list base.dump | head              # revisar antes de restaurar
```

Restaura en un proyecto nuevo, nunca encima de producción. Después, crea en su Vault los secretos de `vault.json` con los mismos nombres (`vault.create_secret(<secreto>, <nombre>)`). Borra `respaldo.tar`, `base.dump` y `vault.json` al terminar: contienen los documentos y las claves.

Una copia trae de vuelta las cuentas que pidieron su eliminación después de ese día. Si la base anterior todavía abre, están en `solicitudes_datos` (tipo `supresion`, creadas después de la copia): hay que volver a eliminarlas antes de abrir.

## Conectar el WhatsApp de un negocio (bot de asistencia y programación)

Qué hace y sus reglas: `docs/sdd/TASK-031.md`. Lo hace soporte, una vez por negocio.

### Qué número se puede usar

| Número | Asistencia | Programar desde el chat | Qué exige Meta |
|---|---|---|---|
| De prueba, lo da Meta al crear la app | Sí | No | Nada. Es gratis y habla con hasta 5 teléfonos registrados ([Meta](https://developers.facebook.com/docs/whatsapp/cloud-api/get-started/)) |
| Uno solo para el bot | Sí | No | Que no esté en uso en WhatsApp ([Meta](https://developers.facebook.com/documentation/business-messaging/whatsapp/business-phone-numbers/phone-numbers)) |
| El que el negocio ya usa en la app WhatsApp Business (coexistencia) | Sí | Sí | Que lo conecte un Tech Provider o Solution Partner ([Meta](https://developers.facebook.com/documentation/business-messaging/whatsapp/embedded-signup/onboarding-business-app-users)) |

Programar desde el chat necesita coexistencia porque el bot tiene que ver lo que el negocio escribe en su propia app. DevDogs todavía no es Tech Provider: hay que verificar la empresa con sus documentos, pasar la revisión de la app con dos videos ([Meta](https://developers.facebook.com/documentation/business-messaging/whatsapp/solution-providers/get-started-for-tech-providers)) y construir el botón de conexión (Embedded Signup). Meta no dice si un Tech Provider puede conectar su propio número: hay que preguntarlo antes de empezar el trámite.

### Qué cuesta

Nada, mientras no se registre una tarjeta en Meta. Recibir mensajes es gratis y cada número tiene 1.000 respuestas gratis al mes; sin tarjeta, al pasar ese tope Meta deja de entregar las respuestas en vez de cobrarlas ([Meta](https://developers.facebook.com/documentation/business-messaging/whatsapp/pricing)). El bot manda una sola respuesta por cada lista de asistencia, y la lista queda registrada aunque la respuesta no se entregue.

### Pasos con el número de prueba o uno solo para el bot

Los nombres de los menús son los del panel de Meta de diciembre de 2026, en inglés, según guías de terceros ([Appwrite](https://appwrite.io/blog/post/whatsapp-ai-agent-appwrite-functions), [Mingleego](https://mingleego.com/docs/guides/whatsapp), [PinegrapCMS](https://github.com/kodpen/PinegrapCMS/issues/13077)). La pantalla puede salir en español.

1. En https://developers.facebook.com/apps: "Create App", caso de uso "Connect with customers through WhatsApp", y elegir o crear el portafolio del negocio.
2. En "Use cases" (lápiz) > "Customize" > "Step 1. Try it out" están el token ("Generate token"; el nuestro vencía en menos de una hora), el "Phone Number ID" del número de prueba y el "Messaging account ID", que es la cuenta de WhatsApp. En "Manage phone number list" se registran los teléfonos que van a probar; WhatsApp le manda un código a cada uno. Un número propio se registra en "Step 2. Production setup".
3. En "App settings > Basic" están el "App ID" y el "App secret" (botón "Show").
4. Token para dejarlo fijo: https://business.facebook.com/settings > "System users", con la app y la cuenta de WhatsApp asignadas y los permisos `whatsapp_business_messaging` y `whatsapp_business_management`. La guía de Meta usa una vigencia de 60 días: hay que renovarlo antes. Para pruebas basta cambiar el del paso 2 por uno de 60 días: `POST https://graph.facebook.com/v23.0/oauth/access_token` con `grant_type=fb_exchange_token`, `client_id` (App ID), `client_secret` (App secret) y `fb_exchange_token` (el token).
5. Poner los secretos sin imprimirlos y desplegar: `supabase secrets set WHATSAPP_APP_SECRET=… WHATSAPP_VERIFY_TOKEN=… WHATSAPP_TOKEN=… --project-ref <ref>` y `supabase functions deploy whatsapp-webhook --no-verify-jwt --project-ref <ref>`. Siempre con el `--project-ref`: sin él, el CLI apunta a producción.
6. En "Step 2. Production setup > Configure Webhooks": en "Callback URL", `https://<ref>.supabase.co/functions/v1/whatsapp-webhook`; en "Verify token", el mismo token de verificación; "Verify and save", y revisar que `messages` diga "Subscribed". Con coexistencia, también `smb_message_echoes`. Lo mismo se puede hacer con `POST https://graph.facebook.com/v23.0/<App ID>/subscriptions`, usando `<App ID>|<App secret>` como token.
7. Suscribir la cuenta de WhatsApp a la app: `POST https://graph.facebook.com/v23.0/<id de la cuenta de WhatsApp>/subscribed_apps` con el token. Sin esto pueden no llegar mensajes aunque el webhook esté verificado.
8. Para probar no hace falta publicar la app: los mensajes de un teléfono de prueba registrado llegan (comprobado el 2026-12-25 con el número de prueba). Para usar un número propio sí hay que publicarla, según las guías ([Mingleego](https://mingleego.com/docs/guides/whatsapp)). Pide llenar "Privacy Policy URL", "User data deletion" y "Category" en "App settings > Basic", con enlaces públicos que abran; después, "Publish" en el menú izquierdo.
9. Ligar el número al negocio: `insert into public.whatsapp_numeros (phone_number_id, negocio_id) values ('<phone_number_id>', '<negocio_id>');`
10. Cada cliente, paseador y persona de oficina debe tener en Mis datos el mismo teléfono con el que escribe por WhatsApp. Si dos personas del negocio tienen el mismo número, el bot no reconoce a ninguna. Tampoco reconoce a quien tiene la cuenta congelada o sin verificar.

Con coexistencia, además: la app WhatsApp Business debe ser la versión 2.24.17 o más nueva y abrirse al menos cada 13 días ([360dialog](https://docs.360dialog.com/docs/hub/embedded-signup/whatsapp-coexistence)), o Meta desconecta el número.

Probar: el paseador escribe al número `salió <perro de hoy>` y recibe "✅ Salió hoy: …"; la campana del negocio muestra el aviso de WhatsApp.

### Qué entiende el bot

El equipo escribe como quiera: en lista, en una frase, por grupos, con marcas (✅ ❌), con errores de escritura o con apodos. El bot registra lo que está claro, pregunta el resto con botones y en la misma respuesta dice qué registró y qué falta. Con `hola` explica cómo escribirle.

| Para | Escribir | Límite |
|---|---|---|
| Corregir algo | Lo correcto: `Nala no salió, estaba enferma` | No cambia lo que se marcó en la app ni lo ya cobrado: eso se corrige en la app |
| Enseñar un apodo | `la gorda es Nala` | Del dueño o la oficina, sirve a todo el negocio; de un paseador, solo a él y con los perros que pasea |
| Registrar lo de ayer | `ayer Nala no salió` | Días anteriores, solo en la app |

Si el bot no contesta: el teléfono no está en Mis datos (paso 10), la cuenta está congelada o sin verificar, el token venció (paso 4) o el mensaje no hablaba de la asistencia. Todavía no entiende notas de voz.
