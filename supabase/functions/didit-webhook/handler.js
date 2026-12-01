// didit-webhook: Didit reports that a session changed. Accepted only with a valid Didit signature (HMAC-SHA256 hex of
// the raw body with the destination's secret, X-Signature or X-Signature-Previous during a rotation) and X-Timestamp
// within 5 minutes (https://docs.didit.me/integration/webhooks.md). The body is only a trigger: the status, the numbers
// Didit read and vendor_data come from a fresh GET of the session decision, so retries out of order or an old body
// replayed cannot move the state. The numbers are compared in didit_resultado and never stored. Pure for node:test.

const json = (body, status) => Response.json(body, { status })
const enc = new TextEncoder()

async function hmacHex(secret, text) {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(text)))
  return [...sig].map((b) => b.toString(16).padStart(2, '0')).join('')
}

// Constant-time comparison of two hex digests.
function same(a, b) {
  if (a.length !== b.length) return false
  let d = 0
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return d === 0
}

async function signatureOk(raw, headers, secret, nowSec) {
  const ts = Number(headers.get('x-timestamp'))
  if (!secret || !Number.isFinite(ts) || Math.abs(nowSec - ts) > 300) return false
  const expected = await hmacHex(secret, raw)
  return [headers.get('x-signature'), headers.get('x-signature-previous')].some((s) => s && same(s.toLowerCase(), expected))
}

export async function handle(req, { secret, now = () => Math.floor(Date.now() / 1000), fetchDecision, saveResult }) {
  if (req.method !== 'POST') return json({ error: 'method' }, 405)
  const raw = await req.text()
  if (!(await signatureOk(raw, req.headers, secret, now()))) return json({ error: 'firma' }, 401)
  let body
  try { body = JSON.parse(raw) } catch { return json({ error: 'cuerpo' }, 400) }
  // Entity, transaction and other events are not about a verification session.
  if (!['status.updated', 'data.updated'].includes(body.webhook_type) || !body.session_id) return json({ ok: true }, 200)

  const dec = await fetchDecision(body.session_id).catch(() => null)
  // No decision: 500 so Didit retries (twice, about 1 and 4 minutes later).
  if (!dec?.status) return json({ error: 'decision' }, 500)
  const iv = dec.id_verifications?.[0] ?? {}
  const docs = [iv.document_number, iv.personal_number].filter(Boolean)
  const res = await saveResult(body.session_id, dec.status, docs, dec.vendor_data ?? '')
  return res?.error ? json({ error: 'no_guardado' }, 500) : json({ ok: true }, 200)
}
