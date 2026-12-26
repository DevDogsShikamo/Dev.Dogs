# TASK-005 — Walker portal → real data (prestaciones ledger)

## 1. Metadata
- Task ID: TASK-005
- Status: TESTING (verified on staging, except that no end-to-end test presses "No salió")
- Priority: HIGH
- Dependencies: TASK-001 (schema applied ✓)
- Created: 2026-09-05
- Updated: 2026-12-26

## 2. Objective
Wire the paseador portal ("Mi día") from mock to **real `prestaciones`** data: read today's
assigned walks, and persist each state transition back to Supabase.

## 6. Functional requirements
- On load, show today's `prestaciones` (tipo=paseo) assigned to the current paseador.
- State flow persists: Iniciar → Finalizar, which stamp the reception and drop-off times; No salió (motivo).
- Empty state when there are no walks today.

## 7/8. Technical & architecture
- **Read bridge** `src/components/DataBootstrap.js` (headless `Custom`): queries today's `prestaciones`
  (RLS restricts to `cuidador_id = auth.uid()`) and pushes them, grouped by outing, to the store.
  Re-reads on `supa:refresh`.
- **Write side** `src/lib/data.ts`: `paseoIniciar`, `paseoFinalizar` (RPC `paseo_marcar`) and
  `perroNoSalio` (RPC `paseo_no_salio`), through `rpcOrQueue`: offline they wait in a queue.
- **Store** `src/grupos.store`: transitions patch optimistically.
  v3 estados: programado→recibido→en_curso→finalizado / no_asistio.

## 10. Files
- `src/components/DataBootstrap.js`, `src/grupos.store`, `src/lib/data.ts`,
  `src/pages/dashboard/dashboard.muten`, `supabase/migrations/20261030100002_paseo_miembro.sql` (the two RPCs).

## 16. Security
Reads go through RLS: a paseador only sees prestaciones where `cuidador_id = auth.uid()`. He cannot write the
table: the two RPCs check that the walk is his.
No service key on the client (publishable key only).

## 18/19. Testing & acceptance criteria
- [PASS] `npm run lint` clean.
- [PASS] `/app` renders the empty state with no session/data, no crash.
- [PASS] With a seeded paseador and login on staging: today's walks show (`agenda.test.mjs`), Iniciar /
      Finalizar persist, also offline (`hardening.test.mjs` CC-3a), the times show (`pulido.test.mjs`).
- [ ] "No salió" pressed in the portal. Its RPC does persist the state and the reason
      (`paseo-state.test.mjs` AH-6d).
- The KPI "Entregados" was dropped by the redesign of the portal.

## 20. Verification commands
- `npm run lint`.
- `npm run test:security` and `npm run test:e2e` (against staging).

## 22. Architectural decisions
- Read via a headless `Custom` bridge (Muten `api{}` headers can't carry a dynamic JWT — engram);
  the bridge uses `supabase-js` with the live session. The RPCs write `detalle`, not the client.

## 23. Definition of Done
The open criterion verified. Then → COMPLETED.
