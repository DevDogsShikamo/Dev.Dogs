// The session that is kept or not, and the cookie of the web (docs/sdd/TASK-040.md).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { transformSync } from 'esbuild'
import sitio from '../../sitio/sesion.js'
import { guardado } from '../../src/lib/sesion.js'

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8')
const WEB = 'https://devdogs.example', REAL = 'refresh-real-1', K = 'k_00000000-0000-4000-8000-000000000001', T = 't_00000000-0000-4000-8000-000000000002'
const ID = (clave) => clave.slice(0, 10), galleta = (clave, token = REAL) => `__Host-Http-dd-${ID(clave)}=${clave}.${token}` // its name says which one, its value holds both halves
const cambia = (t, k, value) => { const antes = Object.getOwnPropertyDescriptor(globalThis, k); Object.defineProperty(globalThis, k, { value, configurable: true, writable: true }); t.after(() => (antes ? Object.defineProperty(globalThis, k, antes) : delete globalThis[k])) }

// ---- The Worker, in front of a false Supabase ----
function servidor(t, contesta = () => Response.json({ access_token: 'acceso', refresh_token: 'refresh-real-2', expires_in: 3600, expires_at: 1, user: { id: 'u' } }), env = {}) {
  const pedidos = []
  cambia(t, 'fetch', async (url, o) => { pedidos.push({ url: String(url), ...o }); return contesta() })
  return {
    pedidos,
    pide: (method, cuerpo, { cookie, origin = WEB, tipo = 'application/json', ruta = '/sesion' } = {}) => sitio.fetch(new Request(WEB + ruta, {
      method, body: cuerpo === undefined ? undefined : typeof cuerpo === 'string' ? cuerpo : JSON.stringify(cuerpo),
      headers: { ...(origin && { origin }), ...(tipo && { 'content-type': tipo }), ...(cookie && { cookie }) },
    }), { SUPABASE_URL: 'https://supa.example', SUPABASE_PUBLISHABLE_KEY: 'publica', ASSETS: { fetch: async () => new Response('archivo') }, ...env }),
  }
}

test('S4: the cookie is of this host only, no script reads it, and lasts 90 days or 12 hours', async (t) => {
  const s = servidor(t)
  for (const [clave, dura] of [[K, 7776000], [T, 43200]]) {
    const r = await s.pide('PUT', { clave, refresh_token: REAL })
    assert.equal(r.status, 204)
    assert.equal(r.headers.get('set-cookie'), `${galleta(clave)}; Path=/; Max-Age=${dura}; Secure; HttpOnly; SameSite=Strict`)
    assert.equal(r.headers.get('cache-control'), 'no-store')
  }
  assert.equal(s.pedidos.length, 0)
})

test('S4: a renewal uses the token of the cookie, keeps the new one, and never tells the page', async (t) => {
  const s = servidor(t), r = await s.pide('POST', { clave: K }, { cookie: `a=1; ${galleta(T, 'otro')}; ${galleta(K)}; b=2` })
  assert.equal(r.status, 200)
  assert.deepEqual(await r.json(), { access_token: 'acceso', refresh_token: K, expires_in: 3600, user: { id: 'u' } }, 'no expires_at: with it, a device whose clock runs ahead would renew at every step')
  assert.ok(r.headers.get('set-cookie').startsWith(galleta(K, 'refresh-real-2') + '; Path=/; Max-Age=7776000'))
  assert.equal(s.pedidos.length, 1)
  assert.equal(s.pedidos[0].url, 'https://supa.example/auth/v1/token?grant_type=refresh_token')
  assert.equal(s.pedidos[0].body, JSON.stringify({ refresh_token: REAL }))
  assert.equal(s.pedidos[0].headers.apikey, 'publica')
})

