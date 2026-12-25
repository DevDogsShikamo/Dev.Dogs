// WhatsApp bot (docs/sdd/TASK-031.md): the message rules and the webhook handler, no network. The database side
// (who may do what, matching names to walks, scheduling) is tested against staging in whatsapp-db.test.mjs.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'
import { esConfirmacion, norm, parseAsistencia, parseHora, parsePlan } from '../../supabase/functions/whatsapp-webhook/parser.js'
import { handle, resumen } from '../../supabase/functions/whatsapp-webhook/handler.js'

test('WA-1 the attendance message of the owner is read: groups, names, who did not go and why', () => {
  const r = parseAsistencia('Grupo 1: Nala, ruffo, konnor, alaska, pola, noha / grupo 2: Gaia, Toby / grupo 3: Trufa, Oreo, Vainilla, Rocco, Toci / No salieron: Mora (Se estaban mudando)')
  assert.deepEqual(r.grupos, [
    { grupo: '1', nombres: ['nala', 'ruffo', 'konnor', 'alaska', 'pola', 'noha'] },
    { grupo: '2', nombres: ['gaia', 'toby'] },
    { grupo: '3', nombres: ['trufa', 'oreo', 'vainilla', 'rocco', 'toci'] },
  ])
  assert.deepEqual(r.no, [{ nombre: 'mora', motivo: 'Se estaban mudando' }])
})

test('WA-2 lines, accents, "y" and a reason with commas or slashes inside parentheses', () => {
  const r = parseAsistencia('Grupo Norte: Ñaña y Lúa\nNo salió: Mora (viaje, vuelve 2/1), Toby')
  assert.deepEqual(r.grupos, [{ grupo: 'norte', nombres: ['nana', 'lua'] }])
  assert.deepEqual(r.no, [{ nombre: 'mora', motivo: 'viaje, vuelve 2/1' }, { nombre: 'toby' }])
})

test('WA-3 anything else is not an attendance list (one unknown section is enough)', () => {
  for (const t of ['Hola, ¿mañana pasan por Ruffo?', 'Grupo 1: Nala / y Toby también', '', 'Grupo 1:', 'lunes: mañana']) {
    assert.equal(parseAsistencia(t), null, t)
  }
})

test('WA-4 the plan: days, morning/afternoon per day, ranges and the hour', () => {
  assert.deepEqual(parsePlan('Listo Ana te programo a ruffo para que salga lunes: manana/tarde martes: tarde jueves: manana viernes: manana'), {
    dias: [{ dia: 1, franjas: ['m', 't'] }, { dia: 2, franjas: ['t'] }, { dia: 4, franjas: ['m'] }, { dia: 5, franjas: ['m'] }],
    hora: null,
  })
  assert.deepEqual(parsePlan('de lunes a miércoles en la mañana porfa').dias,
    [{ dia: 1, franjas: ['m'] }, { dia: 2, franjas: ['m'] }, { dia: 3, franjas: ['m'] }])
  assert.deepEqual(parsePlan('En la tarde el sábado y el domingo').dias, [{ dia: 6, franjas: ['t'] }, { dia: 7, franjas: ['t'] }])
  assert.deepEqual(parsePlan('de una, ya te programo esos días a las 8am'), { dias: [], hora: '08:00' })
})

test('WA-5 hours', () => {
  assert.equal(parseHora('a las 8am'), '08:00')
  assert.equal(parseHora('8:30 a.m.'), '08:30')
  assert.equal(parseHora('a las 3 pm'), '15:00')
  assert.equal(parseHora('a las 3'), '15:00')
  assert.equal(parseHora('12 pm'), '12:00')
  assert.equal(parseHora('12am'), '00:00')
  assert.equal(parseHora('a las 25'), null)
  assert.equal(parseHora('sin hora'), null)
})

