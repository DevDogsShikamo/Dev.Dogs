import { handle } from "./handler.js";
import { clavePublica, claveSecreta } from "../_shared/clave.js";

// Secrets (supabase secrets set ... --project-ref <ref>): DIDIT_API_KEY, DIDIT_WORKFLOW_ID (document only),
// DIDIT_WORKFLOW_FACIAL_ID (document + liveness + face match), ALLOWED_ORIGINS.
// SUPABASE_URL and the project keys (_shared/clave.js) are provided by the platform.
const env = (k: string) => Deno.env.get(k) ?? "";
const origins = env("ALLOWED_ORIGINS").split(",").map((o) => o.trim()).filter(Boolean);
const url = env("SUPABASE_URL");

async function getUser(token: string) {
  const r = await fetch(`${url}/auth/v1/user`, { headers: { apikey: clavePublica(env), Authorization: `Bearer ${token}` } });
  return r.ok ? await r.json() : null;
}

async function createSession({ vendorData, callback, facial }: { vendorData: string; callback: string; facial: boolean }) {
  const r = await fetch("https://verification.didit.me/v3/session/", {
    method: "POST",
    headers: { "x-api-key": env("DIDIT_API_KEY"), "Content-Type": "application/json" },
    body: JSON.stringify({ workflow_id: env(facial ? "DIDIT_WORKFLOW_FACIAL_ID" : "DIDIT_WORKFLOW_ID"), vendor_data: vendorData, callback, language: "es" }),
  });
  return r.ok ? await r.json() : null;
}

// Service-role RPC call (the didit_* functions are granted to service_role only).
function rpc(name: string, args: Record<string, unknown>) {
  const key = claveSecreta(env);
  return fetch(`${url}/rest/v1/rpc/${name}`, {
    method: "POST",
    headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify(args),
  });
}

// null: go ahead. Otherwise the reason (en_curso, limite_mes).
async function tomarTurno(userId: string) {
  const r = await rpc("didit_turno_tomar", { p_user: userId });
  if (!r.ok) throw new Error(await r.text());
  return await r.json();
}
const soltarTurno = (userId: string) => rpc("didit_turno_soltar", { p_user: userId });

async function getEstado(userId: string) {
  const r = await rpc("didit_estado_de", { p_user: userId });
  if (!r.ok) throw new Error(await r.text());
  return await r.json(); // null for an account without document
}

async function saveSession(userId: string, sessionId: string, facial: boolean) {
  const r = await rpc("didit_sesion_guardar", { p_user: userId, p_sesion: sessionId, p_facial: facial });
  return r.ok ? {} : { error: await r.text() };
}

async function getReverificacion(userId: string) {
  const r = await rpc("didit_reverificacion_estado", { p_user: userId });
  if (!r.ok) throw new Error(await r.text());
  return await r.json();
}

async function saveReverificacion(userId: string, sessionId: string) {
  const r = await rpc("didit_reverificacion_guardar", { p_user: userId, p_sesion: sessionId });
  return r.ok ? {} : { error: await r.text() };
}

async function getCupo(facial: boolean) {
  const r = await rpc("didit_cupo", { p_facial: facial });
  if (!r.ok) throw new Error(await r.text());
  return (await r.json()) === true;
}

Deno.serve((req) => handle(req, { origins, getUser, tomarTurno, soltarTurno, getEstado, createSession, saveSession, getReverificacion, saveReverificacion, getCupo }));
