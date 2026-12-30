# TASK-043 — Byte's pill in the desktop program, which works like Troko's

Owner request, 2026-12-29, with a picture of the browser's floating window ("localhost:5173" above Byte): "no es la idea que se vea así y menos que comience a
aparecer como una alert o anuncio, la idea es que sea parecido a una navbar pero con la forma de pastilla y que se pueda interactuar con él, justo como hace
Troko" and "Para web no tiene que tener la opción pero para el programa de Windows y Mac sí". It replaces the "Computer" part of [TASK-041](TASK-041.md).

Same day, on seeing the first version, a dark bar: "No me gusta la barra oscura, quítale la barra oscura porque nunca te pedí que la hicieras como Troko visualmente, sino
la manera que estaba como aplicación". So Troko is the reference of **how it works**, never of how it looks.

Same day, on seeing the second one, Byte inside a white pill of ours with the hour beside him: "Recuerda cómo está planteada la isla en Byte, esta tiene un fondo blanco el
cual no debe de tener, porque el componente completo es la isla, se abre y debe de pasar al modo isla abierta". So the island **is** the component of Byte's package,
`<byte-buddy>`, and nothing is drawn around it: closed it is its `mode="isla"`, open its `mode="isla-abierta"`.

## 1. The reference
Troko Desk (https://trokotec.com/desk/, its page and the island drawn in it; the program was not installed): a black bar stuck to the top edge in the middle, only its
lower corners round; 236 x 34 px closed, wider when it has something to say; opens 260 ms after the pointer enters and closes 420 ms after it leaves; a click keeps it
open; it is there from the start.

## 2. What it does
| | |
|---|---|
| Where | Only the program (Windows and Mac). The browser has no button and no window; Byte's bubble inside the page stays. The phone keeps its widget |
| Appears | Only if the person chose it ([TASK-046](TASK-046.md), which replaces what it said here: by itself when the program starts) |
| Place | At the top edge, in the middle of the main screen, above the other programs. It cannot be dragged |
| Closed | Byte's `isla` as it is, 2.75 rem high, a quarter of rem below the edge. No text: a screen reader hears when ("Byte: Hoy 15:00"), never a name. In a notice (15 min before) it glows in Byte's blue |
| Opens | 260 ms with the pointer on it, or a click or Enter, which keep it open until its arrow or Escape. Opened by the pointer, it closes 420 ms after it leaves; a click on the card keeps it |
| Open | Byte's `isla-abierta` at its size, 760 x 330: his eyes and "Abrir app"; what is next and when, "En 12 min" in a notice, the arrow that folds it, and up to three outings after it. Where the component draws the route of a walk there is none: DevDogs keeps no routes yet, and the one the component brings is an example |
| How it opens | Smoothly, growing from the middle to its size in 0.4 s: Byte's eyes go to their place and the rest of his face fades; it folds the same way back. With reduced motion, at once |
| Signed out, or nothing heard from the app | "Entra a DevDogs y te cuento qué hay hoy." |
| Closing the app's window | The window hides and the island stays. An icon by the clock has "Abrir DevDogs", the three choices of TASK-046 and "Salir" |

## 3. How
- The island is a page of its own (`src-tauri/isla/`), copied into `dist/` only for the program (`scripts/isla.mjs`). The program opens it; no page opens a window.
- It knows nothing by itself: it asks on a `BroadcastChannel` every 10 s and the app's page answers with what to write (`tic` in `src/lib/isla.js`). Nothing is stored.
- The component takes from the app `titulo`, `detalle`, `aviso` and what goes below as its children (`public/manual/byte-buddy-face.js`); without `titulo` it draws the walk, as in the manual.
- As before, the page may ask nothing of the program (WN-2): its title says what it is, `Byte` or `Byte abierta`, or gives the one order left, `Byte app`.
- What moves is only the drawing (`isla.js`: the card is cut to the shape of the pill and the cut grows). A window that changes its size draws its page again a moment later, and the pill jumped: on Windows the window
  always has the size of the card and is cut to the pill while closed (`SetWindowRgn`), so the clicks beside the pill go to what is behind. On Mac it still changes its size.
- One program at a time: opening it again shows the one that runs (`tauri-plugin-single-instance`).

- Windows keeps a title bar for every window, and in one that is cut it draws the old one: a pale rectangle behind Byte. It is taken away before the window is seen
  (`asomar` in `main.rs`), and the island is shown and hidden without the `show()` of Tauri, which puts it back.

## 4. Attack tests
- IS-1 The closed island names nobody; a dog called with HTML or 300 letters is text and leaves nothing outside the card.
- IS-2 Signing out, also without a signal, empties the island at once; if the app's page stops answering, it empties by itself in 30 s.
- IS-3 A session that is not kept (TASK-040) ends when the window is closed, although the program goes on.
- IS-4 The island cannot go to another address or call anybody (its CSP has no `connect-src`), and any other title does nothing.
- IS-5 Neither the web nor the phone carries the island's page, and no browser offers the window.
- IS-6 Frame by frame, opening and folding: the same on both sides, never backwards, Byte's eyes without a jump, and its window does not change. Turned around at any moment, it always folds.
- IS-8 On the real screen, what is beside Byte is what is behind him: before and after he is used, and when his window gets or loses the keyboard, closed and open.
- IS-7 The example route of the component is never shown: not signed out, not before the first read, not with nothing ahead.

## 5. Acceptance
- A1 The program opened on a PC: the pill is there without a click, its window at y = 0 and centred; it opens with the pointer and with a click, folds, and the arrow brings the
  hidden app back. A2 Closing the window leaves the island; "Salir" ends everything. A3 A second start opens no second island.
- A4 The Mac program is built by GitHub and a picture of it running is looked at.

## 6. Out of scope
Actions inside the island (the owner will say which), the route and the distance of a walk in progress (they need the place of the walker during the walk, kept with permission), voice, starting with the computer, hiding over a full-screen video, the notch of a Mac (there it goes under the menu bar).

## 7. Checked (2026-12-29)
- The Windows program compiled on this PC and opened for real (`tests/windows/`, 8 of 8, screen at 125 %): A1, A2 (closing; not "Salir", which nobody clicked), A3, WN-1 to WN-3,
  IS-3, IS-4, IS-6, and with a session: kept after a restart, told by the pill with the app hidden, gone from it on sign-out. Filmed frame by frame, opening and folding.
- The browser suite, 179 of 181; the two others (L7 WALKER_IND, "unverified: the chain…") passed alone afterwards. The pill after the change of how it opens, 6 of 6. Client 252 of 252.
- IS-8 again, reported by the owner: the bar came back with a real click, which the clicks of the tests (inside the page) never cause. Its edge, 0 to 255, when the keyboard comes
  and goes: closed 18 to 219 and open 1 to 204 before; 18 to 18 and 1 to 1 now. Seen on the real screen, next to the old program with the bar.
- Found by the real program and not by the browser: the island loaded `http://tauri.localhost`, another origin than the app's `https`, and rejected its own page.
- The owner saw the pill jump while opening: the program changed the size and then the place of the window, and the page drew itself again later. Found again in a film of the screen.
- The third version, the component whole: the Windows program again; the island in the browser with 192 rounds of the pointer, clicks, the arrow and "Abrir app" at random moments.
  Found by the frame by frame test: the eyes jumped at the end of the fold when they were looking at the pointer. Found by the random rounds: leaving just as the card ended opening
  left it open, because it waited for the end of the animation. Measured in the program: the first opening lost 132 ms while the card was painted for the first time, so it is
  rehearsed once, unseen, when the program starts, and now it moves every 7 ms from the first one (a screen of 144 Hz). The first fold still stops once, for about 50 ms; the next ones do not. Found in the pictures: the card of the component measured 836 px and not 760.
- Found only in a picture of the real screen: the pale rectangle of Windows behind Byte. It was there in the three versions, and no browser shows it.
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