test('WA-6 the key phrase confirms; a question or a negation does not', () => {
  for (const t of ['De una, ya te programo esos días a las 8am', 'Listo Ana te programo a Ruffo', 'Te los agendo', 'Quedan programados 👍']) {
    assert.equal(esConfirmacion(t), true, t)
  }
  for (const t of ['¿Te programo el lunes?', 'No te programo el martes, no hay cupo', 'hola', 'programa del lunes']) {
    assert.equal(esConfirmacion(t), false, t)
  }
})

test('WA-7 norm matches the SQL wa_norm rule', () => {
  assert.equal(norm('  Ñoño-Pérez  JR. '), 'nono perez jr')
})

// ---- handler -------------------------------------------------------------------------------------------------
const SECRET = 'app-secret'
const firmar = (raw, s = SECRET) => 'sha256=' + createHmac('sha256', s).update(raw).digest('hex')
const post = (obj, sig) => {
  const raw = JSON.stringify(obj)
  return new Request('https://fn/whatsapp-webhook', { method: 'POST', body: raw, headers: { 'x-hub-signature-256': sig ?? firmar(raw) } })
}
const deps = (respuestas = {}) => {
  const calls = { rpc: [], sent: [] }
  return {
    calls, secret: SECRET, verifyToken: 'tok',
    rpc: async (fn, args) => { calls.rpc.push([fn, args]); const r = respuestas[fn]; if (r instanceof Error) throw r; return r ?? { estado: 'ok' } },
    sendText: async (n, to, b) => { calls.sent.push([n, to, b]) },
  }
}
const inbound = (texto, from = '573001112233') => ({ entry: [{ changes: [{ field: 'messages', value: {
  metadata: { phone_number_id: 'PN1' }, messages: [{ from, id: 'wamid.1', timestamp: '1766400000', type: 'text', text: { body: texto } }] } }] }] })
const echo = (texto, to = '573001112233') => ({ entry: [{ changes: [{ field: 'smb_message_echoes', value: {
  metadata: { phone_number_id: 'PN1' }, message_echoes: [{ from: '5730000', to, id: 'wamid.2', timestamp: '1766400000', type: 'text', text: { body: texto } }] } }] }] })

test('WA-8 ATK: no signature, a wrong secret or a changed body is refused before any work', async () => {
  const d = deps()
  const raw = JSON.stringify(inbound('Grupo 1: Nala'))
  for (const sig of ['', 'sha256=00', firmar(raw, 'otro'), firmar(raw + ' ')]) {
    const res = await handle(new Request('https://fn/w', { method: 'POST', body: raw, headers: { 'x-hub-signature-256': sig } }), d)
    assert.equal(res.status, 401)
  }
  assert.equal(d.calls.rpc.length, 0)
  const sinSecreto = await handle(post(inbound('Grupo 1: Nala')), { ...d, secret: '' })
  assert.equal(sinSecreto.status, 401)
})

test('WA-9 ATK: the subscription check answers only with the right verify token', async () => {
  const d = deps()
  const g = (q) => handle(new Request('https://fn/w?' + q, { method: 'GET' }), d)
  const ok = await g('hub.mode=subscribe&hub.verify_token=tok&hub.challenge=123')
  assert.equal(ok.status, 200)
  assert.equal(await ok.text(), '123')
  assert.equal((await g('hub.mode=subscribe&hub.verify_token=mal&hub.challenge=123')).status, 403)
  assert.equal((await g('hub.mode=subscribe&hub.challenge=123')).status, 403)
  assert.equal((await handle(new Request('https://fn/w?hub.mode=subscribe&hub.verify_token=&hub.challenge=1'), { ...d, verifyToken: '' })).status, 403)
})

