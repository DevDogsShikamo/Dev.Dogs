# TASK-052 — Help for older people

Owner request, 2026-12-30: "me gustaria poder hacer algo que ayude a las personas mayores a entender un poco mejor el ssistema".

## 1. What it is
| Piece | What it does |
|---|---|
| Size of the letters | Normal, Grande, Muy grande, in the window "Idioma y letra". Everything grows with it, and the bar of the phone says the name of each icon |
| "¿Qué puedo hacer aquí?" | In every section of the three portals: what the section is for and its two to four actions, in short everyday sentences, in the person's language |
| "Escuchar" | Reads that help aloud with the voice of the device. Only where the device has a voice for the language |

It is not a course and gives no points, levels or prizes (the owner, 2026-12-29). Nobody sees anything new without asking for it, except the entry "Ayuda de esta pantalla".

## 2. Acceptance
| | |
|---|---|
| M-1 | The size stays on the device, also signed out, and is there from the first paint (no jump) |
| M-2 | With "Muy grande", at every width of `ANCHOS` and in every language: nothing cut, nothing on top of something else, nothing sideways |
| M-3 | With "Grande" and "Muy grande" each icon of the bar of the phone has its word |
| M-4 | Every section of the three portals has its help, and each action it names is on that screen for that role |
| M-5 | "Escuchar" says the text of the help in its language, and again stops it; without a voice the button is not there |
| M-6 | A stored size that is not in the list is ignored |

Tests: `tests/client/ayuda.test.mjs` (M-4, M-6) and `tests/ui/letra.test.mjs`.
