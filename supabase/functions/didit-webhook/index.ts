import { handle } from "./handler.js";
import { claveSecreta } from "../_shared/clave.js";

// Deployed with --no-verify-jwt: Didit calls it without a Supabase token; the Didit signature is the check.
// Secrets: DIDIT_WEBHOOK_SECRET (the destination's "Secreto de firma") and DIDIT_API_KEY (to re-read the decision).
// SUPABASE_URL and the project keys (_shared/clave.js) are provided by the platform.
const env = (k: string) => Deno.env.get(k) ?? "";

async function fetchDecision(sessionId: string) {
  const r = await fetch(`https://verification.didit.me/v3/session/${encodeURIComponent(sessionId)}/decision/`, {
    headers: { "x-api-key": env("DIDIT_API_KEY") },
  });
  return r.ok ? await r.json() : null;
}

async function saveResult(sessionId: string, status: string, docs: (string | null)[], vendor: string, tipo: string | null, facial: boolean) {
  const key = claveSecreta(env);
  const r = await fetch(`${env("SUPABASE_URL")}/rest/v1/rpc/didit_resultado`, {
    method: "POST",
    headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ p_sesion: sessionId, p_status: status, p_docs: docs, p_vendor: vendor, p_tipo: tipo, p_facial: facial }),
  });
  return r.ok ? {} : { error: await r.text() };
}

Deno.serve((req) => handle(req, { secret: env("DIDIT_WEBHOOK_SECRET"), fetchDecision, saveResult }));
