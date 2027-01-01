// Cola de escrituras OFFLINE (outbox). El paseador suele reportar en la calle con
// señal intermitente: si estás offline, la escritura se guarda en localStorage y se
// reproduce sola al volver la conexión (evento "online" + al cargar). El store ya
// mostró el cambio optimista (y persiste), así que la UI no espera a la red.
//
// Hoy encola RPCs (modo paseo: paseo_marcar / paseo_no_salio, incidente_reportar). Extender a inserts/
// updates es sumar tipos de op acá. A replayed op must be idempotent on the server (incidente_reportar carries a
// client-generated p_id), because a reply lost to the network leaves the op queued after it was applied.
import { currentUid, supa, toast } from "./authActions";
import { classify, incidenteFallido, opsFor } from "./localData.js";
import { tx } from "./t.js";

// Every op is tagged with the user who queued it and only that user replays it. Ops of another
// user stay parked (never replayed, never counted) until a sign-out/expiry purge removes them.
type Op = { kind: "rpc"; name: string; params: Record<string, unknown>; uid: string; at: number };
const KEY = "dd:outbox";

function read(): Op[] {
  try {
    return JSON.parse(localStorage.getItem(KEY) || "[]") as Op[];
  } catch {
    return [];
  }
}
// false: the device did not keep it (no room left, or storage closed to the page).
function write(ops: Op[]): boolean {
  try {
    localStorage.setItem(KEY, JSON.stringify(ops));
  } catch {
    return false;
  }
  // Punto ÚNICO de cambio de la cola → avisá a la UI (NetWatch pinta el conteo)
  // sin sondeo. El evento "storage" no dispara en la misma pestaña, este sí.
  try {
    window.dispatchEvent(new CustomEvent("dd:outbox", { detail: opsFor(ops, currentUid()).mine.length }));
  } catch {
    /* noop */
  }
  return true;
}
function refresh(): void {
  try {
    window.dispatchEvent(new CustomEvent("supa:refresh"));
  } catch {
    /* noop */
  }
}

// What to do once an RPC was applied, online at once or replayed from the queue (e.g. copy an incident's photos).
type Synced = (params: Record<string, unknown>, data: unknown) => void;
const synced: Record<string, Synced> = {};
export function onSynced(name: string, fn: Synced): void {
  synced[name] = fn;
}
function applied(name: string, params: Record<string, unknown>, data: unknown): void {
  try {
    if (synced[name]) synced[name](params, data);
  } catch {
    /* a follow-up never blocks the queue */
  }
}

// A refused incident can be the notice of a lost dog: its text stays on the device (dd:*, purged on sign-out) and the
// shell shows it with what failed until it is discarded. NetWatch reads this key into net.store.
const FALLIDOS = "dd:incidentes-fallidos";
type Fallido = { id: string };
function fallidos(): Fallido[] {
  try {
    return JSON.parse(localStorage.getItem(FALLIDOS) || "[]") as Fallido[];
  } catch {
    return [];
  }
}
function keepRejected(name: string, params: Record<string, unknown>, error: unknown): void {
  if (name !== "incidente_reportar") return;
  try {
    localStorage.setItem(FALLIDOS, JSON.stringify([...fallidos(), incidenteFallido(params, error, currentUid(), new Date().toISOString())]));
    window.dispatchEvent(new CustomEvent("dd:outbox"));
  } catch {
    /* noop */
  }
}
export function falloDescartar(id: string): void {
  try {
    localStorage.setItem(FALLIDOS, JSON.stringify(fallidos().filter((f) => f.id !== id)));
  } catch {
    /* noop */
  }
}

function offline(): boolean {
  return typeof navigator !== "undefined" && navigator.onLine === false;
}

// Cuántas escrituras del usuario actual hay esperando sincronizar.
export function pending(): number {
  return opsFor(read(), currentUid()).mine.length;
}

