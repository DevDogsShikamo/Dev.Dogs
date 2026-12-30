// Single Supabase module. `use` facades (.ts) can import; Custom (.js) files cannot,
// so we expose the client on globalThis for the headless Custom auth bridges to read.
// The publishable key is public by design; RLS on the DB is what protects data.
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { leida, pageAll, purgeDbs, purgeKeys, shouldPurge } from "./localData.js";
import { perrosDe } from "./relaciones.js";
import { diasTexto } from "./estados.js";
import { islaOlvida } from "./isla.js";
import { guardado, temporal } from "./sesion.js";
import "./teclado.js";

// STAGING is used by localhost / 127.0.0.1, by `npm run dev` at any address (a phone on the same network opens it by
// the computer's address), and by the test site, whose page is marked at build (`npm run build:pruebas`,
// scripts/csp-inject.mjs); anywhere else the production constants are used. Test hook: the E2E harness may still set
// window.__DD_CFG = { url, key, fotos }, honoured ONLY on localhost, whatever the page sets elsewhere.
// Publishable keys are public by design (RLS protects the data).
const g = globalThis as Record<string, unknown>; // also the bridge to the Custom (.js) files, which run inlined and cannot import
type Cfg = { url: string; key: string; fotos: string; web: string };
declare const __MUTEN_DEV__: boolean; // Muten writes it: true in `muten dev`, false in `muten bundle`
// http only: inside the Android and iPhone apps the page lives at https://localhost and capacitor://localhost.
const isLocal = typeof location !== "undefined" && location.protocol === "http:" && (location.hostname === "localhost" || location.hostname === "127.0.0.1");
const override = isLocal ? (window as unknown as { __DD_CFG?: Partial<Cfg> }).__DD_CFG : undefined;
const enDesarrollo = typeof __MUTEN_DEV__ !== "undefined" && __MUTEN_DEV__;
const pruebas = isLocal || enDesarrollo || (typeof document !== "undefined" && document.querySelector('meta[name="dd-entorno"][content="pruebas"]') !== null);
/** The catalogue of the UI (/catalogo) opens only here. */
export const esPruebas = () => pruebas;
const base: Cfg = pruebas
  ? { url: "https://ruutxrqocwphzufenzti.supabase.co", key: "sb_publishable_NRvDO2c8jegK4xAKHpA7PQ_N_pBn-5a", fotos: "https://devdogs-fotos-staging.devdogsco.workers.dev", web: "https://devdogs-pruebas.devdogsco.workers.dev" }
  : { url: "https://agutaluxzruuthbbagkh.supabase.co", key: "sb_publishable_2OTPocZUTdUcLo18VmmDWg_sksO5uqj", fotos: "https://devdogs-fotos.devdogsco.workers.dev", web: "" }; // fotos: walk-photo Worker (S5b). web: missing until there is a domain; the real phone app needs it
const cfg: Cfg = {
  url: (override && override.url) || base.url,
  key: (override && override.key) || base.key,
  fotos: (override && override.fotos) || base.fotos,
  web: base.web,
};
// Inside the phone app (Capacitor) the page lives at https://localhost, and inside the Windows one (Tauri) at
// https://tauri.localhost: whatever leaves the app (an invitation, the link of a mail) carries the public address instead.
const enTelefono = typeof window !== "undefined" && "Capacitor" in window;
const enApp = enTelefono || (typeof window !== "undefined" && "isTauri" in window);
export const web = enApp ? cfg.web : typeof location === "undefined" ? "" : location.origin;

// The session: kept on this device or only in this tab, and on the published web with the token that lasts in a cookie
// (sesion.js). The apps and the web installed as one start with the box ticked.
const enNavegador = typeof window !== "undefined";
const real = enNavegador ? (window as unknown as { __ddLocal?: Storage }).__ddLocal || localStorage : (undefined as unknown as Storage);
/** What the box "Mantener la sesión iniciada" starts with. */
export const mantenerInicial = () => enApp || (enNavegador && matchMedia("(display-mode: standalone)").matches);
const caja = guardado({ real, cookie: enNavegador && !enApp && location.protocol === "https:", porDefecto: mantenerInicial() });
/** What the person chose in it, for the next sign-in. */
export const mantenerSesion = (si: boolean): void => caja.mantener(si);
// supabase-js would tell every tab about the session of one, tokens included, and tabs may be of different people now. The
// kept ones learn of a sign-out from the "storage" event below.
g.BroadcastChannel = undefined;

