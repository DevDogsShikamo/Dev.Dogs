# DevDogs — ROADMAP (master execution state)

> Live task state. A task is COMPLETED only when its SDD acceptance criteria are verified.
> States: PENDING · PLANNING · SDD_CREATED · SDD_REVIEW · IMPLEMENTING · TESTING · FIXING · REVIEW · BLOCKED · COMPLETED · UNDONE
> Every status is about **staging**. Nothing is in production: the steps to open it are in [produccion.md](produccion.md).

## Task table

| ID | Task | Status | Dependencies | Priority |
|----|------|--------|--------------|----------|
| TASK-001 | Database schema v3 (dog-centric, extensible) + RLS | COMPLETED | – | HIGH |
| TASK-002 | Access pivot: login-based routing (no slug) | COMPLETED | – | HIGH |
| TASK-003 | Invitation-based onboarding (redeem fn + signup + invite UI) | TESTING | TASK-001 | HIGH |
| TASK-004 | Dog + owners management (perros, N↔N perro_duenos, co-owners) | REVIEW | TASK-001 | HIGH |
| TASK-005 | Walker portal → real data (prestaciones ledger) | TESTING | TASK-001 ✓ | HIGH |
| TASK-006 | Identity verification (Didit, per role/moment) | TESTING | TASK-001 ✓, edge-fn deploy ✓ | HIGH |
| TASK-007 | Client portal (dog profile, outings visibility, co-owner) | REVIEW | TASK-004, TASK-005 | MEDIUM |
| TASK-008 | Business portal (team, agenda, clients, services, confirm, billing) | REVIEW | TASK-005 | MEDIUM |
| TASK-009 | Daycare vertical (guardería via prestaciones; P5 add-on groundwork) | REVIEW | TASK-005, TASK-008 | MEDIUM |
| TASK-010 | Testing & verification pass (RLS, flows) | TESTING | TASK-003..009 | MEDIUM |
| TASK-011 | Production hardening (bundle, env, deploy) | BLOCKED | TASK-010 | LOW |
| TASK-030 | Business closures, proposals, freelance parity, account deletion | REVIEW | – | HIGH |
| TASK-031 | WhatsApp bot: walk attendance and scheduling from the chat | TESTING | TASK-030 | HIGH |
| TASK-032 | DevDogs as an app: phone and desktop first, the web as a complement | IMPLEMENTING | – | HIGH |
| TASK-033 | Byte's widget on the phone's home screen | TESTING | TASK-032 | HIGH |
| TASK-034 | One base for every UI: tokens, catalogue and approved pictures | TESTING | – | HIGH |
| TASK-035 | Buttons and their layout, with Duolingo as the reference | TESTING | TASK-034 | HIGH |
| TASK-036 | In the app each person does everything their permission allows | TESTING | TASK-030 | HIGH |
| TASK-037 | The Windows app, built by GitHub, with Byte's window above the others | TESTING | TASK-032 | HIGH |
| TASK-038 | The whole app in Duolingo's visual language, with DevDogs' colours and Byte | UNDONE (TASK-042) | TASK-035 | HIGH |
| TASK-039 | What could not be read is said, in every list | TESTING | TASK-038 | HIGH |
| TASK-040 | The session stays only if the person says so; on the web the token that lasts is in a cookie | TESTING | TASK-032 | HIGH |
| TASK-041 | Byte outside the app: a widget on the phone, a pill that unfolds on the computer | TESTING | TASK-033, TASK-037 | HIGH |
| TASK-042 | The look goes back to the one before the redesign; the owner leads each change | TESTING | TASK-038 | HIGH |
| TASK-043 | Byte's pill in the program for Windows and Mac, which works like Troko's; the web has none | TESTING | TASK-037, TASK-041 | HIGH |
| TASK-044 | The app behaves like Discord's: icon, loading, sign-in and keyboard; the look stays | TESTING | TASK-040, TASK-042, TASK-043 | HIGH |
| TASK-045 | The bar at the top of the program, like Discord's: back, forward, notices, help and the buttons of the window | TESTING | TASK-037, TASK-042, TASK-044 | HIGH |
| TASK-046 | Byte on the computer is a choice (in view or not at all), and he looks at the mouse | TESTING | TASK-043, TASK-045 | HIGH |
| TASK-047 | The portals: list and detail, what comes next, one face for each dog | IN PROGRESS | TASK-034, TASK-035, TASK-036, TASK-042 | HIGH |
| TASK-048 | The windows that open on top: wide, in order, one clear action | IN PROGRESS | TASK-034, TASK-035, TASK-047 | HIGH |
| TASK-049 | The walker's home, exactly the published one, with line icons in the menu | TESTING | TASK-042, TASK-047 | HIGH |
| TASK-050 | The whole app in the language of the person: Spanish, English, Portuguese and French | TESTING | TASK-047, TASK-048 | HIGH |
| TASK-051 | Everything can be read by a screen reader | TESTING | TASK-050 | HIGH |
| TASK-052 | For older people: bigger letters, words with the icons, help in each section, read aloud | TESTING | TASK-050 | HIGH |
| TASK-053 | One family of icons, Material Symbols | TESTING | TASK-047, TASK-049 | MEDIUM |
| TASK-054 | The translations in the cloud and kept on the device; German, Japanese and Korean | TESTING | TASK-050 | HIGH |

## What is missing in the tasks not COMPLETED

All of them are built and merged, except the production part of TASK-011, and TASK-032 to TASK-054, in progress. Only TASK-001, 002, 005, 030, 031,
032 to 054 have an SDD (`docs/sdd/`): the rest have no written criteria to verify, so they need the owner's
acceptance to be COMPLETED.

- **TASK-003** — a sign-up with a real confirmation email: the tests type a real code but no mail goes out.
- **TASK-004, 007, 008** — tested on staging: only that acceptance.
- **TASK-005** — only that acceptance: a browser test now presses "No salió" too.
- **TASK-006** — a real cédula and a real PPT: only Didit's sandbox has been used.
- **TASK-009** — daycare is one more service of the catalogue: booked, assigned, charged and held back by
  Ley Kiara. It has no check-in / check-out or stays of several days, and no test books one. The owner
  decides if v1 needs more.
- **TASK-010** — what TASK-003 and TASK-006 lack. The photo tests ran against the staging Worker on
  2026-12-26, with the full security and browser suites and nothing skipped.
- **TASK-011** — BLOCKED by the human: company data and lawyer, domain, accounts. The production bundle and
  its CSP are tested.
- **TASK-030** — the lawyer's review of the account deletion text.
- **TASK-031** — scheduling against real Meta, which needs coexistence (`docs/soporte.md`). Attendance
  works on Meta's test number.

## Current focus

1. The apps ([TASK-032](sdd/TASK-032.md)): the owner's main focus since 2026-12-26. Android first, with Byte's widget on the home
   screen ([TASK-033](sdd/TASK-033.md)), then Windows ([TASK-037](sdd/TASK-037.md)). The session: [TASK-040](sdd/TASK-040.md);
   Byte's widget: [TASK-041](sdd/TASK-041.md), and his island on the computer: [TASK-043](sdd/TASK-043.md). Their look: the one before the redesign, and the owner leads each change
   ([TASK-042](sdd/TASK-042.md)).
2. The human's part of the opening: company data and lawyer, domain, accounts.
3. Then the opening day, in the order of [produccion.md](produccion.md).

## Discovered / open product items

- Live-walk tracking link (differentiator vs gendalink) — candidate feature, not yet scheduled.
