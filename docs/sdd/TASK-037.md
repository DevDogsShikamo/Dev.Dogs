# TASK-037 — The Windows app, built by GitHub

## 1. Metadata
- Task ID: TASK-037 · Status: TESTING · Priority: HIGH · Branch: feat/widget-byte
- Created: 2026-12-28 · Depends on: TASK-032 (step 3 of its order of work)

## 2. Decision (from the owner, 2026-12-28)
- "y para desktop?" The proposal of a Windows app compiled for free on GitHub was accepted the same day ("Si procede").
- It is a **test** app, like the Android one: staging, invented data, the label "pruebas" on screen.

## 3. How it works
- [Tauri](https://v2.tauri.app) opens a window with the same `dist/` as the web and Android, in WebView2, the engine Windows 11 already
  has. `src-tauri/` holds only what is ours; the icon of Windows is drawn by `scripts/iconos.mjs` (TASK-044) and that of the Mac comes from `public/icon-512.png` in each build.
- The owner's computer has no Rust, and does not need it: `.github/workflows/windows.yml` builds the installer on each change of the app
  and keeps it 7 days. The repository is public, so [it costs nothing](https://docs.github.com/en/billing/concepts/product-billing/github-actions)
  and anyone with a GitHub account can download the installer: it carries nothing that is not already in the repository.
- **Byte's window.** The page asks for the browser's floating window, as in Chrome. WebView2 opens a big ordinary window for it, below the
  others (seen on 2026-12-28), but it asks the program first: ours answers with a small one that stays above.
  Since 2026-12-29 it is a pill without a frame ([TASK-041](TASK-041.md)).
- **What leaves the window.** A link to WhatsApp or to a map opens in the person's browser. Didit opens inside and comes back by itself.
- The business portal had no island: here it has one, because the office is who works at a computer.

## 4. Attack tests
- WN-1 The app calls only staging, and an invitation made in it carries the public address, not `https://tauri.localhost`.
- WN-2 A page that got to run foreign code cannot call Windows: the app has no commands and no permissions.
- WN-3 Neither a link nor a script moves the window to a foreign address, nor starts a program with another kind of link (`file:`, …).
- WN-4 Signing out closes Byte's window: no dog's name stays above the other programs. Closing the app closes it too.
- WN-5 The build on GitHub reads no secret, has read permission only, and runs each action at a fixed version.

`tests/client/app-windows.test.mjs` reads the code; `tests/windows/` opens the built program: on GitHub the installed copy, without a session;
on a computer with `.env.test` and `DEVDOGS_EXE`, also with one. Seen by hand on 2026-12-28: a download reaches the Downloads folder.
Not seen yet: a whole Didit check, the camera and the location inside the app.

## 5. Limits
- The installer is not signed: Windows warns, and Smart App Control, if it is on, blocks it. See TASK-032, section 5.
- No updates by itself: a new version is installed over the old one.
- Closing the main window closes Byte's; minimising it does not. Byte's window is opened with its button each time.
- No Windows notices with the app closed: that needs the app to start with Windows, which the owner has not asked for.
