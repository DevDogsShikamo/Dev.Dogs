# TASK-033 — Byte's widget on the phone's home screen

## 1. Metadata
- Task ID: TASK-033 · Status: IMPLEMENTING · Priority: HIGH · Branch: feat/widget-byte
- Created: 2026-12-28 · Depends on: TASK-032 (Android app)

**Since 2026-12-29 the two buttons are gone**: the widget is a pill that unfolds, with one button that opens the app ([TASK-041](TASK-041.md)). What this page
says of "Programar", "Conectar", `IrBridge` and AW-3 is history.

## 2. Decision (from the owner, 2026-12-28)
- "Tiene que ser como un duolingo, que tenga un widget de byte, para notificar, conectar y programar."

How it was read. The words are the owner's, the readings are ours, to be confirmed on the phone:
| Word | What the widget does |
|---|---|
| Notificar | Byte says the next outing. 15 minutes before it he changes his face; at night he sleeps. The notice with the app closed (TASK-032) carries his face too |
| Programar | A button that opens the app where that role books or plans |
| Conectar | A button that opens the app where that role reaches the other people |

| Role | Programar | Conectar |
|---|---|---|
| Client | Reservar | Perfil, where the business's phone is, now with a WhatsApp button |
| Independent walker | Grupos y sus días | Invitar clientes (he has no list of phones in the app) |
| Company walker | "Agenda" instead: he does not plan | none: the app never shows him a client's phone (S4) |
| Business owner / office | Salidas | Clientes / Paseadores, with a WhatsApp button where the role sees the phone |

## 3. How it works
- The page decides everything (`src/lib/widget.js`): a list of frames, `{ desde, texto, cara }`, for the next 7 days (a business: until
  tomorrow, its rows are many), and the buttons of the role. `src/lib/telefono.ts` hands it over each time it schedules the notices.
- The native part (`nativo/android/`, copied into the generated `android/` by `scripts/android.mjs`) paints the frame of the moment and
  asks Android to wake it at the next one, without exact alarms. Android also repaints it every hour, in case the phone drops the alarm.
- A button starts the app with a section name. The portal obeys only the names it lists (`IrBridge`).
- The app opens in the portal, or in the login: it used to open in the public page.
- "Mantener a la vista", which on a computer opens the floating window, on the phone asks Android to place the widget.

Limits: with the app closed for days the widget does not know of new or cancelled outings. When it runs out of what it knows, it says to
open the app. Knowing at once needs a push service, like the notices.

## 4. Attack tests
- AW-1 Signing out leaves no name on the home screen, also without a signal.
- AW-2 The widget carries the dog's name, the service and the hour. Never a person, a phone, an address or a document.
- AW-3 Another app can start ours with any section name: an unknown one, or one of another role, does nothing.
- AW-4 A dog named with quotes, HTML or a very long text breaks neither the widget nor its data.
- AW-5 The app asks for no new permission.

Tested on 2026-12-28 with a simulated phone (`tests/client/widget.test.mjs`, `tests/e2e/app-android.test.mjs`) and with Android's own
checker (`gradlew :app:lintDebug`). The native part compiles, but nobody has seen it yet on a real home screen: that is the next step.

## 5. Out of scope
Streaks, points and the other games of Duolingo; new faces besides rest, notice and asleep; iPhone; the live walk (phase 5 of Byte's plan).
