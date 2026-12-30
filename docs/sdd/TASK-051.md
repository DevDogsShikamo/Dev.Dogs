# TASK-051 — The app with a screen reader

Owner request, 2026-12-30: "personas con dificultades para ver por ende cada cosa debe de poder ser leida por el programa para ciegos (debe de ser descrictivo con el speaker de windows)".

## 1. What a person who does not see needs
To know where they are, what each thing is, what happens when they press it and what changed afterwards, without seeing the screen: with Narrator (the program and the browser on Windows), VoiceOver and TalkBack.

## 2. Acceptance
| | |
|---|---|
| R-1 | Every page and section has one main heading that says its name, headings without jumps of level, and named regions: menu, content |
| R-2 | Opening a section moves the reading to its heading; the title of the window says the section; the menu says which one is open |
| R-3 | Every button, link, field and picture has a name that is understood out of context: "Editar a Nala", not "Editar"; no two buttons of a list have the same name |
| R-4 | A window (dialog) has a name, receives the focus, keeps it and gives it back; Escape closes it |
| R-5 | What appears by itself is said once: saved, errors, "Cargando", the result of a search, no signal |
| R-6 | The calendar and the lists say the whole thing: "Martes 15 de septiembre, 15:00, paseo grupal, Nala, programado" |
| R-7 | What only decorates is silent: initials beside a name, icons, Byte's face, the "·" |
| R-8 | An error of a field is tied to it (`aria-describedby`, `aria-invalid`) |
| R-9 | Everything is read in the voice of its language: the `lang` of the page, and Spanish for the documents that stay in Spanish |
| R-10 | With the high contrast of Windows the borders, the chosen item and the focus are visible |
| R-11 | In the program for Windows, the names arrive to the system (UI Automation), not only to the page |

Tests: `tests/ui/lector.test.mjs` goes through every section and window of the three portals and the public pages; `tests/windows/app.test.mjs` for R-11.
Not covered by a test: how it sounds. A person who uses a screen reader every day should try it before the launch.
