// whatsapp-webhook (docs/sdd/TASK-031.md). Meta calls it for every message the business's number receives (field
// "messages") and, with coexistence, for every message the business types in the WhatsApp Business app (field
// "smb_message_echoes"). Accepted only with Meta's signature: X-Hub-Signature-256 = "sha256=" + HMAC-SHA256 hex of the
// raw body with the App Secret. GET answers Meta's subscription check (hub.verify_token). Pure for node:test.
//   inbound  "Grupo 1: … / No salieron: …"  from a walker or the office -> rpc.asistencia, reply with a summary
//   inbound  a message naming weekdays      from a client               -> rpc.solicitud (the client's request)
//   echo     "Grupo 1: …"                   typed by the business       -> rpc.asistencia as the owner
//   echo     the key phrase ("te programo") to a client                 -> rpc.confirmar (request + confirmation = schedule)
import { esConfirmacion, norm, parseAsistencia, parsePlan } from './parser.js'

const enc = new TextEncoder()

async function hmacHex(secret, text) {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(text)))
  return [...sig].map((b) => b.toString(16).padStart(2, '0')).join('')
}

function same(a, b) {
  if (a.length !== b.length) return false
  let d = 0
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return d === 0
}

// The reply to whoever sent the attendance list. Meta gives each number 1,000 free ones a month (docs/soporte.md).
export function resumen(r) {
  const l = [`Registré ${r.salieron} paseo${r.salieron === 1 ? '' : 's'} hecho${r.salieron === 1 ? '' : 's'} y ${r.no_salieron} que no ${r.no_salieron === 1 ? 'salió' : 'salieron'}.`]
  if (r.sin_reconocer?.length) l.push(`No encontré paseo de hoy para: ${r.sin_reconocer.join(', ')}.`)
  if (r.ambiguos?.length) l.push(`Hay más de un perro con ese nombre (di el grupo): ${r.ambiguos.join(', ')}.`)
  return l.join('\n')
}

export async function handle(req, { secret, verifyToken, rpc, sendText }) {
  const url = new URL(req.url)
  if (req.method === 'GET') {
    const ok = verifyToken && url.searchParams.get('hub.mode') === 'subscribe'
      && same(url.searchParams.get('hub.verify_token') ?? '', verifyToken)
    return ok ? new Response(url.searchParams.get('hub.challenge') ?? '', { status: 200 }) : new Response('', { status: 403 })
  }
  if (req.method !== 'POST') return new Response('', { status: 405 })
  const raw = await req.text()
  const firma = (req.headers.get('x-hub-signature-256') ?? '').toLowerCase()
  if (!secret || !firma.startsWith('sha256=') || !same(firma.slice(7), await hmacHex(secret, raw))) {
    return new Response('', { status: 401 })
  }
  let body
  try { body = JSON.parse(raw) } catch { return new Response('', { status: 400 }) }

  // A failed call answers 500 so Meta retries; every RPC ignores a message id it has already seen.
  let fallo = false
  const llamar = (fn, args) => rpc(fn, args).catch(() => { fallo = true; return null })

  for (const entry of body?.entry ?? []) {
    for (const ch of entry?.changes ?? []) {
      const v = ch?.value ?? {}
      const numero = v.metadata?.phone_number_id
      if (!numero) continue
      if (ch.field === 'messages') {
        for (const m of v.messages ?? []) {
          if (m?.type !== 'text' || !m.id || !m.from) continue
          const texto = m.text?.body ?? ''
          const base = { p_numero: numero, p_wamid: m.id, p_de: m.from, p_ts: Number(m.timestamp) || null }
          const asis = parseAsistencia(texto)
          if (asis) {
            const r = await llamar('whatsapp_asistencia', { ...base, p_grupos: asis.grupos, p_no: asis.no })
            if (r?.estado === 'ok') await sendText(numero, m.from, resumen(r)).catch(() => {})
            continue
          }
          const plan = parsePlan(texto)
          if (plan.dias.length) await llamar('whatsapp_solicitud', { ...base, p_texto: norm(texto), p_plan: plan })
        }
      } else if (ch.field === 'smb_message_echoes') {
        for (const e of v.message_echoes ?? []) {
          if (e?.type !== 'text' || !e.id) continue
          const texto = e.text?.body ?? ''
          const base = { p_numero: numero, p_wamid: e.id, p_ts: Number(e.timestamp) || null }
          const asis = parseAsistencia(texto)
          if (asis) await llamar('whatsapp_asistencia', { ...base, p_de: null, p_grupos: asis.grupos, p_no: asis.no })
          else if (e.to && esConfirmacion(texto)) {
            await llamar('whatsapp_confirmar', { ...base, p_para: e.to, p_texto: norm(texto), p_plan: parsePlan(texto) })
          }
        }
      }
    }
  }
  return new Response('', { status: fallo ? 500 : 200 })
}
