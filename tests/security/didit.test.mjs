// Didit identity verification (SDD "Verificación de identidad con Didit", option A). Pure handler tests, no network:
// didit-sesion (S1.x) and didit-webhook (S2.1, S2.2, S2.10–S2.13). The status mapping (S2.3–S2.8) lives in SQL and is
// tested against staging in didit-db.test.mjs.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'
import { handle as sesion } from '../../supabase/functions/didit-sesion/handler.js'
import { handle as webhook } from '../../supabase/functions/didit-webhook/handler.js'

// ---- didit-sesion ---------------------------------------------------------------------------------------------
const APP = 'https://app.devdogs.co'
const req = (headers = {}, method = 'POST', body) => new Request('https://fn/didit-sesion', { method, headers, body })
const deps = (over = {}) => {
  const calls = { created: [], saved: [] }
  return {
    calls,
    origins: [APP],
    getUser: async (t) => (t === 'ok' ? { id: 'u1' } : null),
    getEstado: async () => ({ estado: 'sin_verificar', minutos: null }),
    createSession: async (a) => { calls.created.push(a); return { session_id: 's1', url: 'https://verify.didit.me/s1' } },
    saveSession: async (u, s, f) => { calls.saved.push([u, s, f]); return {} },
    getCupo: async (f) => { (calls.cupo ??= []).push(f); return true },
    tomarTurno: async () => null,
    soltarTurno: async (u) => { (calls.soltados ??= []).push(u) },
    ...over,
  }
}

test('S1.1 a signed-in person with a document gets the Didit URL; the session is tied to the user and stored', async () => {
  const d = deps()
  const res = await sesion(req({ origin: APP, authorization: 'Bearer ok' }), d)
  assert.equal(res.status, 200)
  assert.deepEqual(await res.json(), { url: 'https://verify.didit.me/s1' })
  assert.deepEqual(d.calls.created, [{ vendorData: 'u1', callback: `${APP}/verificar-documento`, facial: false }])
  assert.deepEqual(d.calls.saved, [['u1', 's1', false]])
})

test('SDD-5: { facial: true } opens the face workflow and stores the choice; any other body means document only', async () => {
  const d = deps()
  assert.equal((await sesion(req({ origin: APP, authorization: 'Bearer ok', 'content-type': 'application/json' }, 'POST', '{"facial":true}'), d)).status, 200)
  assert.equal(d.calls.created[0].facial, true)
  assert.deepEqual(d.calls.saved, [['u1', 's1', true]])
  for (const body of ['{"facial":"yes"}', 'no es json', undefined]) {
    const e = deps()
    await sesion(req({ origin: APP, authorization: 'Bearer ok' }, 'POST', body), e)
    assert.equal(e.calls.created[0].facial, false, String(body))
  }
})

test('S1.2 without a valid session: 401 and no Didit session is created', async () => {
  for (const h of [{ origin: APP }, { origin: APP, authorization: 'Bearer malo' }]) {
    const d = deps()
    assert.equal((await sesion(req(h), d)).status, 401)
    assert.equal(d.calls.created.length, 0)
  }
})

test('S1.3 / S1.4 / S1.7 checked BEFORE Didit: no document, already verified or a session opened minutes ago → 409, no Didit session', async () => {
  for (const [estado, code] of [[null, 'sin_documento'], [{ estado: 'aprobado' }, 'ya_verificado'], [{ estado: 'en_proceso', minutos: 3 }, 'en_curso']]) {
    const d = deps({ getEstado: async () => estado })
    const res = await sesion(req({ origin: APP, authorization: 'Bearer ok' }), d)
    assert.deepEqual([res.status, await res.json()], [409, { error: code }])
    assert.equal(d.calls.created.length, 0, code)
  }
  // An en_proceso session older than 10 minutes (abandoned tab) can be replaced.
  assert.equal((await sesion(req({ origin: APP, authorization: 'Bearer ok' }), deps({ getEstado: async () => ({ estado: 'en_proceso', minutos: 11 }) }))).status, 200)
})

