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

## 4. What broke inside an app (read in the code; B1 to B5 fixed on 2026-12-26)
| # | Where | What happens | Fix |
|---|---|---|---|
| B1 | `src/lib/authActions.ts`, `isLocal` | The Android app's page lives at `https://localhost`, which the code reads as staging: the real app would talk to the wrong database and would honour `__DD_CFG` | Only `http:` counts as local; the app's environment comes from the mark written at build |
| B2 | `src/lib/share.ts`, `location.origin` | An invitation would carry `https://localhost/unirse?…`, which opens nowhere | The public web address (`web` in `authActions.ts`). The one of production is empty until there is a domain: the real app cannot be built without it |
| B3 | `SupaAuthForm.js`, sign-up and recovery | The link opens in the phone's browser, and PKCE accepts it only where it was asked for: nobody could sign up or recover a password from the app | A code typed in the same dialog that is asked before marking a charge (`src/lib/confirmar.ts`), on the web too. The change of email keeps its link: it needs no session |
| B4 | `supabase/functions/didit-sesion/handler.js`, `callback` | Didit would send the person back to `https://localhost/…` | `devdogs://…`, which only brings the app to the front; the page reads the result again when it is seen |
| B5 | `src/lib/export.ts`, `a.download` | Inside an app a download made this way does nothing | The phone's own "share or save" (`src/lib/telefono.ts`). The copy is deleted when the app opens |

Also to check there: the CSP against the script Capacitor adds, and the space under the phone's status bar. The app does not register
the service worker (its files are on the phone). `https://localhost` is in `ALLOWED_ORIGINS` of the photo Worker and of the functions
since 2026-12-28 (staging), and so is `https://tauri.localhost`, the Windows app ([TASK-037](TASK-037.md)). `check-email` is not deployed in staging: there the app accepts any domain of an address.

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
   with the app closed, and does not sound for a cancelled walk once the phone has been online. Written and tested with a simulated
   phone (`src/lib/avisos.js`): walkers and clients, the next 7 days, read again each time the app is opened or something changes. An
   outing cancelled while the app stays closed still sounds: knowing it needs a push service, which is another step.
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
- AP-7 Whoever registers someone else's address first does not keep a password that opens the account once its owner types the code.

## 7. Waiting for the owner
- Step 1: the first test on the owner's phone, an Infinix Hot. The tools are installed (the owner accepted the licences on 2026-12-28)
  and the test app is built. Its system closes apps in the background: allow auto-start and unrestricted battery before judging notices.
- Step 1: the three mail templates with the code in staging (docs/produccion.md, parts 5 and E). Until then a sign-up or a new password
  cannot be finished in the app with a real mail.
- iPhone: pay or stay with the web.
- The US$25 of Google, only when step 4 comes.

## 8. Out of scope
The walker's live location, Dynamic Island and the companion mode are later phases of Byte's plan.
