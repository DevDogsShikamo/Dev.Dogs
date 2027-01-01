// Photo Worker: authorization is delegated to Supabase (stubbed fetch), storage is a stubbed R2 binding.
// WP-2a/2b, WP-3a/3b/3c/3f, WP-5a/5b and the CORS allow-list; the deployed twin is tests/security/s5-photos.test.mjs.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { handle } from '../src/index.js'
import { APP0, COMMENT, EXIF, jpeg } from './_jpeg.mjs'

const ID = '0f0f0f0f-0000-4000-8000-000000000001'
const NEG = '0e0e0e0e-0000-4000-8000-000000000002'
const KEY = `f/${NEG}/${ID}.jpg`
const PKEY = `p/${NEG}/${ID}.jpg` // a dog profile photo: ID is the perro
const SUPABASE = 'https://stg.supabase.co'
const MB2 = 2 * 1024 * 1024
const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

// Supabase stub keyed by the bearer token: good = uploader/owner, stranger = row not visible, expired = rejected JWT.
function supabase({ confirm = 204, keys = [KEY], pkey = PKEY, ckey, publica, quitar = 204 } = {}) {
  const calls = []
  const fetchImpl = async (url, init) => {
    const u = new URL(url)
    const h = new Headers(init.headers)
    const token = h.get('authorization')?.slice(7)
    calls.push({ path: u.pathname + u.search, token, apikey: h.get('apikey'), body: init.body })
    if (token === 'expired') return json(401, { code: 'PGRST301', message: 'JWT expired' })
    if (u.pathname.endsWith('/foto_subida_autorizar')) return token === 'stranger' ? json(403, { code: '42501' }) : json(200, KEY)
    if (u.pathname.endsWith('/foto_confirmar')) return confirm === 204 ? new Response(null, { status: 204 }) : json(confirm, { code: '42501' })
    if (u.pathname.endsWith('/foto_retencion_autorizar')) return token === 'stranger' ? json(403, { code: '42501' }) : json(200, keys)
    if (u.pathname === '/rest/v1/paseo_fotos') return json(200, token === 'stranger' ? [] : [{ id: ID, negocio_id: NEG }])
    if (u.pathname.endsWith('/perro_foto_autorizar')) return token === 'stranger' ? json(403, { code: '42501' }) : json(200, pkey)
    if (u.pathname.endsWith('/perro_foto_confirmar')) return confirm === 204 ? new Response(null, { status: 204 }) : json(confirm, { code: '42501' })
    if (u.pathname.endsWith('/perro_foto_quitar')) return quitar === 204 ? new Response(null, { status: 204 }) : json(quitar, {})
    if (u.pathname.endsWith('/foto_cuenta_autorizar')) return token === 'stranger' ? json(403, { code: '42501' }) : json(200, ckey ?? `${JSON.parse(init.body).p_ruta}/${ID}.jpg`)
    if (u.pathname.endsWith('/foto_cuenta_marcar')) return confirm === 204 ? new Response(null, { status: 204 }) : json(confirm, {})
    if (u.pathname.endsWith('/foto_publica')) return publica === undefined ? json(200, `${JSON.parse(init.body).p_ruta}/${ID}.jpg`) : publica === 500 ? json(500, {}) : json(200, publica)
    if (['/rest/v1/perfil_fotos', '/rest/v1/negocios', '/rest/v1/servicios'].includes(u.pathname)) return json(200, token === 'stranger' ? [] : [{ id: ID, foto_at: token === 'nofoto' ? null : '2027-01-01T10:00:00+00:00' }])
    if (u.pathname.endsWith('/my_negocio')) return json(200, token === 'removed' ? null : NEG)
    if (u.pathname === '/rest/v1/perros') return json(200, token === 'stranger' ? [] : [{ id: ID, negocio_id: NEG, foto_at: token === 'nofoto' ? null : '2026-10-30T10:00:00+00:00' }])
    return json(404, {})
  }
  return { calls, fetchImpl }
}
function bucket(initial = {}) {
  const store = new Map(Object.entries(initial))
  return {
    store,
    put: async (key, body, opts) => void store.set(key, { bytes: new Uint8Array(body), opts }),
    delete: async (key) => void store.delete(key),
    get: async (key) => {
      if (!store.has(key)) return null
      const v = store.get(key)
      const bytes = v.bytes ?? v
      return { body: new Blob([bytes]).stream(), size: bytes.length, arrayBuffer: async () => bytes.slice().buffer }
    },
  }
}
const CLEAN = jpeg({ parts: [APP0, COMMENT] })

async function call(method, path, { token = 'good', type = 'image/jpeg', body, origin, sb = supabase(), r2 = bucket(), env = {} } = {}) {
  const headers = {}
  if (token) headers.authorization = `Bearer ${token}`
  if (origin) headers.origin = origin
  if (method === 'PUT') headers['content-type'] = type
  const request = new Request(`https://fotos.test${path}`, { method, headers, body, duplex: 'half' })
  const e = { SUPABASE_URL: SUPABASE, SUPABASE_PUBLISHABLE_KEY: 'pub-key', ALLOWED_ORIGINS: 'https://app.example', BUCKET: r2, ...env }
  const res = await handle(request, e, sb.fetchImpl)
  return { res, sb, r2 }
}
const put = (opts) => call('PUT', `/f/${ID}`, { body: CLEAN, ...opts })
const confirmed = (sb) => sb.calls.some((c) => c.path.endsWith('/foto_confirmar'))

