# TASK-059 — A photo for each person and a logo for each business

Owner request, 2026-12-31: "pónmele foto a los datos, a las empresas, clientes y perros". The dogs had theirs already. The rest was agreed on 2027-01-01: optional, each person puts their own, only that person and the owner of the
business see it, a new version of the data policy that everybody accepts, and drawings in the demo data, never real faces. Only in the test environment.

## 1. Who does what (the database decides)
| | Puts, changes, removes | Sees |
|---|---|---|
| Photo of a person (`u/<person>.jpg`) | only that person | that person and the owner of the business (the independent walker in theirs). Not the office, nor a walker, nor another client |
| Logo of a business (`n/<business>.jpg`) | its owner | everybody in that business |

Who has a photo is in `perfil_fotos`, apart from `profiles`: the office reads the names there and must not learn it. Nothing is written through the tables: the Worker asks `foto_cuenta_autorizar` before it touches the file and
`foto_cuenta_marcar` after.

## 2. Rules
| | |
|---|---|
| F-1 | In **Perfil**, in the three portals: "Cambiar foto" and, if there is one, "Quitar foto", which asks first. A line says it is optional and who sees it. The device cuts it to a square of 256 and it leaves without Exif |
| F-2 | The photo takes the place of the letter wherever the owner sees that person (lists, records, the team, what is owed) and in the own avatar. Without a photo, or without permission to see it, the letter stays, as before |
| F-3 | The logo is under the name of the business in Perfil, whole on white. The client sees it beside "Servicio de …"; without a logo nothing takes its place |
| F-4 | The photos live in memory and go with the session. A file that cannot be read leaves the letter and no error on screen |
| F-5 | Who leaves the business, is removed from it or deletes the account takes the photo along: the file is queued and the daily drain of the Worker deletes it. "Descargar mis datos" says since when there is one |
| F-6 | The data policy says what it is for, that nobody has to give it, who sees it, how long it stays and that there is no face recognition; the terms forbid the photo of another person or of a minor and the brand of others. Version `2027-01-01-borrador`, accepted again by everybody; the lawyer still has to read it |

`Persona` (the letter with its photo) and `FotoCuenta` (the buttons) are in the catalogue.

## 3. Attack tests
- `tests/security/fotos-cuenta.test.mjs` (FC-1 to FC-7, and FC-W against the Worker of staging): every role tries the photo and the logo of others, of its business and of another one, by the function, by the table and by the file.
- `worker/test/worker.test.mjs`: routes, keys, Exif, and that the drain deletes no other key.
- `tests/client/fotos-cuenta.test.mjs` and `tests/ui/fotos.test.mjs`: F-1 to F-4 by role, on the phone and on the computer.

## 4. Known limits
- The portal downloads every photo of the business when it opens (some 15 KB each). From a few hundred clients on, ask only for those on screen.
- Nobody reviews what is uploaded: the owner of the business can remove the person, not the photo.
- Nothing of this is in production. There: both migrations, the Worker before the app, and the site right after the version of the policy.
