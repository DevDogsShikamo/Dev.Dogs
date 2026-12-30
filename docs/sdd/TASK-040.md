# TASK-040 — The session stays only if the person says so, and each thing lives where it belongs

- Status: TESTING · Branch: fix/listas-sin-conexion · Created: 2026-12-29 · Reviewed three times by a second agent the same day (section 9)

Owner request, 2026-12-29: "Tanto para la aplicación como para la web debe de haber registro de sesión y mantener un registro de
sesión si la persona lo decide (todo debe de mantenerse donde corresponde y el manejo de cookies para evitar que se puedan ver
los datos)."

Read as: sign in and sign up in the app and on the web; a box that decides whether the session stays on that device; and cookies, so
that what opens an account cannot be read. It is not a list of past sign-ins (the server already keeps that evidence, 20261209).

## 1. Today
- Web, Android and Windows share the pages /login, /signup, /unirse and /nueva-clave. That part exists.
- The session is always kept, without asking. On a borrowed computer it stays open.
- `localStorage` holds the refresh token: it does not expire and opens the account from any other computer. Any script of the page, or
  anyone with the developer tools, reads it.
- "Cerrar sesión" closes the sessions of every device, so signing out of a borrowed computer also closes the phone.
- Android: `allowBackup="false"` stops the copy to Google Drive, but since Android 12 not always the one from phone to phone.

