# TASK-052 — Help for older people

Owner request, 2026-12-30: "me gustaria poder hacer algo que ayude a las personas mayores a entender un poco mejor el ssistema".

## 1. What it is
| Piece | What it does |
|---|---|
| Size of the letters | Normal, Grande, Muy grande, in the window "Idioma y letra". Everything grows with it, and the bar of the phone says the name of each icon |
| "¿Qué puedo hacer aquí?" | In every section of the three portals, except the walker's home, which stays as the published one (TASK-049): what the section is for and what is done in it, in short everyday sentences, in the person's language |
| "Escuchar" | Reads that help aloud with the voice of the device. Only where the device has a voice for the language |

It is not a course and gives no points, levels or prizes (the owner, 2026-12-29). Nobody sees anything new without asking for it, except the entry "¿Qué puedo hacer aquí?".

## 2. Acceptance
| | |
|---|---|
| M-1 | The size stays on the device, also signed out, and is there from the first paint (no jump) |
| M-2 | With "Muy grande", at every width of `ANCHOS` and in every language: nothing cut, nothing on top of something else, nothing sideways |
| M-3 | With "Grande" and "Muy grande" each icon of the bar of the phone has its word |
| M-4 | Every section of the three portals, but the walker's home, has its help, and each button it names is on that screen for that role, with that name in every language |
| M-5 | "Escuchar" says the text of the help in its language, and again stops it; without a voice the button is not there |
| M-6 | A stored size that is not in the list is ignored |

Tests: `tests/client/ayuda.test.mjs` (M-4, the words), `tests/ui/ayuda.test.mjs` (M-4, the buttons; M-5) and `tests/ui/letra.test.mjs` (M-1, M-2, M-3, M-6).

## 3. As built
- **Letters.** `public/boot.js` puts `data-letra` on `<html>` before the first paint; `src/styles.css` changes the root size (115 % and 130 %; less on a phone narrower than 23rem, and in a portal window between 64 and 73rem, where the three zones need their width) and every size is in rem, the scale of `theme.muten` too. **A size of letter in px does not grow: never write one.** The footer of the landing is drawn in its own unit and uses `--escala`.
- **What the big letters broke** (the first test wrote the choice in the page's own storage, which `boot.js` does not read, and so passed without big letters): the home beside its second column wrote one letter per line, the names of the phone's menu were cut, and the state of a row left no room for its text. Now the second column goes under, the names have two lines and the row wraps. `defectos()` also fails on **a word cut in two**, with any letter size; that check found the same fault with normal letters at 320.
- **Help.** The sentences are in `src/lib/ayuda.js` by portal and section; `duenio(…)` marks what only whoever owns the business can do, `gestion(…)` what only the rest reads. The entry is `src/parts/ayudapantalla.muten`: last in the menu of the computer, and at the end of the page on the phone. The window is in the shell (`src/app.muten`, `src/guia.store`).
- A name between « » is the name of a button. The tests press the buttons of each section until they find it: a button that changes its name breaks them.
- **Voice.** The browser's own (`speechSynthesis`), and first one that lives in the device, so the text goes to nobody. The help has no data of anyone. Android's WebView has no such voice: in the phone app the button is not there; it would need the native one (TextToSpeech).