test('SDD-3/4: en_uso goes to support (409 soporte); a 4th paid session within 24 h is 429 limite; none reaches Didit', async () => {
  for (const [estado, status, code] of [
    [{ estado: 'en_uso' }, 409, 'soporte'],
    [{ estado: 'rechazado', intentos: 3 }, 429, 'limite'],
  ]) {
    const d = deps({ getEstado: async () => estado })
    const res = await sesion(req({ origin: APP, authorization: 'Bearer ok' }), d)
    assert.deepEqual([res.status, await res.json()], [status, { error: code }])
    assert.equal(d.calls.created.length, 0, code)
  }
  // A declined document, or one whose number Didit could not read (no_coincide), can be tried again under the cap.
  assert.equal((await sesion(req({ origin: APP, authorization: 'Bearer ok' }), deps({ getEstado: async () => ({ estado: 'rechazado', intentos: 2 }) }))).status, 200)
  assert.equal((await sesion(req({ origin: APP, authorization: 'Bearer ok' }), deps({ getEstado: async () => ({ estado: 'no_coincide', intentos: 1 }) }))).status, 200)
})

test('S1.5 a foreign origin is refused before anything else; localhost dev is allowed', async () => {
  const d = deps()
  assert.equal((await sesion(req({ origin: 'https://evil.example', authorization: 'Bearer ok' }), d)).status, 403)
  assert.equal(d.calls.created.length, 0)
  assert.equal((await sesion(req({ origin: 'http://localhost:5173', authorization: 'Bearer ok' }), deps())).status, 200)
})

test('S1.6 Didit failing: 502 and the state is not touched', async () => {
  const d = deps({ createSession: async () => { throw new Error('down') } })
  assert.equal((await sesion(req({ origin: APP, authorization: 'Bearer ok' }), d)).status, 502)
  assert.equal(d.calls.saved.length, 0)
})

// TASK-057 A1. The database as it is: one turn per person, and what a session leaves written once it is saved.
test('A1: 70 verifications of one person at once open ONE Didit session, whether the first check or the deletion selfie', async () => {
  const espera = () => new Promise((r) => setTimeout(r, 1))
  for (const [body, cuerpo] of [['{}', 'document'], ['{"reverificar":true}', 'selfie']]) {
    let turno = false, abierta = false
    const d = deps({
      tomarTurno: async () => { await espera(); if (turno) return 'en_curso'; turno = true; return null },
      soltarTurno: async () => { await espera(); turno = false },
      getEstado: async () => { await espera(); return abierta ? { estado: 'en_proceso', minutos: 0, intentos: 1 } : { estado: 'sin_verificar', minutos: null, intentos: 0 } },
      getReverificacion: async () => { await espera(); return { aprobada: true, intentos: abierta ? 1 : 0, minutos: abierta ? 0 : null } },
      saveSession: async () => { await espera(); abierta = true; return {} },
      saveReverificacion: async () => { await espera(); abierta = true; return {} },
    })
    const res = await Promise.all(Array.from({ length: 70 }, () => sesion(req({ origin: APP, authorization: 'Bearer ok' }, 'POST', body), d)))
    assert.equal(d.calls.created.length, 1, cuerpo)
    assert.deepEqual([res.filter((r) => r.status === 200).length, res.filter((r) => r.status === 409).length], [1, 69], cuerpo)
    assert.equal(turno, false, 'the turn was not given back')
  }
})

