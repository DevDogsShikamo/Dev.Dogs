import { handle } from "./handler.js";
import { claveSecreta } from "../_shared/clave.js";

// Deployed with --no-verify-jwt: Meta calls it without a Supabase token; Meta's signature is the check.
// Secrets: WHATSAPP_APP_SECRET (Meta app > App settings > Basic > App secret), WHATSAPP_VERIFY_TOKEN (any long random text,
// also typed in the app's Webhooks settings), WHATSAPP_TOKEN (system user token with whatsapp_business_messaging).
// SUPABASE_URL and the project keys (_shared/clave.js) are provided by the platform.
const env = (k: string) => Deno.env.get(k) ?? "";

async function rpc(fn: string, args: Record<string, unknown>) {
  const key = claveSecreta(env);
  const r = await fetch(`${env("SUPABASE_URL")}/rest/v1/rpc/${fn}`, {
    method: "POST",
    headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify(args),
  });
  if (!r.ok) throw new Error(await r.text());
  return await r.json();
}

// A free-form reply, with up to three buttons ([title, id]); Meta accepts it only inside the 24-hour window the recipient opened by
// writing. https://developers.facebook.com/documentation/business-messaging/whatsapp/messages/interactive-reply-buttons-messages
async function sendText(numero: string, to: string, body: string, botones: [string, string][] = []) {
  const mensaje = botones.length
    ? { type: "interactive", interactive: { type: "button", body: { text: body }, action: { buttons: botones.map(([title, id]) => ({ type: "reply", reply: { id, title } })) } } }
    : { type: "text", text: { body } };
  const r = await fetch(`https://graph.facebook.com/v23.0/${encodeURIComponent(numero)}/messages`, {
    method: "POST",
    headers: { Authorization: `Bearer ${env("WHATSAPP_TOKEN")}`, "Content-Type": "application/json" },
    body: JSON.stringify({ messaging_product: "whatsapp", to, ...mensaje }),
  });
  if (!r.ok) throw new Error(await r.text());
}

Deno.serve((req) =>
  handle(req, { secret: env("WHATSAPP_APP_SECRET"), verifyToken: env("WHATSAPP_VERIFY_TOKEN"), rpc, sendText })
);
