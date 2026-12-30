// The session that is kept or not, in a real browser (docs/sdd/TASK-040.md): first in `muten dev`, then the published web, with its
// Worker (sitio/sesion.js) answering /sesion in front of the staging Supabase.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { extname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createClient } from '@supabase/supabase-js'
import { chromium } from 'playwright'
import sitio from '../../sitio/sesion.js'
import { admin, credentials, ids, seed } from '../security/_actors.mjs'
import { loadConfig } from '../security/_env.mjs'
import { iniciar, startApp } from './_app.mjs'

const ROOT = fileURLToPath(new URL('../../', import.meta.url)), DIST = join(ROOT, 'dist')
const TIPOS = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2' }
const PORTAL = { CLIENT: 'cliente', WALKER_CO: 'app' }
const cfg = loadConfig()
let app, browser
before(async () => { await seed(); app = await startApp(); browser = await chromium.launch() }, { timeout: 180_000 })
after(async () => { await app?.stop(); await browser?.close() })

const casilla = (page) => page.getByRole('checkbox', { name: 'Mantener la sesión iniciada' })
async function entrar(page, actor, quedarse, base) {
  await page.goto(base + '/login')
  assert.equal(await casilla(page).isChecked(), false, 'on the web nobody ticks it for the person')
  if (quedarse) await casilla(page).check()
  const { email, password } = credentials(actor)
  await iniciar(page, email, password)
  await enPortal(page, actor)
}
async function enPortal(page, actor) {
  await page.waitForURL(`**/${PORTAL[actor]}`, { timeout: 60_000 })
  await page.getByRole('button', { name: 'Perfil', exact: true }).filter({ visible: true }).first().waitFor({ timeout: 60_000 })
}
async function salir(page) {
  await page.getByRole('button', { name: 'Perfil', exact: true }).filter({ visible: true }).first().click()
  await page.getByRole('button', { name: /Cerrar sesión/ }).filter({ visible: true }).first().click()
  await page.waitForURL('**/login', { timeout: 30_000 })
}
async function hasta(f, que, ms = 20_000) {
  for (const fin = Date.now() + ms; Date.now() < fin; await new Promise((r) => setTimeout(r, 250))) if (await f().catch(() => false)) return
  assert.fail(que)
}
// What stays on the device, whatever this tab answers to `localStorage`.
const equipo = (page) => page.evaluate(() => JSON.stringify({ ...window.__ddLocal }))
const uid = (page) => page.evaluate(() => globalThis.__ddUid())

test('S1, S3: unticked, the session is of the tab: it survives a reload, and the device and a new tab know nothing', async () => {
  const page = await app.newPage()
  await entrar(page, 'WALKER_CO', false, app.url)
  await hasta(async () => (await page.evaluate(() => JSON.stringify({ ...sessionStorage }))).includes('Rex'), 'the day was not stored in the tab')
  for (const dato of ['auth-token', ids.users.WALKER_CO, credentials('WALKER_CO').email, 'Rex']) assert.ok(!(await equipo(page)).includes(dato), `${dato} is on the device`)
  await page.reload()
  await enPortal(page, 'WALKER_CO')
  const otra = await page.context().newPage()
  await otra.goto(app.url + '/app')
  await otra.waitForURL('**/login', { timeout: 30_000 })
  assert.equal(await uid(otra), '')
  await page.close()
  assert.ok(!(await equipo(otra)).includes('Rex'))
  assert.deepEqual(await otra.evaluate(async () => (await indexedDB.databases()).map((d) => d.name).filter((n) => n === 'dd-mapa')), [])
  await otra.context().close()
})

