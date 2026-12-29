// Byte's island on the home (src/lib/isla.js): the next outing, the notice 15 minutes before, a dog named with HTML, and
// the small window that stays above the other programs. Production bundle under its real CSP, because the floating window
// inherits it. Fixtures of tenant A plus one throwaway dog with a walk today at 00:40; the clock of the browser is moved,
// always early in the day so the session never looks expired, and it runs at any hour.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { admin, credentials, day, ids, seed, writePrestaciones } from '../security/_actors.mjs'
import { dropDog, makeDog } from '../security/_attacks.mjs'
import { iniciar, startApp } from './_app.mjs'

const NOMBRE = '<img src=x onerror=window.__xss=1>', CORTO = '<img src=x onerror=wind…'
const PORTAL = { CLIENT: 'cliente', WALKER_CO: 'app', OFFICE: 'empresa' }
let app, perro, paseo

before(async () => {
  await seed()
  perro = await makeDog(ids.users.CLIENT, { history: false })
  assert.equal((await admin().from('perros').update({ nombre: NOMBRE }).eq('id', perro)).error, null)
  const { data } = await writePrestaciones({ negocio_id: ids.negocios.A, perro_id: perro, tipo: 'paseo', servicio_id: ids.servicios.paseoA, grupo_id: null, cuidador_id: ids.users.WALKER_CO, precio_aplicado: 20000, estado: 'programado', fecha: day(0), detalle: { hora: '00:40' } })
  paseo = data[0].id
  app = await startApp({ bundle: true })
}, { timeout: 180_000 })
after(async () => {
  if (perro) await dropDog(perro)
  await app?.stop()
})

// Signs in with the browser at 00:20 in Colombia. telefono = the size of a small phone, whose browser has no floating window.
async function loginAs(actor, { telefono = false } = {}) {
  const page = await app.newPage({ csp: true })
  if (telefono) await page.addInitScript(() => { delete globalThis.documentPictureInPicture })
  await page.addInitScript(() => { // everything the island says to a screen reader
    globalThis.__dicho = []
    new MutationObserver((cambios) => { for (const c of cambios) if (c.target.matches?.('.dd-isla [role=status]') && c.target.textContent) globalThis.__dicho.push(c.target.textContent.replaceAll('\u00a0', ' ')) }).observe(document, { subtree: true, childList: true })
  })
  await page.setViewportSize(telefono ? { width: 320, height: 640 } : { width: 1366, height: 768 })
  await page.clock.install({ time: new Date(`${day(0)}T00:20:00-05:00`) })
  await page.goto(`${app.url}/login`)
  const { email, password } = credentials(actor)
  await iniciar(page, email, password)
  await page.waitForURL(`**/${PORTAL[actor]}`, { timeout: 60_000 })
  return page
}
const dice = (page, texto) => page.locator('.dd-isla-texto').first().filter({ hasText: texto }).waitFor({ timeout: 30_000 })
const pildora = (ventana, nombre, abierta) => ventana.getByRole('button', { name: nombre, exact: true, expanded: abierta })
// Closed, the window says an hour and names nobody.
const cerrada = async (ventana, nombre) => {
  await pildora(ventana, nombre, false).waitFor({ timeout: 30_000 })
  assert.doesNotMatch(await ventana.evaluate(() => document.body.innerText), /img|Rex|paseo/)
}
const aviso = (page) => page.locator('.dd-isla-aviso').count()
const go = (page, name) => page.getByRole('button', { name, exact: true }).filter({ visible: true }).first().click()
// Nothing of a name became HTML, and nothing is wider than the screen.
const limpia = async (page) => {
  assert.equal(await page.evaluate(() => globalThis.__xss), undefined, 'the name of a dog ran as code')
  assert.equal(await page.locator('.dd-isla img').count(), 0)
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'the page is wider than the screen')
}

test('walker on a small phone: the next outing, then the countdown, in Spanish and English, and no floating window', async () => {
  const page = await loginAs('WALKER_CO', { telefono: true })
  await dice(page, `El paseo de ${CORTO} es hoy a las 00:40`)
  assert.equal(await aviso(page), 0)
  await limpia(page)
  assert.equal(await page.getByRole('button', { name: 'Mantener a la vista' }).count(), 0)
  await page.clock.fastForward('08:00')
  await dice(page, `El paseo de ${CORTO} es en 12 min`)
  assert.equal(await aviso(page), 1)
  await limpia(page)
  await go(page, 'Perfil')
  await page.getByRole('button', { name: 'Idioma: español' }).filter({ visible: true }).click()
  await go(page, 'Inicio')
  await dice(page, `The walk with ${CORTO} is in 12 min`)
  await page.context().close()
})