// PKCE: an auth link (Google, recovery, email confirmation) returns with ?code=…, exchanged with a secret only
// this browser holds, so a link carrying someone else's session cannot sign the visitor in (ATK-13). The price:
// the link works only in the browser where it was asked for.
export const supa: SupabaseClient = createClient(cfg.url, cfg.key, { auth: { flowType: "pkce", storage: caja.almacen }, global: { fetch: caja.fetch } });

// A recovery exchange in this page load: /nueva-clave (SupaAuthForm "nueva") opens its form only after it.
g.__ddRecovery = false;
supa.auth.onAuthStateChange((event) => {
  if (event !== "PASSWORD_RECOVERY") return;
  g.__ddRecovery = true;
  const avisar = g.__ddOnRecovery as (() => void) | undefined;
  if (avisar) avisar();
});
g.__supa = supa;
g.__ddCfg = cfg; // Custom files read the effective url/key here instead of duplicating them
g.__ddWeb = web;
g.__ddFotos = cfg.fotos; // FotoUpload.js / ClienteBridge.js talk to the photo Worker at this origin

// Downloads and notices of the phone app. The web never loads that code.
export const telefono = enTelefono ? import("./telefono") : null;

// ---- Shared session resolver (single source of truth for identity) ----------
// Every data bridge (DataBootstrap, Empresa/Reportes/Salidas, Cliente, Horario)
// needs {uid, negocioId}. Custom .js files cannot import, so instead of each one
// redefining the same readLS + resolve, we resolve it ONCE here and expose it on
// globalThis.__ddSesion. Fast path: the auth store persists userId/negocioId in
// localStorage (0 network); fallback: getUser -> profiles. Memoized, and cleared
// on signOut so a re-login in the same page load never returns the previous user.
type Sesion = { uid: string | null; negocioId: string | null };
let sesionMemo: Promise<Sesion> | null = null;

function readLS(k: string): string | null {
  try {
    const v = localStorage.getItem("muten:auth:" + k);
    return v ? (JSON.parse(v) as string) : null;
  } catch {
    return null;
  }
}

export function resolveSesion(): Promise<Sesion> {
  if (sesionMemo) return sesionMemo;
  const uid = readLS("userId");
  const neg = readLS("negocioId");
  if (uid && neg) {
    sesionMemo = Promise.resolve({ uid, negocioId: neg });
    return sesionMemo;
  }
  // Read the client at call time (same convention the bridges follow), not the
  // import binding: in prod they are the same object, but this keeps the fallback
  // robust if the client is swapped after boot.
  const client = ((globalThis as Record<string, unknown>).__supa as SupabaseClient) || supa;
  sesionMemo = client.auth.getUser().then((u) => {
    const id = u.data.user && u.data.user.id;
    if (!id) {
      sesionMemo = null; // no user yet: don't cache, let the next call retry
      return { uid: null, negocioId: null };
    }
    return client
      .from("profiles")
      .select("negocio_id")
      .eq("id", id)
      .single()
      .then((pr) => {
        if (pr.error) sesionMemo = null; // a failed read is not an answer: the next call asks again
        return { uid: id, negocioId: (pr.data && pr.data.negocio_id) || null };
      });
  });
  return sesionMemo;
}
g.__ddSesion = resolveSesion;