test('A1: the turn is given back when Didit or the database fails; without a turn nothing is opened', async () => {
  const h = () => req({ origin: APP, authorization: 'Bearer ok' })
  for (const [mal, status] of [[{ createSession: async () => { throw new Error('down') } }, 502], [{ saveSession: async () => ({ error: 'x' }) }, 500], [{ getEstado: async () => { throw new Error('x') } }, 500], [{ getEstado: async () => null }, 409]]) {
    const d = deps(mal)
    assert.equal((await sesion(h(), d)).status, status)
    assert.deepEqual(d.calls.soltados, ['u1'])
  }
  for (const [tomarTurno, status, error] of [[async () => 'en_curso', 409, 'en_curso'], [async () => 'limite_mes', 429, 'limite_mes'], [async () => { throw new Error('x') }, 500, 'no_guardado']]) {
    const d = deps({ tomarTurno })
    const res = await sesion(h(), d)
    assert.deepEqual([res.status, (await res.json()).error, d.calls.created.length, d.calls.soltados], [status, error, 0, undefined], 'somebody else\'s turn must not be given back')
  }
})

// ---- didit-webhook --------------------------------------------------------------------------------------------
const SECRET = 'secreto-de-prueba'
const NOW = 1_800_000_000
const hmac = (s) => createHmac('sha256', SECRET).update(s).digest('hex')
// Didit's raw form: json.dumps(sort_keys=True, separators=(",", ":")).
const sortKeys = (v) => Array.isArray(v) ? v.map(sortKeys)
  : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sortKeys(v[k])])) : v
const evento = (over = {}) => ({
  session_id: 's1', status: 'Approved', webhook_type: 'status.updated', vendor_data: 'u1', timestamp: NOW,
  decision: { id_verifications: [{ document_number: '1.012.345.678', document_type: 'Identity Card' }] }, ...over,
})
const hook = (body, { sig = 'raw', ts = NOW, raw } = {}) => {
  const text = raw ?? JSON.stringify(sortKeys(body))
  const headers = { 'x-timestamp': String(ts) }
  if (sig === 'raw') headers['x-signature'] = hmac(text)
  if (sig === 'previous') { headers['x-signature'] = 'f'.repeat(64); headers['x-signature-previous'] = hmac(text) }
  if (sig === 'bad') headers['x-signature'] = hmac(text + ' ')
  return new Request('https://fn/didit-webhook', { method: 'POST', headers, body: text })
}
// What GET /v3/session/{id}/decision/ answers: the source of truth, not the webhook body.
const decision = (over = {}) => ({ session_id: 's1', status: 'Approved', vendor_data: 'u1',
  id_verifications: [{ document_number: 'A123', personal_number: '1.012.345.678' }], ...over })
const wdeps = (over = {}) => {
  const saved = [], pedidas = []
  return { saved, pedidas, secret: SECRET, now: () => NOW,
    fetchDecision: async (id) => { pedidas.push(id); return decision() },
    saveResult: async (...a) => { saved.push(a); return {} }, ...over }
}

test('S2.3 / S2.12 a signed event triggers a fresh decision read; status, both numbers and vendor_data come from Didit', async () => {
  const d = wdeps()
  // The body says Declined, the decision says Approved: the decision wins (out-of-order retries, old bodies).
  const res = await webhook(hook(evento({ status: 'Declined', decision: undefined })), d)
  assert.equal(res.status, 200)
  assert.deepEqual(d.pedidas, ['s1'])
  assert.deepEqual(d.saved, [['s1', 'Approved', ['A123', '1.012.345.678'], 'u1', null, false]])
})

test('SDD-5: facial is true only when both the liveness check and the face match are Approved', async () => {
  const caso = async (extra) => {
    const d = wdeps({ fetchDecision: async () => decision(extra) })
    await webhook(hook(evento()), d)
    return d.saved[0][5]
  }
  assert.equal(await caso({ liveness_checks: [{ status: 'Approved' }], face_matches: [{ status: 'Approved' }] }), true)
  assert.equal(await caso({ liveness_checks: [{ status: 'Approved' }], face_matches: [{ status: 'Declined' }] }), false)
  assert.equal(await caso({ liveness_checks: [{ status: 'In Review' }], face_matches: [{ status: 'Approved' }] }), false)
  assert.equal(await caso({}), false)
})