// ---- WP-2a / WP-5a: no usable bearer -> 401 -------------------------------------------------------
for (const [label, token] of [['no header', null], ['expired token', 'expired']]) {
  for (const method of ['GET', 'PUT']) {
    test(`WP-2a/5a: ${method} with ${label} gets 401 and stores or serves nothing`, async () => {
      const { res, sb, r2 } = await call(method, `/f/${ID}`, { token, body: method === 'PUT' ? CLEAN : undefined, r2: bucket({ [KEY]: CLEAN }) })
      assert.equal(res.status, 401)
      assert.equal(res.headers.get('cache-control'), 'private, no-store')
      assert.equal(sb.calls.length, token ? 1 : 0, 'a missing token must not reach Supabase')
      assert.deepEqual([...r2.store.keys()], [KEY], 'the bucket is untouched')
    })
  }
}
test('WP-5a: a non-bearer scheme is 401', async () => {
  const request = new Request(`https://fotos.test/f/${ID}`, { headers: { authorization: 'Basic abc' } })
  assert.equal((await handle(request, { SUPABASE_URL: SUPABASE, BUCKET: bucket() }, supabase().fetchImpl)).status, 401)
})

// ---- WP-2b, WP-5b: reads ----------------------------------------------------------------------------
test('WP-5b/2b: a visible photo is served from the key derived from the row, private and uncached', async () => {
  const { res, sb } = await call('GET', `/f/${ID}`, { r2: bucket({ [KEY]: CLEAN }) })
  assert.equal(res.status, 200)
  assert.equal(res.headers.get('cache-control'), 'private, no-store')
  assert.equal(res.headers.get('content-type'), 'image/jpeg')
  assert.deepEqual(new Uint8Array(await res.arrayBuffer()), CLEAN)
  assert.equal(sb.calls[0].token, 'good', 'the caller token is forwarded as is')
  assert.equal(sb.calls[0].apikey, 'pub-key')
  assert.match(sb.calls[0].path, new RegExp(`^/rest/v1/paseo_fotos\\?id=eq\\.${ID}`))
})
test('WP-2b: a photo the row hides and a photo that does not exist answer the same 404', async () => {
  const hidden = await call('GET', `/f/${ID}`, { token: 'stranger', r2: bucket({ [KEY]: CLEAN }) })
  const missing = await call('GET', `/f/${ID}`, { r2: bucket() })
  assert.deepEqual([hidden.res.status, missing.res.status], [404, 404])
  assert.equal(await hidden.res.text(), await missing.res.text())
  assert.equal(hidden.res.headers.get('cache-control'), 'private, no-store')
})
test('paths: a malformed id or an unknown route is 404 without asking Supabase; other methods are 405', async () => {
  for (const path of ['/f/not-a-uuid', `/f/${ID}/x`, `/f/${ID}.jpg`, '/f/../x', '/', `/g/${ID}`]) {
    const { res, sb } = await call('GET', path)
    assert.equal(res.status, 404, path)
    assert.equal(sb.calls.length, 0, path)
  }
  for (const method of ['POST', 'DELETE']) assert.equal((await call(method, `/f/${ID}`)).res.status, 405, method)
})

// ---- WP-3: uploads ----------------------------------------------------------------------------------
test('WP-3f: a clean JPEG is stored under the server-chosen key and confirmed with its size', async () => {
  const { res, sb, r2 } = await put()
  assert.equal(res.status, 201)
  assert.deepEqual([...r2.store.keys()], [KEY])
  assert.deepEqual(r2.store.get(KEY).bytes, CLEAN)
  assert.equal(r2.store.get(KEY).opts.httpMetadata.contentType, 'image/jpeg')
  assert.deepEqual(sb.calls.map((c) => c.path), ['/rest/v1/rpc/foto_subida_autorizar', '/rest/v1/rpc/foto_confirmar'])
  assert.deepEqual(JSON.parse(sb.calls[1].body), { p_id: ID, p_bytes: CLEAN.length })
})
test('WP-3f: the size boundary, repeated comments and FFE1 bytes inside the scan are all accepted', async () => {
  for (const file of [jpeg({ size: MB2 }), jpeg({ parts: [APP0, COMMENT, COMMENT] }), jpeg({ scan: [0xff, 0xe1, 0x00, 0xff, 0x00, 0x41] })]) {
    const { res, r2 } = await put({ body: file })
    assert.equal(res.status, 201, `${file.length} bytes`)
    assert.equal(r2.store.size, 1)
  }
})
test('WP-3a: a caller Supabase does not authorize gets 403 and nothing is stored', async () => {
  const { res, r2, sb } = await put({ token: 'stranger' })
  assert.equal(res.status, 403)
  assert.equal(r2.store.size, 0)
  assert.equal(sb.calls.length, 1, 'no confirm after a refusal')
})
test('WP-3b: wrong type, too large (declared or streamed) or not a JPEG is rejected and not stored', async () => {
  const stream = (n) => new ReadableStream({ start(c) { c.enqueue(new Uint8Array(n)); c.close() } })
  const cases = [
    ['png type', { type: 'image/png' }, 415],
    ['no type', { type: '' }, 415],
    ['over 2 MB', { body: jpeg({ size: MB2 + 1 }) }, 413],
    ['over 2 MB, streamed', { body: stream(MB2 + 1) }, 413],
    ['png bytes as jpeg', { body: Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3, 4]) }, 422],
    ['empty body', { body: new Uint8Array() }, 422],
    ['jpeg without scan', { body: Uint8Array.from([0xff, 0xd8, ...APP0, 0xff, 0xd9]) }, 422],
    ['truncated segment', { body: Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0x7f, 0xff, 1]) }, 422],
  ]
  for (const [label, opts, status] of cases) {
    const { res, r2, sb } = await put(opts)
    assert.equal(res.status, status, label)
    assert.equal(r2.store.size, 0, `${label}: stored`)
    assert.ok(!confirmed(sb), `${label}: confirmed`)
  }
})
test('WP-3c: an Exif/XMP APP1 segment is rejected wherever it sits before the scan, and nothing is stored', async () => {
  for (const parts of [[APP0, EXIF], [EXIF], [COMMENT, APP0, COMMENT, EXIF]]) {
    const { res, r2, sb } = await put({ body: jpeg({ parts }) })
    assert.equal(res.status, 422)
    assert.equal((await res.json()).error, 'exif_no_permitido')
    assert.equal(r2.store.size, 0)
    assert.ok(!confirmed(sb))
  }
})
test('a failed confirm removes the object it just wrote', async () => {
  const { res, r2 } = await put({ sb: supabase({ confirm: 403 }) })
  assert.equal(res.status, 403)
  assert.equal(r2.store.size, 0)
})

