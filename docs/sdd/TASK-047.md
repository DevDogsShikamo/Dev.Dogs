# TASK-047 — The portals: list and detail, what comes next, one face for each dog

Owner request, 2026-12-29: "Revisa el frontend y mis especificaciones en el contexto sobre lo que quiero para la UI/UX: ese es tu primer borrador. Llévalo lo más lejos que puedas."

And the same day, about the walker's portal that is published (the one of [TASK-038](TASK-038.md)): "no me disgusta, me parece que lo tenemos bien pensado y distribuido, pero que se puede mejorar".
So the walker's home takes its distribution from there: figures above, the card with how much of the day is done, today's outings under it. The letters, colours and icons are the ones of section 1.

Later the same day, on seeing the path of outings (round stops joined by paw prints): "no me gusta […] simular los cursos de duolingo con las rutas, eso no va para nada con el sentido de la aplicacion, por favor no lo incluyas". So the outings are rows, and nothing in the app looks like a course or a game.

This opens the look for one piece of work; [TASK-042](TASK-042.md) section 3 (nothing without the owner) is again the rule when it ends.

## 1. What the owner has asked for before, and stays as it is
- Letters, colours, line icons, the entry pages with their photo, the verification page, and Duolingo's buttons ([TASK-035](TASK-035.md)).
- Discord is the reference of how it is used, never of how it looks. Troko likewise. Byte's component is not touched.
- Everybody can do in the app everything their permission allows ([TASK-036](TASK-036.md)): nothing that can be done today is lost or gets further than one more touch.
- Sizes fixed and in order; everything in rem, vh and vw; the whole space used; no scroll that is not needed; nothing moves by itself while the person is on it; motion soft and from the centre; the same on
  the web, Android and the computer; the catalogue first ([TASK-034](TASK-034.md)).

## 2. What was wrong (pictures of the 4 roles on both sizes, with an invented business)
| | |
|---|---|
| Space | On the computer from a third to two thirds of each section was empty; lists 40rem wide, profile 34rem, figures full width |
| Weight | Each row repeats two to four buttons: 32 walks = 64 buttons in the client's agenda; four in each walker, outing and dog |
| What now | The homes count ("16 paseos", "32 paseos próximos") and do not say what comes next nor who has it |
| Dogs | The same dog is a letter in one place, an emoji in another and a photo in another; one without a photo is told apart by nothing |
| Agenda | On the phone 2.7 days fit, and on the computer Monday is hidden to the left; the business reads its week as one long column |
| Loose | A dog's photo on the client's home leaves its circle; "D" where the logo goes; "$ 0/mes", "0 min"; white on orange and green of low contrast; 12 months fill the phone in Reportes; the policy notice takes 8rem of a phone |

## 3. The three rules
**A. Three zones.** Computer (64rem and wider): menu, list, detail. The page does not scroll: the list and the detail do, each on its own. The row is one button and says who, one line more and its state. The actions
live in the detail, with one main one. Until a row is touched the detail shows one, with only what was already read: the first of the list (filtered, if there is a search); in what has an hour, the one on the way or
the next. Phone: the list is the page, and the detail opens over it, whole screen, with the arrow to go back. How it is built, always the same:
- A1. `abierto` holds the id touched; `get verX` gives it back while it is in the list, or the default one. The detail is `each lista as p where p.id == verX` with **one single `Stack` inside**: Muten leaves behind a `when` that hangs
  straight from the `each`, and does not mount a `Custom` again, when the row changes.
- A2. An action of the detail takes the id **of the row drawn**, never from a state that is only filled by touching (`grupos.modoPresIds`, `ficha.perro`).
- A3. Touching a row and changing section clear every question that was open: `conf`, `bajaId`, `cancelId`, `rpgId`, `repFoto`, `rsBorrar`, `ficha.relQuitar`, `coQuitar`, `planes.cancela`, `reportes.rechazoId`, `noSalId`, `incPres`,
  and the local photos of a walk. Editing does not change the row.
- A4. Each row carries its `id`; without it the row is made again on each reading and loses the focus.
- A5. What asks an address, a route or a code (`Ver ruta`, the invitation) is a button, never open by itself.

**B. What comes next.** Each home answers it at the top with the same card (`.dd-lema`): who, what, how much of the day is done and one button. Client: the next walk of their dog, or the one that is out now (not who walks it: a client may not read that). Walker: the outing to start, the one to finish, or
the next. Business: today by walker, along the hours, and what has nobody.

**C. One face for each thing.** Dog: its photo or its letter, in a circle with two ears, the same in every place. Person: letter in a rounded square. Time: `diaCorto` and 24 h. An empty list shows one of the owner's
three drawn dogs and the button that fills it. What a role may not read is not shown as empty: owners of a dog and prices keep the doors they have today.

## 4. Shared pieces (catalogue "Zonas", "Caras", "Qué sigue")
`.dd-zonas` > `.dd-lista` + `.dd-detalle` (`.abierta` on the phone); `.dd-fila` the row; `.dd-det-head`, `.dd-det-acts`, `.dd-det-sec`; part `Cara(nombre, foto)`; part `Nada(dibujo, titulo, texto)`; `.dd-lema` with part `Avance(pct, texto)`; part `Cifra`; `.dd-semana` seven
days to touch; `.dd-tramo` the day in one bar; `.dd-tablero` the hours by walker. The forms stay in their sheets.