test('S5: attacks are refused without touching Supabase or the cookie', async (t) => {
  const s = servidor(t), cookie = galleta(K)
  const casos = {
    'another site': ['POST', { clave: K }, { cookie, origin: 'https://malo.example' }],
    'no origin': ['POST', { clave: K }, { cookie, origin: '' }],
    'a form of another site': ['POST', `{"clave":"${K}"}`, { cookie, tipo: 'text/plain' }],
    'not JSON': ['POST', '{', { cookie }],
    'null': ['POST', 'null', { cookie }],
    'the clave of someone else': ['POST', { clave: T }, { cookie }],
    'what a sign-out without connection leaves on the device': ['POST', { clave: ID(K) }, { cookie }],
    'that, made up to the right length': ['POST', { clave: K.slice(0, -1) + '9' }, { cookie }],
    'part of the clave': ['POST', { clave: K.slice(0, -1) }, { cookie }],
    'no clave': ['POST', {}, { cookie }],
    'no cookie': ['POST', { clave: K }, {}],
    'a cookie of a similar name': ['POST', { clave: K }, { cookie: 'x' + galleta(K) }],
    'attributes inside the token': ['PUT', { clave: K, refresh_token: 'refresh-real; Domain=example' }, {}],
    'a header inside the token': ['PUT', { clave: K, refresh_token: 'refresh-real\r\nset-cookie: x=1' }, {}],
    'attributes inside the clave': ['PUT', { clave: `${K}; Path=/x`, refresh_token: REAL }, {}],
    'a huge token': ['PUT', { clave: K, refresh_token: 'a'.repeat(5000) }, {}],
    'a token that is not text': ['PUT', { clave: K, refresh_token: { a: 1 } }, {}],
    'to forget the one of someone else': ['DELETE', { id: ID(T) }, { cookie }],
    'another method': ['PATCH', { clave: K }, { cookie }],
  }
  for (const [que, [method, cuerpo, o]] of Object.entries(casos)) {
    const r = await s.pide(method, cuerpo, o)
    assert.ok(r.status >= 400 || (method === 'DELETE' && r.status === 204), `${que}: ${r.status}`)
    assert.equal(r.headers.get('set-cookie'), null, que)
    assert.equal(r.headers.get('access-control-allow-origin'), null, que)
  }
  const leer = await sitio.fetch(new Request(WEB + '/sesion', { headers: { cookie } }), {})
  assert.ok(leer.status >= 400 && !(await leer.text()).includes(REAL), 'the token is never read back')
  assert.equal(s.pedidos.length, 0)
})

test('S6: only Supabase refusing the token is a no; it takes the cookie away. Anything else is "try again"', async (t) => {
  const cookie = galleta(K)
  for (const status of [400, 403]) {
    const r = await servidor(t, () => Response.json({ error_code: 'refresh_token_not_found' }, { status })).pide('POST', { clave: K }, { cookie })
    assert.equal(r.status, 401)
    assert.equal(r.headers.get('x-dd-sesion'), '1')
    assert.match(r.headers.get('set-cookie'), new RegExp(`^__Host-Http-dd-${ID(K)}=; Path=/; Max-Age=0; Secure; HttpOnly; SameSite=Strict$`))
  }
  const otras = [() => new Response('', { status: 401 }), () => new Response('<html>blocked', { status: 403 }), () => Response.json({}, { status: 403 }), () => new Response('', { status: 429 }), () => new Response('<html>', { status: 500 }), () => new Response('<html>', { status: 200 }), () => Response.json({ access_token: 'sin el que dura' }), () => { throw new TypeError('no network') }]
  for (const contesta of otras) {
    const r = await servidor(t, contesta).pide('POST', { clave: K }, { cookie })
    assert.equal(r.status, 503)
    assert.equal(r.headers.get('set-cookie'), null)
  }
  const s = servidor(t, undefined, { LIMITE: { limit: async () => ({ success: false }) } })
  assert.equal((await s.pide('POST', { clave: K }, { cookie })).status, 503, 'too many renewals from one address')
  assert.equal(s.pedidos.length, 0)
})

test('S8: signing out takes the cookie away', async (t) => {
  const r = await servidor(t).pide('DELETE', { id: ID(K) }, { cookie: galleta(K) })
  assert.equal(r.status, 204)
  assert.match(r.headers.get('set-cookie'), new RegExp(`^__Host-Http-dd-${ID(K)}=; .*Max-Age=0`))
})

