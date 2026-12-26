# TASK-031 — WhatsApp bot: walk attendance and scheduling from the chat

## 1. Metadata
- Task ID: TASK-031 · Status: TESTING (staging only; scheduling never run against real Meta) · Priority: HIGH · Branches: feat/whatsapp-bot, feat/whatsapp-texto-libre
- Created: 2026-12-22 · Free text: 2026-12-25

## 2. Decisions (from the owner, 2026-12-22)
- W1 The business uses its own WhatsApp Business number for the repetitive work of the walks. The number stays in the
  WhatsApp Business app (coexistence) and the bot reads it through Meta's Cloud API.
  Constraint found on 2026-12-25: Meta lets a number join coexistence only through Embedded Signup run by a Tech
  Provider or Solution Partner, and DevDogs is neither yet (docs/soporte.md). Until then W2 works on Meta's test
  number or on a number used only by the bot, and W3 cannot run: the echoes it needs exist only in coexistence.
- W2 Attendance (how it may be written: W5): the business or its walker writes "Grupo 1: Nala, Ruffo / grupo 2: Gaia / No salieron: Mora (se
  estaban mudando)" and the bot records it in DevDogs (walks done / not done with the reason; the charges follow the
  walks). No Notion: DevDogs is the record, and Reportes already exports Excel/CSV.
- W3 Scheduling: the client asks in the chat ("me sacas a Ruffo lunes y martes en la mañana") and the business
  confirms with a key phrase ("de una, ya te programo esos días a las 8am"). Only both together schedule. This counts
  as the client's approval that TASK-030 D3 asks for.
- W4 Cost 0: the bot only reads and replies inside the 24-hour window the sender opened (no templates), once per
  attendance list. Meta gives each number 1,000 free replies a month and, with no card on file, drops the rest instead
  of billing them (docs/soporte.md, "Qué cuesta"); a dropped reply does not undo the record. Reminders are not sent
  by the bot (the owner: "los avisos puede hacerlos la desktop de byte").
- W5 Free text (2026-12-25): "la idea es que se pueda escribir de diferentes maneras": the team writes the attendance as each person
  writes, with typing mistakes, nicknames, sentences, lists or marks, and the bot understands it. Built with fixed rules: cost 0 and
  no message leaves DevDogs. An AI for what the rules do not understand is not built: it needs the owner's approval and a new
  policy text, because the messages would go to a third party.

## 3. Rules (fixed, no AI; supabase/functions/whatsapp-webhook)
### Attendance (asistencia.js)
The bot first gets the sender's walks of that day (`whatsapp_contexto`), then looks for those dogs in the text and for the words that
say whether each one went out. A walk marked as done is charged, so a wrong reading is a wrong charge. From that follow the rules:
- A1 It records only what is clear and asks for the rest in the same reply, with buttons if it is one question (Meta allows 3). Nothing
  is recorded before the answer. The answer may also be written: "sí", "no, ninguno", "solo faltó Toby".
- A2 A dog is recognised by its name, a nickname, a diminutive, how it sounds or one typing mistake (two in long names; none in names
  of three letters). An everyday word is never a misspelt dog ("mas" is not Max), nor is a misspelt everyday word ("hloa" is "hola", not Lola).
- A3 A misspelt "no" ("n salió", "mo", "np") asks. It is never read as a yes.
- A4 "Todos" is recorded only if every word up to it is understood and the message has no name it does not know. A number must fit:
  "salieron los 3 del sur" asks if the outing has two walks.
- A5 An outing is named by its name, number ("los del 2"), hour ("las 8", "las seis y media") or time of day. One that did not go out
  ("la ruta sur no salió por el paro") is recorded as such, also before its hour. "Todos" reaches only the walks that are due.
- A6 Writing again corrects what the bot recorded. What was marked in the app, or is already paid, stays, and the reply says so. After
  "no, mentira, salió Ruffo" in the same message, the first dog is asked.
- A7 "Rufi es Ruffo", "a Toby le decimos mono" teach a nickname. From the owner or the office it serves the whole business; from a
  walker, only himself and only for the dogs he walks.
- A8 Today, or yesterday if the message says so. Other days are not recorded and the reply says it.
- A9 "Ya terminamos" and "todo listo" do not say who: it asks for the walks that are due. A dog that is only mentioned ("Toby está
  feliz") is asked while its walk is due and nobody has marked it. Any other talk gets no reply, except "hola" / "ayuda" (how to
  write) and voice notes (not understood yet). To be reviewed if the number enters
  coexistence: there the business also talks with its team.
