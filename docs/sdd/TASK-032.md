# TASK-032 — DevDogs as an app: phone and desktop first, the web as a complement

## 1. Metadata
- Task ID: TASK-032 · Status: IMPLEMENTING (step 1) · Priority: HIGH · Branch: feat/apps
- Created: 2026-12-26 · Depends on: PR #69 and #70

## 2. Decisions (from the owner)
- P1 (2026-12-26) "El proyecto tiene que ser un aplicativo para móvil y desktop y poder usarse algunas cosas para web. El foco
  principal es que sea para aplicativos."
- P2 (2026-11-19, plan of Byte) One Muten code for everything: Capacitor wraps it on the phone and Tauri on the desktop. Whoever does
  not download the app enters by the web to see the information and to book.
  Muten drives both (the owner, 2026-12-26): `muten android --build` makes the .apk in one command, and
  `muten android --install` gets its tools into `~/.muten` (about 800 MB, no administrator, deleting the folder undoes it), so no
  Android Studio. For the desktop, Muten's template (`create-muten --tauri`) needs Rust.
- P3 Cost 0 stays. What cannot be free is in section 5 and is the owner's choice.

## 3. What each platform is for (proposal)
| Platform | Who | What |
|---|---|---|
| Phone app | Walker, client | The whole portal, the notices with the app closed, camera, location, today's walks without a connection |
| Desktop app | Business, office | The whole portal, and Byte's island above the other programs |
| Web | Client without the app; anyone with a link | See and book; sign up from an invitation; new password; policies; manual |

No portal is removed from the web: it is the same code, and iPhone users need it until there is an iPhone app.

## 4. What breaks today inside an app (read in the code)
| # | Where | What happens | Fix |
|---|---|---|---|
| B1 (done) | `src/lib/authActions.ts`, `isLocal` | The Android app's page lives at `https://localhost`, which the code reads as staging: the real app would talk to the wrong database and would honour `__DD_CFG` | Only `http:` counts as local; the app's environment comes from the mark written at build |
| B2 | `src/lib/share.ts`, `location.origin` | An invitation would carry `https://localhost/unirse?…`, which opens nowhere | The public web address, set at build |
| B3 | `SupaAuthForm.js`, recovery and change of email | The link opens in the phone's browser, and PKCE accepts it only where it was asked for: nobody could recover a password from the app | A code typed in the app, as the app already asks before marking a charge |
| B4 | `supabase/functions/didit-sesion/handler.js`, `callback` | Didit would send the person back to `https://localhost/…` | The public web address, and the app asks for the result when it comes back to the front |
| B5 | `src/lib/export.ts`, `a.download` | To check on a real phone: a download made this way may do nothing inside an app | The phone's own "share or save" |

Also to check there: the CSP against the script Capacitor adds, and the space under the phone's status bar. The app does not register
the service worker (its files are on the phone). `https://localhost` has to be in `ALLOWED_ORIGINS` of the photo Worker (written, not
deployed yet) and of the functions `check-email` and `didit-sesion`.

How it is built: `npm run android:pruebas` (Node 22 or newer). `android/` is generated; `scripts/android.mjs` writes the permissions, no
backup and our icon in it after each sync. Muten 0.0.56 does part of that from `muten.config`; DevDogs is on 0.0.43. Moving up is a task of
its own: one error to fix (`boolean` in `signup.muten`), Node 22 for the whole project, and every suite again.

## 5. Distribution and cost (read on 2026-12-26)
| Platform | Without paying | To reach everyone |
|---|---|---|
| Android | A file of ours, or a Google limited account: 50 devices, no ID ([1]) | US$25 once ([1]). A new personal account must first run a test with 12 people for 14 days ([2]). Google extends its developer verification to the whole world in 2027 ([3]) |
| Windows | Unsigned installer: Windows warns, and Smart App Control blocks it ([4]) | Microsoft Store: free sign-up for people and companies ([5]). Whether it signs our package for free is to be checked |
| iPhone | The web, installed from Safari | US$99 a year ([6]) and a Mac to build it ([7]) |

[1]: https://support.google.com/android-developer-console/answer/16604405?hl=en
[2]: https://support.google.com/googleplay/android-developer/answer/14151465?hl=en
[3]: https://developer.android.com/developer-verification
[4]: https://v2.tauri.app/distribute/sign/windows/
[5]: https://blogs.windows.com/windowsdeveloper/2026/05/07/publish-to-microsoft-store-as-a-company-now-with-free-registration-and-faster-onboarding/
[6]: https://developer.apple.com/programs/enroll/
[7]: https://capacitorjs.com/docs/getting-started/environment-setup

## 6. Order of work, each step against staging
1. **Android app.** Done when, on a real phone: a walker signs in, sees the day without a connection, takes a walk's photo and saves a
   pickup point; a client books; an invitation, a new password and the Didit check go all the way.
2. **Notices with the app closed.** The phone itself schedules the one of 15 minutes before: no server, no cost. Done when it sounds
   with the app closed, and does not sound for a cancelled walk once the phone has been online.
3. **Windows app.** The same portal, and Byte's island in its own window above the rest. Done when it survives a restart and closes on sign-out.
4. **Distribution**, in the channels the owner chooses.
5. **iPhone**, if the owner decides to pay for it.

Attack tests, written before each step:
- AP-1 A production app never names or calls staging, a test app never names production, and neither honours `__DD_CFG`.
- AP-2 The installed package carries no secret: only the publishable key.
- AP-3 Android does not copy the session or the data to the Google account's backup.
- AP-4 A link opened from outside cannot sign the person in with someone else's session.
- AP-5 A notice on the locked screen shows no document, address or phone number.
- AP-6 `https://localhost` in `ALLOWED_ORIGINS` gives nothing without a valid token: other apps share that address.

## 7. Waiting for the owner
- Step 1: `muten android --install` on the owner's computer. It accepts the licences of the Android SDK in the owner's name.
- Step 3: Rust and Microsoft's C++ Build Tools, also with their licences.
- An Android phone to test on.
- iPhone: pay or stay with the web.
- The US$25 of Google, only when step 4 comes.

## 8. Out of scope
The walker's live location, Dynamic Island and the companion mode are later phases of Byte's plan.
