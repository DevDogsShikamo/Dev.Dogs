# TASK-053 — One family of icons: Material Symbols

Owner request, 2026-12-30: "tengo tambien varios iconos que me gustaria usar para la app" — pet supplies, sound detection dog barking, local florist, footprint, steps and action key, of Google's Material Symbols Outlined (weight 400, no fill, 24) —
"y hay mas de google fonts sobre direcciones, sincronizacion historial y de mas que tambien me parecen que van con la estetica de lo que estamos desarrrollando".

## 1. Decisions
| | |
|---|---|
| The family | Every icon of the app is of Material Symbols Outlined (`Icon "material-symbols:…"`, taken at build time from `@iconify-json/material-symbols`: nothing is asked of Google when the app is used) |
| Dog barking | Dogs, wherever they are named |
| Footprint | Groups |
| Steps | Outings and walks, and who walks |
| Pet supplies | Food and products for dogs |
| Local florist | Days off |
| Action key | The window that goes to any section (Ctrl K) |
| Directions, sync, history | A route; what waits to be sent; what was done before |
| Kept | Discord's icons of the bar of the program (TASK-045) and the three drawn ones of the walker's home — the cup, the building and the warning (TASK-049) —, at the owner's request |
| Size and space | The same as before: only the drawing changes. In the walker's home that is the map, the plus and the arrow; the rest is still the published one |

## 2. Acceptance
| | |
|---|---|
| IC-1 | Outside the bar of the program and the three drawings of section 1, no page or part names an icon of another family |
| IC-2 | Every icon named exists in its package |
| IC-3 | No style draws a line around an icon: these are filled shapes, and a line makes them thick. The marked box, the chosen star and the outing that is done keep their colour |
| IC-4 | Nothing is cut or goes sideways at any width (`ANCHOS`) and the tests of the three portals still pass |

Tests: `tests/client/iconos.test.mjs` (IC-1 to IC-3) and the ones of `tests/ui/`.