// ---- CORS allow-list --------------------------------------------------------------------------------
test('origins: allowed and localhost get CORS headers, others get 403 before Supabase is asked', async () => {
  const cases = [
    ['https://app.example', 200, true], ['http://localhost:5173', 200, true], ['http://127.0.0.1:3000', 200, true],
    ['https://evil.example', 403, false], ['https://app.example.evil.com', 403, false], ['http://localhost.evil.com', 403, false],
  ]
  for (const [origin, status, cors] of cases) {
    const { res, sb } = await call('GET', `/f/${ID}`, { origin, env: { ALLOW_LOCALHOST: '1' }, r2: bucket({ [KEY]: CLEAN }) })
    assert.equal(res.status, status, origin)
    assert.equal(res.headers.get('access-control-allow-origin'), cors ? origin : null, origin)
    if (!cors) assert.equal(sb.calls.length, 0, origin)
  }
  // Without ALLOW_LOCALHOST localhost is out; a request with no Origin (not a browser) is judged by its token alone.
  assert.equal((await call('GET', `/f/${ID}`, { origin: 'http://localhost:5173', r2: bucket({ [KEY]: CLEAN }) })).res.status, 403)
  assert.equal((await call('GET', `/f/${ID}`, { r2: bucket({ [KEY]: CLEAN }) })).res.status, 200)
})
test('origins: staging lets in its site and the apps of Android, Windows and Mac, and no address that looks like them', async () => {
  const env = { ALLOWED_ORIGINS: /^ALLOWED_ORIGINS = "([^"]+)"/m.exec(readFileSync(new URL('../wrangler.toml', import.meta.url), 'utf8').split('[env.staging.vars]')[1])[1] }
  const pide = async (origin) => (await call('OPTIONS', `/u/${ID}`, { token: null, origin, env })).res.status
  for (const o of ['https://devdogs-pruebas.devdogsco.workers.dev', 'https://localhost', 'https://tauri.localhost', 'tauri://localhost']) assert.equal(await pide(o), 204, o)
  for (const o of ['tauri://localhost.evil.example', 'tauri://otra', 'http://tauri.localhost', 'http://localhost', 'null']) assert.equal(await pide(o), 403, o)
})
test('preflight: allowed origins get the method and header list, others 403', async () => {
  const ok = await call('OPTIONS', `/f/${ID}`, { token: null, origin: 'https://app.example' })
  assert.equal(ok.res.status, 204)
  assert.match(ok.res.headers.get('access-control-allow-headers'), /authorization/i)
  assert.match(ok.res.headers.get('access-control-allow-methods'), /PUT/)
  assert.equal((await call('OPTIONS', `/f/${ID}`, { token: null, origin: 'https://evil.example' })).res.status, 403)
})

