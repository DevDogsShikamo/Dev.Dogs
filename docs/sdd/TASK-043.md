# TASK-043 — Byte's pill in the desktop program, which works like Troko's

Owner request, 2026-12-29, with a picture of the browser's floating window ("localhost:5173" above Byte): "no es la idea que se vea así y menos que comience a
aparecer como una alert o anuncio, la idea es que sea parecido a una navbar pero con la forma de pastilla y que se pueda interactuar con él, justo como hace
Troko" and "Para web no tiene que tener la opción pero para el programa de Windows y Mac sí". It replaces the "Computer" part of [TASK-041](TASK-041.md).

Same day, on seeing the first version, a dark bar: "No me gusta la barra oscura, quítale la barra oscura porque nunca te pedí que la hicieras como Troko visualmente, sino
la manera que estaba como aplicación". So Troko is the reference of **how it works**, never of how it looks: the look is the white pill of Byte that was already there.

## 1. The reference
Troko Desk (https://trokotec.com/desk/, its page and the island drawn in it; the program was not installed): a black bar stuck to the top edge in the middle, only its
lower corners round; 236 x 34 px closed, wider when it has something to say; opens 260 ms after the pointer enters and closes 420 ms after it leaves; a click keeps it
open; it is there from the start.

## 2. What it does
| | |
|---|---|
| Where | Only the program (Windows and Mac). The browser has no button and no window; Byte's bubble inside the page stays. The phone keeps its widget |
| Appears | By itself when the program starts, before signing in too |
| Place | At the top edge, in the middle of the main screen, above the other programs. It cannot be dragged |
| Closed | White pill, round, 16 x 2.75 rem, a quarter of rem below the edge: Byte and when: "Hoy 15:00". In a notice (15 min before) its border and its letters are lilac: "En 12 min". Never dark, never a name |
| Opens | 260 ms with the pointer on it, or a click or Enter, which keep it open until the next one. Closes 420 ms after the pointer leaves |
| Open | White card, 25 x 12.5 rem: what is next, up to three outings after it, and the arrow to the app |
| How it opens | Smoothly, growing from the middle to its size in 0.4 s, and Byte goes with it to his place; it folds the same way back. With reduced motion, at once |
| Signed out, or nothing heard from the app | Byte and "Entra a DevDogs y te cuento qué hay hoy." |
| Closing the app's window | The window hides and the island stays. An icon by the clock has "Abrir DevDogs", "Byte arriba de la pantalla" (on/off) and "Salir" |

## 3. How
- The island is a page of its own (`src-tauri/isla/`), copied into `dist/` only for the program (`scripts/isla.mjs`). The program opens it; no page opens a window.
- It knows nothing by itself: it asks on a `BroadcastChannel` every 10 s and the app's page answers with what to write (`tic` in `src/lib/isla.js`). Nothing is stored.
- As before, the page may ask nothing of the program (WN-2): its title says what it is, `Byte` or `Byte abierta`, or gives the one order left, `Byte app`.
- What moves is only the drawing (`isla.css`, `isla.js`). A window that changes its size draws its page again a moment later, and the pill jumped: on Windows the window
  always has the size of the card and is cut to the pill while closed (`SetWindowRgn`), so the clicks beside the pill go to what is behind. On Mac it still changes its size.
- One program at a time: opening it again shows the one that runs (`tauri-plugin-single-instance`).

## 4. Attack tests
- IS-1 The closed bar names nobody; a dog called with HTML or 300 letters is text and leaves nothing outside the card.
- IS-2 Signing out, also without a signal, empties the island at once; if the app's page stops answering, it empties by itself in 30 s.
- IS-3 A session that is not kept (TASK-040) ends when the window is closed, although the program goes on.
- IS-4 The island cannot go to another address or call anybody (its CSP has no `connect-src`), and any other title does nothing.
- IS-5 Neither the web nor the phone carries the island's page, and no browser offers the window.
- IS-6 Frame by frame, opening and folding: the same on both sides, never backwards, Byte without a jump, and its window does not change.

## 5. Acceptance
- A1 The program opened on a PC: the pill is there without a click, its window at y = 0 and centred; it opens with the pointer and with a click, folds, and the arrow brings the
  hidden app back. A2 Closing the window leaves the island; "Salir" ends everything. A3 A second start opens no second island.
- A4 The Mac program is built by GitHub and a picture of it running is looked at.

## 6. Out of scope
Actions inside the island (the owner will say which), voice, starting with the computer, hiding over a full-screen video, the notch of a Mac (there it goes under the menu bar).

## 7. Checked (2026-12-29)
- The Windows program compiled on this PC and opened for real (`tests/windows/`, 8 of 8, screen at 125 %): A1, A2 (closing; not "Salir", which nobody clicked), A3, WN-1 to WN-3,
  IS-3, IS-4, IS-6, and with a session: kept after a restart, told by the pill with the app hidden, gone from it on sign-out. Filmed frame by frame, opening and folding.
- The browser suite, 179 of 181; the two others (L7 WALKER_IND, "unverified: the chain…") passed alone afterwards. The pill after the change of how it opens, 6 of 6. Client 252 of 252.
- Found by the real program and not by the browser: the island loaded `http://tauri.localhost`, another origin than the app's `https`, and rejected its own page.
- The owner saw the pill jump while opening: the program changed the size and then the place of the window, and the page drew itself again later. Found again in a film of the screen.
- Pending: A4 (GitHub builds the Mac program after the push), a second screen, a full-screen program.

## 8. The touchpad (2026-12-29)
Owner: "al usar el mouse pad en el aplicativo se desliza el contenido y hace que aparezca overflow". Three causes, no page was too wide:
- D1 With a notice on top (terms, trial), a short section measured a window plus the notice, so it slid and showed a scroll bar. The portal, the manual and the verification now
  fill what the notice leaves. In the program, business account: 8 of 11 sections slid 47 px without having more to show, now none. A long one still scrolls.
- D2 With a sheet or a modal open, the page behind moved. It stays still.
- D3 WebView2 stretches the whole page at its edges, sideways too. `overscroll-behavior: none`, only with `isTauri` (`public/boot.js`): the web keeps its swipe back and the phone its pull.
  In the program, points of the screen moved by a gesture: 547 168 to 801 517 before, 0 after.

`tests/ui/deslizar.test.mjs`. The look did not change: compared section by section with the build before it. Gestures were sent by the debugging port, not by a real touchpad.
Left as it was: on a long section with a notice on top, the foot of the side menu is cut by the height of the notice until the page is scrolled.