// Fire-and-forget side effect callable from a Muten action.
// Clears the cached identity so the next login resolves a fresh session.
// Only this session, unless `todas`: signing out of a borrowed computer leaves the phone as it was.
export function signOut(todas = false): void {
  islaOlvida(); // it shows a dog's name above every program
  // Offline the revoke call fails and supabase-js then keeps the session (even scope "local" calls
  // the server), so the stored token is dropped by hand and the device purged. The server-side
  // refresh token stays valid until it expires: it cannot be revoked without a network.
  const aMano = () => { void caja.almacen.removeItem(authKey); purge(); };
  // supabase-js tries to renew an expired token for half a minute first. Nobody waits that long to leave a borrowed computer.
  if (!navigator.onLine) aMano();
  else Promise.race([supa.auth.signOut({ scope: todas ? "global" : "local" }), new Promise<{ error: unknown }>((r) => { if (!todas) setTimeout(r, 4000, { error: "tarde" }); })]).then((r) => { if (r && r.error) aMano(); });
  sesionMemo = null;
}
// The desktop program goes on when its window is closed; a session that is not kept does not (src-tauri/src/main.rs).
g.__ddCerrada = () => { if (temporal() && currentUid()) signOut(); };

// OAuth sign-in is commented out until the providers are enabled in Supabase.
// // "Continuar con Google/Apple/Microsoft": a top-level navigation to Supabase /auth/v1/authorize, then the
// // provider, then back to /login with the session in the URL. supabase-js stores it on load and
// // SupaAuthForm reports it (a first-time user has no profile yet and lands on /completar-registro).
// // Fire-and-forget: `use` is sync. Microsoft is "azure" in Supabase and needs the email scope.
// export function entrarCon(proveedor: string): void {
//   if (proveedor !== "google" && proveedor !== "apple" && proveedor !== "azure") return;
//   supa.auth.signInWithOAuth({
//     provider: proveedor,
//     options: { redirectTo: location.origin + "/login", ...(proveedor === "azure" ? { scopes: "email" } : {}) },
//   });
// }

// ---- End of session: purge what is on the device (design section 7) ----------
// The auth session key supabase-js uses; its presence tells "token gone" from "network down".
const authKey = "sb-" + new URL(cfg.url).hostname.split(".")[0] + "-auth-token";

// Id of the user whose session is stored. Synchronous and valid offline (the outbox needs it
// to tag and replay only the current user's operations).
export function currentUid(): string {
  try {
    const s = JSON.parse(localStorage.getItem(authKey) || "null");
    return (s && s.user && s.user.id) || "";
  } catch {
    return "";
  }
}
g.__ddUid = currentUid; // NetWatch.js (a Custom, cannot import) counts only this user's queue

function purge(): void {
  purgeKeys(localStorage);
  // Nothing caches photos today (the service worker never touches the photo Worker); this keeps it so
  // if a photo cache ever appears: no photo survives the end of a session.
  if (typeof caches !== "undefined") caches.keys().then((ks) => ks.filter((k) => /^fotos/i.test(k)).forEach((k) => caches.delete(k)));
  // The offline walker map (tiles of the day's pickup area) goes too.
  if (typeof indexedDB !== "undefined" && !temporal()) purgeDbs(indexedDB); // a session of one tab never made it
  supa.removeAllChannels();
  sesionMemo = null;
  // A hard reload is what clears the in-memory stores (TypeScript cannot call store actions).
  // Muten writes its in-memory state back to localStorage while the page unloads, so /boot.js
  // repeats the purge on the next load, before the app reads anything (it looks for this flag).
  sessionStorage.setItem("dd_purge", "1");
  location.replace("/login");
}

supa.auth.onAuthStateChange((event, session) => {
  const flag = localStorage.getItem("muten:auth:loggedIn");
  if (
    shouldPurge({
      event,
      session,
      online: navigator.onLine,
      hasToken: localStorage.getItem(authKey) !== null,
      loggedIn: flag === "true",
    })
  ) {
    purge();
  }
});

// Another tab of the same kept session signed out, changed the person, or renewed the token.
if (enNavegador) window.addEventListener("storage", (e) => {
  if (e.key !== authKey || !e.oldValue || temporal()) return;
  if (JSON.parse(e.oldValue).user?.id !== currentUid()) purge();
  else void supa.realtime.setAuth(); // live updates keep the token they were given
});

