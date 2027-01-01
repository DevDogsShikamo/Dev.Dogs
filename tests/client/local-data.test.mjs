// S6: pure rules behind the end-of-session purge and the offline outbox (design section 7).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { transformSync } from 'esbuild'
import * as local from '../../src/lib/localData.js'
import * as UTILES from '../../src/lib/t.js'
const { classify, incidenteFallido, opsFor, pageAll, purgeKeys, shouldPurge } = local

const base = { event: 'INITIAL_SESSION', session: null, online: true, hasToken: false, loggedIn: true }

test('incidenteFallido keeps the text of a refused report and says in plain words what failed', () => {
  const params = { p_id: 'i-1', p_descripcion: 'Se perdió en el parque.' }
  const row = (error) => incidenteFallido(params, error, 'u-1', '2026-10-30T10:00:00Z')
  assert.deepEqual(row({ code: '42501', message: 'no_autorizado' }), {
    id: 'i-1', uid: 'u-1', texto: 'Se perdió en el parque.', motivo: 'El paseo ya no está asignado a ti o pasaron más de 7 días.', at: '2026-10-30T10:00:00Z',
  })
  assert.match(row({ code: 'P0001', message: 'incidente_invalido' }).motivo, /no son válidos/)
  assert.match(row({ code: 'XX000', message: 'boom' }).motivo, /rechazó/)
  assert.doesNotMatch(row({ code: 'XX000', message: 'boom' }).motivo, /boom/, 'no raw server text')
})

test('shouldPurge: SIGNED_OUT always purges, INITIAL_SESSION only when it is a definitive logout', () => {
  const table = [
    ['SIGNED_OUT online', { event: 'SIGNED_OUT' }, true],
    ['SIGNED_OUT offline', { event: 'SIGNED_OUT', online: false }, true],
    ['SIGNED_OUT with a stale session object', { event: 'SIGNED_OUT', session: { access_token: 'x' } }, true],
    ['start online, no session, token gone, was logged in', {}, true],
    ['offline start with the token gone (never purge)', { online: false }, false],
    ['offline start with an expired token kept in storage', { online: false, hasToken: true }, false],
    ['online start, no session but the token is still stored (network blip)', { hasToken: true }, false],
    ['online start, nobody was logged in (fresh visitor, avoids a reload loop)', { loggedIn: false }, false],
    ['start with a live session', { session: { access_token: 'x' } }, false],
    ['SIGNED_IN', { event: 'SIGNED_IN', session: { access_token: 'x' } }, false],
    ['TOKEN_REFRESHED', { event: 'TOKEN_REFRESHED', session: { access_token: 'x' } }, false],
    ['unknown event without a session', { event: 'USER_UPDATED' }, false],
  ]
  for (const [name, patch, want] of table) assert.equal(shouldPurge({ ...base, ...patch }), want, name)
})

function fakeStorage(entries) {
  const m = new Map(Object.entries(entries))
  return {
    get length() { return m.size },
    key: (i) => [...m.keys()][i] ?? null,
    getItem: (k) => m.get(k) ?? null,
    removeItem: (k) => m.delete(k),
    keys: () => [...m.keys()].sort(),
  }
}

test('purgeKeys removes every muten:* and dd:* key and nothing else', () => {
  const s = fakeStorage({
    'muten:auth:userId': '"u"', 'muten:grupos:grupos': '[]', 'dd:outbox': '[]', 'dd:other': '1',
    'sb-ref-auth-token': '{}', 'theme': 'dark', 'mutenx:no': '1', 'xdd:no': '1',
  })
  const removed = purgeKeys(s)
  assert.deepEqual(removed.sort(), ['dd:other', 'dd:outbox', 'muten:auth:userId', 'muten:grupos:grupos'])
  assert.deepEqual(s.keys(), ['mutenx:no', 'sb-ref-auth-token', 'theme', 'xdd:no'])
  assert.deepEqual(purgeKeys(s), [], 'idempotent')
})

test('opsFor splits the queue into the current user ops and the parked ones, keeping order', () => {
  const op = (uid, n) => ({ kind: 'rpc', name: 'paseo_marcar', params: { n }, uid })
  const q = [op('a', 1), op('b', 2), op('a', 3), { kind: 'rpc', name: 'x', params: {} }]
  const r = opsFor(q, 'a')
  assert.deepEqual(r.mine.map((o) => o.params.n), [1, 3])
  assert.deepEqual(r.parked.length, 2)
  assert.deepEqual(opsFor(q, '').mine, [], 'no user id replays nothing')
  assert.deepEqual(opsFor(q, null).mine, [])
  assert.deepEqual(opsFor('not a list', 'a'), { mine: [], parked: [] })
})

