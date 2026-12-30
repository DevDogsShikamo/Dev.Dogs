# TASK-049 — The walker's home, exactly the published one

Owner request, 2026-12-29, with a picture of the published test site: "deja la UI exactamente como de el portal paseador inicio exactamente igual a como esta el main de https://devdogs-pruebas.devdogsco.workers.dev/app, solo cambiando los iconos del
menu, manten los mismos espaciados, letras y manten el icono actual de cafe de 'No groups today' y el actual de 'completar datos legrales'".

This is an exception to [TASK-042](TASK-042.md) (the look before the redesign) for one screen: the walker's home is the redesigned one of `main` at `a7fb6ba`.

## 1. What it is
The home, the side menu, the bar at the bottom of the phone and the notice bar of the walker's portal: same letters (Nunito), sizes, spaces, colours and drawn icons (cup of coffee, building, warning). The menu has line icons in the room of
the drawn ones, so nothing beside them moves. It keeps that look in every section of the walker's portal: a menu does not change when its sections do. The other sections and the other two portals stay as they are.

The same day, seeing it, the owner asked for the icons of the bar at the top (groups, dogs, notices) to be changed too, with the bell "a la derecha": they are the menu's own icons for
Groups and Dogs, in the room of the drawn ones, and a line bell beside the language button (at the right edge on the phone), with a count that does not cover it.

## 2. What is not copied, and why
| On the published site | Here | Reason |
|---|---|---|
| A path of round stops, one for each outing | A row for each outing: hour, service, dogs and how it goes | The owner rejected the path on 2026-12-29: "no lo incluyas" |
| "Mantener a la vista" in the browser | Only in the phone app; the program has its two choices | The owner, 2026-12-28: "Para web no tiene que tener la opción" ([TASK-046](TASK-046.md)) |
| The notice covers half of the language button and pushes the name at the foot of the menu out of the window | Both in sight | A defect of the page, not a decision |

## 3. How
`.dd-pas` on the root of the portal (menu, bar, notice) and `.dd-ini` on its home; their rules are the last section of `src/styles.css`. Byte is his round face there (`src/lib/isla.js`), which draws nothing between two movements.

## 4. Acceptance
| | |
|---|---|
| I-1 | The home is the same as the pictures of `docs/ui/inicio/`, taken from `main`, on the phone and at 900, 1280 and 1900 points, with and without outings, without the icons that changed, the bell and what section 2 names |
| I-2 | Every outing of the day is a row with its state that opens its walk; no path; no button to keep Byte in view on the web |
| I-3 | At every width of `ANCHOS`, in both languages, with very long names: nothing sideways, nothing cut, nothing small for a finger |
| I-4 | The bar at the top has the menu's icons; the bell is within 2rem of the language button, or of the edge on the phone; its count covers less than a third of it |

Tests: `tests/ui/inicio.test.mjs`. Its pictures are not renewed by `npm run ui:aceptar`: only the owner changes this screen.