// ---- incident evidence: POST /retener/{incidente_id} and the r/ fallback ----------------------------
const INC = '0d0d0d0d-0000-4000-8000-000000000003'
const RKEY = `r/${NEG}/${ID}.jpg`
test('retener: the keys Supabase returns are copied from f/ to r/; an expired one is skipped', async () => {
  const GONE = `f/${NEG}/0f0f0f0f-0000-4000-8000-000000000009.jpg`
  const { res, sb, r2 } = await call('POST', `/retener/${INC}`, { sb: supabase({ keys: [KEY, GONE] }), r2: bucket({ [KEY]: CLEAN }) })
  assert.equal(res.status, 200)
  assert.deepEqual(await res.json(), { copiadas: 1 })
  assert.deepEqual([...r2.store.keys()].sort(), [KEY, RKEY])
  assert.deepEqual(new Uint8Array(r2.store.get(RKEY).bytes), CLEAN)
  assert.equal(r2.store.get(RKEY).opts.httpMetadata.contentType, 'image/jpeg')
  assert.deepEqual(sb.calls.map((c) => [c.path, c.token, c.body]), [['/rest/v1/rpc/foto_retencion_autorizar', 'good', JSON.stringify({ p_incidente: INC })]])
})
test('retener: a refusal, a bad token or a key outside f/ copies nothing', async () => {
  for (const [label, opts, status] of [
    ['stranger', { token: 'stranger' }, 403], ['expired', { token: 'expired' }, 401], ['no token', { token: null }, 401],
    ['key outside f/', { sb: supabase({ keys: [`r/${NEG}/${ID}.jpg`] }) }, 502], ['not a list', { sb: supabase({ keys: KEY }) }, 502],
  ]) {
    const { res, r2 } = await call('POST', `/retener/${INC}`, { r2: bucket({ [KEY]: CLEAN }), ...opts })
    assert.equal(res.status, status, label)
    assert.deepEqual([...r2.store.keys()], [KEY], label)
  }
  for (const method of ['GET', 'PUT']) assert.equal((await call(method, `/retener/${INC}`, { body: method === 'PUT' ? CLEAN : undefined })).res.status, 405, method)
  assert.equal((await call('POST', '/retener/not-a-uuid')).res.status, 404)
})
test('GET serves the r/ copy once the lifecycle rule removed f/, and still 404s a hidden row', async () => {
  const { res } = await call('GET', `/f/${ID}`, { r2: bucket({ [RKEY]: CLEAN }) })
  assert.equal(res.status, 200)
  assert.deepEqual(new Uint8Array(await res.arrayBuffer()), CLEAN)
  assert.equal((await call('GET', `/f/${ID}`, { token: 'stranger', r2: bucket({ [RKEY]: CLEAN }) })).res.status, 404)
})

// ---- dog profile photo: PUT/GET /p/{perro_id} ---------------------------------------------------------
const OTHER = jpeg({ parts: [APP0, COMMENT, COMMENT] })
test('perro: a clean JPEG is stored under p/ (server-chosen key) and confirmed with its size', async () => {
  const { res, sb, r2 } = await call('PUT', `/p/${ID}`, { body: CLEAN })
  assert.equal(res.status, 201)
  assert.deepEqual([...r2.store.keys()], [PKEY])
  assert.deepEqual(sb.calls.map((c) => [c.path, c.body]), [
    ['/rest/v1/rpc/perro_foto_autorizar', JSON.stringify({ p_perro: ID })],
    ['/rest/v1/rpc/perro_foto_confirmar', JSON.stringify({ p_perro: ID, p_bytes: CLEAN.length })],
  ])
})
test('perro: a refusal, a key outside p/ or for another dog, and a bad file store nothing', async () => {
  for (const [label, opts, status] of [
    ['stranger', { token: 'stranger' }, 403], ['expired', { token: 'expired' }, 401],
    ['key under f/', { sb: supabase({ pkey: KEY }) }, 502], ['another dog', { sb: supabase({ pkey: `p/${NEG}/${INC}.jpg` }) }, 502],
    ['exif', { body: jpeg({ parts: [APP0, EXIF] }) }, 422], ['type', { type: 'image/png' }, 415],
  ]) {
    const { res, r2 } = await call('PUT', `/p/${ID}`, { body: CLEAN, ...opts })
    assert.equal(res.status, status, label)
    assert.equal(r2.store.size, 0, label)
  }
})
test('perro: an upstream fault on confirm keeps the object (the previous photo is already replaced) and answers 502', async () => {
  const { res, r2 } = await call('PUT', `/p/${ID}`, { body: CLEAN, sb: supabase({ confirm: 500 }), r2: bucket({ [PKEY]: OTHER }) })
  assert.equal(res.status, 502)
  assert.deepEqual([...r2.store.keys()], [PKEY])
})
test('perro: a confirm refused with 403 (the dog was removed during the upload) removes the object', async () => {
  const { res, r2 } = await call('PUT', `/p/${ID}`, { body: CLEAN, sb: supabase({ confirm: 403 }) })
  assert.equal(res.status, 403)
  assert.equal(r2.store.size, 0)
})
test('perro: GET serves p/ to whoever reads the dog row; a hidden dog or a dog without photo is the same 404', async () => {
  const seen = await call('GET', `/p/${ID}`, { r2: bucket({ [PKEY]: CLEAN, [KEY]: OTHER }) })
  assert.equal(seen.res.status, 200)
  assert.equal(seen.res.headers.get('cache-control'), 'private, no-store')
  assert.deepEqual(new Uint8Array(await seen.res.arrayBuffer()), CLEAN)
  assert.equal(seen.sb.calls[0].path, `/rest/v1/perros?id=eq.${ID}&select=id,negocio_id,foto_at`)
  const hidden = await call('GET', `/p/${ID}`, { token: 'stranger', r2: bucket({ [PKEY]: CLEAN }) })
  const unset = await call('GET', `/p/${ID}`, { token: 'nofoto', r2: bucket({ [PKEY]: CLEAN }) })
  const missing = await call('GET', `/p/${ID}`, { r2: bucket() })
  assert.deepEqual([hidden.res.status, unset.res.status, missing.res.status], [404, 404, 404])
  assert.equal(await hidden.res.text(), await unset.res.text())
  assert.equal((await call('POST', `/p/${ID}`)).res.status, 405)
})

