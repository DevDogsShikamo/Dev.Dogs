# TASK-058 — One scroll, lists of eight, and the account of each client in the client's record

Owner request, 2026-12-30, with a picture of Reportes: "encuentro un doble scroll que no tiene por qué haber, también cuando hay listas muy largas la página adapta el height a la cantidad de contenido y hay
que hacer prácticamente una bajada infinita, corrige eso […] los cobros o cuentas de cobro […] en el perfil por persona que en reportes y ya uno como empresa o paseador pueda revisar por nombre de dueño y
perro cuál es el historial de paseos, historial de cobro, historial de pagos".

## 1. What was wrong (measured with the invented business, 1366x768)
| | |
|---|---|
| Window | 1,091 tall in a window of 768 when a chart is low in Reportes: the words for the screen reader (`.dd-oculto`, absolute) hung from the window and not from the box that scrolls |
| Menu | 757 in 727 when a notice is above: a third bar |
| Reportes | 5,074 tall after "Ver los 59", every charge of every client one under another; in the walker's portal all of them always |
| Account | What a client owes was only in that list. What was already paid, and the walks of a client or of a dog, could not be looked up anywhere by the business |

## 2. Rules
| | |
|---|---|
| S-1 | On the computer the window never scrolls, in any section of any portal, with a notice above or without it. One bar for each zone |
| S-2 | The menu fits whole from 690 tall (a 1080 screen at 125 %), with the rows still 2.5rem tall |
| P-1 | A list that grows with the business shows eight rows, and under it "9–16 de 34" with an arrow at each side. With eight or fewer there is no arrow. It is the same in the three portals and on the phone |
| P-2 | A search starts again at the first page. A row opened from another section is in the page on screen. A page that empties (the last charge paid) goes back one. "Ver más" (incidents and notices, fifty at a time from the server) is under the last page. The arrows never leave the keyboard without focus |
| C-1 | The record of a client has **Cuenta**: what is to be charged, **Por cobrar** (each with Cobrado), **Historial** (every service up to today, with who did it, its state and its price) and **Pagos** (when each was paid). The record of a dog has the same, only its own |
| C-2 | Clientes is searched by the client or by the dog; Perros, by the dog, the breed or the owner. The row of a client says what is owed |
| C-3 | Reportes keeps the figures, and says who owes and how much, one row for each client, the largest first; the row opens the record. A dog without an owner opens the one of the dog |
| C-4 | The account belongs to the principal owner. A co-owner's record says so, and the dog leads to its own: a charge is not in two accounts |
| C-5 | CSV and Excel of the account from the record, with the dog of each line and what is still to charge |
| C-6 | The independent walker has a section Clientes instead of "Invitar clientes", with the same record; inviting is a button of it |

### Clientes of the business on the computer (owner, 2026-12-31: "que la lista de clientes esté a la derecha y se ajuste al largo de la pantalla, para que no se tenga que hacer un scroll")
Only this section, only from 64rem wide. The other sections and the phone stay as P-1 says.

| | |
|---|---|
| D-1 | Menu, record, list: the list is at the right of the record |
| D-2 | The list shows the rows that fit in the height of the screen, not eight, and never scrolls. All of them if they fit, without arrows. The arrows are always at the same place, at the bottom |
| D-3 | When the height changes (the window, a notice above) the rows are counted again and the client looked at is still on screen |
| D-4 | Who is not on screen is found by the arrows or by the search, which is there from five clients. It does not move when nobody is called that |
| D-5 | The unused invitations took the height of the list: they are in the window of "Invitar", also on the phone |
| D-6 | So low that not one fits (300 tall): one row, and the zone scrolls so nothing is out of reach |
| D-7 | It starts with nobody open: what to do ("Selecciona un cliente") and what is found there, only what the role can see and do. Going back to Clientes in the menu, or removing the client that is open, leads to it again. A search does not close the record that is open. On the phone it starts with the list, as always |

### The parts of an account do not wait (owner, 2026-12-31: "cada vez que cambio de consulta […] me toca esperar hasta que responda […] y se ve el espacio en blanco")
Measured on staging with 67,000 charges (invented, undone at the end): the database takes 11 to 16 ms, since it looks for the dogs of the record by their index and not for the whole table; more clients do not make it slower.
What was waited for is the way there and back, once for each touch, with the rows of before already deleted.

| | |
|---|---|
| E-1 | Opening a record reads its history and its payments at once, before they are touched. This replaces Z-2 of [TASK-047](TASK-047.md) for the account: two reads for each record opened, by the index |
| E-2 | What was read stays in memory while the page is open, never in the device: going back to a part, or to a record, draws it at once. If it was read more than ten seconds ago it is read again behind it, since what others do (a walk that ends) sends no notice to the account |
| E-3 | It reads three pages at a time, and the next three when the last one is looked at |
| E-4 | Marking a charge, or anything else the person saves, reads it again with the rows of before on screen, until the new ones come. An answer from before the change is not drawn |
| E-5 | Who loses the permission of finances, or signs out, loses what was in memory. What failed ahead is not said until it is touched, and then it is asked for again |

## 3. Who sees what (the database decides, nothing is opened)
| | Por cobrar, Pagos, prices | Historial |
|---|---|---|
| Owner, independent walker | yes | everything |
| Office with the permission of finances | yes | everything |
| Office without it | no | everything, without prices |
| Walker of a company | no | in the record of the dog, the walks they did |

`perro_duenos_nombres()` also gives the id of the principal owner and the name of the dog (migration 20261230100004): the office already read both names and the ids of the clients, and without the id two clients with the same
name would share an account. Who may call it does not change.

History and payments are counted by the server and read as E-1 to E-5 say, each role with what the table above allows.

## 4. Attack tests
- `tests/security/finanzas-rpc.test.mjs`: the columns, that each business gets only its own, and that the walker of a company, a client and nobody are refused.
- `tests/security/cuenta.test.mjs`: the very reads of the record, as another business, the office without finances, the walker of a company and a client: no charge nor walk that is not theirs, nor counted.
- `tests/client/cuenta.test.mjs`: E-1 to E-5; an answer that comes late does not fall in another record; what could not be read is said; `=1+1` as the name of a dog is text in the file.
- `tests/ui/cuenta.test.mjs`: S-1, S-2, P-1, P-2, C-1 to C-6, D-1 to D-7 and E-1 to E-4 with a slow network, in every section and by role; 300 dogs; `<img onerror>` as a name.
