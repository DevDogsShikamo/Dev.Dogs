# TASK-050 — The whole app in the language of the person

Owner request, 2026-12-30: "Corrige todo el spanglish de la aplicacion, No cambia de todo con el swich de lenguaje, y tambien la idea es poder incluir mas lenguajes que solo el Ingles y el Espanol, lo ideal es poder generar accesibilidad para personas de
diferentes lugares que hayan venido a colombia". Its companions: [TASK-051](TASK-051.md) (screen reader) and [TASK-052](TASK-052.md) (older people).

## 1. What was wrong
Only the walker's portal had a dictionary (172 texts). About 1,200 texts of the pages and 400 of the code were written in Spanish in their place, so the switch left half of each screen in the other language. Muten adds its own English ("Search", "Submit") and writes
dates in the language of the browser: a person in Spanish read English too.

## 2. Decisions
| | |
|---|---|
| Languages | Spanish, English, Portuguese, French. One file each in `public/idiomas/`; another language is another file, its name in the list of `public/boot.js` and its line in `src/ajustes.store`. `public/boot.js` has them before the app starts. German, Japanese and Korean, and where the files live: [TASK-054](TASK-054.md) |
| The key | The Spanish text itself: `tx("Guardar")`, `tx("Quedan %1 de %2", n, total)` (`src/lib/t.js`). What is on the page says what it shows, and a missing translation is read in Spanish, never as a code |
| First time | The language of the device if the app has it; otherwise Spanish. What the person chooses stays on that device, signed out too |
| Changing it | Saved and the page is loaded again in the same section: no text can stay in the other language |
| Where | One window, "Idioma y letra", opened from the walker's home, from the profile of every portal and, without a session, from the corner of every page |
| Data | What people write (names, notes, services, addresses) is never translated, also when it is equal to a text of the app |
| Notices of the database | Written in Spanish by the server; the app translates the ones it knows by their form and leaves the names as they are |
| Forms of Muten | The button of a `Form` and the empty choice of a `Select` take only a written word: `src/lib/campos.ts` puts the translation |
| The menu by the clock | The page gives the program its words with the choice of Byte, in the title (`src/lib/barra.js`): the program has no dictionary |
| Android's widget | What it says comes from the app; the two texts it has by itself are in `nativo/android/res/values-*`, in the language of the phone |
| Dates and money | In the form of the language; always Colombian pesos and the time of Colombia |

## 3. What stays in Spanish, and why
- **The legal documents.** The Spanish text is the one a person accepts, and it is a draft waiting for the lawyer. In another language they carry a notice that says so, in that language. To translate after the lawyer's review.
  The short notices around them (what is accepted at sign-up, `src/parts/avisorol.muten`) are translated: the lawyer has to see those too.
- **The manual**, for now: it is rewritten with the new look first.
- **E-mails and the WhatsApp bot.** They do not know the language of the person who reads them.

## 4. Acceptance
| | |
|---|---|
| L-1 | No text a person reads or hears is written outside `tx()` in `src/` (names of the brand and the documents of section 3 apart) |
| L-2 | Every key is in every language, with the same `%n`, and no language has a key the app does not use |
| L-3 | With a made-up language that marks every translation, each section and window of the three portals shows only marked texts and data |
| L-4 | A dog called "Guardar", a note that says "Hoy" and a name with `%1` or `<b>` are shown as they were written, in every language |
| L-5 | Choosing a language changes the page and its `lang`, keeps the section, and stays after signing out; the first visit takes the language of the device, and one the app does not have gives Spanish |
| L-6 | If the file of a language cannot be read, the app opens in Spanish |
| L-7 | A stored language that is not in the list (a path, a script) is ignored: it is never used to build an address |
| L-8 | In every language and width of `ANCHOS`, no button cuts its text and nothing goes sideways |

The translations were written by Claude: a person who speaks each language has to read them before the launch.

Tests: `tests/client/idiomas.test.mjs` (L-1, L-2, L-4, L-7) and `tests/ui/idiomas.test.mjs` (L-3 to L-8).