// ---- dog profile photo: DELETE /p/{perro_id} ---------------------------------------------------------
test('perro: DELETE removes the object, clears foto_at with the caller token and answers 204', async () => {
  const { res, sb, r2 } = await call('DELETE', `/p/${ID}`, { r2: bucket({ [PKEY]: CLEAN, [KEY]: OTHER }) })
  assert.equal(res.status, 204)
  assert.deepEqual([...r2.store.keys()], [KEY], 'only the photo of this dog')
  assert.deepEqual(sb.calls.map((c) => [c.path, c.token, c.body]), [
    ['/rest/v1/rpc/perro_foto_autorizar', 'good', JSON.stringify({ p_perro: ID })],
    ['/rest/v1/rpc/perro_foto_quitar', 'good', JSON.stringify({ p_perro: ID })],
  ])
})
test('perro: DELETE without a photo is a success', async () => {
  const { res, sb } = await call('DELETE', `/p/${ID}`)
  assert.equal(res.status, 204)
  assert.equal(sb.calls.length, 2)
})
test('perro: DELETE refused, without a token or with a bad key leaves the object', async () => {
  for (const [label, opts, status] of [
    ['stranger', { token: 'stranger' }, 403], ['expired', { token: 'expired' }, 401], ['no token', { token: null }, 401],
    ['key under f/', { sb: supabase({ pkey: KEY }) }, 502], ['another dog', { sb: supabase({ pkey: `p/${NEG}/${INC}.jpg` }) }, 502],
  ]) {
    const { res, r2, sb } = await call('DELETE', `/p/${ID}`, { r2: bucket({ [PKEY]: CLEAN }), ...opts })
    assert.equal(res.status, status, label)
    assert.deepEqual([...r2.store.keys()], [PKEY], label)
    assert.ok(!sb.calls.some((c) => c.path.endsWith('/perro_foto_quitar')), label)
  }
})
test('perro: a failed clear is relayed so the caller retries (the object is already gone)', async () => {
  const { res, r2 } = await call('DELETE', `/p/${ID}`, { sb: supabase({ quitar: 500 }), r2: bucket({ [PKEY]: CLEAN }) })
  assert.equal(res.status, 502)
  assert.equal(r2.store.size, 0)
})
// ---- photo of a person (/u) and logo of a business (/n): TASK-059 -------------------------------------
for (const [ruta, fila] of [['u', `/rest/v1/perfil_fotos?user_id=eq.${ID}&select=id:user_id,foto_at`], ['n', `/rest/v1/negocios?id=eq.${ID}&select=id,foto_at:logo_at`], ['s', `/rest/v1/servicios?id=eq.${ID}&select=id,foto_at`]]) {
  const clave = `${ruta}/${ID}.jpg`, marcar = (p_puesta) => ['/rest/v1/rpc/foto_cuenta_marcar', JSON.stringify({ p_ruta: ruta, p_id: ID, p_puesta })]
  const autorizar = ['/rest/v1/rpc/foto_cuenta_autorizar', JSON.stringify({ p_ruta: ruta, p_id: ID })]
  test(`${ruta}: PUT stores its own key and marks it, GET serves it to whoever reads the row, DELETE takes both away`, async () => {
    const r2 = bucket({ [PKEY]: OTHER })
    const up = await call('PUT', `/${ruta}/${ID}`, { body: CLEAN, r2 })
    assert.equal(up.res.status, 201)
    assert.deepEqual([...r2.store.keys()], [PKEY, clave])
    assert.deepEqual(up.sb.calls.map((c) => [c.path, c.body]), [autorizar, marcar(true)])
    const seen = await call('GET', `/${ruta}/${ID}`, { r2 })
    assert.deepEqual([seen.res.status, seen.res.headers.get('cache-control'), seen.sb.calls[0].path], [200, 'private, no-store', fila])
    assert.deepEqual(new Uint8Array(await seen.res.arrayBuffer()), CLEAN)
    const gone = await call('DELETE', `/${ruta}/${ID}`, { r2 })
    assert.equal(gone.res.status, 204)
    assert.deepEqual([...r2.store.keys()], [PKEY])
    assert.deepEqual(gone.sb.calls.map((c) => [c.path, c.body]), [autorizar, marcar(false)])
  })
  test(`${ruta}: whoever may not see it, a missing mark and a missing file are the same 404; a refusal stores and deletes nothing`, async () => {
    for (const opts of [{ token: 'stranger', r2: bucket({ [clave]: CLEAN }) }, { token: 'nofoto', r2: bucket({ [clave]: CLEAN }) }, {}]) {
      assert.deepEqual([(await call('GET', `/${ruta}/${ID}`, opts)).res.status], [404])
    }
    for (const method of ['PUT', 'DELETE']) for (const [label, opts, status] of [
      ['stranger', { token: 'stranger' }, 403], ['expired', { token: 'expired' }, 401], ['no token', { token: null }, 401],
      ['a walk', { sb: supabase({ ckey: KEY }) }, 502], ['somebody else', { sb: supabase({ ckey: `${ruta}/${INC}.jpg` }) }, 502],
      ['the other kind', { sb: supabase({ ckey: `${ruta === 'u' ? 'n' : 'u'}/${ID}.jpg` }) }, 502],
      ...(method === 'PUT' ? [['exif', { body: jpeg({ parts: [APP0, EXIF] }) }, 422], ['type', { type: 'image/png' }, 415]] : []),
    ]) {
      const { res, r2 } = await call(method, `/${ruta}/${ID}`, { ...(method === 'PUT' && { body: CLEAN }), r2: bucket({ [clave]: OTHER }), ...opts })
      assert.equal(res.status, status, `${method} ${label}`)
      assert.deepEqual(r2.store.get(clave), OTHER, `${method} ${label}`)
    }
    assert.equal((await call('POST', `/${ruta}/${ID}`)).res.status, 405)
    const left = await call('PUT', `/${ruta}/${ID}`, { body: CLEAN, sb: supabase({ confirm: 403 }) })
    assert.deepEqual([left.res.status, left.r2.store.size], [403, 0], 'left the business while it was uploading')
  })
}

