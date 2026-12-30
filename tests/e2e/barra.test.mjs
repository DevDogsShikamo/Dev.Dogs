// The bar of the desktop program with an account of each role (docs/sdd/TASK-045.md: A2, BA-2 to BA-4).
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { credentials, seed } from '../security/_actors.mjs'
import { iniciar, startApp } from './_app.mjs'

// Whose portal it is, a section that is not the home, and what their notices are called (an employed walker has none).
const ROLES = { OWNER: ['empresa', 'Servicios', 'Notificaciones'], OFFICE: ['empresa', 'Perros', 'Notificaciones'], WALKER_CO: ['app', 'Grupos', null], CLIENT: ['cliente', 'Tienda', 'Novedades'] }
let app
before(async () => { await seed(); app = await startApp() }, { timeout: 180_000 })
after(() => app?.stop())

const boton = (page, nombre) => page.locator('.frame > .dd-barra').getByLabel(nombre, { exact: true })
// The arrows are read a moment after the section changes.
const gris = (page, nombre) => page.waitForFunction((n) => document.querySelector(`.frame > .dd-barra [aria-label="${n}"]`).disabled, nombre, { timeout: 5_000 })
const abierta = (page, nombre) => page.waitForFunction((n) => document.querySelector('.dd-side .dd-on')?.textContent.trim() === n, nombre, { timeout: 15_000 })
const ir = async (page, nombre) => { await page.locator('.dd-side .dd-lnk').filter({ hasText: nombre }).click(); await abierta(page, nombre) }
async function entrar(page, actor) {
  const { email, password } = credentials(actor)
  await iniciar(page, email, password)
  await page.waitForURL(`**/${ROLES[actor][0]}`, { timeout: 60_000 })
  await page.waitForFunction(() => getComputedStyle(document.getElementById('boot')).visibility === 'hidden', null, { timeout: 20_000 })
}

for (const [actor, [, seccion, avisos]] of Object.entries(ROLES)) {
  test(`${actor}: goes back and forward through what was visited, and opens the notices from any section`, { timeout: 120_000 }, async () => {
    const page = await app.newPage()
    await page.addInitScript(() => { globalThis.isTauri = true })
    await page.goto(app.url + '/login')
    await entrar(page, actor)
    const [inicio, segunda] = (await page.locator('.dd-side .dd-lnk').allInnerTexts()).map((s) => s.trim())
    await gris(page, 'Atrás') // the sign-in page is not a step

    await ir(page, segunda)
    await ir(page, seccion)
    const portal = await page.locator('.dd-app').elementHandle()
    await boton(page, 'Atrás').click()
    await abierta(page, segunda)
    await page.evaluate(() => history.back()) // what the side button of the mouse and Alt+left do
    await abierta(page, inicio)
    await gris(page, 'Atrás')
    await boton(page, 'Adelante').click()
    await abierta(page, segunda)
    assert.equal(await portal.evaluate((e) => e.isConnected), true, 'the portal was drawn again, and read again')
    await ir(page, seccion)
    await gris(page, 'Adelante')

    // The manual, and back to where one was.
    await boton(page, 'Ayuda').click()
    await page.waitForURL('**/manual')
    await page.waitForTimeout(200)
    assert.equal(await boton(page, 'Bandeja de entrada').count(), 0, 'nothing to open there')
    await boton(page, 'Atrás').click()
    await abierta(page, seccion)

    const bandeja = boton(page, 'Bandeja de entrada')
    if (!avisos) assert.equal(await bandeja.count(), 0)
    else {
      const hoja = page.locator('.dd-cal-sheet').filter({ has: page.getByRole('heading', { name: avisos, exact: true }) })
      await bandeja.click()
      await hoja.waitFor()
      assert.equal((await page.locator('.dd-side .dd-on').innerText()).trim(), seccion, 'without leaving the section')
      await bandeja.click()
      await hoja.waitFor({ state: 'detached' })
      await bandeja.click()
      await hoja.waitFor()
      await boton(page, 'Ayuda').click() // left open, it is not there on the way back
      await page.waitForURL('**/manual')
      await boton(page, 'Atrás').click()
      await abierta(page, seccion)
      assert.equal(await hoja.count(), 0)
    }
    await page.context().close()
  })
}

test('BA-3: signed out, and as another person in the same window, nothing of the one before comes back', { timeout: 120_000 }, async () => {
  const page = await app.newPage()
  await page.addInitScript(() => { globalThis.isTauri = true })
  await page.goto(app.url + '/login')
  await entrar(page, 'OWNER')
  for (const s of ['Servicios', 'Reportes', 'Perfil']) await ir(page, s)
  await page.getByRole('button', { name: /Cerrar sesión/ }).click()
  await page.waitForURL('**/login')
  await page.getByPlaceholder('tu@correo.com').waitFor()
  // The page starts again when the server has closed the session: until then the arrows are of the one who left.
  await page.waitForFunction(() => ['Atrás', 'Adelante'].every((n) => document.querySelector(`.frame > .dd-barra [aria-label="${n}"]`)?.disabled), null, { timeout: 10_000 })

  await entrar(page, 'OFFICE')
  assert.equal(await boton(page, 'Atrás').isDisabled(), true)
  for (let n = 0; n < 2; n++) { // not even with the side button of the mouse, which knows no limit
    await page.evaluate(() => history.back())
    await page.waitForTimeout(700)
    await abierta(page, 'Inicio')
  }
  assert.equal(await page.getByRole('heading', { name: 'Reportes' }).count(), 0)
  await page.context().close()
})