// The server stamps the hour of a mark: one that waits says when it was made.
function enqueue(name: string, params: Record<string, unknown>): boolean {
  const at = Date.now();
  const op: Op = { kind: "rpc", name, params: name === "paseo_marcar" ? { ...params, p_hecho: new Date(at).toISOString() } : params, uid: currentUid(), at };
  if (write([...read(), op])) return true;
  toast(tx("Tu dispositivo no tiene espacio: el cambio no se guardó. Repítelo cuando tengas señal."));
  return false;
}
function sinSenal(name: string, params: Record<string, unknown>): void {
  if (!enqueue(name, params)) return;
  toast(tx("Sin conexión — guardado, se sincroniza al volver"));
  luego();
}

// A device can say it has signal while nothing gets through: no "online" event follows, so what waits tries again by itself.
let reintento: ReturnType<typeof setTimeout> | undefined;
function luego(): void {
  clearTimeout(reintento);
  reintento = setTimeout(flush, 30000);
}

let flushing = false;
// Reproduce la cola del usuario actual en orden contra Supabase.
//  - sin red o sesión vencida: corta y conserva el resto (y esa op);
//  - rechazo del servidor: descarta SOLO esa op, la cuenta y avisa; nunca dice "Sincronizado".
export function flush(): void {
  if (flushing || offline()) return;
  const { mine } = opsFor(read(), currentUid());
  if (!mine.length) return;
  flushing = true;
  let rejected = 0;
  const finish = (hechas: number, reason: string): void => {
    // What the queue is now, without what went out: meanwhile the person may have added a change, or signed out.
    const fuera = new Set(mine.slice(0, hechas).map((op) => JSON.stringify(op)));
    const sigue = write(read().filter((op) => !fuera.has(JSON.stringify(op)))) && reason === "done" && pending() > 0;
    flushing = false;
    if (!sigue) refresh();
    if (rejected) toast(rejected === 1 ? tx("1 cambio no se pudo aplicar") : tx("%1 cambios no se pudieron aplicar", rejected));
    else if (reason === "auth") toast(tx("Sesión vencida — inicia sesión para sincronizar"));
    else if (!pending()) toast(tx("Sincronizado ✓"));
    if (sigue) flush();
    else if (reason === "network") luego();
  };
  const step = (i: number): void => {
    if (i >= mine.length) return finish(i, "done");
    const op = mine[i];
    supa
      .rpc(op.name, op.params)
      .then((r: { error?: unknown; status?: number; data?: unknown }) => {
        const c = classify(r as never);
        if (c === "ok") {
          applied(op.name, op.params, r.data);
          return step(i + 1);
        }
        if (c === "rejected") {
          rejected++;
          keepRejected(op.name, op.params, r.error);
          return step(i + 1);
        }
        finish(i, c); // network | auth: keep this op and the rest
      })
      .catch(() => finish(i, "network"));
  };
  step(0);
}

// Ejecuta un RPC; offline lo encola. Online, si el servidor lo rechaza revierte (refresh);
// si la red se cae en el intento, lo encola para reintentar.
export function rpcOrQueue(name: string, params: Record<string, unknown>): void {
  if (offline()) return sinSenal(name, params);
  // What waits goes first: the server refuses to finish a walk it has not seen start.
  if (pending()) {
    if (enqueue(name, params)) flush();
    return;
  }
  supa
    .rpc(name, params)
    .then((r: { error?: unknown; status?: number; data?: unknown }) => {
      const c = classify(r as never);
      if (c === "ok") applied(name, params, r.data);
      // postgrest-js reports a dead network as an error, not a throw. auth: the session could not be renewed yet; if it
      // really ended, the purge takes the queue.
      else if (c === "network" || c === "auth") sinSenal(name, params);
      else if (c === "rejected") {
        keepRejected(name, params, r.error);
        toast(tx("No se pudo guardar"));
        refresh();
      }
    })
    .catch(() => sinSenal(name, params));
}

// Sincroniza al volver la conexión y al cargar (por si quedó algo de una sesión offline).
if (typeof window !== "undefined") {
  window.addEventListener("online", flush);
  supa.auth.onAuthStateChange((e) => { if (e === "TOKEN_REFRESHED") setTimeout(flush); });
  setTimeout(flush, 1500);
}
