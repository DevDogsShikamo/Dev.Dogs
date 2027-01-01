# TASK-057: what the security audit of 2026-12-30 found

**Owner, 2026-12-30:** "En otro agente hazme un audit de seguridad", and of its report, "Arreglar cupo Didit (#1), Arreglos menores (#3, #6, #8)".
The audit found no way to read or change the data of another business. #5 was fixed in TASK-056 (R4).

## 1. Cases
| | Case | What happened |
|---|---|---|
| A1 | An account with any valid document number sends 70 verifications at once | didit-sesion asked first and wrote after: all saw "no attempts". The month's budget (10 USD) was spent and nobody new could enter until the 1st |
| A1b | The same account, 3 a day, for 22 days | The same, slowly |
| A3 | Somebody with only the owner's password invites themselves to the office | No code was asked, and they stay in even if the owner changes the password |
| A6 | An account files requests, dogs or a schedule of 5 MB without end | Accepted: the legal queue, which has terms of law, and the database fill up |
| A8 | The page may load pictures from any site | Nothing used it. With an injection it would be a way out for data |

## 2. Rules
- **R1** One verification at a time per person: `didit_turno_tomar` gives the turn to one request and the rest get `en_curso`; it is given back at the end, or lost after 5 minutes. The checks of always run with the turn taken.
- **R2** The budget counts the turns of others at the price of the face, so two people at once do not pass it together.
- **R3** 6 sessions in 30 days per person, selfies included (`limite_mes`). Our own number, like the 3 a day.
- **R4** Inviting a walker or somebody to the office asks for the emailed code. A client, no: it gives access to nothing of the business.
- **R5** Per person, 10 requests without an answer and 20 active dogs registered by the client (the business can add more). `horario`, `vacaciones` and `zonas`, 16 KB each. Whoever reaches a limit reads which one.
- **R6** `img-src` is the site, `data:`, `blob:` and the photo Worker.

## 3. Acceptance
`tests/security/didit.test.mjs` (R1 in the function), `didit-presupuesto.test.mjs` (R1, R2, R3 in the database), `auditoria-ataques.test.mjs` ATK-23 (R4), `topes.test.mjs` (R5), `tests/client/hardening.test.mjs` (R6), `tests/client/lecturas.test.mjs` and `tests/e2e/invitations.test.mjs` (R4 on the screen).

## 4. Left
- The data policy lists what asks for the code. The list is still true, and changing it shows a notice to everybody: "invitar a alguien a trabajar en el negocio" goes in its next version.
- This repository is public: what the audit found and is still open is told to the owner and not written here.
