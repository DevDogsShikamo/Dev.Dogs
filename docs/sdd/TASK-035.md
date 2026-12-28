# TASK-035 — Buttons and their layout, with Duolingo as the reference

Owner request, 2026-12-28: "Me gusta mucho la estética que tienen los botones de Duolingo. Para los botones y cómo están
distribuidos usa la aplicación de Duolingo como referencia."

Reference, not a copy: the idea of the button and of the layout, with DevDogs' colours, letters and drawings.

## 1. The button
- A flat face on a solid lower edge of 0.25rem. Pressed, it goes down and the edge disappears.
- Ranks: **main** (lilac, white text), **other** (white, `dd-alt`), **removes** (red, `dd-danger`; `dd-danger dd-alt` when it
  only opens the question). One main action per group.
- Options (`dd-gchip`) are small cards; the chosen one is tinted and outlined, not filled like an action.
- Off: grey, without edge.
- Text on its face: contrast of 4.5 or more. The lilac of what is chosen (#8f83ef) gives 3.2 with white, so the main
  action has its own token, `accion` (#6f5fe6, 4.7).

## 2. The layout
- Sheet: the action is as wide as the sheet and stays at its bottom while the content scrolls.
- Question ("¿Eliminar…?"): on a phone, the two answers one under the other, full width; on a computer, side by side.
- Phone menu: fixed to the bottom edge, as wide as the screen, 6 places at most. The business portal had 11 in a bar that
  scrolled: now Inicio, Agenda, Salidas, Clientes and **Más**, which lists the rest by role.

## 3. Checks (`tests/ui/botones.test.mjs`)
B1 edge and press · B2 contrast · B3 at least 2.5rem high · B4 at most 6 places in the phone menu, and "Más" offers every
section the sidebar offers, with the same role conditions.

## 4. Outside
- Labels stay in sentence case: Duolingo's capitals make long Spanish labels hard to read.
- The verification page kept its black and white (owner's design, SDD-6) until [TASK-038](TASK-038.md) gave it the app's colours.
