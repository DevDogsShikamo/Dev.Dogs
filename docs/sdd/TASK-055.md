# TASK-055: sizes that do not depend on the text

**Owner, 2026-12-30:** "tanto elementos en el calendario como otros elementos cambian el tamaño que tiene por el texto si es más grande o más pequeño, arréglalo para que mantenga siempre estático y no dependa de qué cantidad de texto tiene el componente".

## 1. What changed size (measured with the full demo data, 13 accounts, computer and phone)
| Piece | Before |
|---|---|
| Rows of a list (`.dd-fila`) | 68 to 84 points high: the name took one or two lines |
| Cards of a list (`.dd-cat-item`) | 64 to 85; the team, 68 to 130 on the phone |
| State (`.dd-est`) | 69 to 93 wide in the same list, so each name had another width |
| Event of the week | The name took one or two lines, pushed the hour down and cut the dogs' line in half |
| Day of the month | 60 or 62 with or without a number |
| Title between two arrows | The arrows moved with the length of the month, and the bar of the agenda could go from one line to two |
| Datum of a card (`.dd-perro-fact`) | 59 to 95 |

## 2. Rules
- **R1** A row and a card of a list have a fixed height, in rem. Name and second line take one line each and end in dots; the detail that opens says them whole. In a narrow list the state or the price goes under the name (in an outing, beside it: its second line is the longest), and below 22rem it has its own line, with another height that is the same for the whole list.
- **R2** An event of the calendar is as high as it lasts, never as its text. Inside: name in one line, hours always in the second one, dogs in the third, and a line that does not fit whole is not drawn. On the phone's week, only the name.
- **R3** The days of the month have one size, with or without a number.
- **R4** The state has one width in every row, where its words fit in the seven languages.
- **R5** The title between two arrows has a fixed width, and the bar of the agenda does not change its lines when the week does. The same for what Byte says on the homes of the business and the client: one width, and the height of two lines.
- **R6** A datum of a card reserves two lines. What somebody wrote (indications, notes) and an address go in the whole width and are read whole.
- **R7** An amount and a date are not cut: they go first in their line, or have the whole width. What asks for a decision (a proposal, "¿Eliminar?") and the warnings of a dog before a walk are never cut: they reserve their lines, and only a longer one adds another.

Outside: buttons and filters, as wide as their label; a block of "Hoy por paseador", as wide as it lasts; the letter chosen in "Idioma y letra", which makes everything bigger at once.
The home of the walker stays as it is published (TASK-049).

## 3. Acceptance (`tests/ui/estatico.test.mjs`)
Each text of a piece is changed for a very short one and a very long one, in every section of the five portals, on the computer and the phone.
| | |
|---|---|
| T-1 | Rows, cards, states, data and days keep width and height |
| T-2 | All the rows of a list have the same height, and the same width of state |
| T-3 | The words of the state fit in the seven languages |
| T-4 | An event of 30, 45, 60, 90 and 120 minutes shows only whole lines, and the hours are at the same height with a short and a long name |
| T-5 | Going through twelve weeks and twelve months, the arrows and the grid do not move |
| T-6 | A proposal and a note are read whole |