test('SDD-4: both number positions are kept (null when missing) and the Didit document type is mapped (PAS, CC, CE or null)', async () => {
  const caso = async (iv) => {
    const d = wdeps({ fetchDecision: async () => decision({ id_verifications: [iv] }) })
    await webhook(hook(evento()), d)
    return d.saved[0].slice(2, 5).filter((_, i) => i !== 1) // [docs, tipo]
  }
  assert.deepEqual(await caso({ document_number: 'AB1', document_type: 'Passport', issuing_state: 'BRA' }), [['AB1', null], 'PAS'])
  assert.deepEqual(await caso({ personal_number: '101', document_type: 'Identity Card', issuing_state: 'COL' }), [[null, '101'], 'CC'])
  assert.deepEqual(await caso({ personal_number: '7', document_type: 'Residence Permit', issuing_state: 'COL' }), [[null, '7'], 'CE'])
  assert.deepEqual(await caso({ document_number: 'X', document_type: 'Identity Card', issuing_state: 'PER' }), [['X', null], null])
  assert.deepEqual(await caso({}), [[null, null], null])
})

test('S2.13 Didit not answering the decision is 500 (retry); a signed non-JSON body is 400', async () => {
  assert.equal((await webhook(hook(evento()), wdeps({ fetchDecision: async () => null }))).status, 500)
  assert.equal((await webhook(hook(null, { raw: 'no es json' }), wdeps())).status, 400)
})

test('S2.1 the -previous signature (secret rotation) is accepted; a wrong, missing or unconfigured signature is 401', async () => {
  assert.equal((await webhook(hook(evento(), { sig: 'previous' }), wdeps())).status, 200)
  for (const sig of ['bad', 'none']) {
    const d = wdeps()
    assert.equal((await webhook(hook(evento(), { sig }), d)).status, 401, sig)
    assert.equal(d.pedidas.length + d.saved.length, 0)
  }
  assert.equal((await webhook(hook(evento()), wdeps({ secret: '' }))).status, 401, 'an unset secret must never accept')
})

test('S2.1 the body is signed as sent: a tampered body with the original signature is 401', async () => {
  const original = JSON.stringify(sortKeys(evento({ status: 'Declined' })))
  const r = hook(null, { raw: original })
  const forged = new Request(r.url, { method: 'POST', headers: r.headers, body: original.replace('Declined', 'Approved') })
  const d = wdeps()
  assert.equal((await webhook(forged, d)).status, 401)
  assert.equal(d.saved.length, 0)
})

test('S2.2 a timestamp more than 300 s away is 401', async () => {
  for (const ts of [NOW - 301, NOW + 301]) assert.equal((await webhook(hook(evento(), { ts }), wdeps())).status, 401, String(ts))
  assert.equal((await webhook(hook(evento(), { ts: NOW - 300 }), wdeps())).status, 200)
})

test('S2.10 events that are not about a session are acknowledged and ignored', async () => {
  const d = wdeps()
  assert.equal((await webhook(hook(evento({ webhook_type: 'transaction.created' })), d)).status, 200)
  assert.equal(d.saved.length, 0)
})

test('S2.11 a storage failure answers 500 so Didit retries', async () => {
  const d = wdeps({ saveResult: async () => ({ error: 'db down' }) })
  assert.equal((await webhook(hook(evento()), d)).status, 500)
})

