// Signing in without the mouse (docs/sdd/TASK-044.md, DC-4). The server is a double: no request leaves this computer.
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { abrir } from './_fotos.mjs'

let ui
before(async () => { ui = await abrir() }, { timeout: 60_000 })
after(() => ui?.cerrar())

const enFoco = (page) => page.evaluate(() => document.activeElement?.getAttribute('aria-label') || '')
const pasaA = (page, campo) => page.waitForFunction((c) => document.activeElement?.getAttribute('aria-label') === c, campo, { timeout: 3000 }) // in the next frame
const entrar = async (responder, { dedo = false } = {}) => {
  const page = await ui.pagina(dedo ? 'telefono' : 'escritorio')
  const pedidos = []
  await page.route('**/auth/v1/token*', async (r) => { pedidos.push(r.request().postDataJSON()); await responder(r) })
  if (dedo) await page.addInitScript(() => { const m = window.matchMedia.bind(window); window.matchMedia = (q) => /pointer: ?fine/.test(q) ? { matches: false } : m(q) })
  await page.goto(ui.url + '/login')
  await page.getByLabel('Correo', { exact: true }).waitFor()
  if (dedo) await page.waitForTimeout(500)
  else await pasaA(page, 'Correo')
  return { page, pedidos, boton: page.locator('.gbar-cta') }
}
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }
const rechaza = async (r) => {
  if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: CORS })
  await new Promise((ok) => setTimeout(ok, 500))
  await r.fulfill({ status: 400, headers: CORS, json: { code: 'invalid_credentials', error_code: 'invalid_credentials', msg: 'Invalid login credentials' } })
}

test('DC-4: ready to type on a computer; a phone does not open its keyboard over the page', async () => {
  await (await entrar(rechaza)).page.context().close() // entrar waits for it
  const { page: tel } = await entrar(rechaza, { dedo: true })
  assert.equal(await enFoco(tel), '')
  await tel.context().close()
})

test('DC-4: Enter signs in once, says it is on its way, and a refusal leaves it ready to try again', async () => {
  const { page, pedidos, boton } = await entrar(rechaza)
  await page.keyboard.type('ana@correo.com')
  await page.keyboard.press('Enter')
  await pasaA(page, 'Contraseña')
  assert.equal(pedidos.length, 0, 'without a password Enter goes to it')
  await page.keyboard.type('mala')
  await page.keyboard.press('Enter')
  await page.keyboard.press('Enter')
  await page.getByRole('button', { name: 'Entrando…' }).waitFor({ timeout: 400 })
  assert.equal(await boton.isDisabled(), true)
  const aviso = page.getByRole('alert').filter({ hasText: 'Correo o contraseña incorrectos.' })
  await aviso.waitFor({ timeout: 3000 })
  assert.equal(pedidos.length, 1, 'two Enters, one request')
  await pasaA(page, 'Contraseña')
  assert.deepEqual([await boton.isEnabled(), await boton.innerText()], [true, 'Entrar'])
  await page.keyboard.type('x')
  await aviso.waitFor({ state: 'detached', timeout: 1000 })
  await page.getByLabel('Correo', { exact: true }).focus()
  await page.keyboard.press('Enter') // the same answer again is said again
  await aviso.waitFor({ timeout: 3000 })
  await pasaA(page, 'Contraseña')
  assert.equal(pedidos.length, 2)
  await page.context().close()
})

test('DC-4: without connection it says so in Spanish and can be tried again', async () => {
  const { page, boton } = await entrar((r) => r.abort())
  await page.keyboard.type('ana@correo.com')
  await page.getByLabel('Contraseña', { exact: true }).fill('buena')
  await boton.click()
  await page.getByRole('alert').filter({ hasText: 'No pudimos conectar. Revisa tu conexión e intenta de nuevo.' }).waitFor({ timeout: 5000 })
  assert.equal(await boton.isEnabled(), true)
  await page.context().close()
})
