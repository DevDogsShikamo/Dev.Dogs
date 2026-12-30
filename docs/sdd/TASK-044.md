# TASK-044 — The app behaves like Discord's: icon, loading, sign-in and keyboard

Owner requests, 2026-12-29: "Para el aplicativo me gustaría tomar como referencia Discord, la pantalla de carga, el inicio de sesión y su interactividad (ojo, solo la UX y no el
diseño)" and "Quiero que el icono que se usa para la app sea más parecido al de Discord, un círculo con fondo sólido y el logo blanco, así como el screenshot" (the taskbar with
Discord's icon, and our mark in white on turquoise).

So the icon changes its look. The other three change only what happens: the colours, the letters and the pieces stay as they are ([TASK-042](TASK-042.md)).

## 1. The reference
What is public about Discord (its help pages refuse automated reading; the program was not installed):
- **Loading**: one screen from the start until the app can be used, with the logo moving and a "Did you know" line. People complain that it is slow (5 to 10 s) and that the line goes before it can be read.
- **Sign-in**: not found in writing beyond the QR code and the account switcher. What is done here is what a sign-in of an app does: ready to type, Enter, an answer at once, the error at the fields.
- **Interactivity**: Ctrl+K opens a box "Where would you like to go?" ready to type; Alt+↑/↓ goes to the next channel; arrows move in a list, Enter opens; Escape closes first what is on top;
  a button with only an icon says its name.

## 2. What it does
| | |
|---|---|
| Icon | The mark in white on a disc of the brand's turquoise (`primary` of `theme.muten`), its corners transparent: the Windows program (taskbar, clock, installer), the Mac's and the installed web. Where the system cuts the shape itself (Android, iPhone) the turquoise fills it all. At 48 px and less the strokes are thicker, or they are lost in the taskbar; from 64 px on the mark is untouched |
| Loading screen | The one there is. It lasts until the page is drawn with its data, not a fixed second: never less than that second, never more than 6 s (the page already says what it could not read). In the apps, one line under the name with something useful to know. It is there again after signing in, until the portal is ready |
| If the app does not start | After 6 s with nothing drawn: "Está tardando más de lo normal. Revisa tu conexión." and "Reintentar", instead of an empty window. If it was only slow, it goes on by itself |
| Sign-in | On a computer the cursor is in the first field (a phone would open its keyboard over the page). Enter signs in from both fields. While it answers the button says "Entrando…" and cannot be pressed again. The error is read aloud, the cursor goes back to the password, and it goes away on typing. Without connection it says so in Spanish, not the browser's words |
| Escape | Closes what is on top, as its X or the dark around it would. In a field with something written, the first Escape only leaves the field, so nothing is lost by accident. What is seen only once (a new invitation code) does not close with it |
| Ctrl+K (Cmd+K) | "¿A dónde quieres ir?", ready to type: the sections of the menu of that role, filtered without accents, ↑ ↓ and Enter. Escape closes it and the cursor returns where it was |
| Alt+↑ / Alt+↓ | The section above or below in the menu |
| Buttons with only an icon | Their name on resting the pointer |

## 3. How
- `scripts/iconos.mjs` draws every icon from `public/devdogs-mark.png`; run by hand when the mark changes, its files are committed. `scripts/android.mjs` uses the same drawing.
- The loading screen: `index.html` (without boot.js, its own CSS takes it away after 8 s) and `public/boot.js`, which ends it before.
- The program: its window was white for 0.4 s, then black, then turquoise. The black is the empty page the browser inside draws in dark mode before ours; nothing of ours takes it away
  (`WEBVIEW2_DEFAULT_BACKGROUND_COLOR`, hiding the page until it loads: tried). So the window starts in that same tone (`backgroundColor` in `tauri.conf.json`) and changes once, to the start screen.
- The keys: `src/lib/teclado.js`, loaded on every page, presses the buttons that are on screen: it knows no section and no role, so it cannot open what the menu does not show.
  The box of Ctrl+K is `parts/saltar.muten`, one line in each page with a menu.

## 4. Attack tests
- DC-1 Icon: the corners of the disc are transparent, its edge is turquoise, the mark is white and whole inside it; the full one has no transparent point and its mark is inside the circle Android and the browsers keep.
- DC-2 Loading: the screen covers the page while a list is still being read and goes when it was read; with a list that never comes it goes by itself; with an app that does not start it says so; a page without JavaScript for it (boot.js missing) is not covered for ever.
- DC-3 Loading: the line is only in the apps, and what it says is true there (no Ctrl on a phone).
- DC-4 Sign-in: two Enters in a row send one request; a refused one leaves the button ready again; no answer from the network leaves it ready too, with words in Spanish.
- DC-5 Escape does not close the sheet with the invitation code, does not lose what is written, closes one layer at a time and does nothing with none.
- DC-6 Ctrl+K shows only the sections of the menu of that role; without a menu (sign-in) it does nothing; with a dialog open it does not open under it; a search with HTML or with nothing found is text.
- DC-7 Alt+arrows do nothing while writing in a field.

## 5. Acceptance
- A1 The program on this PC: its icon in the taskbar next to Discord's; from its start until the portal, one screen without a white flash or a half-drawn page. A2 Signing in without touching the mouse.
- A3 The approved pictures (`docs/ui/`) do not change, except the sample photo that is the icon and the new piece, the box of Ctrl+K.

## 6. Out of scope, for the owner to say
Signing in with a QR read by the phone; several accounts in one program (it would keep on the device what [TASK-040](TASK-040.md) deletes); looking for dogs and people in Ctrl+K; the menu of the right button;
the size and place of the window and the last section after closing the program with "Salir" (closing the window only hides it, so both stay).

## 7. Checked (2026-12-29)
- The browser suite, 185 of 185. Client 257 of 257, `tests/ui` 29 of 29, the real program 8 of 8 with a session. The icon was seen in the real taskbar beside Discord's, at the same size.
- Not checked: the Mac; the phone with the new icon (its APK is not built yet); the installer with this `icon.ico` (GitHub builds it).
