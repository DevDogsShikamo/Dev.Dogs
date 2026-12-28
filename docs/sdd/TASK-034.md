# TASK-034 — One base for every UI (the catalogue)

Owner request, 2026-12-28: "cada vez que cambiemos una UI mantengamos una base para que sea exactamente igual para las
aplicaciones, si se cambia en web se cambia en desktop y android, y así también mantener siempre un mismo estilo
definido para todas las UI".

## 1. What was already true
Web, Android (Capacitor) and the future Windows app (Tauri) load the same `dist/`, built from the same `src/`. A change
in a page reaches all three with the next build. Nothing is written twice, except Byte's Android widget: Android does not
read CSS, so it had its own colours.

## 2. Decision
Storybook itself does not know Muten and needs a second set of examples to keep by hand. Instead:

| Part | What it is |
|---|---|
| Tokens | `theme.muten` holds every named colour. The portals (`.dd-app`) and the Android widget read them there. |
| Catalogue | `/catalogo`, a page of the app with every shared piece, drawn with the real parts and the real CSS. It opens in the browser, in the Android app and in the Windows app. Only in test builds and on localhost. |
| Pictures | `docs/ui/`: each group of pieces on a phone and on a computer, plus the entry pages. They are the approved look. |
| Checks | `tests/ui/`: no account, no staging. |

## 3. Rules the checks enforce
- U1 The same page gives the same picture in the phone's browser and inside the app.
- U2 A picture that differs from `docs/ui/` fails. After a wanted change, `npm run ui:aceptar` writes the new pictures and
  they are reviewed in the pull request.
- U3 A class used by two or more pages must be in the catalogue or in a photographed entry page.
- U4 No new loose colour or `px` in `src/styles.css`: the counts may only go down.
- U5 The colours of the Android widget are written from `theme.muten` at build; a hand-written one fails.
- U6 In production `/catalogo` sends the visitor home.

## 4. How to change a UI
1. Look for the piece in `/catalogo`; use it. If it is missing, add it there first.
2. Change it in `src/`, never in `android/` or `dist/`.
3. `npm run test:ui`; look at the pictures in `tests/ui/_diferencias/`; `npm run ui:aceptar` if they are right.

## 5. Limits
- The pictures depend on the computer's text drawing: made on Windows with the Chromium of Playwright.
- The widget on the home screen is drawn by Android: its colours are checked, its picture is not.
- The public landing page is not photographed: it is not part of the app.