// outbox.ts in front of a server that answers when the test says so. relojes = what it left for later; red.lleno = no room left.
function cola(inicial = []) {
  const m = new Map([['dd:outbox', JSON.stringify(inicial)]]), avisos = [], llamadas = [], relojes = [], red = { onLine: true, lleno: false }
  const js = transformSync(readFileSync(new URL('../../src/lib/outbox.ts', import.meta.url), 'utf8'), { loader: 'ts', format: 'cjs' }).code
  const supa = { rpc: (name, params) => new Promise((contesta) => llamadas.push({ name, params, contesta })), auth: { onAuthStateChange() {} } }
  const module = { exports: {} }
  new Function('module', 'exports', 'require', 'window', 'navigator', 'localStorage', 'CustomEvent', 'setTimeout', js)(module, module.exports,
    (n) => (n === './authActions' ? { supa, currentUid: () => 'a', toast: (t) => avisos.push(t) } : n === './t.js' ? UTILES : local),
    { dispatchEvent() {}, addEventListener() {} }, red, { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => { if (red.lleno) throw new Error('QuotaExceededError'); m.set(k, v) } }, class {}, (f, ms) => relojes.push({ f, ms }))
  relojes.length = 0 // the one of the start
  return { ...module.exports, avisos, llamadas, relojes, red, m, guardadas: () => JSON.parse(m.get('dd:outbox') || '[]').map((o) => o.params.n) }
}
const paso = () => new Promise((r) => setImmediate(r))
const cambio = (n, uid = 'a') => ({ kind: 'rpc', name: 'paseo_marcar', params: { n }, uid, at: n })

test('S6: a change saved while the queue is going out is not lost, whatever the server answers to the others', async () => {
  for (const [respuesta, quedan] of [[{ data: null, error: null, status: 200 }, [9, 3]], [{ error: { message: 'fetch failed' }, status: 0 }, [1, 9, 3]], [{ error: { code: 'P0001' }, status: 400 }, [9, 3]]]) {
    const q = cola([cambio(1), cambio(9, 'b')])
    q.flush()
    q.rpcOrQueue('paseo_no_salio', { n: 3 }) // the walker goes on working
    assert.deepEqual(q.guardadas(), [1, 9, 3])
    q.llamadas[0].contesta(respuesta); await paso()
    assert.deepEqual(q.guardadas(), quedan)
  }
})

test('a queue cleared by a sign-out while it was going out does not come back', async () => {
  const q = cola([cambio(1), cambio(2)])
  q.flush()
  q.m.delete('dd:outbox') // purgeKeys
  q.llamadas[0].contesta({ error: { message: 'fetch failed' }, status: 0 }); await paso()
  assert.deepEqual(q.guardadas(), [])
})

const CAIDA = { error: { message: 'fetch failed', code: '' }, status: 0 }, BIEN = { data: null, error: null, status: 200 }

test('F1: what waits is tried again by itself while the device says it has signal', async () => {
  const q = cola()
  q.rpcOrQueue('paseo_marcar', { n: 1 })
  q.llamadas[0].contesta(CAIDA); await paso()
  assert.deepEqual([q.guardadas(), q.relojes.map((r) => r.ms)], [[1], [30000]])
  q.relojes[0].f() // half a minute later it still does not go through
  q.llamadas[1].contesta(CAIDA); await paso()
  assert.equal(q.relojes.length, 2)
  q.relojes[1].f()
  q.llamadas[2].contesta(BIEN); await paso()
  assert.deepEqual([q.guardadas(), q.relojes.length, q.avisos.at(-1)], [[], 2, 'Sincronizado ✓'])
})

test('F2: a new change goes behind the ones that wait, and out with them', async () => {
  const q = cola([cambio(1)])
  q.rpcOrQueue('paseo_marcar', { n: 2 })
  assert.deepEqual(q.llamadas.map((l) => l.params.n), [1], 'the first one goes alone')
  q.llamadas[0].contesta(BIEN); await paso()
  assert.deepEqual(q.llamadas.map((l) => l.params.n), [1, 2], 'then the second goes out')
  q.llamadas[1].contesta(BIEN); await paso()
  assert.deepEqual([q.guardadas(), q.avisos], [[], ['Sincronizado ✓']])
})

test('F3: a server that is busy or down for a moment does not lose what waits', async () => {
  for (const status of [408, 429, 502, 503, 504, 522]) {
    const q = cola([cambio(1)])
    q.flush()
    q.llamadas[0].contesta({ error: { message: '<html>', code: status === 503 ? 'PGRST002' : undefined }, status }); await paso()
    assert.deepEqual([q.guardadas(), q.avisos], [[1], []], String(status))
  }
})

test('F4: without room on the device, "guardado" is not said', () => {
  const q = cola()
  Object.assign(q.red, { onLine: false, lleno: true })
  q.rpcOrQueue('incidente_reportar', { n: 1 })
  assert.deepEqual([q.avisos.length, q.guardadas()], [1, []])
  assert.match(q.avisos[0], /no se guardó/)
  // A queue that cannot be written is not sent over and over.
  const otra = cola([cambio(1)])
  otra.red.lleno = true
  otra.flush(); otra.llamadas[0].contesta(BIEN)
  return paso().then(() => assert.equal(otra.llamadas.length, 1))
})