test('publico: the logo and the products of a published page are served without a session, and nothing else is', async () => {
  for (const ruta of ['n', 's']) {
    const clave = `${ruta}/${ID}.jpg`
    const { res, sb } = await call('GET', `/publico/${ruta}/${ID}`, { token: null, r2: bucket({ [clave]: CLEAN }) })
    assert.deepEqual([res.status, res.headers.get('content-type'), res.headers.get('cache-control')], [200, 'image/jpeg', 'public, max-age=600'])
    assert.deepEqual(new Uint8Array(await res.arrayBuffer()), CLEAN)
    assert.deepEqual(sb.calls.map((c) => [c.path, c.body, c.token]), [['/rest/v1/rpc/foto_publica', JSON.stringify({ p_ruta: ruta, p_id: ID }), undefined]])
    // Not published, another key than the one asked for, or no file: the same 404. A session in the request changes nothing.
    for (const [publica, r2] of [[null, bucket({ [clave]: CLEAN })], [`u/${ID}.jpg`, bucket({ [`u/${ID}.jpg`]: CLEAN })], [PKEY, bucket({ [PKEY]: CLEAN })], [undefined, bucket()]]) {
      assert.equal((await call('GET', `/publico/${ruta}/${ID}`, { r2, sb: supabase({ publica }) })).res.status, 404, String(publica))
    }
    assert.equal((await call('GET', `/publico/${ruta}/${ID}`, { token: null, sb: supabase({ publica: 500 }) })).res.status, 502)
    for (const method of ['PUT', 'DELETE', 'POST']) assert.equal((await call(method, `/publico/${ruta}/${ID}`, { body: method === 'PUT' ? CLEAN : undefined })).res.status, 405, method)
  }
  for (const ruta of ['u', 'p', 'f', 'r', 'm', 'sellos']) {
    const { res, sb } = await call('GET', `/publico/${ruta}/${ID}`, { token: null, r2: bucket({ [`${ruta}/${ID}.jpg`]: CLEAN }) })
    assert.deepEqual([res.status, sb.calls.length], [404, 0], ruta)
  }
})

test('DELETE is only for /p: walk photos and retener answer 405; the preflight lists it', async () => {
  for (const path of [`/f/${ID}`, `/retener/${INC}`]) assert.equal((await call('DELETE', path)).res.status, 405, path)
  const ok = await call('OPTIONS', `/p/${ID}`, { token: null, origin: 'https://app.example' })
  assert.match(ok.res.headers.get('access-control-allow-methods'), /DELETE/)
})

// ---- offline basemap: GET/HEAD /m/{file}.pmtiles, any active member, byte ranges -------------------
const MAP = 'm/colombia-20261102.pmtiles'
const TILES = Uint8Array.from({ length: 100 }, (_, i) => i)
// R2 stub with head() and ranged get(), like the real binding (size is the whole object, range the slice served).
function mapBucket() {
  const meta = { size: TILES.length, httpEtag: '"abc123"', httpMetadata: { contentType: 'application/vnd.pmtiles' } }
  return {
    head: async (key) => (key === MAP ? meta : null),
    get: async (key, opts = {}) => {
      if (key !== MAP) return null
      const { offset = 0, length = TILES.length - offset } = opts.range ?? {}
      return { ...meta, range: { offset, length }, body: new Blob([TILES.slice(offset, offset + length)]).stream() }
    },
  }
}
async function getMap(path, { range, method = 'GET', token = 'good', origin } = {}) {
  const headers = {}
  if (token) headers.authorization = `Bearer ${token}`
  if (range) headers.range = range
  if (origin) headers.origin = origin
  const sb = supabase()
  const env = { SUPABASE_URL: SUPABASE, SUPABASE_PUBLISHABLE_KEY: 'pub-key', ALLOWED_ORIGINS: 'https://app.example', BUCKET: mapBucket() }
  return { res: await handle(new Request(`https://fotos.test${path}`, { method, headers }), env, sb.fetchImpl), sb }
}

