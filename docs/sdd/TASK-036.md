# TASK-036 — In the app each person does everything their permission allows

Owner request, 2026-12-28: "Ya cuando se vayan a la aplicación deberían de poder hacer todo, programaciones, ver rutas y
todas las issues del proyecto en base a quien tiene permisos para cada cosa."

The database already decides who can do what (RLS and the guards of each RPC). This task closes the places where the
database allows something and no screen offers it. No new permission. One migration, for a fault found on the way (2.3).

## 1. Who does what

| | Client | Company walker | Independent walker | Business owner | Office |
|---|---|---|---|---|---|
| Book, move or cancel a walk of their dog | yes | – | – | – | – |
| Propose a booking or a move (the client approves) | – | – | yes | yes | yes |
| Create an outing | – | – | yes | yes | – |
| Edit, remove an outing | – | – | yes | yes | **new** |
| Change the day or hour of an outing | – | – | yes | **new** | **new** |
| Move a dog to another outing | – | – | yes | **new** | **new** |
| Pickup route on the map | – | own, today | own, today | **new**, any day | **new**, any day |
| Photo and pickup point of a dog | own dogs | on the map | yes | yes | **new** |
| Their own photo; the logo of the business (TASK-059) | photo | photo | photo and logo | photo and logo | photo |
| Photo and description of a service or product; the public page of the business (TASK-060) | see them | see them | yes | yes | see them |
| See the photos of the people of the business (TASK-059) | – | – | yes | yes | – |
| Data of a dog: add, edit, remove | own dogs | – | yes | yes | – |
| Dog sheet: how it gets on with others | – | read | yes | **new** | **new**, read |
| Co-owners of a dog: add, remove | – | – | **new** | yes | – |
| Rename the business | – | – | **new** | yes | – |
| Closures, services, prices, plans, reviews, policies | – | – | yes | yes | plans, if allowed finance |
| Incidents | own dogs | report | yes | yes | yes |
| Byte's next outing on the home, and his window above the others (TASK-037) | own dogs | own | own | **new**, the whole business | **new**, the whole business |

Not a gap: the client sees no route, because the other stops are other people's homes.

## 2. What is built
1. **Route.** "Ver ruta" on an outing of the agenda (its day) and on a card of Salidas (today): the map of the walker's
   portal and the list of stops, from the same part (`RutaMapa`). The office does not need its own position: the map does
   not ask for the location there. The pickup points are read when the map opens and stay in memory only.
2. **Reprogramar** on an outing not started: another day or hour, "Solo ese día" or "Siempre a esta hora" (only without
   changing the day, as `bloque_reprogramar` works).
3. **Mover a otra salida** in the sheet of a dog of an outing: one day or always. The client approves it (TASK-030 D3).
   `20261228100001_mover_una_salida.sql`: "always" failed on the client's approval for a dog that had left an outing before
   (its old row stays), also from the walker's Grupos. A dog in several outings is refused when it is proposed.
4. **Dog sheet** (`PerroFicha`), the same in the walker's and the business portals, with the relations and their editor for
   the owner of the business. The state lives in `ficha.store`.
5. **Owners of a dog** (`DuenosPerro`) and **name of the business** (`NegocioNombre`): the same parts in both portals.

6. **Perros for the office**: the list, the sheet, the photo and the pickup point. It had the permission and no section.
7. **Names for screen readers**: Muten does not fill `{…}` inside `aria()`, so 19 buttons were read as "Editar
   {p.nombre}". Written as `"Editar " + p.nombre`; B5 in `tests/ui/botones.test.mjs` guards it.

## 3. Checks (`tests/e2e/permisos.test.mjs`, against staging)
- P1 owner: the route of an outing shows its dogs with their point, without asking for the location; nothing stays stored.
- P2 owner: Reprogramar changes the hour of that day only; "Siempre" is not offered with another day.
- P3 office: route, Reprogramar, Mover, and the photo and pickup point of a dog, but not its data, relations or owners,
  and no rename.
- P4 owner: Mover sends a proposal to the client and moves nothing before the answer.
- P5 owner: adds and removes a relation; both dogs show it.
- P6 independent walker: adds and removes a co-owner, renames the business.
- P7 company walker: none of the above; the RPCs refuse a direct call, also from another business.

## 4. Outside
- Live position of the walker: it needs a new consent and the lawyer's text. The app follows nobody.
- Moving many dogs at once by dragging stays in the independent walker's Grupos.