test('F5: a mark that waits carries the hour it was made; one that goes at once does not', async () => {
  const q = cola()
  q.rpcOrQueue('paseo_marcar', { n: 1 })
  assert.deepEqual(q.llamadas[0].params, { n: 1 })
  q.red.onLine = false
  const antes = Date.now()
  q.rpcOrQueue('paseo_marcar', { n: 2 })
  q.rpcOrQueue('paseo_no_salio', { n: 3 })
  const [marca, otra] = JSON.parse(q.m.get('dd:outbox')).map((o) => o.params)
  assert.ok(Date.parse(marca.p_hecho) >= antes && Date.parse(marca.p_hecho) <= Date.now())
  assert.deepEqual(otra, { n: 3 })
})

test('no notice goes out without its translation', () => {
  const carpeta = new URL('../../src/lib/', import.meta.url)
  for (const f of readdirSync(carpeta)) assert.doesNotMatch(readFileSync(new URL(f, carpeta), 'utf8'), /toast\((["'`])/, f)
})

test('classify tells a network failure from an auth failure and a server rejection', () => {
  const table = [
    ['no error', { error: null, status: 204 }, 'ok'],
    ['undefined response', undefined, 'ok'],
    ['fetch failed (postgrest-js: empty code)', { error: { message: 'TypeError: Failed to fetch', code: '' }, status: 0 }, 'network'],
    ['no code, no status', { error: { message: 'x' } }, 'network'],
    ['expired JWT', { error: { code: 'PGRST301', message: 'JWT expired' }, status: 401 }, 'auth'],
    ['401 without code', { error: { code: 'PGRST303', message: 'nope' }, status: 401 }, 'auth'],
    ['JWT message', { error: { code: 'XX', message: 'invalid JWT' }, status: 400 }, 'auth'],
    ['permission denied (replay by another user)', { error: { code: '42501', message: 'permission denied' }, status: 403 }, 'rejected'],
    ['business rule (outside the window)', { error: { code: 'P0001', message: 'fuera_de_ventana' }, status: 400 }, 'rejected'],
    ['server error', { error: { code: '57014', message: 'timeout' }, status: 500 }, 'rejected'],
  ]
  for (const [name, input, want] of table) assert.equal(classify(input), want, name)
})

test('boot.js finishes a pending purge before the app boots, and does nothing otherwise', async () => {
  const { readFileSync } = await import('node:fs'), { PAGINA } = await import('./_idioma.mjs')
  const src = readFileSync(new URL('../../public/boot.js', import.meta.url), 'utf8')
  const run = (flag) => {
    const data = new Map(Object.entries({ 'muten:auth:userId': '"u"', 'dd:outbox': '[]', 'sb-x-auth-token': '{}' }))
    const local = { getItem: (k) => data.get(k) ?? null, removeItem: (k) => data.delete(k), setItem: (k, v) => data.set(k, v) }
    Object.defineProperty(local, 'keys', { value: () => [...data.keys()] })
    const session = new Map(flag ? [['dd_purge', '1']] : [])
    const store = { getItem: (k) => session.get(k) ?? null, removeItem: (k) => session.delete(k) }
    const win = { addEventListener() {} }
    new Function('window', 'navigator', 'localStorage', 'sessionStorage', 'Object', 'document', `${src.replace(/Object\.keys\(localStorage\)/, 'localStorage.keys()')}`)(win, {}, local, store, Object, PAGINA)
    return { left: [...data.keys()], flag: session.has('dd_purge') }
  }
  assert.deepEqual(run(true), { left: ['sb-x-auth-token'], flag: false })
  assert.deepEqual(run(false), { left: ['muten:auth:userId', 'dd:outbox', 'sb-x-auth-token'], flag: false })
})

// F5b: pageAll reads a PostgREST list past the 1000-row cap, page by page, and never returns a partial list.
test('pageAll walks .range() pages until a short page, and stops at the first error', async () => {
  const rows = Array.from({ length: 2500 }, (_, i) => i)
  const calls = []
  const build = () => ({ range: (a, b) => { calls.push([a, b]); return Promise.resolve({ data: rows.slice(a, b + 1), error: null }) } })
  assert.deepEqual(await pageAll(build), { data: rows, error: null })
  assert.deepEqual(calls, [[0, 999], [1000, 1999], [2000, 2999]])
  calls.length = 0
  const exact = () => ({ range: (a, b) => { calls.push([a, b]); return Promise.resolve({ data: rows.slice(0, 1000).slice(a, b + 1), error: null }) } })
  assert.equal((await pageAll(exact)).data.length, 1000)
  assert.deepEqual(calls, [[0, 999], [1000, 1999]], 'a full last page needs one more (empty) page')
  let n = 0
  const flaky = () => ({ range: (a, b) => Promise.resolve(n++ ? { data: null, error: { message: 'down' } } : { data: rows.slice(a, b + 1), error: null }) })
  assert.deepEqual(await pageAll(flaky), { data: null, error: { message: 'down' } }, 'an error is not a short list')
  assert.deepEqual(await pageAll(() => ({ range: () => Promise.resolve({ data: [], error: null }) })), { data: [], error: null })
})
