# TASK-045 — The bar at the top of the program, like Discord's

Owner request, 2026-12-29, with a picture of Discord's window: "Vamos con la parte de arriba, actualmente aparece DevDogs Pruebas. Hagámoslo más similar a Discord, que tiene las flechas
para ir atrás o adelante, una bandeja de entrada y un icono de ayuda al lado del minimizar, expandir y cerrar. Me gustan los iconos que usa Discord, entonces usemos esos."

The colours and the letters are ours ([TASK-042](TASK-042.md)). Only the desktop program has it: the web has the browser's arrows and the phone has its own gesture.

## 1. What it has, from left to right
| | |
|---|---|
| ← → | The section or page before and after, in the order they were visited. Grey when there is nowhere to go. The side buttons of the mouse and Alt+← / Alt+→ do the same |
| Middle | Nothing. "Quítale el logo y DevDogs Pruebas, no quiero ese texto y ese logo allí. Las personas ya deben de saber que abrieron la aplicación" (the owner, on seeing it). The taskbar and Alt+Tab go on naming the window |
| Tray | The notices the portal already has, from any section and not only from the home, with how many are new. Again closes them. Not there for whoever has no notices (signed out, an employed walker) nor outside the portal |
| Help | The manual of use. ← returns to the section one was in |
| Minimise, maximise, close | As in any window: close hides it (Byte stays), maximise becomes restore |

The rest of the bar moves the window; two clicks maximise it.

Icons: Discord's drawings are its own, so they are not copied. The same shapes exist in Material Design Icons (Apache 2.0, `@iconify-json/mdi`) and in Lucide, which the app already uses.

## 2. How
- In the shell of `src/app.muten` (it takes no part: the sample of `/catalogo` is a copy), state in `src/barra.store`, `src/lib/barra.js` (nothing of it runs outside the program).
- Sections are not addresses. `src/components/Historial.js`, one line in each portal, leaves each section in the history of the window and opens it on the way back through the page's own `go`.
- The page still has no command of the program ([TASK-037](TASK-037.md), WN-2): the three buttons of the window are said in the title of the page, as the island does, and only ours is obeyed.
- Windows: the window has no bar of the system, except while it shows Didit, whose page has none. Mac: the system's bar stays with its three buttons and ours goes under it without them.
- Under the bar the page moves in its own box, so the scroll bar does not pass beside the close button.

## 3. Attack tests
- BA-1 The web and the phone: no bar, no entry in the history, the same page.
- BA-2 ← and → go through the sections in the order visited; a new section after ← forgets the ones ahead; from the manual, ← returns to the same section.
- BA-3 After signing out, or as another person, ← does not open what the one before had visited, and it is grey.
- BA-4 The tray: opens the notices of the owner, the office and the client from a section that is not the home; an employed walker and whoever is signed out do not see it.
- BA-5 The buttons of the window can be pressed over the loading screen, a notice, a dialog and the box of Ctrl+K.
- BA-6 Another page in that window (Didit) that writes the same title moves nothing; any other title of ours neither.
- BA-7 No page is left under the bar or scrolls without having more to show; the bar does not scroll.

## 4. Acceptance
- A1 The real program: one bar, ours; minimise, maximise (without covering the taskbar), restore and close; dragged by the bar. A2 With an account of each role, BA-2 to BA-4. A3 The approved pictures do not change, except the new piece.

## 5. Out of scope
The menu of Windows 11 on resting the pointer on maximise (Windows gives it only to its own button; Win+Z works), taking away the bell of the home.
