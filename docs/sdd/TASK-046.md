# TASK-046 — Byte on the computer is a choice, and he looks at the mouse

Owner request, 2026-12-29: "las islas son un complemento, así que ayúdame a buscar una solución, ya que no deben de abrirse una vez que se abra la app. La persona debe de poder elegir si lo
tiene, si lo minimiza o si no le gusta tener islas en el computador. Segundo: la mascota Byte debe de poder interactuar con el mouse como está planteado en el documento de Byte".

It changes "Appears" and "Closed" of [TASK-043](TASK-043.md), section 2. The look does not change: the island is still the component whole and nothing is drawn around it.

## 1. What the person chooses
| | |
|---|---|
| No mostrar | How it starts. No island, no window of it and nothing working for it. Its notice 15 minutes before is then seen only in the app |
| A la vista | The island as in TASK-043 |
| Minimizado | Byte is tucked into the top edge and only his lower edge is seen, 0.5 rem. The pointer brings him down and he goes up when it leaves; he opens only with a click. In the notice he comes down by himself, glowing, and stays until the pointer has passed or the outing starts |

Where it is chosen, always with the same three names:
- In the app, on the home, beside Byte: the three portals. Only the program (the phone keeps its button for the widget; the web has nothing).
- In the icon by the clock.
- With the right button on Byte himself, the same menu. Until now it opened the one of a browser: "Actualizar", "Imprimir"…

The choice is of the computer and not of the person: it survives a restart and a sign-out.

## 2. Byte and the mouse
His package says (README, "Formas de verse"): closed, "la cabeza queda centrada y sigue el puntero en toda la pantalla, de forma sutil y suave"; open, "solo cuando pasa por dentro y, si sale,
termina el giro con suavidad". Open it was so already; closed he only looked ahead. Now he follows it closed too, and also on the home of the app, over the whole page.

Not taken from the package: moving all the time, breathing and looking around with the mouse still. Measured in the program: he spent 136 % of a core of the processor all the time. He draws up to 30 times a second while he turns, only when it is noticed, and nothing between one thing and the next.

## 3. How
- The app's page keeps the choice (`dd_byte`, `src/lib/barra.js`) and says it in its title, like the buttons of the window ([TASK-045](TASK-045.md)): `DevDogs: byte vista | minimizado | no`. The program opens the island's
  window or destroys it. The menus of the program do not decide: they tell the page.
- Minimised or not is of the island's page, which reads the same choice; it says `Byte minimizada` and the program cuts its window to the lower edge, so the clicks beside it go to what is behind.
- The island's page hears the mouse only on top of Byte. The program tells it where the pointer is, ten times a second and only if it moved. It is used to look and it is not kept, sent or written anywhere.
- Changing between closed and open keeps where he was looking.

## 4. Attack tests
- BY-1 The program just installed: no island, one window. Nor signed in, nor after signing out.
- BY-2 Each choice, from the app and from the menu, is the one ticked in both; it survives a restart and a sign-out; "No mostrar" leaves no window. Choosing three in a row, fast, ends in the last one.
- BY-3 Didit's page in the app's window, or any other title, opens or closes no island.
- BY-4 Minimised: only the edge is seen, and the rest of the place is of the program behind; it comes down with the pointer, does not open by itself, opens with a click, and goes up after folding. IS-6 and IS-8 hold.
- BY-5 In the notice, minimised, he comes down; when the outing starts he goes up.
- BY-6 The eyes go to the side of the mouse, anywhere on the screen, without a jump, and end still: with the mouse still nothing is drawn but the blink. With reduced motion he does not follow it.
- BY-7 The web and the phone offer no island; the phone keeps its button.

## 5. Acceptance
- A1 The real program: BY-1 to BY-4 and BY-6. A2 With an account: BY-2 from the home of the three portals. A3 What the program spends with Byte closed: mouse still, no more than before; moving, measured and written here.

## 6. Out of scope
Starting with the computer; another place on the screen; hiding by itself over a full-screen program.
While the window shows the page of Didit, the menus change nothing: the choice is of the app's page, which is not there.

## 7. Checked (2026-12-29)
- What the program spends, in % of one core: without Byte 1; Byte in view with the mouse still, 7 (it was the same before); mouse moving slowly 23, fast 33. As in the package, 136 all the time.
- Found by the real program: folded while he looked to one side, his eyes looked ahead for one frame. His face is now drawn in the same instant he changes.
- The window of the island keeps the title "Byte" for Windows whatever its page says: the tests read its size.
- The tests of the program run in a desktop of Windows that nobody sees, when the owner is using the computer: theirs and the owner's Byte were one on top of the other. That desktop
  has no pointer, so the part of the mouse of BY-6 was run on the real screen (twice), and so were IS-8 closed and open.
- Passed: tests/client 258; tests/ui 40 (two of the bar and the picture of Byte, run again alone); the portals with an account 14 (`byte-isla`, `barra`); the program 11, with a session too. Not run on this change: the whole
  browser suite, which had passed on the change before. Not seen: a Mac, a second screen.
