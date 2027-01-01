# TASK-056: review of the code, what was weak

**Owner, 2026-12-30:** "Ahora revisa el código tú mismo, y lo que veas que sea muy flojo mejóralo".

Read: `src/lib`, the loaders and widgets of `src/components`, the stores, `public/sw.js` and `boot.js`, the photo and session Workers, the Edge Functions. Only what has a concrete case is here.

## 1. What was wrong
| | Case | What happened |
|---|---|---|
| F1 | The phone says it has signal and nothing gets through: the walker presses "Iniciar paseo" | It was kept "until the connection returns", but the phone never announces a return: it waited up to an hour, or until the app was opened again |
| F2 | With that mark waiting, the walker presses "Finalizar paseo" with signal | It was sent before the one that waited; the server refuses to finish a walk that has not started, and the end was lost |
| F3 | The server answers 503 or 429 for a moment while the queue goes out | It was read as a refusal: the mark was thrown away |
| F4 | No room left on the device | "Sin conexión — guardado", and nothing was kept. It can be the report of a lost dog |
| F5 | A walk marked at 8:00 without signal, sent at 12:40 | The owner of the dog read "Recibido 12:40" |
| F6 | An outing at 5:00, 20:00 or 21:00 (the form allows 5 to 21) | The organizer draws from 6 to 19: the outing and its dogs were not there |
| F7 | A client opens an invitation, `/unirse?codigo=…` | The address, with its code, stayed in the files the browser keeps, also after signing out |
| F8 | The web app is opened with a signal that neither works nor fails | Blank until the browser gives up, with the app already kept on the device |
| F9 | A client whose dog goes out every day opens the app | It downloaded every photo of the last 30 days (up to 10 a walk), each time. The home shows six |
| F10 | An outing of eight dogs is marked | Eight notices of the server: the day, the map and the calendar were read eight times |
| F11 | Signing up without signal, or an error of the server nobody foresaw | The person read the text of the machine, in English ("TypeError: Failed to fetch") |
| F12 | "Guardar" in the schedule while the session cannot be asked for | Nothing happened and nothing was said |

Smaller, in the same files: "Sincronizado ✓" was only in Spanish; a file of Lucía was called `luci-a`; the writes of a dog repeated the shared handler and lost its messages.

## 2. Rules
- **R1** What waits goes out by itself every 30 seconds while the device says it has signal, and in the order it was done: a new mark goes behind the ones that wait.
- **R2** Only a refusal of this change takes it out of the queue. 408, 429 and 502 onwards are the moment, not the change.
- **R3** "Guardado" is said only when it was kept.
- **R4** A mark that waited carries the hour it was made (`paseo_marcar(…, p_hecho)`). The server trusts that hour only when it falls on the walk's own day (Bogota) and is not in the future — else it would read as a future time on the wrong date — and a drop-off is never stamped before its pickup; failing that it uses its own clock, as an online mark (which sends no `p_hecho`). The audit log keeps when it arrived.
- **R5** The organizer draws 6 to 19, and the hours outside when there is an outing in them.
- **R6** The service worker keeps one copy of the page, without its address. After 4 seconds without an answer it gives the copy it has; the files of `/assets/`, whose name changes with their content, are not asked for again.
- **R7** The client downloads the last six photos and those of the walk on screen.
- **R8** Changes that arrive together are read once.
- **R9** Nobody reads a text of the server that was not written for them.

## 3. Acceptance
`tests/client/local-data.test.mjs` (F1 to F5), `tests/client/cargadores.test.mjs` (F6, F9, F10, F11), `tests/client/sw.test.mjs` (F7, F8), `tests/client/lecturas.test.mjs` (F12), `tests/security/paseo-state.test.mjs` (F5 in the database).

## 4. Seen and left
- Relations between two dogs and the areas of the business are read, changed and written back whole from the browser: two people at the same second overwrite each other. One owner edits them; a function in the database when there is more than one.
- Two tabs of the same walker send the same queue: the second gets a refusal of something already done, and says so. Nothing is lost.
- The browser keeps the files of older versions of the web until it needs the room.