### Scheduling (parser.js)
- Plan: weekdays, whole, short or misspelt, ranges ("de lunes a viernes", "entre semana menos el miércoles"), `mañana` / `tarde` per
  day or once for all, an hour (1–6 without am/pm = afternoon). No plan when the message cancels, gives a choice or speaks of one date
  ("este lunes"): what is scheduled repeats every week, single dates are not built.
- Key phrase (only from the business's app): `te programo`, `te los agendé`, `queda programado`, `listo, reservado`… Not when it is denied,
  asked or still depends on something ("si me confirmas").
- Names are compared with accents, case and punctuation removed (`wa_norm` in SQL = `norm` in JS).

## 4. Who may do what (supabase/migrations/20261222100001_whatsapp.sql, 20261225100001_whatsapp_texto_libre.sql)
- Only the webhook (service role) calls `whatsapp_contexto`, `whatsapp_asistencia`, `whatsapp_apodo`, `whatsapp_solicitud` and
  `whatsapp_confirmar`; nobody reads or writes the `whatsapp_*` tables through the API.
- `whatsapp_numeros` ties Meta's phone_number_id to one business (support sets it).
- A sender is the ONE person of that business whose phone in `contactos` has the same last 10 digits; two people with the same
  number = nobody. The account must be enabled (`cuenta_habilitada`: not frozen, and verified or inside the grace period), as in the app.
- Attendance: owner (also when typed in the business's app), office, or a walker (reads and marks only his own walks). Today or
  yesterday (Bogotá). A walk moves from programado/recibido/en_curso, or from what the bot itself recorded if it is not paid. The reply
  uses the same words for a dog with no walk and for one that does not exist, so a walker does not learn which dogs he does not walk.
- Typed in the business's app (echo): only a list with headings counts; nobody is answered and what is not clear goes to the bell.
- Request: only from a client of the business; keeps days, hour and the client's dogs named in it (not the text).
- Confirmation: pairs with the client's latest unused request of the last 48 hours. Days are the client's (the
  confirmation may narrow, never add: extra days reported); the hour is the business's, else the client's; dogs are
  those the client named, else those the business named, else the client's only dog. Outing = the active group at
  that hour, or morning (< 12:00) / afternoon; several → the one the dog already goes to; else reported, nothing
  guessed. Days are added to the dog's membership (days it had stay) through `grupo_agregar_perro_aplicar`.
- Every message id is processed once (Meta retries). Each result goes to the office bell (tipo `whatsapp`).
- Kept: no message text and no phone (`whatsapp_mensajes.telefono` was dropped on 2026-12-25: phones live only in `contactos`, RV-6b).
  The nicknames, until the dog, the walker or the business is deleted. An unused request is deleted after 7 days, the rest after 2
  years [CONFIRMAR abogado].

## 5. Tests
- tests/security/whatsapp.test.mjs — the webhook and the conversation with the walks in memory (`_whatsapp.mjs`), incl. ATK
  forged/missing signature, wrong verify token, strangers, made-up button ids.
- tests/security/whatsapp-frases.test.mjs — nine exams (`whatsapp-frases.mjs`, 882 messages, answers written before running them): none
  recorded wrong and a minimum understood in each, which may only go up; and the same messages with one random typing mistake.
- tests/security/whatsapp-db.test.mjs — staging: API callers refused, walker limited to his walks, strangers / clients /
  shared phones / frozen or unverified accounts / old days change nothing, corrections, nicknames, request + confirmation schedule, no
  request / another client's / extra days refused, no guessing of the outing, no phone or text stored.
- Live, 2026-12-25: staging, Meta's test number, app not published. A real message from a registered phone marked four
  walks done and one not done with its reason, and rang the bell. Scheduling (echoes) has never run against real Meta.

How well it reads, on messages written by the author of the rules (real messages are the true test):

| Measure (2026-12-25) | Understood whole | Asked | Silent | Recorded wrong |
|---|---|---|---|---|
| Exam 9, 60 everyday messages, first run, before any fix | 51 | 7 | 1 | 1 (debatable) |
| The nine exams, 882 messages, after the fixes | 813 | 68 | 1 | 0 |
| One random typing mistake per message, 14,369 messages | 11,214 | — | — | 47 (17 as "went out") |

## 6. Out of scope / next
- Voice notes: the bot answers that it does not understand them. Transcribing them means sending the audio to a third party.
- Single dates ("este lunes") are not scheduled, only weekdays that repeat.
- The nicknames and requests of WhatsApp are not in the data export of Mis datos.
- Edits and deletions of a WhatsApp message (`edit` / `revoke` echoes) are ignored.
- Groups (Groups API: 8 participants, eligibility): the attendance goes in a direct chat to the number.
- Coexistence: DevDogs as a Tech Provider (business verification, App Review with two videos) and the Embedded Signup
  button, which is also how each business will connect its own number.