test('map: a byte range is served as 206 with Content-Range, Accept-Ranges and the ETag', async () => {
  const { res, sb } = await getMap(`/${MAP}`, { range: 'bytes=10-19' })
  assert.equal(res.status, 206)
  assert.equal(res.headers.get('content-range'), 'bytes 10-19/100')
  assert.equal(res.headers.get('content-length'), '10')
  assert.equal(res.headers.get('accept-ranges'), 'bytes')
  assert.equal(res.headers.get('etag'), '"abc123"')
  assert.deepEqual(new Uint8Array(await res.arrayBuffer()), TILES.slice(10, 20))
  assert.equal(sb.calls.length, 1)
  assert.match(sb.calls[0].path, /\/rest\/v1\/rpc\/my_negocio$/)
  assert.equal(sb.calls[0].token, 'good', 'membership is asked with the caller token')
})
test('map: open, suffix and past-the-end ranges are clamped; no Range is the whole file (200)', async () => {
  const open = (await getMap(`/${MAP}`, { range: 'bytes=95-' })).res
  assert.deepEqual([open.status, open.headers.get('content-range')], [206, 'bytes 95-99/100'])
  const suffix = (await getMap(`/${MAP}`, { range: 'bytes=-5' })).res
  assert.deepEqual([suffix.status, suffix.headers.get('content-range')], [206, 'bytes 95-99/100'])
  assert.deepEqual(new Uint8Array(await suffix.arrayBuffer()), TILES.slice(95))
  const past = (await getMap(`/${MAP}`, { range: 'bytes=90-500' })).res
  assert.deepEqual([past.status, past.headers.get('content-range')], [206, 'bytes 90-99/100'])
  const whole = (await getMap(`/${MAP}`)).res
  assert.deepEqual([whole.status, whole.headers.get('content-length'), whole.headers.get('accept-ranges')], [200, '100', 'bytes'])
  assert.deepEqual(new Uint8Array(await whole.arrayBuffer()), TILES)
})
test('map: a range starting past the end is 416 with the size', async () => {
  const { res } = await getMap(`/${MAP}`, { range: 'bytes=100-120' })
  assert.equal(res.status, 416)
  assert.equal(res.headers.get('content-range'), 'bytes */100')
})
test('map: HEAD answers the size and ETag without a body', async () => {
  const { res } = await getMap(`/${MAP}`, { method: 'HEAD' })
  assert.equal(res.status, 200)
  assert.equal(res.headers.get('content-length'), '100')
  assert.equal(res.headers.get('etag'), '"abc123"')
  assert.equal(res.body, null)
})
test('map: no token or a rejected token is 401, a removed member is 403, nothing is served', async () => {
  const none = await getMap(`/${MAP}`, { token: null })
  assert.equal(none.res.status, 401)
  assert.equal(none.sb.calls.length, 0, 'a missing token must not reach Supabase')
  assert.equal((await getMap(`/${MAP}`, { token: 'expired' })).res.status, 401)
  assert.equal((await getMap(`/${MAP}`, { token: 'removed' })).res.status, 403)
})
test('map: a bad file name or a missing archive is 404; other methods are 405', async () => {
  for (const path of ['/m/', '/m/x.jpg', '/m/../f/x.pmtiles', '/m/a/b.pmtiles', '/m/.pmtiles', '/m/%2e%2e.pmtiles']) {
    const { res, sb } = await getMap(path)
    assert.equal(res.status, 404, path)
    assert.equal(sb.calls.length, 0, path)
  }
  assert.equal((await getMap('/m/otra.pmtiles')).res.status, 404)
  for (const method of ['PUT', 'POST', 'DELETE']) assert.equal((await getMap(`/${MAP}`, { method })).res.status, 405, method)
})
test('map: the preflight allows Range and HEAD, and the ranged headers are exposed to the page', async () => {
  const pre = (await getMap(`/${MAP}`, { method: 'OPTIONS', token: null, origin: 'https://app.example' })).res
  assert.equal(pre.status, 204)
  assert.match(pre.headers.get('access-control-allow-headers'), /range/i)
  assert.match(pre.headers.get('access-control-allow-methods'), /HEAD/)
  const got = (await getMap(`/${MAP}`, { range: 'bytes=0-9', origin: 'https://app.example' })).res
  assert.match(got.headers.get('access-control-expose-headers'), /content-range/i)
  assert.match(got.headers.get('access-control-expose-headers'), /etag/i)
})

// ---- daily audit seal copy (20261208180001) ----------------------------------------------------------------
test('sellar copies the latest seal to sellos/<dia>.json and never replaces an existing day', async () => {
  const { sellar } = await import('../src/index.js')
  const objetos = new Map()
  const BUCKET = { put: async (key, body, opts) => {
    if (opts?.onlyIf?.etagDoesNotMatch === '*' && objetos.has(key)) return null
    objetos.set(key, body); return { key }
  } }
  const env = { BUCKET, SUPABASE_URL: SUPABASE, SUPABASE_PUBLISHABLE_KEY: 'pk' }
  const sello = (hash) => async (url) => {
    assert.equal(url, `${SUPABASE}/rest/v1/rpc/auditoria_sello_publico`)
    return json(200, [{ dia: '2026-12-08', hash }])
  }
  assert.deepEqual(await sellar(env, sello('a'.repeat(64))), { dia: '2026-12-08', nuevo: true })
  assert.deepEqual(await sellar(env, sello('b'.repeat(64))), { dia: '2026-12-08', nuevo: false })
  assert.equal(JSON.parse(objetos.get('sellos/2026-12-08.json')).hash, 'a'.repeat(64), 'a later seal replaced the first copy')
  await assert.rejects(sellar(env, async () => json(200, [{ dia: '2026-12-08', hash: '../x' }])), /respuesta invalida/)
  await assert.rejects(sellar(env, async () => json(500, {})), /supabase 500/)
})