test('WA-10 an attendance list sent to the number is recorded and the sender gets the summary', async () => {
  const d = deps({ whatsapp_asistencia: { estado: 'ok', salieron: 2, no_salieron: 1, sin_reconocer: ['noha'], ambiguos: [] } })
  const res = await handle(post(inbound('Grupo 1: Nala, Noha / No salieron: Mora (mudanza)')), d)
  assert.equal(res.status, 200)
  assert.deepEqual(d.calls.rpc, [['whatsapp_asistencia', { p_numero: 'PN1', p_wamid: 'wamid.1', p_de: '573001112233', p_ts: 1766400000,
    p_grupos: [{ grupo: '1', nombres: ['nala', 'noha'] }], p_no: [{ nombre: 'mora', motivo: 'mudanza' }] }]])
  assert.equal(d.calls.sent.length, 1)
  assert.match(d.calls.sent[0][2], /Registré 2 paseos hechos y 1 que no salió\.\nNo encontré paseo de hoy para: noha\./)
})

test('WA-11 ATK: a stranger (the database answers not ok) gets no reply at all', async () => {
  const d = deps({ whatsapp_asistencia: { estado: 'remitente_desconocido' } })
  assert.equal((await handle(post(inbound('Grupo 1: Nala')), d)).status, 200)
  assert.equal(d.calls.sent.length, 0)
})

test('WA-12 a client naming weekdays is stored as a request; small talk is ignored', async () => {
  const d = deps()
  await handle(post(inbound('Hola! me sacas a Ruffo el lunes en la mañana?')), d)
  await handle(post(inbound('gracias!!')), d)
  assert.equal(d.calls.rpc.length, 1)
  const [fn, a] = d.calls.rpc[0]
  assert.equal(fn, 'whatsapp_solicitud')
  assert.equal(a.p_texto, 'hola me sacas a ruffo el lunes en la manana')
  assert.deepEqual(a.p_plan, { dias: [{ dia: 1, franjas: ['m'] }], hora: null })
  assert.equal(d.calls.sent.length, 0)
})

test('WA-13 the key phrase typed in the app to a client confirms; other echoes do nothing', async () => {
  const d = deps()
  await handle(post(echo('De una, ya te programo esos días a las 8am')), d)
  await handle(post(echo('¿Te programo el lunes?')), d)
  await handle(post(echo('Hola Ana!')), d)
  assert.deepEqual(d.calls.rpc, [['whatsapp_confirmar', { p_numero: 'PN1', p_wamid: 'wamid.2', p_ts: 1766400000, p_para: '573001112233',
    p_texto: 'de una ya te programo esos dias a las 8am', p_plan: { dias: [], hora: '08:00' } }]])
})

test('WA-14 an attendance list typed in the app is recorded as the business (no sender phone)', async () => {
  const d = deps()
  await handle(post(echo('Grupo 2: Gaia, Toby')), d)
  assert.equal(d.calls.rpc[0][0], 'whatsapp_asistencia')
  assert.equal(d.calls.rpc[0][1].p_de, null)
})

test('WA-15 a database failure answers 500 so Meta retries; non-text messages are skipped', async () => {
  const d = deps({ whatsapp_asistencia: new Error('down') })
  assert.equal((await handle(post(inbound('Grupo 1: Nala')), d)).status, 500)
  const d2 = deps()
  const img = { entry: [{ changes: [{ field: 'messages', value: { metadata: { phone_number_id: 'PN1' }, messages: [{ from: '57', id: 'w', type: 'image' }] } }] }] }
  assert.equal((await handle(post(img), d2)).status, 200)
  assert.equal(d2.calls.rpc.length, 0)
})

test('WA-16 the summary wording', () => {
  assert.equal(resumen({ salieron: 1, no_salieron: 0 }), 'Registré 1 paseo hecho y 0 que no salieron.')
  assert.match(resumen({ salieron: 0, no_salieron: 2, ambiguos: ['toby'] }), /más de un perro con ese nombre \(di el grupo\): toby/)
})

test('WA-17 a reply Meta refuses (free tier used up, token expired) keeps the record and does not ask for a retry', async () => {
  const d = deps({ whatsapp_asistencia: { estado: 'ok', salieron: 1, no_salieron: 0 } })
  const res = await handle(post(inbound('Grupo 1: Nala')), { ...d, sendText: async () => { throw new Error('refused') } })
  assert.equal(res.status, 200)
  assert.equal(d.calls.rpc.length, 1)
})
