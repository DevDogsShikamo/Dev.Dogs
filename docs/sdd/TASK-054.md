# TASK-054 — The translations live in the cloud; German, Japanese and Korean

Owner request, 2026-12-30: "me gustaria agregar japones, aleman y coreano" and "Quiero que usemos i18n para las traducciones pero no sea nativo en la app porque se mantiene muy
pesado mientras mas metamos aqui, podemos subirlo a una nube como cloudflare … y ya en la app nativa solo se guarde la preferencia de idioma, asi una vez que se desgargue no se
tenga que volver a descargar todas las traduciones".

## 1. Decisions
| | |
|---|---|
| Where | The site of the app in Cloudflare (`public/idiomas/<id>.json`): static files, free and without a limit of requests. No new service, no key, no cost |
| Format | The usual one of i18n: one JSON file for each language, text by text. Only data: a file of the cloud never runs code inside the app |
| Library | None. `tx()` (`src/lib/t.js`) already does it in a few lines; i18next would add its weight to what the owner wants lighter |
| Who chooses | As in TASK-050: what the person chose on this device (`dd_idioma`); the first time, the language of the device; if the app does not have it, Spanish |
| On the device | The language chosen and its texts (`dd_textos`: id, version, day, texts). One language at a time. Signing out does not delete them. Spanish is what the app is written in and is never downloaded |
| When it is asked for | 1) the first time of that language; 2) the first start after an update of the app (`dd-textos`, a hash of the files written by `scripts/csp-inject.mjs`), or the new texts would be in Spanish; 3) once a day, after the page is up, with a conditional request (nothing comes down if nothing changed): a corrected translation reaches the apps without publishing them again |
| While it comes | The start screen covers the page and the app starts once, already in its language. Five seconds at most: then the copy that was here, or Spanish. What comes later is kept for the next start |
| The window "Idioma y letra" | It downloads first and changes afterwards. If it cannot, it says so and everything stays as it was |
| The packages | Android's and Windows' do not carry `idiomas/` nor the source maps (`scripts/ligero.mjs`). While production has no address of its own (`web` empty in `csp.config.mjs`) they do, and read them from inside |
| What is sent | The name of the file. No session, no cookie, no name |
| Trust | Even so, each text is looked at: without tags or quotes and with the same data (`%1`) as its key. One that is not, stays in Spanish |

Why the app waits outside and not inside its modules: a `await` at the top of a module that several others import breaks Safari from 15 to 26 (WebKit 242740).
`scripts/csp-inject.mjs` leaves the entry of the app as a link, and `boot.js` puts it in the page when the texts are here. `muten dev` starts it by itself: there, the first time of a language loads the page twice.

**Order of publishing:** the site first, then the apps. An app newer than the site would not find its new texts.
**Limit:** an old app that downloads a language after the site changed shows in Spanish the texts that no longer exist. Updating it solves it.

## 2. Acceptance
| | |
|---|---|
| N-1 | The first time: one request, the app starts once and in the language of the device, and the texts are kept |
| N-2 | The next start asks for nothing and works without a connection |
| N-3 | The window downloads and changes; without a connection it says so, stays in the language it had, and can be tried again |
| N-4 | After an update, the texts are asked for before starting; without a connection, those of before |
| N-5 | Once a day, afterwards; a correction is seen in the next start |
| N-6 | Attacks: a page instead of the file, an error in JSON, a tag, a quote, other data, a file that never comes, a full or broken storage, a language that is not in the list: the app starts, and in Spanish what cannot be trusted |
| N-7 | The packages carry neither the files nor the source maps; the policy of the page allows the address of its site, and the site lets the apps read the files |
| N-8 | The seven languages have every text (L-2), and nothing is cut in any (L-8, M-2). Dates as each one writes them: "15. Sept. 2026", "2026年9月15日", "2026년 9월 15일" |
| N-9 | The program puts its menu in the language, and Byte where he was, also when the texts come after the page has loaded (seen on GitHub's Windows, 2026-12-30) |

Tests: `tests/client/idiomas.test.mjs`, `tests/client/csp-build.test.mjs`, `tests/ui/idiomas.test.mjs`, `tests/ui/letra.test.mjs`, `tests/ui/nube.test.mjs` (the built page, as the web and as an app).

## 3. What it weighs (measured 2026-12-30)
| | |
|---|---|
| One language | 118 to 138 KB, 36 to 40 KB on the way (compressed). The second time, the site answers "unchanged": 0 bytes |
| The six inside a package | 770 KB, 235 KB compressed, and growing with each language: now 0 |
| The program of Windows | 33.1 → 30.7 MB, mostly the source maps, which it still carried |
| What still weighs in both | 5.7 MB of four photos of the public page, 3,000 to 4,000 points wide, which the apps hardly show |
