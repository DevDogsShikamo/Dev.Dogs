# TASK-042 — The look goes back to the one before the redesign

Owner request, 2026-12-29: "Quiero que tomes las referencias que yo te había dado antes de que rediseñaras toda la UI y las dejes exactamente igual
a como las teníamos antes de el rediseño y ya yo te voy indicando el camino que seguir en la UI paso a paso."

Undoes [TASK-038](TASK-038.md) (PR #73). The reference is commit `b1c0db3`, the last one before it.

## 1. What goes back
Letters (Bricolage Grotesque, Plus Jakarta Sans), colours, line icons, emojis, the homes of the three portals, the entry pages with their photo,
`/verificar-documento` in black on sand, and the approved pictures of `docs/ui/`.

## 2. What stays, because it is not look or the owner approved it afterwards
- The session box "Mantener la sesión iniciada" (TASK-040), smaller, and its text in two lines: the page must not grow.
- What could not be read is said (TASK-039), and the report does not add up half of the data.
- Dates that are read (`diaCorto`): approved with PR #74. "Cobrables" in the report: the word the figure needs.
- Byte's widget and pill (TASK-041), and everything about safety and data.

## 3. From here
The look changes only when the owner says so, one step at a time. Each step: the catalogue first, then the pages, then the picture approved.

## 4. Acceptance
- A1 Each screen of the four roles (walker, independent walker, business, client), their sheets and the public pages, photographed on a phone and on a
  computer with the same account and compared point by point with `b1c0db3`: nothing differs but section 2.
- A2 `npm run test:client`, `test:ui`, `lint` and the browser suite pass.
- A3 No file, letter or package that only the redesign used is left.