## 2. Where each thing lives
| What | Web, published | Android, Windows, `muten dev` |
|---|---|---|
| Refresh token (opens the account for ever) | cookie `__Host-Http-dd-<id>`: HttpOnly, Secure, SameSite=Strict, Path=/ | storage |
| Access token (1 hour) and the person's basic data | storage | storage |
| What the stores keep (role, name, the walker's day, unsent changes) | storage | storage |
| Offline map; Android: Byte's widget and the notices | only in a kept session | only in a kept session |
| Photos | memory | memory |

"Storage" is `localStorage` in a kept session, and `sessionStorage` (one tab, gone with it) in one that is not.

Why the apps have no cookie: their pages live at `https://localhost` and `https://tauri.localhost`, so the cookie of our domain
would be a third party's, which browsers block. Their storage belongs to them: Android isolates it per app and encrypts the
phone; on Windows it is in the person's Windows account, as in any browser.

## 3. The rule
- `Mantener()`, one part, in /login, /signup and /unirse: "Mantener la sesión iniciada" and one line that says what happens in each case.
  On the web it starts unticked. In the apps, and in the web installed as one, it starts ticked: the device is the person's, and without it
  Byte cannot notify. /nueva-clave has no box and does what the box starts with.
- The mark is `dd_temporal` in the tab's `sessionStorage`. `public/boot.js` makes `window.localStorage` answer with `sessionStorage` while it is
  there, so Muten's `persist`, the queue and supabase-js follow the rule without knowing it.
- The mark is set when the session is saved, not when the form is sent: a wrong password changes nothing. A session of the same person renewed by a code or a
  new password keeps the tab's mode, so once a session is stored the box is not shown, though the page could not go on (a refused invitation). A kept session saved over another person's clears first what that person left. The purge at the end of a session removes the mark, so an ended session never decides the next one.
- The verifier of a recovery link is always in `localStorage`, because the mail opens in another tab. It opens nothing without the code of the mail.
- "Cerrar sesión" closes this session only (scope `local`). Closing the account or leaving the business closes all of them, as today, and
  changing the password closes the others (Supabase does it; a test checks it).
- supabase-js tells every tab about the session of one through a `BroadcastChannel`, tokens included. With tabs of their own that would sign out or mix
  other people: it is turned off, and kept tabs learn of a sign-out, or of a renewal, from the `storage` event.

## 4. The cookie
`sitio/sesion.js`, in the same Worker that serves the site (`run_worker_first = ["/sesion"]`; the files stay free). No secrets, no logs.
`clave` is a random id that the page keeps where supabase-js expects the refresh token. One cookie per sign-in, `__Host-Http-dd-<id>`, where `id` is the first 10
characters of `clave`, and whose value is `<clave>.<refresh token>`: without the whole `clave` the cookie is not used, so one left by a closed tab opens nothing. It begins with `k_` (kept: 90 days from the last renewal) or
`t_` (12 hours). Two tabs, of one person or of two, each have their own.

| Request | Does |
|---|---|
| `PUT /sesion` `{ clave, refresh_token }` | sets the cookie |
| `POST /sesion` `{ clave }` | renews at Supabase with the token of the cookie, sets the new one, answers the session with `clave` in its place |
| `DELETE /sesion` `{ id }` | removes the cookie of that `id` |

- The page signs in directly with Supabase, so its limit of attempts still counts each person's address, and hands the refresh token over at once.
  If that fails the sign-in fails and says so. There is no silent return to storage.
- The access token stays where it was, so opening the site does not renew: one renewal an hour per open session. A walker without signal
  works as before, and Supabase's limit of renewals per address (150 in 5 minutes, all from Cloudflare) is far.
- Only from our own page: `Origin` must be the site's, the body JSON, and there is no CORS.
- supabase-js signs the person out, and clears the unsent changes, on any 4xx. So only one answer counts as a no: 401 with the header of our Worker, which it
  gives when there is no cookie or Supabase refuses the token (400 or 403 with its `error_code`: a wall in front of it answers 403 too). Anything else reaches supabase-js as 503: it keeps the session and tries again.
- At most 10 renewals a minute per address, so nobody spends Supabase's limit for the rest.
- A sign-out without connection cannot remove an HttpOnly cookie: its `id`, which cannot renew anything, waits in the list `dd_salida` and it is removed the next time the site opens
  with connection. It does not wait for supabase-js, which would try to renew an expired token for half a minute first: neither without connection nor, after
  4 seconds, with one that does not answer.
- What the server refuses because the token expired stays in the queue of unsent changes and goes out after the next renewal.

## 5. What it does not cover
- A script injected in the page, or someone with the developer tools of an open session, can use that session while it lasts, and take a token of at most one
  hour. It can no longer take the one that lasts for ever. The CSP is what keeps scripts out.
- "Reopen closed tab" brings back a tab with its `sessionStorage`: up to 12 hours. The box's line says to sign out on a shared computer.
- Safari deletes storage after 7 days without visits: there "kept" lasts that long, as today.
- Not built: a list of my devices, "close the others" (changing the password does it).

## 6. Acceptance criteria
- **S1** Unticked: a new tab asks to sign in, and nothing of the person is in `localStorage` or IndexedDB while the session is open or after.
- **S2** Ticked: a new tab opens the portal; the walker's day opens without connection.
- **S3** Both survive a reload and the change of page of Didit in the same tab.
- **S4** Published web: no refresh token in `localStorage`, `sessionStorage`, `document.cookie` or IndexedDB, in either mode. The cookie is HttpOnly, Secure,
  SameSite=Strict, of this host only, for 12 hours or 90 days.
- **S5** Attacks on `/sesion`: another origin, no origin, wrong type, a `clave` or a token with `;` or line breaks, someone else's `clave`, no cookie, GET:
  refused, without touching Supabase and without a cookie in the answer.
- **S6** Supabase answering 429, 401 or 500, the Worker missing or failing, or no connection: nobody is signed out and nothing unsent is lost.
- **S7** Two tabs of two people: neither sees the other's data, and signing out in one does not touch the other.
- **S8** Signing out removes the cookie, now or when the connection returns, and leaves the phone's session open. A change of password closes the others.
- **S9** Apps: the box starts ticked. Unticked, the widget says to open DevDogs and no notice stays scheduled.
- **S10** Android's copies (cloud and phone to phone) carry nothing of the app.
- **S11** Everything of before still passes.

## 7. Tests
- `tests/client/sesion.test.mjs`: the Worker against a false Supabase; `boot.js` and the storage of supabase-js. `tests/client/app-android.test.mjs`: S10.
- `tests/e2e/sesion.test.mjs`: S1–S3, S7, S8 with `muten dev`; S4 with the build of the test site behind `wrangler dev` on https.
- `tests/e2e/app-android.test.mjs`: S9.

## 8. Before publishing the web
Nothing new to configure: `npm run publicar:pruebas` publishes the Worker with the site. If the free plan refused the limit per address, take out
`ratelimits` of `sitio/wrangler.toml`: the code works without it.

## 9. What the review changed
The first plan kept the access token in memory only, so every page opened with a renewal: a failed one lost the walkers' unsent changes, and all of
them together spent Supabase's limit. It also had one cookie per sign-in, moved the keys between storages, and marked the tab before
knowing whether the password was right. All of that is gone.

The second review, over the code: a single cookie signed out the same person's other tab, so there is one per sign-in after all, without the rest of the first
plan; a 403 of a wall counted as Supabase's no; a change sent with an expired token was dropped as refused; signing out without connection took half a
minute; and two sign-outs without connection remembered only the last one.

The third, once finished: a change made while the queue was going out was erased with it (older than this task, and now likelier); the box was still offered over a
stored session, which it no longer decided; a sign-out without connection left on the device all it takes to renew, beside its cookie; the same half a minute
with Wi-Fi and no internet; a right code was called wrong if the cookie could not be saved; a clock ahead renewed at every step; and an answer of Supabase without a
token would have replaced the cookie. Not done: a session stored by a version of the published web older than this one, because there has been none.

## 10. Checked, 2026-12-29
S1 to S11, with the tests of section 7. The cookie was tried with the code of the Worker answering in front of the staging Supabase, in a browser that takes the page
as https. Not checked: the Worker published in Cloudflare and its limit per address, because the site is not published; and Android's copies on a real phone.
- Published on 2026-12-29 at the test site and tried there with a real browser and two accounts: the cookie is HttpOnly, Secure and Strict, lasts 90 days or
  12 hours, is renewed by the Worker and goes with the sign-out; no script reads the token. The free plan accepts the limit: it cuts at about 10 a minute.