test('AP-4: the Android app gets the person back through its own scheme, with no origin but its own', async () => {
  const h = { origin: 'https://localhost', authorization: 'Bearer ok', 'content-type': 'application/json' }
  assert.equal((await sesion(req(h), deps())).status, 403, 'only once its address is in ALLOWED_ORIGINS')
  const d = deps({ origins: [APP, 'https://localhost'] })
  assert.equal((await sesion(req(h), d)).status, 200)
  assert.equal(d.calls.created[0].callback, 'devdogs://verificar-documento')
  const r = deps({ origins: ['https://localhost'], getReverificacion: async () => ({ aprobada: true, intentos: 0, minutos: null }), saveReverificacion: async () => ({}) })
  assert.equal((await sesion(req(h, 'POST', '{"reverificar":true}'), r)).status, 200)
  assert.equal(r.calls.created[0].callback, 'devdogs://mis-datos')
})

for (const [app, origin] of [['Windows', 'https://tauri.localhost'], ['Mac', 'tauri://localhost']]) test(`the ${app} app opens Didit in its own window, so the person comes back to its address`, async () => {
  const h = { origin, authorization: 'Bearer ok', 'content-type': 'application/json' }
  assert.equal((await sesion(req(h), deps())).status, 403, 'only once its address is in ALLOWED_ORIGINS')
  const d = deps({ origins: [APP, origin] })
  assert.equal((await sesion(req(h), d)).status, 200)
  assert.equal(d.calls.created[0].callback, `${origin}/verificar-documento`)
})

test('only POST', async () => {
  assert.equal((await webhook(new Request('https://fn/x', { method: 'GET' }), wdeps())).status, 405)
})

test('SDD-6: { reverificar: true } opens a face session back to /mis-datos only for an approved identity, once per 10 min, 3 a day', async () => {
  const body = '{"reverificar":true}'
  const h = { origin: APP, authorization: 'Bearer ok', 'content-type': 'application/json' }
  const run = async (r) => {
    const saved = []
    const d = deps({ getReverificacion: async () => r, saveReverificacion: async (u, s) => { saved.push([u, s]); return {} } })
    const res = await sesion(req(h, 'POST', body), d)
    return { status: res.status, body: await res.json(), d, saved }
  }
  const okRun = await run({ aprobada: true, intentos: 0, minutos: null })
  assert.equal(okRun.status, 200)
  assert.deepEqual(okRun.d.calls.created, [{ vendorData: 'u1', callback: `${APP}/mis-datos`, facial: true }])
  assert.deepEqual(okRun.saved, [['u1', 's1']])
  assert.deepEqual(okRun.d.calls.saved, [], 'the first-verification table is not touched')
  for (const [r, status, error] of [[{ aprobada: false, intentos: 0 }, 409, 'sin_verificar'], [{ aprobada: true, intentos: 1, minutos: 3 }, 409, 'en_curso'],
    [{ aprobada: true, intentos: 3, minutos: 60 }, 429, 'limite']]) {
    const x = await run(r)
    assert.deepEqual([x.status, x.body.error], [status, error], JSON.stringify(r))
    assert.equal(x.d.calls.created.length, 0, 'reached Didit')
  }
})

test('SDD-7: with this month\'s Didit budget spent, or no answer from the check, no paid session is opened', async () => {
  const h = { origin: APP, authorization: 'Bearer ok', 'content-type': 'application/json' }
  const reverificacion = { getReverificacion: async () => ({ aprobada: true, intentos: 0, minutos: null }), saveReverificacion: async () => ({}) }
  for (const [body, extra, facial] of [[undefined, {}, false], ['{"facial":true}', {}, true], ['{"reverificar":true}', reverificacion, true]]) {
    for (const getCupo of [async () => false, async () => { throw new Error('rpc caida') }]) {
      const d = deps({ ...extra, getCupo })
      const res = await sesion(req(h, 'POST', body), d)
      assert.deepEqual([res.status, (await res.json()).error], [503, 'cupo_agotado'], body ?? 'document')
      assert.equal(d.calls.created.length, 0, 'reached Didit without budget')
    }
    // The check is asked for the kind of session about to open (the face costs more).
    const d = deps(extra)
    await sesion(req(h, 'POST', body), d)
    assert.deepEqual(d.calls.cupo, [facial], body ?? 'document')
  }
})
