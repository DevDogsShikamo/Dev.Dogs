# TASK-041 — Byte outside the app: a widget on the phone, a pill that unfolds on the computer

**Replaced on 2026-12-29 by [TASK-043](TASK-043.md): everything here about the computer.** The phone's widget is as written.

## 1. Metadata
- Task ID: TASK-041 · Status: TESTING · Priority: HIGH · Branch: fix/listas-sin-conexion (after TASK-039 and 040)
- Created: 2026-12-29 · Depends on: TASK-033 (Android widget), TASK-037 (Windows app)

## 2. Decision (from the owner, 2026-12-29)
"El widget de las aplicaciones debe de ser como lo había planteado en byte, debe de ser una píldora que se pueda desplegar para dar información
y un botón pequeño que lleve a la aplicación donde se hacen todos los procesos de programación, cuentas, información etc."

And the same day, after reading what had been built: the app is the product, "como Duolingo". On the phone Byte is a widget that is added to the home
screen and shows what the app knows; on the computer he is a pill at the top that unfolds to inform, and the open one has the arrow that goes to the app.
So the phone has no pill, nothing to unfold and no button: touching the widget anywhere opens the app.

It replaces the two buttons "Programar" and "Conectar" of TASK-033: the widget informs, the app does. What Byte's component and plan already say:
closed = a pill with Byte peeping out; open = Byte and the button on the left, the information on the right; a small window that stays on top,
at the top of the screen; at rest the next outing, 15 minutes before a notice.

## 3. What it shows
| State | Closed pill (computer) | Open card, and the phone's widget |
|---|---|---|
| Rest | Byte and when: "Hoy 15:00", "Mañana 08:00" | "El paseo de Rex es hoy a las 15:00" and up to 3 outings after it: "Hoy 16:00 Luna y Toby" |
| Notice (15 min before) | dark, as the owner saw it on 2026-12-28, "En 12 min" | "El paseo de Rex es en 12 min" (phone: the hour, it does not count minutes) |
| Nothing ahead | only Byte | "Todo tranquilo por ahora." |
| Not known (signed out, or out of days) | only Byte, asleep on the phone | "Entra a DevDogs…" / "Abre DevDogs…" |

- The closed pill never names a dog: whoever looks at the screen reads an hour. The names are in the card, which the person opens,
  and in the phone's widget, which Android shows only on the home screen (`home_screen`), never on the locked one.
- The button of the card is an arrow; "Abrir DevDogs" is its name for a screen reader and its tooltip. It opens the app where it was.
- The bubble of Byte on the home of each portal does not change. The component's own `isla-abierta` is not used: it draws a simulated route.
  A real one needs the walk "En vivo" (phase 5 of the plan).

## 4. How
**Shared** (`src/lib/isla.js`): `islaVista` also returns `corto` (the pill's text) and `luego` (up to 3 lines). `widget.js` puts them in each frame.
`botonesDe` goes away, and with it everything that carried a section from the widget into a portal: `IrBridge.js`, `dd:ir`, the event of
`BytePlugin`, the extra of the intent, `#dd-contacto`.

**Phone** (`nativo/android`): one layout over the 4 x 2 cells, Byte on the left and what he says on the right. Its only touch starts the
activity of the app. It keeps nothing but the frames, and `corto` is not in them: only the closed pill says it.

**Computer** (`isla.js`, Document Picture-in-Picture): the pill is a button (`aria-expanded`); the click unfolds the card and resizes the window
(`resizeTo`, which asks for that click). Two sizes, 16 x 4.5 and 23 x 12 rem; a larger letter scrolls. "Abrir DevDogs" calls `focus()` on the page.
The browser decides where its window goes and gives it a title bar: "at the top" and "no frame" are only of the Windows app.

**Windows app** (`main.rs`): the window has no frame and no background, so it is the pill itself, at the top centre of the screen. WebView2 does not
let a page resize, drag or bring windows forward, and the page may ask nothing of Windows (WN-2). The window's own title is the only
channel. Two titles are what the window is, `Byte` closed and `Byte abierta` open; three are orders, after which the title goes back: `Byte mover` starts a
drag (after 4 pixels with the button down, so a click is not one), `Byte app` brings the app forward, `Byte fuera` closes it with its frame, also when
signing out. Any other title does nothing. It grows around its middle and never past the edge of its screen. Without a frame the card has its own "×".

## 5. Attack tests
- BP-1 The closed pill has no name of a dog, in the frames and in the window; the card has only dogs, services and hours (AW-2 stays).
- BP-2 A dog called with HTML, quotes or 300 letters breaks neither the pill nor the card, and is text.
- BP-3 Signing out, also without a signal, leaves no names.
- BP-4 No other app can fill the widget; its touch only opens our activity, which reads nothing of the intent that starts it.
- BP-5 A title Rust does not know, or one from the main window, does nothing; no command, plugin or capability is added.
- BP-6 The pill works with the keyboard and says to a screen reader what it shows and whether it is open.

## 6. Acceptance
- A1 Pill → card → pill in the window; no hour is ever cut, with the longest names and 3 outings after. The phone informs without a touch.
- A2 The arrow, and a touch on the phone's widget, bring the app forward. A3 The notice changes the pill's colour and text without a touch. A4 One spelling of each phrase in both languages.
- A5 No code of the old buttons is left, nor of a pill on the phone.

## 7. Out of scope
iPhone, the live walk, medication, company, Byte's third look, unfolding by itself (a browser asks for a click to resize; Android offers no size change).

## 8. What the review changed
A yellow notice (the owner had approved the dark one), the Escape key, and a window that measured its own content are gone. The titles are two states and
three orders, instead of five states that could be left half way; and signing out in the Windows app no longer calls `close()`, which left an
invisible frame above the other programs.

## 9. Checked, 2026-12-29
- The Windows program, compiled and opened on a PC (`npm run test:windows`, all of it): it appears at the top centre, unfolds around its middle, folds, brings the
  minimised app back, closes with "×" and with the session, and titles it does not know do nothing. Seen in a picture: no frame, transparent corners.
- After the correction of the same day (phone without a pill, arrow on the computer): the Windows program again, 7 of 7; the pill in the browser, 4 of 4; the
  Android app's page, 6 of 6; the card seen in a picture with the longest names.
- Android: the app compiles, `lintDebug` gives no error, and the tests read the widget's code and its frames. Nobody has seen it on a home screen yet.
- Not checked: dragging the pill with a real mouse, and two screens with different scales.