test('S2, S7: ticked, a new tab opens the portal; signing out reaches the tabs that share the session and no other', async () => {
  const mia = await app.newPage(), context = mia.context()
  await entrar(mia, 'WALKER_CO', true, app.url)
  assert.ok((await equipo(mia)).includes('auth-token'))
  const hermana = await context.newPage()
  await hermana.goto(app.url + '/app')
  await enPortal(hermana, 'WALKER_CO')

  const deOtro = await context.newPage()
  await deOtro.addInitScript(() => sessionStorage.setItem('dd_temporal', '1')) // a tab that was at /login since before
  await deOtro.goto(app.url + '/login')
  await deOtro.waitForTimeout(1000)
  assert.equal(await uid(deOtro), '')
  const { email, password } = credentials('CLIENT')
  await iniciar(deOtro, email, password)
  await enPortal(deOtro, 'CLIENT')
  await mia.bringToFront()
  await mia.waitForTimeout(1500)
  assert.deepEqual([await uid(mia), await uid(hermana), await uid(deOtro)], [ids.users.WALKER_CO, ids.users.WALKER_CO, ids.users.CLIENT])

  await salir(mia)
  await hermana.waitForURL('**/login', { timeout: 30_000 })
  assert.equal(await uid(deOtro), ids.users.CLIENT, 'the tab of the other person goes on')
  assert.ok(deOtro.url().endsWith('/cliente'))
  await context.close()
})

test('S8: signing out leaves the other device as it was; a new password closes it', async () => {
  const page = await app.newPage()
  await entrar(page, 'CLIENT', false, app.url)
  const cliente = () => createClient(cfg.url, cfg.publishableKey, { auth: { persistSession: false, autoRefreshToken: false }, realtime: { transport: class {} } })
  const telefono = cliente()
  assert.equal((await telefono.auth.signInWithPassword(credentials('CLIENT'))).error, null)
  await salir(page)
  assert.equal((await telefono.auth.refreshSession()).error, null, 'the phone was signed out too')
  await page.context().close()

  const nuevo = { email: `sesion-${Date.now()}@example.com`, password: 'Clave-uno-1' }
  const { data } = await admin().auth.admin.createUser({ ...nuevo, email_confirm: true })
  try {
    const [uno, dos] = [cliente(), cliente()]
    for (const c of [uno, dos]) assert.equal((await c.auth.signInWithPassword(nuevo)).error, null)
    assert.equal((await uno.auth.updateUser({ password: 'Clave-dos-2' })).error, null)
    assert.notEqual((await dos.auth.refreshSession()).error, null, 'the other session outlived the old password')
    assert.equal((await uno.auth.refreshSession()).error, null)
  } finally { await admin().auth.admin.deleteUser(data.user.id) }
})

test('S1, S8: once the session is stored the box is gone, whatever failed after; and leaving does not wait for a dead network', async () => {
  const page = await app.newPage(), politica = '**/rest/v1/rpc/consentimiento_pendiente'
  await page.route(politica, (r) => r.fulfill({ status: 500, contentType: 'application/json', body: '{}' }))
  await page.goto(app.url + '/login')
  await casilla(page).check()
  const { email, password } = credentials('CLIENT')
  await iniciar(page, email, 'Otra-clave-1')
  await page.locator('.gerror').waitFor({ timeout: 30_000 })
  assert.equal(await casilla(page).isChecked(), true, 'nothing is stored yet: it can still be changed')
  await iniciar(page, email, password)
  await page.getByText('No pudimos verificar la política de datos').waitFor({ timeout: 30_000 })
  assert.equal(await uid(page), ids.users.CLIENT)
  assert.equal(await casilla(page).count(), 0, 'it would promise what it no longer decides')
  await page.unroute(politica)
  await iniciar(page, email, password)
  await enPortal(page, 'CLIENT')

  await vencer(page)
  await page.route(cfg.url + '/auth/v1/**', () => {}) // Wi-Fi without internet: nobody answers
  await salir(page)
  await hasta(async () => !(await equipo(page)).includes('auth-token'), 'the session is still on the device', 10_000)
  await page.context().close()
})