// ---- Shared bridge utilities (globalThis.__ddUtils) --------------------------
// Custom (.js) files cannot import, so the date/color/toast/menu helpers that
// were duplicated across 8+ bridges are consolidated here, at the same bootstrap
// insertion point as __ddSesion above — every bridge can read __ddUtils on first
// use with no race.
function pad(n: number): string {
  return String(n).padStart(2, "0");
}

function iso(d: Date): string {
  return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
}

function today(): string {
  return iso(new Date());
}

function addDays(d: Date, n: number): Date {
  const x = new Date(d.getTime());
  x.setDate(x.getDate() + n);
  return x;
}

// "2026-10" -> "Octubre 2026": the month of a monthly charge (detalle.mensualidad) and of the reports.
const MESES = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"];
export function mesLabel(ym: string): string {
  const m = /^(\d{4})-(\d{2})/.exec(ym || "");
  return m ? MESES[Number(m[2]) - 1] + " " + m[1] : "";
}

// Color por tipo de servicio (calendario/agenda).
function colorFor(tipo: string): string {
  if (tipo === "paseo") return "purple";
  if (tipo === "guarderia") return "blue";
  if (tipo === "veterinaria") return "green";
  if (tipo === "bano") return "teal";
  if (tipo === "corte") return "orange";
  if (tipo === "adiestramiento") return "pink";
  return "yellow"; // comida / accesorio / otros
}

// Aviso liviano (lo muestra el Custom Toast.js). Único export: data/export/share/
// outbox.ts lo importan; los bridges .js lo leen vía __ddUtils.toast.
export function toast(msg: string): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("toast", { detail: msg }));
  }
}

// Popover compartido "Solo hoy / Siempre / Cancelar" (drag & drop de grupos/bloques
// en CalendarioDnD.js y Organizador.js). El caller pasa el título ya localizado
// (varía por caso de uso); el modo elegido ("hoy"|"siempre") vuelve por onMode.
// "cancel" cierra el popover sin invocar onMode.
function askMode(x: number, y: number, title: string, onMode: (modo: string) => void): void {
  const STR: Record<string, { hoy: string; siempre: string; cancelar: string }> = {
    es: { hoy: "Solo hoy", siempre: "Siempre (recurrente)", cancelar: "Cancelar" },
    en: { hoy: "Only today", siempre: "Always (recurring)", cancelar: "Cancel" },
  };
  const t = STR[g.__lang === "en" ? "en" : "es"];
  const pop = document.createElement("div");
  pop.className = "dd-org-pop";
  pop.innerHTML =
    '<div class="t">' + title + "</div>" +
    '<button type="button" data-m="hoy">' + t.hoy + "</button>" +
    '<button type="button" data-m="siempre">' + t.siempre + "</button>" +
    '<button type="button" data-m="cancel" class="c">' + t.cancelar + "</button>";
  pop.style.left = Math.max(8, Math.min(x - 90, window.innerWidth - 210)) + "px";
  pop.style.top = Math.min(y + 8, window.innerHeight - 170) + "px";
  document.body.appendChild(pop);
  function close(): void {
    pop.remove();
    document.removeEventListener("pointerdown", outside, true);
  }
  function outside(ev: Event): void {
    if (!pop.contains(ev.target as Node)) close();
  }
  setTimeout(() => document.addEventListener("pointerdown", outside, true), 0);
  pop.querySelectorAll("button").forEach((b) => {
    b.addEventListener("click", () => {
      const m = (b as HTMLElement).dataset.m;
      close();
      if (m === "cancel" || !m) return;
      onMode(m);
    });
  });
}

