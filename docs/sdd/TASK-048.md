# TASK-048 — The windows that open on top: wide, in order, one clear action

Owner request, 2026-12-29, with a picture of Discord's window to share the screen: "Quiero que las modales que tiene la aplicación tengan un diseño más parecido a lo que tiene Discord en sus modales, sean más espaciosas y tengan una UI
parecida que ayude a la interactividad."

What is taken from Discord is the structure: a wide panel, a bar of options over the whole width, big cards to choose from, the content scrolling between a head and a foot that stay, and a foot that says at the left what has been chosen and holds the
button at the right. The colours, letters and buttons are DevDogs' own ([TASK-042](TASK-042.md)): the owner asked for the design of the windows, not for a dark app.

## 1. What was wrong (pictures of the 35 windows)
A column of 26rem on a screen of 80: nine fields one under the other, so "Guardar" of a dog falls in the middle of the window and the photo, the pickup point and the removal come after it. The dogs to choose are small labels with a name. Nothing
repeats what is about to be done. The labels are small capitals. The keyboard goes on through the page behind.

## 2. The window
`.dd-cal-scrim` > `.dd-cal-sheet` with, in this order:

| Piece | What it is |
|---|---|
| `.dd-cat-formhead` | Title and, when it helps, one line under it; the X, without a box. Stays when the content moves |
| `.dd-cal-seg` | Only when there are two or more parts: options with icon and word over the whole width |
| content | Fields two per row; `.dd-gsvc` with a card per thing to choose (dog with its `Cara`); the chosen one with its outline and its check |
| `.dd-hoja-pie` | At the left `.dd-hoja-res`: what has been chosen (`nm`) and its detail (`meta`), and "Elige un perro" while something is missing. At the right the second action and the main one. Stays |

Sizes: 44rem; `corta` 30rem for one question; `ancha` 60rem for tables, lists and maps with a list. Up to 86vh. On the phone it comes up from the bottom, as wide as the screen, up to 92vh, one field per row and two cards per row, and the main button takes
the whole foot. It opens from the centre (from the bottom on the phone) in less than 0.3 s, once, with nothing jumping; without motion for who asked for none.

What is chosen is said to a screen reader (`aria(pressed: …)`). The focus goes into the window when it opens, Tab does not leave it, and closing gives it back to the button that opened it.

## 3. What does not change
No action, label, question or rule: the same buttons with the same names. The confirmations inside a list (part `Confirmar`) and the map over the whole screen stay as they are. The legal documents keep the rule that they are accepted after reaching the end.

## 4. Acceptance
| | |
|---|---|
| V-1 | On the computer the window of a form is 44rem wide, no taller than 86vh, in the centre; on the phone it is as wide as the screen and touches its bottom |
| V-2 | With 300 dogs, head and foot are in sight before and after moving to the end, and only the window moves |
| V-3 | Two fields per row on the computer and one on the phone; the cards are the same size and at least 3.25rem high (3rem on the phone) |
| V-4 | Choosing marks one card, says it (`aria-pressed`) and writes it in the foot; what is missing disables the main action |
| V-5 | Focus inside when it opens, Tab and Shift+Tab stay in, Escape closes, focus back |
| V-6 | At every width of `ANCHOS`, with a name of 110 letters and with code in a name: nothing sideways, nothing cut, nothing small for a finger |
| V-7 | The centre does not move while it opens; with reduced motion nothing moves |

Tests: `tests/ui/ventanas.test.mjs`. Catalogue: piece "Hoja".