// ---- The published web ----
const WEB = 'https://sitio.prueba'
async function publicada() {
  const context = await browser.newContext({ serviceWorkers: 'block', locale: 'es-CO' }), estado = { caido: false, pedidos: [] }
  await context.route(WEB + '/**', async (route) => {
    const q = route.request(), { pathname } = new URL(q.url())
    if (pathname === '/sesion') {
      if (estado.caido) return route.abort()
      const r = await sitio.fetch(new Request(q.url(), { method: q.method(), headers: await q.allHeaders(), body: q.postData() }), { SUPABASE_URL: cfg.url, SUPABASE_PUBLISHABLE_KEY: cfg.publishableKey })
      estado.pedidos.push([q.method(), r.status])
      return route.fulfill({ status: r.status, headers: Object.fromEntries(r.headers), body: await r.text() })
    }
    const file = join(DIST, decodeURIComponent(pathname)), hit = file.startsWith(DIST) && existsSync(file) && statSync(file).isFile() ? file : join(DIST, 'index.html')
    return route.fulfill({ contentType: TIPOS[extname(hit)] || 'application/octet-stream', body: readFileSync(hit) })
  })
  return { context, estado, page: await context.newPage() }
}
const galletas = async (context) => (await context.cookies(WEB)).filter((c) => c.name.startsWith('__Host-Http-dd-'))
const vencer = (page) => page.evaluate(() => { const k = Object.keys({ ...localStorage }).find((x) => /^sb-.*-auth-token$/.test(x)); localStorage.setItem(k, JSON.stringify({ ...JSON.parse(localStorage.getItem(k)), expires_at: 1 })) })

test('S4, S6, S8: on the published web the token that lasts is only in a cookie no script reads, it renews there, and it goes with the session', { timeout: 300_000 }, async () => {
  const hecho = spawnSync('npm run build:pruebas', { cwd: ROOT, encoding: 'utf8', shell: true })
  assert.equal(hecho.status, 0, hecho.stdout + hecho.stderr)
  for (const [quedarse, letra, horas] of [[false, 't', 12], [true, 'k', 90 * 24]]) {
    const { context, estado, page } = await publicada()
    await entrar(page, 'WALKER_CO', quedarse, WEB)
    const [c, ...mas] = await galletas(context)
    assert.equal(mas.length, 0)
    assert.match(c.name, new RegExp(`^__Host-Http-dd-${letra}_[\\w-]{8}$`))
    const token = ({ value }) => value.slice(39) // after the clave and its dot
    assert.deepEqual([c.httpOnly, c.secure, c.sameSite, c.path, c.domain], [true, true, 'Strict', '/', 'sitio.prueba'])
    assert.ok(Math.abs(c.expires - Date.now() / 1000 - horas * 3600) < 300, `it lasts ${horas} hours`)
    const visible = () => page.evaluate(() => JSON.stringify([{ ...window.__ddLocal }, { ...sessionStorage }, document.cookie]))
    assert.ok(token(c).length >= 8)
    assert.ok(!(await visible()).includes(token(c)), 'a script can read the token that lasts')

    await vencer(page)
    await page.reload()
    await enPortal(page, 'WALKER_CO')
    await hasta(async () => (await galletas(context))[0].value !== c.value, 'the cookie was not renewed')
    assert.ok(!(await visible()).includes(token((await galletas(context))[0])))

    estado.caido = true // S6: the Worker does not answer: nobody is signed out and the queue stays
    await page.evaluate(() => localStorage.setItem('dd:outbox', '[{"kind":"rpc","name":"x","params":{},"uid":"otro","at":1}]'))
    await vencer(page)
    await page.reload()
    await enPortal(page, 'WALKER_CO')
    await page.waitForTimeout(4000)
    assert.equal(await uid(page), ids.users.WALKER_CO)
    assert.match(await page.evaluate(() => localStorage.getItem('dd:outbox')), /"name":"x"/)
    estado.caido = false
    await page.reload()
    await enPortal(page, 'WALKER_CO')
    await hasta(async () => (await page.evaluate(() => globalThis.__supa.auth.getSession())).data.session?.expires_at > Date.now() / 1000, 'it did not renew when the Worker came back')

    if (quedarse) { // without a signal the cookie waits for the next visit
      estado.caido = true
      await context.setOffline(true)
      await salir(page)
      const [queda, ...otras] = await galletas(context)
      assert.equal(otras.length, 0)
      assert.ok(!(await visible()).includes(queda.value.slice(0, 38)), 'what is left on the device would renew the session')
      await context.setOffline(false)
      estado.caido = false
      await page.reload()
    } else await salir(page)
    await hasta(async () => (await galletas(context)).length === 0, 'the cookie outlived the session')
    await hasta(async () => (await uid(page)) === '', 'the session outlived the sign-out')
    await context.close()
  }
})