## 5. By portal
Every action of today keeps its label and has its place; the list is [TASK-047-acciones.md](TASK-047-acciones.md).

**Client.** Inicio: card of what comes next, what the business proposes (Aprobar, Rechazar), the week, balance, last photos, dogs. Mis perros: list and detail (data, plan, next walk; Editar, Estado de cuenta). Agenda: the week above, the walks of the day chosen or
all the coming ones, and the past ones apart; the detail holds times, photos (each with Reportar foto), Reprogramar and Cancelar. Reservar and Tienda: same rows; the sheet asks as today, with who provides the service beside the button that hires. Perfil: reviews, WhatsApp, policies and leaving, as options.
**Walker and independent.** Inicio: figures, card with the map, and today's outings as rows; on the computer the walk touched opens beside them, and before touching, the one on the way or the next. Alerts of compatibility, the points that could not be read and the legal data to fill stay above. Grupos: the day on the left and the walk on the right (what today is "modo paseo"), Organizar as it is. Perros: list and sheet of the dog as detail.
Agenda: seven days without moving sideways on the computer; on the phone it starts on the day, and Día, Semana and Mes stay. Above it, what nobody took (Tomar), Proponer servicio and the rest days; dragging a walk to another hour stays.
Servicios (with the zones), Mis grupos, Invitar clientes, Reseñas, Incidentes and Planes: same rows and detail. Mi horario, Reportes, Datos legales and Políticas: their form, using the width.
**Business.** Inicio: the day in one bar, what has nobody, the board. Paseadores, Clientes, Salidas, Perros and Servicios: list and detail. Agenda: the seven days, the outings of the day chosen, and the detail with
its dogs, times, Ver ruta, Reprogramar and Asignar; today is chosen when it opens. Proponer servicio in its head, and the days without service below. Servicios keeps the zones. Reseñas and Incidentes: same rows. Reportes: "‹ month ›" and CSV, Excel in its head; figures, charges, plans and
"Por paseador" side by side. For the board the reading of the agenda grows with the duration, the names of the dogs and the id of the walker, which these roles may already read.
**All.** The mark in the place of the "D". The policy notice in one line from 48rem and in the lines it needs on the phone, never cut. The floating language button goes: the option is in Perfil. Profile: figures and options side by side on the computer.

## 6. Attack tests
On the invented business of `tests/ui/_portales.mjs` (no account, no staging) unless said.
- Z-1 Every action of [the annex](TASK-047-acciones.md), by role (five: owner, office, company's walker, independent, client): there, and it calls the same function with the same data. The office does not see what is the owner's, nor the company's walker what is the business's, in the detail either.
- Z-2 Showing the detail or changing it makes no new request to the database: route, map and code only with their button. On the phone it is not on the page for a screen reader nor for the keyboard.
- Z-3 The thing open in the detail leaves the list (removed here or by another person), or the list is read again: no empty box, no detail of another one with the buttons of the first; what was being confirmed is no longer asked.
- Z-4 Going from one row to another with a question or an edit open does not apply it to the second; nor does a photo that is still going up change of outing.
- Z-5 Names of 100 letters without spaces, 0, 1 and 300 rows, a name with `<img onerror>`, a photo that does not arrive: nothing leaves its box and nothing runs.
- Z-6 No section scrolls sideways nor hides an action at 320, 390, 768, 1024, 1280 and 1920 wide, 600 tall, letter at 200 %. In the program, with its bar.
- Z-7 Keyboard: the row opens with Enter, Escape closes the detail of the phone and gives the focus back to its row; the Back of the phone does the same, closes first what is on top, and no Back is lost; the row open is `aria-current`. Each button has a name.
- Z-8 With reduced motion nothing moves. Without it, only `transform` and `opacity`, less than 0.3 s.
- Z-9 What could not be read is said (TASK-039): no detail, board, week or card with data that did not arrive, and no "nada" in their place.
- Z-10 A long text of a row goes on to a second line, between words; only what is longer ends in dots (2026-12-30, seen with the full demo data).
- Z-11 On the phone the bar of the new terms gives its width to the text, without the icon.
- Z-10 Contrast of 4.5 for each text and 3 for what marks a state; the state is never only a colour.
- Z-11 A finger fits: 2.5rem at least in what is touched.
- Z-12 Two weeks ahead in the business agenda and back to the home: the home shows today.

## 7. Acceptance
- A1 Pictures before and after of each section, 5 roles and both sizes, looked at one by one.
- A2 Z-1 to Z-12, `test:client`, `test:ui`, `lint`. U4 (px and loose colours) does not go up.
- A3 The whole browser suite with accounts, with its tests following the new place of each action and none taken away.
- A4 The real program, with its bar, opens the portals and passes its tests.

## 8. Out of scope
New functions, permissions or migrations; new data, except a wider `select` of what the role may already read; dark theme; chat; the landing; Byte; the Android widget.
