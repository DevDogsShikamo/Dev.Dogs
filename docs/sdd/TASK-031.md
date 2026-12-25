# TASK-031 — WhatsApp bot: walk attendance and scheduling from the chat

## 1. Metadata
- Task ID: TASK-031 · Status: BUILT (staging) · Priority: HIGH · Branch: feat/whatsapp-bot
- Created: 2026-12-22

## 2. Decisions (from the owner, 2026-12-22)
- W1 The business uses its own WhatsApp Business number for the repetitive work of the walks. The number stays in the
  WhatsApp Business app (coexistence) and the bot reads it through Meta's Cloud API.
  Constraint found on 2026-12-25: Meta lets a number join coexistence only through Embedded Signup run by a Tech
  Provider or Solution Partner, and DevDogs is neither yet (docs/soporte.md). Until then W2 works on Meta's test
  number or on a number used only by the bot, and W3 cannot run: the echoes it needs exist only in coexistence.
- W2 Attendance: the business or its walker writes "Grupo 1: Nala, Ruffo / grupo 2: Gaia / No salieron: Mora (se
  estaban mudando)" and the bot records it in DevDogs (walks done / not done with the reason; the charges follow the
  walks). No Notion: DevDogs is the record, and Reportes already exports Excel/CSV.
- W3 Scheduling: the client asks in the chat ("me sacas a Ruffo lunes y martes en la mañana") and the business
  confirms with a key phrase ("de una, ya te programo esos días a las 8am"). Only both together schedule. This counts
  as the client's approval that TASK-030 D3 asks for.
- W4 Cost 0: the bot only reads and replies inside the 24-hour window the sender opened (no templates), once per
  attendance list. Meta gives each number 1,000 free replies a month and, with no card on file, drops the rest instead
  of billing them (docs/soporte.md, "Qué cuesta"); a dropped reply does not undo the record. Reminders are not sent
  by the bot (the owner: "los avisos puede hacerlos la desktop de byte").

## 3. Rules (fixed, no AI; supabase/functions/whatsapp-webhook/parser.js)
- Attendance: every section (split on new line or "/", not inside parentheses) starts with `Grupo <x>:`,
  `No salieron:`, `No salió:` or `No fueron:`; names split on `,` `;` and ` y `; a reason goes in parentheses.
  Anything else is not an attendance list.
- Plan: weekdays by full name (`lunes` … `domingo`, `de lunes a viernes`), `mañana` / `tarde` after a day (or once
  for all), an hour (`a las 8am`, `8:30 a.m.`, `a las 3 pm`; 1–6 without am/pm = afternoon).
- Key phrase (only from the business's app): `te programo`, `te (lo|la|los|las) programo`, `te agendo`,
  `queda(n) programado(s)`, `quedó programado`. Not with `?` nor `no te programo`.
- Names are compared with accents, case and punctuation removed (`wa_norm` in SQL = `norm` in JS).

## 4. Who may do what (supabase/migrations/20261222100001_whatsapp.sql)
- Only the webhook (service role) calls `whatsapp_asistencia`, `whatsapp_solicitud`, `whatsapp_confirmar`.
- `whatsapp_numeros` ties Meta's phone_number_id to one business (support sets it).
- A sender is the ONE person of that business whose phone in `contactos` has the same last 10 digits; two people
  with the same number = nobody.
- Attendance: owner (also when typed in the business's app), office, or a walker (only his own walks). Today or
  yesterday (Bogotá) only. A walk moves only from programado/recibido/en_curso; one already marked the other way is
  reported, not changed. A name with no walk, or with several (two dogs of the same name, two outings), is reported.
- Request: only from a client of the business; keeps days, hour and the client's dogs named in it (not the text).
- Confirmation: pairs with the client's latest unused request of the last 48 hours. Days are the client's (the
  confirmation may narrow, never add: extra days reported); the hour is the business's, else the client's; dogs are
  those the client named, else those the business named, else the client's only dog. Outing = the active group at
  that hour, or morning (< 12:00) / afternoon; several → the one the dog already goes to; else reported, nothing
  guessed. Days are added to the dog's membership (days it had stay) through `grupo_agregar_perro_aplicar`.
- Every message id is processed once (Meta retries). Each result goes to the office bell (tipo `whatsapp`).
- Kept: no message text. An unused request is deleted after 7 days, the rest after 2 years [CONFIRMAR abogado].

## 5. Tests
- tests/security/whatsapp.test.mjs — rules and handler, incl. ATK forged/missing signature, wrong verify token.
- tests/security/whatsapp-db.test.mjs — staging: API callers refused, walker limited to his walks, strangers / clients /
  shared phones / old messages change nothing, request + confirmation schedule, no request / another client's / extra
  days refused, no guessing of the outing, plan sanitised.
- Live, 2026-12-25: staging, Meta's test number, app not published. A real message from a registered phone marked four
  walks done and one not done with its reason, and rang the bell. Scheduling (echoes) has never run against real Meta.

## 6. Out of scope / next
- Edits and deletions of a WhatsApp message (`edit` / `revoke` echoes) are ignored.
- Groups (Groups API: 8 participants, eligibility): the attendance goes in a direct chat to the number.
- Coexistence: DevDogs as a Tech Provider (business verification, App Review with two videos) and the Embedded Signup
  button, which is also how each business will connect its own number.
