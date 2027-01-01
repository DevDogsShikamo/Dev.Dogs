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

## 3. As built
- `src/lib/lector.js` does what is of every page: the title of the window, the reading that moves to the heading of the section, the error tied to its field and the count of a search.
- The look did not change: a visible title keeps its `<h2>` and says its level with `aria-level`; Inicio, Agenda and Perfil, which draw no title, have one that is only heard (`dd-oculto`).
- A date is heard in full (`diaLargo`) and seen short (`diaCorto`). A chart is silent, and beside it goes a list with its amounts.
- A button that hid information behind its name now says it: unread notices, what is owed, how two dogs get on, and the whole authorization of the identity document, which is also a box that says whether it is marked.
- "Organizar" moves dogs by dragging them. Without a mouse the same is done in "Mis grupos" (add and remove a dog, change its hour), so there a dog is not a button.
- In `/politicas` each legal document keeps its own main title.