test('client: the floating window says the same, keeps itself up to date and closes on sign-out', async () => {
  const page = await loginAs('CLIENT')
  await dice(page, `El paseo de ${CORTO} es hoy a las 00:40`)
  await page.context().unrouteAll({ behavior: 'wait' }) // with a route set, Playwright never answers what a floating window asks for
  const abre = page.context().waitForEvent('page')
  await page.getByRole('button', { name: 'Mantener a la vista' }).click()
  const ventana = await abre
  await cerrada(ventana, 'Byte: Hoy 00:40')
  await ventana.waitForFunction(() => document.querySelector('byte-buddy')?.shadowRoot, null, { timeout: 15_000 }) // Byte's script, allowed by the CSP
  await pildora(ventana, 'Byte: Hoy 00:40', false).click()
  await dice(ventana, `El paseo de ${CORTO} es hoy a las 00:40`)
  await limpia(ventana)
  await pildora(ventana, 'Byte: Hoy 00:40', true).press('Enter') // with the keyboard too
  await cerrada(ventana, 'Byte: Hoy 00:40')
  await page.evaluate(() => { window.focus = () => { globalThis.__alFrente = true } })
  await pildora(ventana, 'Byte: Hoy 00:40', false).press('Enter')
  const flecha = ventana.getByRole('button', { name: 'Abrir DevDogs', exact: true })
  assert.equal(await flecha.locator('svg').count(), 1)
  assert.equal((await flecha.textContent()).trim(), '', 'an arrow, not a text')
  await flecha.click()
  assert.equal(await page.evaluate(() => globalThis.__alFrente), true, 'the app did not come forward')
  await page.getByRole('button', { name: 'Mantener a la vista' }).click() // again: the same one stays
  await page.waitForTimeout(500)
  assert.equal(ventana.isClosed(), false)
  assert.equal(page.context().pages().length, 2)

  await go(page, 'Agenda') // the island of the page is gone; the window goes on
  await page.clock.fastForward('08:00')
  await dice(ventana, `El paseo de ${CORTO} es en 12 min`)
  assert.equal(await aviso(ventana), 1)
  await pildora(ventana, 'Byte: En 12 min', true).click()
  await cerrada(ventana, 'Byte: En 12 min')

  const cierra = ventana.waitForEvent('close', { timeout: 30_000 })
  await go(page, 'Perfil')
  await page.getByRole('button', { name: /Cerrar sesión/ }).click()
  await cierra
  await page.waitForURL('**/login', { timeout: 30_000 })
  await page.context().close()
})

test('office: the next outing of the whole business, named, on the home and in the window, also on another week of the agenda', async () => {
  const page = await loginAs('OFFICE')
  await dice(page, `El paseo de ${CORTO} es hoy a las 00:40`)
  await limpia(page)
  await page.context().unrouteAll({ behavior: 'wait' })
  const abre = page.context().waitForEvent('page')
  await page.getByRole('button', { name: 'Mantener a la vista' }).click()
  const ventana = await abre
  await pildora(ventana, 'Byte: Hoy 00:40', false).click()
  await dice(ventana, `El paseo de ${CORTO} es hoy a las 00:40`)
  await go(page, 'Agenda')
  await page.getByRole('button', { name: 'Semana siguiente' }).click()
  await page.clock.fastForward('08:00')
  await dice(ventana, `El paseo de ${CORTO} es en 12 min`)
  await limpia(ventana)
  await page.context().close()
})

test('client: the notice is said once and stops when the walk is cancelled', async () => {
  const page = await loginAs('CLIENT')
  await dice(page, `El paseo de ${CORTO} es hoy a las 00:40`)
  await page.clock.fastForward('08:00')
  await dice(page, `El paseo de ${CORTO} es en 12 min`)
  await page.clock.fastForward('02:00')
  await dice(page, `El paseo de ${CORTO} es en 10 min`)
  await page.waitForFunction(() => globalThis.__dicho.length > 0, null, { timeout: 15_000 })
  assert.deepEqual(await page.evaluate(() => globalThis.__dicho), [`El paseo de ${CORTO} es en 12 min`])
  assert.equal((await admin().from('prestaciones').update({ estado: 'cancelado' }).eq('id', paseo)).error, null)
  await page.clock.fastForward('06:00')
  await dice(page, 'El paseo de Rex es hoy a las 08:00') // the walk of the fixtures
  assert.equal(await aviso(page), 0)
  await page.context().close()
})