test('the Worker answers only /sesion, with the public values of the test site, and is published with it', async (t) => {
  assert.equal(await (await servidor(t).pide('POST', '{}', { ruta: '/otra' })).text(), 'archivo')
  const toml = read('sitio/wrangler.toml'), src = read('src/lib/authActions.ts')
  assert.match(toml, /^main = "sesion\.js"/m)
  assert.match(toml, /run_worker_first = \["\/sesion"\]/)
  const de = (k) => toml.match(new RegExp(`${k} = "([^"]+)"`))[1]
  assert.ok(src.includes(`url: "${de('SUPABASE_URL')}", key: "${de('SUPABASE_PUBLISHABLE_KEY')}"`), 'the same project as the page')
  assert.doesNotMatch(read('sitio/sesion.js'), /console\./, 'nothing is written down')
})

// ---- The page: boot.js and what supabase-js uses to keep its session ----
const CLAVE = 'sb-x-auth-token'
function memoria(inicial = {}) {
  const m = new Map(Object.entries(inicial))
  return { m, getItem: (k) => m.get(k) ?? null, setItem: (k, v) => { m.set(k, String(v)) }, removeItem: (k) => { m.delete(k) }, get length() { return m.size }, key: (i) => [...m.keys()][i] ?? null }
}
// A tab: `local` is shared by the browser and `session` is its own. Object.keys works on a real Storage, not on this one.
function pestana(t, local, session = memoria(), { cookie = false, porDefecto = false, contesta = () => new Response(null, { status: 204, headers: { 'x-dd-sesion': '1' } }) } = {}) {
  const win = { addEventListener() {} }, pedidos = []
  Object.defineProperty(win, 'localStorage', { value: local, configurable: true })
  const objeto = { ...Object, defineProperty: Object.defineProperty, keys: (x) => (x.m ? [...x.m.keys()] : Object.keys(x)) }
  new Function('window', 'navigator', 'sessionStorage', 'Object', read('public/boot.js').replaceAll(/(?<![.\w"])localStorage/g, 'window.localStorage'))(win, {}, session, objeto)
  cambia(t, 'sessionStorage', session)
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, get: () => win.localStorage })
  t.after(() => delete globalThis.localStorage)
  cambia(t, 'fetch', async (url, o) => { pedidos.push({ url: String(url), ...o }); return contesta(url, o) })
  return { win, local, session, pedidos, ...guardado({ real: win.__ddLocal, cookie, porDefecto }) }
}
const sesion = (refresh_token = REAL, id = 'u') => JSON.stringify({ access_token: 'acceso', refresh_token, user: { id } })

test('S1: unticked, everything goes to the tab and nothing to the device; a new tab knows nothing', async (t) => {
  const local = memoria({ 'muten:i18n:lang': '"en"' }), p = pestana(t, local)
  await p.almacen.setItem(CLAVE, sesion())
  localStorage.setItem('muten:grupos:perrosHoy', '["Rex"]') // what Muten's persist and the queue do
  assert.deepEqual([...local.m], [['muten:i18n:lang', '"en"']])
  assert.equal(localStorage.getItem('muten:i18n:lang'), '"en"', 'the language goes along')
  assert.equal(JSON.parse(await p.almacen.getItem(CLAVE)).user.id, 'u')
  const recargada = pestana(t, local, p.session)
  assert.ok(await recargada.almacen.getItem(CLAVE), 'S3: a reload keeps it')
  assert.equal(await pestana(t, local).almacen.getItem(CLAVE), null)
})

test('S2: ticked, it stays on the device; what the box starts with decides when nobody touched it', async (t) => {
  const local = memoria(), p = pestana(t, local)
  p.mantener(true)
  await p.almacen.setItem(CLAVE, sesion())
  assert.ok(local.m.has(CLAVE))
  assert.equal(p.session.m.size, 0)
  const app = memoria()
  await pestana(t, app, memoria(), { porDefecto: true }).almacen.setItem(CLAVE, sesion())
  assert.ok(app.m.has(CLAVE), 'S9: an app keeps it')
})

test('a session renewed by a code or a new password stays where it was, whatever the box says', async (t) => {
  const p = pestana(t, memoria())
  await p.almacen.setItem(CLAVE, sesion())
  p.mantener(true)
  await p.almacen.setItem(CLAVE, sesion('refresh-real-9'))
  assert.equal(p.local.m.size, 0)
  assert.ok(p.session.m.has(CLAVE))
})

test('S7: a tab that was at /login since before somebody else stayed: neither ends up with the data of the other', async (t) => {
  const deA = { [CLAVE]: sesion(K, 'a'), 'muten:grupos:perrosHoy': '["Rex"]', 'dd:outbox': '[1]', 'muten:i18n:lang': '"es"' }
  const p = pestana(t, memoria(deA), memoria(), { cookie: true })
  await p.almacen.setItem(CLAVE, sesion(REAL, 'b')) // unticked: only this tab
  assert.deepEqual(Object.fromEntries(p.local.m), deA)
  assert.deepEqual([...p.session.m.keys()].sort(), ['dd_temporal', 'muten:i18n:lang', CLAVE].sort())
  const q = pestana(t, memoria(deA), memoria(), { cookie: true })
  q.mantener(true)
  await q.almacen.setItem(CLAVE, sesion(REAL, 'b')) // ticked: the device is of the other person now
  await new Promise((r) => setTimeout(r))
  assert.deepEqual([...q.local.m.keys()].sort(), ['dd_salida', CLAVE].sort())
  assert.deepEqual(q.pedidos.map((o) => o.method), ['PUT', 'DELETE'])
  assert.deepEqual(JSON.parse(q.pedidos[1].body), { id: ID(K) })
})

test('the end of a session clears the tab and forgets the mark: the next one is decided again', async (t) => {
  const p = pestana(t, memoria({ 'muten:i18n:lang': '"es"' }))
  await p.almacen.setItem(CLAVE, sesion())
  localStorage.setItem('muten:auth:userId', '"u"')
  await p.almacen.removeItem(CLAVE)
  p.session.setItem('dd_purge', '1') // purge() in authActions.ts, and the page loads again
  const q = pestana(t, p.local, p.session)
  assert.equal(p.session.m.size, 0)
  q.mantener(true)
  await q.almacen.setItem(CLAVE, sesion())
  assert.ok(p.local.m.has(CLAVE))
})

test('the verifier of a mail link is always of the browser: the link opens in another tab', async (t) => {
  const p = pestana(t, memoria())
  await p.almacen.setItem(CLAVE, sesion())
  await p.almacen.setItem(CLAVE + '-code-verifier', '"v"')
  assert.equal(await pestana(t, p.local).almacen.getItem(CLAVE + '-code-verifier'), '"v"')
  await p.almacen.removeItem(CLAVE + '-code-verifier')
  assert.equal(p.local.m.size, 0)
})

test('S4: with a cookie, the token that lasts goes to the Worker and never to storage', async (t) => {
  for (const [si, letra] of [[false, 't'], [true, 'k']]) {
    const p = pestana(t, memoria(), memoria(), { cookie: true })
    p.mantener(si)
    await p.almacen.setItem(CLAVE, sesion())
    assert.equal(p.pedidos.length, 1)
    assert.deepEqual([p.pedidos[0].method, p.pedidos[0].url], ['PUT', '/sesion'])
    const { clave, refresh_token } = JSON.parse(p.pedidos[0].body)
    assert.equal(refresh_token, REAL)
    assert.match(clave, new RegExp(`^${letra}_[\\w-]{36}$`))
    assert.equal(JSON.parse(await p.almacen.getItem(CLAVE)).refresh_token, clave)
    assert.doesNotMatch(JSON.stringify([...p.local.m, ...p.session.m]), new RegExp(REAL))
    await p.almacen.setItem(CLAVE, sesion(clave)) // renewed, or the person changed their name
    assert.equal(p.pedidos.length, 1, 'only a new token is handed over')
    await p.almacen.setItem(CLAVE, sesion('refresh-real-9')) // a code by mail, a new password: the same cookie
    assert.equal(JSON.parse(p.pedidos[1].body).clave, clave)
  }
})

test('if the cookie cannot be set, the sign-in fails and leaves nothing', async (t) => {
  for (const contesta of [() => { throw new TypeError('no network') }, () => new Response('<html>'), () => new Response(null, { status: 503, headers: { 'x-dd-sesion': '1' } })]) {
    const p = pestana(t, memoria(), memoria(), { cookie: true, contesta })
    await assert.rejects(p.almacen.setItem(CLAVE, sesion()), (e) => e.__isAuthError === true && /No pudimos guardar tu sesión/.test(e.message))
    assert.equal(p.local.m.size + p.session.m.size, 0)
  }
})

test('S6: supabase-js renews through the Worker, and only its own "no" ends the session', async (t) => {
  const url = 'https://supa.example/auth/v1/token?grant_type=refresh_token', marca = { 'x-dd-sesion': '1' }
  const pide = async (contesta) => { const p = pestana(t, memoria(), memoria(), { cookie: true, contesta }); return [await p.fetch(url, { method: 'POST', body: JSON.stringify({ refresh_token: K }) }), p.pedidos] }
  const [bien, pedidos] = await pide(() => Response.json({ access_token: 'a2' }, { headers: marca }))
  assert.deepEqual(await bien.json(), { access_token: 'a2' })
  assert.deepEqual([pedidos[0].method, pedidos[0].url, pedidos[0].body], ['POST', '/sesion', JSON.stringify({ clave: K })])
  assert.equal((await pide(() => Response.json({}, { status: 401, headers: marca })))[0].status, 401)
  for (const contesta of [() => new Response('<html>'), () => new Response('', { status: 401 }), () => new Response('', { status: 405 }), () => Response.json({}, { status: 403, headers: marca }), () => Response.json({}, { status: 503, headers: marca })]) {
    assert.equal((await pide(contesta))[0].status, 503)
  }
  const p = pestana(t, memoria(), memoria(), { cookie: true })
  await p.fetch('https://supa.example/rest/v1/perros', { headers: { a: '1' } })
  assert.equal(p.pedidos[0].url, 'https://supa.example/rest/v1/perros', 'anything else goes where it went')
  const sin = pestana(t, memoria())
  await sin.fetch(url, { method: 'POST', body: '{}' })
  assert.equal(sin.pedidos[0].url, url, 'without a cookie (apps, muten dev) supabase-js renews as always')
})

test('S8: without connection the cookie waits, and goes when the site opens again', async (t) => {
  const p = pestana(t, memoria(), memoria(), { cookie: true })
  await p.almacen.setItem(CLAVE, sesion())
  const { clave } = JSON.parse(p.pedidos[0].body)
  cambia(t, 'fetch', async () => { throw new TypeError('no network') })
  await p.almacen.removeItem(CLAVE)
  await new Promise((r) => setTimeout(r))
  assert.deepEqual([...p.local.m], [['dd_salida', ID(clave)]], 'not the half that renews: its cookie is still there')
  p.local.setItem('dd_salida', `${ID(clave)} ${ID(T)}`) // and another tab did the same
  const q = pestana(t, p.local, memoria(), { cookie: true })
  await new Promise((r) => setTimeout(r))
  assert.deepEqual(q.pedidos.map((o) => [o.method, o.body, o.keepalive]), [['DELETE', JSON.stringify({ id: ID(clave) }), true], ['DELETE', JSON.stringify({ id: ID(T) }), true]])
  assert.equal(p.local.getItem('dd_salida'), '')
})

test('a code is called wrong only when the server says so: with the connection lost it was spent, and another is needed', async () => {
  const js = transformSync(read('src/lib/confirmar.ts'), { loader: 'ts', format: 'cjs' }).code, dicho = []
  let error
  const module = { exports: {} }, g = { window: { dispatchEvent: (e) => dicho.push(e.detail) }, CustomEvent: class { constructor(_, o) { this.detail = o?.detail } } }
  new Function('module', 'exports', 'require', 'window', 'CustomEvent', 'requestAnimationFrame', js)(module, module.exports, () => ({ supa: { auth: { verifyOtp: async () => ({ data: {}, error }) } } }), g.window, g.CustomEvent, () => {})
  module.exports.pedirCodigo({ correo: 'a@example.com', tipo: 'email', motivo: '', listo: () => assert.fail('it went on') }, true)
  for (const [e, texto] of [[{ status: 403, name: 'AuthApiError' }, /no es correcto o ya venció/], [{ status: 0, name: 'AuthError' }, /pide otro código/], [{ status: 0, name: 'AuthRetryableFetchError' }, /pide otro código/]]) {
    error = e
    module.exports.confirmarCodigo('123456')
    await new Promise((r) => setTimeout(r))
    assert.match(JSON.stringify(dicho.at(-1)), texto)
  }
})
