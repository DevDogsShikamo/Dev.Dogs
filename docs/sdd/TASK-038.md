# TASK-038 — The app looks like Duolingo, with DevDogs' own colours

> **Undone by the owner on 2026-12-29** ([TASK-042](TASK-042.md)). Kept as history: nothing here describes the app.

Owner request, 2026-12-28: "Rediseñame el front de la aplicación para que se vea la UI como Duolingo."

Reference, not a copy: its language (flat colour, thick lines, solid lower edges, one round letter, a mascot that talks, a
path with stops). The lilac, Byte, the texts and the drawings are DevDogs'; nothing of Duolingo's is used.

## 1. The language
- White ground. Cards and fields have a 0.125rem line and no shadow; what can be pressed has a solid lower edge.
- Letter: **Nunito** (SIL OFL, `public/fonts/`), 600 to 900. The landing page keeps its own letters.
- Icons with colour: **Fluent Emoji Flat** (MIT, dev dependency; Muten puts only the used ones in the build). An action inside
  a button (close, edit, add) keeps the line icon.
- New colours in `theme.muten`: `sol` (on the way, progress, Byte's notice), `biensoft` (done), `campo` (ground of a field).
- State of an outing, the same everywhere: lilac = to come, yellow = on the way, green = done.
- A date is read, not decoded: `diaCorto` ("Hoy", "Mañana", "Lun 4 ene", with its year when it is past). No emoji inside a
  text: an icon or the word.
- Sentence case, never capitals. No letter under 0.8rem outside the calendar and the organizer.

## 2. The home of the three portals
1. **Bar of numbers** (`Cifra`), always at the top; each one opens its section. The bell is at its end.
2. **Byte** (`IslaByte`): his face and a bubble with the next outing; yellow in the last 15 minutes.
3. **Banner**: greeting, what there is today, one action, and how much of the day is done (`Avance`).
4. **Path of the day** (`Nodo`, `NodoCara`): one stop for each outing, in order, joined by paw prints. The next one has the ring
   and the bubble. A walker opens the walk, the business its agenda, the client their booking.

On a computer what goes beside the path (balance, proposals, today's dogs or counts) is a column on the right.

## 3. The pages without a portal
Sign in, sign up, join, new password, complete, conditions: one column. Byte says the title (`ByteDice`), then the fields, and
the main button in a bar at the bottom. The photo of the sign-in page is gone: it showed another brand.
- Sign up: the three roles are cards, one under the other, with what each one means.
- `/verificar-documento`: keeps its layout and the dog drawings; it takes the letter, the colours and the buttons of the app
  (it was black on sand, SDD-6).
- `/mis-datos`: each section is a card.

## 4. Decisions
- The client's home no longer repeats the list with "Reprogramar" and "Cancelar": each stop opens Agenda, where they are.
- Byte's floating window and the Android widget keep the look the owner approved.
- "Sitio de prueba" is a strip with its own room (`--aviso`): floating, it covered the numbers at the top.
- `byte-buddy` obeys `quieto` also in its full mode: it blinks and nothing else, and not even that with reduced motion.

- What could not be read is said, never drawn as empty. Reports show no amount until every figure arrived (`reportes.estado`):
  a skeleton while it reads, and "No pudimos cargar el reporte" with "Reintentar" when a read fails. A refresh that fails
  keeps the month already on screen.
- "Top servicios" says a single service in words: Muten draws no ring for one slice.

## 5. Checks
- `tests/client/reportes.test.mjs`: each read of the report failing on its own, and the next try. `revision-qa.test.mjs` (QA-1):
  the same in a browser, with the button.
- `tests/ui`: the piece "Inicio" is in the catalogue; approved pictures in `docs/ui/`. Loose colours went from 353 to 236 and px
  from 1100 to 861, and those are the new limits (U4).
- `tests/client/isla.test.mjs`: the short date of a stop. `tests/client/fonts.test.mjs`: Nunito, served from the app.
- Contrast of the text on each new ground: 4.5 or more.

## 6. Outside
- The landing page: it is the public web, not the app.
- Dark mode.
