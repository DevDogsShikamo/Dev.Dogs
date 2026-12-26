# TASK-030 — Product decisions of 2026-12-07: business closures, proposals, freelance parity, account deletion

## 1. Metadata
- Task ID: TASK-030 · Status: REVIEW (built and tested on staging; the account deletion text waits for the lawyer) · Priority: HIGH · Branch: feat/registro-legal-identidad (PR #60, merged; staging only)
- Created: 2026-12-07

## 2. Decisions (from the owner, 2026-12-07)
- D1 Payments go only through an external payment gateway (no gateway of our own in Colombia), subscription style.
  **Out of scope now.**
- D2 Vacations: an employee walker does not set his own days off. The business (owner) sets the days the whole
  business does not work (closure). If a walker misses a day, the owner reassigns another walker (exists:
  grupo_asignar / prestacion_asignar). Only the independent walker sets his own days off.
- D3 Booking: the client books by himself. The business may only schedule or change a client's walk by sending a
  proposal the client approves. (Automatic scheduling by WhatsApp keyword comes later: out of scope.)
- D4 The independent walker has everything a company has, except employees.
- D5 Account deletion: blocked while the person owes money or has walks pending; otherwise the account is
  deactivated for 30 days (logging in again reactivates it); after that it is deleted. Accounting, incident and
  review records stay, without personal data.

## 3. Phase A — Business closures (D2)
- Data: `negocios.cierres jsonb not null default '[]'` = `[{desde, hasta, nota}]` (same shape as profiles.vacaciones).
  Migration copies each independent owner's `profiles.vacaciones` into his business's `cierres` (his days off ARE
  his business's closures). `profiles.vacaciones` stays (Mis datos export) but nothing writes it any more.
- `negocio_cerrado(p_neg uuid, p_fecha date) returns boolean` (stable, definer, internal).
- RPCs (owner only: `is_owner()` and `my_negocio()`): `negocio_cierre_agregar(p_desde date, p_hasta date, p_nota text)`
  — desde ≤ hasta, desde ≥ today, at most 365 days long, nota ≤ 120 chars; walks of the business in the range that are
  `agenda_editable` become `cancelado` with `detalle.cancelado_por = 'cierre'` (history kept, the client sees it
  cancelled; no charge since cobros follow the walk state). Returns the number cancelled.
  `negocio_cierre_quitar(p_desde date)` — removes the block; re-materialises the business's active memberships
  (agenda_materializar skips dates already holding a walk, a cancelled one too, so cancelled walks are not revived
  — documented: the owner books them again).
- Enforcement: `agenda_materializar` adds `continue when public.negocio_cerrado(r.negocio_id, d)`. A BEFORE INSERT
  OR UPDATE OF fecha trigger on prestaciones raises `negocio_cerrado` (check_violation) for a closed date
  (covers reservar, reserva_reprogramar, mover_perro, proposals). Product sales (tipo comida/accesorio) are exempt.
- UI: dashboard — the "Descanso" button and sheet only for `auth.isOwner` (the independent); its writers call the
  new RPCs. Empresa — "Días sin servicio" block in Agenda (owner): add (desde, hasta, nota) and remove, with
  confirmation. AgendaCalendario reads `negocios.cierres` of the walker's business instead of profiles.vacaciones,
  so an employee sees the closures read-only. Client booking: the error `negocio_cerrado` shows
  "Ese día el negocio no presta servicio.".

## 4. Phase B — Freelance parity (D4)
Server already allows it (resena_moderar and cobros use is_owner(); ReportesBridge queries by negocio).
- Move the Reportes block (month KPIs, export CSV/Excel, pending charges with "Cobrado", charts) and the Reseñas
  moderation block of empresa.muten into parts `src/parts/reportes.muten` and `src/parts/resenasmod.muten`; their
  page-local state (meses, repMes, mesServ, rechazoId) moves to `src/reportes.store`. Both pages call the parts.
  "Por paseador (30d)" shows only in the company portal (no employees for the independent).
- dashboard mounts `ReportesBridge` and a reviews loader for `auth.isOwner` and adds sections "reportes" and
  "resenas" to the owner menu.
- Notifications: `notificacion_crear` drops `tipo = 'empresa'` so an independent receives them; the dashboard gets
  the same bell + sheet as empresa (NotificacionesBridge exists). RPCs use is_office(): check it is true for an
  independent owner.

## 5. Phase C — Proposals (D3)
- Table `propuestas(id, negocio_id, perro_id, tipo 'reserva'|'reprogramar', servicio_id, grupo_id, fecha,
  prestacion_id null, estado 'pendiente'|'aprobada'|'rechazada'|'vencida', creado_por, created_at, respondida_at,
  resultado_id)`. RLS on, no grants; read through RPCs.
- `propuesta_crear(p_perro, p_servicio, p_grupo, p_fecha, p_prestacion default null) returns uuid` — caller is office
  of the dog's business (is_office + my_negocio); fecha today..today+365, not closed; for 'reprogramar' the walk is
  of that dog and programado; one pending proposal per (perro, fecha, prestacion). Notifies nobody in the office;
  the client sees it in his portal.
- `propuesta_responder(p_id, p_aprobar boolean) returns uuid` — caller owns the dog; pending; a past date marks it
  `vencida` and raises `propuesta_vencida`. Approve = calls `reservar(...)` or `reserva_reprogramar(...)` **as the
  client** (all their checks: notice, policy, identity, capacity, closure); stores resultado_id. Office notified
  (`propuesta_aprobada` / `propuesta_rechazada`, extend the tipo check).
- `propuestas_mias()` for the client (pending, newest first); `propuestas_negocio()` for the office (last 30 days).
- UI: client home — "Tu paseador propone" card per pending proposal: dog, service, date and hour, Aprobar /
  Rechazar. Empresa Agenda and dashboard (owner) — "Programar para un cliente" sheet: dog (catalogo), service or
  outing, date → "Enviar al cliente para aprobar"; list of sent proposals with state. Empresa agenda item —
  "Proponer otra fecha" (tipo reprogramar). The business keeps no direct way to book for a client.

## 6. Phase D — Account deletion (D5)
- `profiles.eliminar_at timestamptz` (null = active).
- `cuenta_eliminar() returns timestamptz` (caller). Blocks with a reason code:
  - `deuda_pendiente`: a cobro `cobrable and not cobrado` on a finished walk of a dog the caller owns.
  - `paseos_pendientes`: a programado/recibido/en_curso walk from today of a dog the caller owns, or assigned to the
    caller as walker.
  - `negocio_activo`: the caller owns a business with any other active profile (member or client) or active dog
    of another owner → must go through support (closing a business is out of scope).
  - Otherwise sets `eliminar_at = now() + 30 days`, writes a `solicitudes_datos` row tipo 'supresion' (legal trail,
    Ley 1581) and returns the date. The client signs out.
- `cuenta_reactivar()` — clears eliminar_at; called by SupaAuthForm after a password sign-in when mi_verificacion
  reports `eliminar_at`; toast "Reactivamos tu cuenta.".
- Purge: Edge Function `cuenta-purgar` (service role, verify a shared secret header), daily pg_cron → pg_net POST.
  For each profile with eliminar_at ≤ now(): run `cuenta_anonimizar(uid)` (definer, internal: the caller's dogs go
  through perro_baja_aplicar when he is their only owner; deletes contactos/recogida/identidad rows; owned business
  with no others is deactivated) then `auth.admin.deleteUser(uid)` (documented route; profiles cascade; prestaciones,
  cobros, incidentes keep their rows with cuidador/dueno set null). Photos live in R2 (Worker), not Supabase Storage,
  so no storage owner blocks the delete.
- UI: Mis datos — "Eliminar mi cuenta" with the three blocking messages in plain words, a confirmation that names
  the date, and what is kept.
- Policy text (politicatexto) gains the deletion paragraph — **lawyer review**.

## 7. Out of scope
Payment gateway, WhatsApp scheduling, closing a business by self-service, per-walker absence tracking.

## 8. Tests (TDD: written first, must fail before the change)
- security: cierres (owner only, cancels editable walks, trigger blocks reservar/reprogramar, materializar skips);
  propuestas (office creates, a client of another business cannot see/answer, approve books through reservar,
  reject, vencida, reprogramar); cuenta_eliminar (each block, success sets date, reactivar, anonimizar keeps cobros).
- e2e: owner adds a closure and a client cannot book that day; employee walker has no descanso button; independent
  sees Reportes and Reseñas; business sends a proposal and the client approves it; Mis datos deletion blocked with
  debt and accepted without.

## 9. Order
A → B → C → D, one commit each, staging only; production untouched.

## 10. Review (subagent, 2026-12-07) and owner answers — these override sections 3–6
- Phase A (done, 20261207110001_cierres.sql): the trigger fires only for a walk becoming programado on a closed date
  (insert, or update of fecha/estado), so monthly charges and cancellations pass; mover_perro 'siempre' skips closed
  dates; only well-formed current vacaciones are copied (and their walks cancelled); overlapping closures are refused;
  removing a closure gives back the walks it cancelled, one by one.
- D3 refined by the owner: the walker decides the outing hours. Adding a dog to a fixed outing and moving a dog to
  another outing (solo hoy or siempre) go to the client as a proposal ("¿te sirve este horario?"); changing an
  outing's hour or block stays internal. A dog with no active owner is applied directly. Approval runs internal
  `_aplicar` variants of grupo_agregar_perro / mover_perro (the wrappers keep assert_gestor). The owner's direct
  INSERT on prestaciones is revoked. No new notification tipos: the existing reserva/reprogramacion ones fire.
  propuesta_crear rejects a duplicate non-cancelled walk; unknown and foreign ids give the same 42501; past
  proposals are hidden. Gate: assert_gestor (true for the independent owner), not is_office.
- Notifications for the independent: the 4 notification RPCs accept is_owner() too.
- D5: a business owner deletes only through support (owner answer). Clients and employee walkers: on request their
  editable future walks are cancelled, memberships and plans ended (employees through miembro_baja_aplicar); block only
  on unpaid debt (any dog link, active or not) and walks recibido/en_curso; the purge re-checks. `eliminar_at` lives
  in a table with no grants (not on profiles, which the user and owner can update). The session restore reactivates,
  not only the password sign-in. A co-owner is promoted to principal instead of removing the dog. resenas.autor_id
  becomes set null. Purge = pg_cron → definer SQL that anonymises and deletes from auth.users (fewer moving parts;
  undocumented-but-working path, tested on staging). The supresion row is answered on request and closed on
  reactivation. registro_legal is kept by law: the policy text says so (lawyer review).