// ---- daily drain of r2_por_borrar (20261215100001) ---------------------------------------------------------
test('drenar deletes only photo keys, reports them done, and is skipped without its secret', async () => {
  const { drenar, diario } = await import('../src/index.js')
  const borradas = []
  const BUCKET = { delete: async (keys) => { borradas.push(...keys) } }
  const perro = 'p/0d0d0d02-0000-4000-8000-000000000001/0d0d0d03-0000-4000-8000-000000000001.jpg'
  const persona = 'u/0d0d0d01-0000-4000-8000-000000000001.jpg', negocio = 'n/0d0d0d02-0000-4000-8000-000000000001.jpg', producto = 's/0d0d0d04-0000-4000-8000-000000000001.jpg'
  const llamadas = []
  const fake = async (url, init) => {
    const body = JSON.parse(init.body)
    llamadas.push([url.split('/rpc/')[1], body])
    assert.equal(body.p_secreto, 's3cr3t')
    if (url.endsWith('/r2_por_borrar_tomar')) return json(200, [perro, persona, negocio, producto, 'r/evidencia.jpg', 'sellos/2026-12-08.json', 'p/../x.jpg', 'u/../x.jpg', `f/${NEG}/${ID}.jpg`])
    return json(200, 1)
  }
  const env = { BUCKET, SUPABASE_URL: SUPABASE, SUPABASE_PUBLISHABLE_KEY: 'pk', R2_DRENAR_SECRETO: 's3cr3t' }
  assert.deepEqual(await drenar(env, fake), { borradas: 4, rechazadas: 5 })
  assert.deepEqual(borradas, [perro, persona, negocio, producto], 'a key that is not of a photo was deleted')
  assert.deepEqual(llamadas[1], ['r2_por_borrar_hecho', { p_secreto: 's3cr3t', p_claves: [perro, persona, negocio, producto] }])
  assert.deepEqual(await drenar({ ...env, R2_DRENAR_SECRETO: '' }, fake), { omitido: true })
  await assert.rejects(drenar(env, async () => json(401, {})), /supabase 401/)
  // One job failing does not stop the other, and the run still fails.
  let sellado = false
  const sinSello = async (url, init) => url.endsWith('auditoria_sello_publico') ? json(500, {}) : fake(url, init)
  borradas.length = 0
  await assert.rejects(diario({ ...env, BUCKET: { ...BUCKET, put: async () => { sellado = true } } }, sinSello), /supabase 500/)
  assert.deepEqual(borradas, [perro, persona, negocio, producto], 'the drain did not run when the seal failed')
  assert.equal(sellado, false)
})

test('drenar empties a long queue in one run, and stops when what is left is not a photo', async () => {
  const { drenar } = await import('../src/index.js')
  const clave = (i) => `u/0d0d0d01-0000-4000-8000-${String(i).padStart(12, '0')}.jpg`
  let cola = ['r/evidencia.jpg', ...Array.from({ length: 250 }, (_, i) => clave(i))]
  const fake = async (url, init) => {
    if (url.endsWith('/r2_por_borrar_tomar')) return json(200, cola.slice(0, 100))
    const { p_claves } = JSON.parse(init.body)
    cola = cola.filter((c) => !p_claves.includes(c))
    return json(200, p_claves.length)
  }
  const env = { BUCKET: { delete: async () => {} }, SUPABASE_URL: SUPABASE, SUPABASE_PUBLISHABLE_KEY: 'pk', R2_DRENAR_SECRETO: 's3cr3t' }
  assert.deepEqual(await drenar(env, fake), { borradas: 250, rechazadas: 1 })
  assert.deepEqual(cola, ['r/evidencia.jpg'])
  cola = Array.from({ length: 100 }, () => 'r/evidencia.jpg')
  assert.deepEqual(await drenar(env, fake), { borradas: 0, rechazadas: 100 }, 'a queue of other keys must not loop')
})

// ---- daily database backup (respaldo.yml) ------------------------------------------------------------------
test('respaldo: only the holder of the secret stores a day, once, within the size limit', async () => {
  const objetos = new Map()
  const BUCKET = { put: async (key, body, opts) => {
    if (opts?.onlyIf?.etagDoesNotMatch === '*' && objetos.has(key)) return null
    objetos.set(key, body); return { key }
  } }
  const env = { BUCKET, SUPABASE_URL: SUPABASE, SUPABASE_PUBLISHABLE_KEY: 'pk', RESPALDO_SECRETO: 'x'.repeat(64) }
  const put = (headers, dia = '2026-12-16', method = 'PUT') =>
    handle(new Request(`https://w/respaldo/${dia}`, { method, headers: { 'content-length': '3', ...headers }, body: method === 'PUT' ? 'abc' : undefined }), env)
  const ok = { 'x-respaldo-secreto': 'x'.repeat(64) }
  assert.equal((await put({})).status, 401)
  assert.equal((await put({ 'x-respaldo-secreto': 'y'.repeat(64) })).status, 401)
  assert.equal((await put({ 'x-respaldo-secreto': 'x' })).status, 401)
  assert.equal((await handle(new Request('https://w/respaldo/2026-12-16', { method: 'PUT', headers: ok, body: 'abc' }), { ...env, RESPALDO_SECRETO: '' })).status, 401, 'no secret configured must refuse')
  assert.equal((await put({ ...ok, 'content-length': '95000001' })).status, 413)
  assert.equal((await put(ok)).status, 201)
  assert.ok(objetos.has('respaldos/2026-12-16.gpg'))
  assert.equal((await put(ok)).status, 409, 'a stored day was replaced')
  assert.equal((await put(ok, '2026-12-16/../x')).status, 404)
  assert.equal((await put(ok, '2026-12-17', 'GET')).status, 405)
})