// Active memberships of a group (grupo_membresias + perros(nombre)) → the rows of miembro.store, with the
// weekdays the recurrence covers (d1..d7 = Monday..Sunday; recurrencia_aplica in 20260101000002_grupos.sql) and
// their label. Used by DataBootstrap (independent walker) and SalidasBridge (business).
type Membresia = { perro_id: string; activo?: boolean; recurrencia?: { tipo?: string; dias?: string[] }; perros?: { nombre?: string } };
const DIAS = ["lun", "mar", "mie", "jue", "vie", "sab", "dom"];
function miembros(grupoId: string, rows: Membresia[]): Record<string, unknown>[] {
  return (rows || []).filter((m) => m.activo !== false).map((m) => {
    const rec = m.recurrencia || {};
    const t = rec.tipo || "diario";
    const on = DIAS.map((d) => (t === "diario" || t === "semanal") && (!rec.dias || rec.dias.indexOf(d) >= 0));
    const dias = t !== "diario" && t !== "semanal" ? "Personalizada" : diasTexto(...on);
    const row: Record<string, unknown> = { id: grupoId + "|" + m.perro_id, grupoId, perroId: m.perro_id, nombre: (m.perros && m.perros.nombre) || "Perro", dias };
    on.forEach((v, i) => { row["d" + (i + 1)] = v; });
    return row;
  });
}

// ---- Dog profile photos (photo Worker GET /p/{perro}) ------------------------------------------------------------
// Fetched with the user's token and shown as blob: URLs kept in memory only (never persisted), one per dog and
// perros.foto_at, so a new upload is fetched again. perroFoto reads the cache (synchronous, "" = the initial
// fallback); perroFotos fetches the missing ones and resolves true when at least one arrived, so a bridge re-emits.
// A dog the caller cannot read, or without a photo, is a 404 and simply stays on the fallback.
type FotoRow = { id?: string; foto_at?: string | null } | null | undefined;
const perroBlobs: Record<string, string> = {}; // "id|foto_at" -> blob: URL
const perroActual: Record<string, string> = {}; // id -> its current key, to revoke the replaced blob
const perroPend: Record<string, Promise<boolean>> = {};
function perroFoto(id: string, at?: string | null): string {
  return (id && at && perroBlobs[id + "|" + at]) || "";
}
function perroFotos(rows: FotoRow[]): Promise<boolean> {
  const faltan = (rows || []).filter((r): r is { id: string; foto_at: string } => !!(r && r.id && r.foto_at && !perroBlobs[r.id + "|" + r.foto_at]));
  if (!faltan.length) return Promise.resolve(false);
  return supa.auth.getSession().then((r) => {
    const tok = r.data.session?.access_token;
    if (!tok) return false;
    return Promise.all(faltan.map((f) => {
      const k = f.id + "|" + f.foto_at;
      return (perroPend[k] ??= fetch(cfg.fotos + "/p/" + f.id, { headers: { authorization: "Bearer " + tok } })
        .then((res) => (res.ok ? res.blob() : null))
        .then((b) => {
          if (!b) return false;
          if (perroActual[f.id] && perroBlobs[perroActual[f.id]]) { URL.revokeObjectURL(perroBlobs[perroActual[f.id]]); delete perroBlobs[perroActual[f.id]]; }
          perroBlobs[k] = URL.createObjectURL(b);
          perroActual[f.id] = k;
          return true;
        })
        .catch(() => false)
        .finally(() => { delete perroPend[k]; }));
    })).then((got) => got.some(Boolean));
  });
}

// "Nala, Coco y Oreo".
function lista(l: string[]): string {
  return l.length > 1 ? l.slice(0, -1).join(", ") + (g.__lang === "en" ? " and " : " y ") + l[l.length - 1] : l[0] || "";
}
// How an outing is, from its dogs: the ones that did not come do not count.
function estadoGrupo(estados: string[]): string {
  const activos = estados.filter((e) => e !== "no_asistio");
  if (activos.every((e) => e === "finalizado")) return "finalizado";
  return activos.some((e) => e === "en_curso" || e === "recibido") ? "en_curso" : "programado";
}

// pageAll (localData.js): the bridges read whole lists past the 1000-row cap with it.
g.__ddUtils = { iso, today, pad, addDays, colorFor, lista, estadoGrupo, toast, askMode, miembros, mesLabel, leida, pageAll, perroFoto, perroFotos, perrosDe: (filas: unknown[]) => perrosDe(filas, perroFoto) };
