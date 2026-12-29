# TASK-039 — What could not be read is said, in every list

Owner request, 2026-12-28: the notice the report got in TASK-038 ("No pudimos cargar", with "Reintentar"), for the other
lists: plans, dogs, clients, walks and the rest. "Recuerda hacer un plan completo, pon a un agente a analizarlo y encontrar
problemas y sigue hasta que termines."

Second version: a review against the code changed it before anything was built (section 8).

## 1. The fault
Almost every loader ends in `if (res && res.error) return;`. The list keeps its first value, `[]`, and the page says "Sin
perros", "0 próximos" or "Aún no tienes clientes". Three flags called `loaded` try to avoid it, but each one follows a
single read (the walks of today, or the dogs) and the other lists borrow it.

**It loses data.** Four values are read and written back whole, and a failed read counts as empty:
- the schedule: `HorarioBridge` empties the days of the editor, and "Guardar" writes that;
- the zones: adding one leaves only that one, removing one leaves none (`data.ts`);
- how a dog gets on with others: changing one relation erases the rest of that dog (`relPut`);
- the note of a pickup point: saving a new location clears it.

**It offers what it should not.** With the walks unread, a client sees "Eliminar perro", and its photo is deleted before the
server refuses. With the review unread, "Dejar una reseña" replaces the one already published.

**It says something false.** A week that cannot be read is drawn as a free week (walker) or with the outings of the week seen
before (business). The walker's home opens with the stored day also when it is yesterday's. A statement exported without
connection downloads with TOTAL 0.

## 2. The rule
A list has three states, by name, in one store (`src/lecturas.store`):

| State | When | On screen |
|---|---|---|
| not known | nothing answered yet | a skeleton |
| `leidas` | it was read once | the list, or its empty text |
| `fallidas` | it failed and was never read | "No pudimos cargar esta información", "Reintentar" |

- An empty text, a zero, "Aún no…", a button that depends on an absence, and an editor that writes back what it read appear
  only for a list in `leidas`.
- A refresh that fails keeps what is on screen.
- A list goes back to "not known" when what was picked changes (the week, the range of the calendar, the dog), and, for what
  lives in the page and not in a store (schedule, legal data, policies, contact, Mis datos), each time the page opens.
- An answer that is no longer the one asked for is dropped.

## 3. What is built
1. `leida(on, lista, res)` in `src/lib/localData.js`, on `__ddUtils`: tells the page `on.lectura(lista, "listo" | "fallo")` and
   returns whether the answer can be used. `on.lectura(lista, "")` forgets.
2. `src/lecturas.store`: `anotar(lista, estado)`, `reintentar` and `volvio`.
3. Part `Lectura(lista)`: skeleton, notice, or nothing once it was read. Short, because several cards of a section can show it.
   In the catalogue first. English only for a walker who chose it.
4. The three `loaded` flags go: each screen asks for its own list.

| Loader | Lists |
|---|---|
| `DataBootstrap` (walker) | `hoy` `paradas` `perros` `servicios` `zonas` `salidas` `invitaciones` `clientes` `duenos` `identidad` `contacto` |
| `AgendaCalendario`, `HorarioBridge`, `Organizador` (walker) | `calendario`, `horario`, `organizador` |
| `EmpresaBridge` (business; in the walker's page only `resenas`) | `hoy` `paseadores` `clientes` `perros` `gestion` `duenos` `identidad` `zonas` `servicios` `invitaciones` `resenas` |
| `SalidasBridge`, `AgendaEmpresaBridge` (business) | `salidas`, `agenda` |
| `PlanesBridge`, `NotificacionesBridge` (owner) | `planes`, `avisos` |
| `ClienteBridge` | `perros` `paseos` `salidas` `servicios` `resena` `identidad` |
| `PoliticaBridge`, `IncidentesBridge`, `RecogidaBridge` (every portal) | `politica`, `incidentes`, `recogida` |
| `MisDatosBridge` | `misdatos` `pendientes` |

5. A list read only after another one fails with it: `paseadores` after `hoy`, `paseos` after `perros`, `planes` after its
   permission. A client without dogs has read their walks: there are none.
6. A loader mounted for part of its lists reports only those: `EmpresaBridge` is also in the walker's page, and its walks of
   today or zones must not answer for the walker's.
7. Homes. Walker: `hoy`, or the stored day when it is today's (`grupos.dia`, a date, new on the device; the pickup stops carry
   theirs). Client: `perros` and `paseos`. Business: `hoy` and `agenda`; each number of the bar, and of Perfil, appears with
   its own list.
8. "Reintentar" reads everything again, except an editor already read (`detail: "falta"` in `supa:refresh`): what someone is
   typing in the schedule or the legal data stays. The app does the same when the connection returns, only if a list had
   failed and nothing waits in the outbox, which refreshes by itself when it ends.
9. Zones, relations and exports: a failed read stops, says so in a toast, and writes or downloads nothing.
10. A walker's name that could not be read is "Paseador", never "Sin asignar".
11. `/aceptar-condiciones`: the policies of a business that could not be read cannot be opened to accept them.

## 4. Decisions
- One store and one part, not a state in each of the ten stores: a new list only needs its name.
- A failed list does not hide the rest of its section; only the homes need their lists together.
- Silent on purpose, because nothing is claimed when they are missing: photos of a walk (WP-7a), the plan shown next to a dog,
  proposals, bookings without a walker, the name of the business, Byte's bubble (it already waits for a read of today).
- The landing page hides its reviews when they cannot be read, as it does under three. It is the public web.
- No timeout of our own. The library tries a read four times in about seven seconds before it gives up: the notice waits for it.

## 5. Acceptance criteria
- **L1** Each list of the table, failing on its own: `fallo`, no data sent to the page, and `listo` on the next try.
- **L2** A list already read that fails on a refresh keeps its rows, and no notice appears.
- **L3** No loader drops an error in silence: every read in `src/components/*.js` is either reported or in a list with its reason,
  file by file, checked by a test that counts them.
- **L4** Nothing is written from a failed read: schedule, zones, relations, pickup note. "Eliminar perro", "Dejar una reseña" and
  the form of the legal data wait for their list. No export is downloaded.
- **L5** Another week of the agenda or another range of the calendar that fails shows the notice, never the previous one; an old
  answer that arrives late changes nothing.
- **L6** The day stored yesterday is not shown as today's; today's still opens without connection, also with no walks.
- **L7** In a browser, for client, business and walker: with the reads cut, no section says it is empty; "Reintentar" and the
  return of the connection fill them.
- **L8** An account that is really empty still reads its empty texts.
- **L9** "Reintentar" does not touch a schedule being edited.
- **L10** The catalogue has the piece, with its approved picture. Lint without new warnings, and the whole browser suite passes.

## 6. Tests
- `tests/client/lecturas.test.mjs`: L1, L2, L3, L5, L9, and L4 for zones, relations and exports, with the loaders against stubs.
- `tests/e2e/lecturas.test.mjs`: L4 (buttons), L6, L7 and L8 against staging, cutting the requests in the browser.
- `tests/ui`: L10.

## 7. Outside
- An app left open past midnight keeps the day it read until its next refresh (it was so before).
- Saving without connection: only the walk mode has a queue.
- A session without its business on the device: the portals do not open without it.
- No change in the database or in the functions.

## 8. What the review changed
Added: relations, pickup note, exports, the two buttons of the client, lists that depend on another one, late answers, the race
with the outbox, unsaved typing, stops of the day before, the walker without walks today. Removed: a cleaning at sign-out (the
page reloads), and the names `propuestas` and `sinasignar`, which claim nothing when they are missing.
