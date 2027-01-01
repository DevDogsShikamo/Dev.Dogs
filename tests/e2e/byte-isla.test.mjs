// Byte's island on the home (src/lib/isla.js): the next outing, the notice 15 minutes before, a dog named with HTML; and the
// island of the desktop program (src-tauri/isla, docs/sdd/TASK-043.md), opened here as a second page that talks with the first.
// Production bundle under its real CSP. Fixtures of tenant A plus one throwaway dog with a walk today at 00:40; the clock of the
// browser is moved, always early in the day so the session never looks expired, and it runs at any hour.
import { execFileSync } from 'node:child_process'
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
  execFileSync(process.execPath, ['scripts/isla.mjs']) // what the program adds to the same pages
}, { timeout: 180_000 })
after(async () => {
  if (perro) await dropDog(perro)
  await app?.stop()
})

// Signs in with the browser at 00:20 in Colombia. telefono = the size of a small phone. programa = as the desktop program.
async function loginAs(actor, { telefono = false, programa = false, guardada = true } = {}) {
  const page = await app.newPage({ csp: true })
  if (programa) await page.addInitScript(() => { globalThis.isTauri = true })
  await page.addInitScript(() => { // everything the island says to a screen reader
    globalThis.__dicho = []
    new MutationObserver((cambios) => { for (const c of cambios) if (c.target.matches?.('.dd-isla [role=status]') && c.target.textContent) globalThis.__dicho.push(c.target.textContent.replaceAll('\u00a0', ' ')) }).observe(document, { subtree: true, childList: true })
  })
  await page.setViewportSize(telefono ? { width: 320, height: 640 } : { width: 1366, height: 768 })
  await page.clock.install({ time: new Date(`${day(0)}T00:20:00-05:00`) })
  await page.goto(`${app.url}/login`)
  if (!guardada) await page.getByRole('checkbox', { name: 'Mantener la sesión iniciada' }).uncheck() // the programs start with it ticked
  const { email, password } = credentials(actor)
  await iniciar(page, email, password)
  await page.waitForURL(`**/${PORTAL[actor]}`, { timeout: 60_000 })
  return page
}
const dice = (page, texto) => page.locator('.dd-isla-texto').first().filter({ hasText: texto }).waitFor({ timeout: 30_000 })
// The program's island, closed: it tells an hour, only to a screen reader, and names nobody.
const pildora = (isla, nombre) => isla.getByRole('button', { name: nombre, exact: true, expanded: false })
const cerrada = async (isla, nombre) => {
  await pildora(isla, nombre).waitFor({ timeout: 30_000 })
  assert.equal((await isla.evaluate(() => document.body.innerText)).trim(), '')
}
const brilla = (isla) => isla.locator('byte-buddy[mode=isla]').evaluate((b) => getComputedStyle(b).filter !== 'none')
const tarjeta = (isla) => isla.locator('byte-buddy[mode=isla-abierta]')
// IS-7: what is seen is what the app says, never the walk of the component's example.
const sinEjemplo = async (isla) => {
  assert.equal(await isla.locator('byte-buddy .map').isVisible(), false)
  assert.doesNotMatch(await isla.locator('byte-buddy .panel').innerText(), /Max|Laura|Estimado|km/)
}
async function abrirIsla(page) {
  const isla = await page.context().newPage()
  const errores = []
  isla.on('pageerror', (e) => errores.push(e.message)).on('console', (m) => { if (m.type() === 'error') errores.push(m.text()) })
  await isla.clock.install({ time: new Date(`${day(0)}T00:20:00-05:00`) })
  await isla.setViewportSize({ width: 824, height: 366 })
  await isla.goto(`${app.url}/isla.html`)
  return { isla, errores, titulo: isla.locator('byte-buddy h2'), detalle: isla.locator('byte-buddy .ttl p'), marca: isla.locator('byte-buddy .tag') }
}
const plano = (s) => s.replaceAll('\u00a0', ' ')
const aviso = (page) => page.locator('.dd-isla-aviso').count()
const go = (page, name) => page.getByRole('button', { name, exact: true }).filter({ visible: true }).first().click()
// Nothing of a name became HTML, and nothing is wider than the screen.
const limpia = async (page) => {
  assert.equal(await page.evaluate(() => globalThis.__xss), undefined, 'the name of a dog ran as code')
  assert.equal(await page.locator('.dd-isla img').count(), 0)
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'the page is wider than the screen')
}

test('walker on a small phone: the next outing, then the countdown, in Spanish and English, and no window of its own', async () => {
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
  await page.getByRole('button', { name: 'Idioma y letra' }).filter({ visible: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'English' }).click()
  await page.locator('html[lang=en]').waitFor()
  await go(page, 'Home')
  await dice(page, `The walk with ${CORTO} is in 12 min`)
  await page.context().close()
})

test('IS-1, IS-2: the island of the program says the same, opens with a click, keeps up and is emptied on sign-out', async () => {
  const page = await loginAs('CLIENT', { programa: true })
  await dice(page, `El paseo de ${CORTO} es hoy a las 00:40`)
  assert.equal(await page.getByRole('button', { name: 'Mantener a la vista' }).count(), 0, 'that one is of the phone')
  const { isla, errores, titulo, detalle, marca } = await abrirIsla(page)
  await cerrada(isla, 'Byte: Hoy 00:40')
  await pildora(isla, 'Byte: Hoy 00:40').click()
  assert.equal(await isla.title(), 'Byte abierta')
  await titulo.filter({ hasText: `El paseo de ${CORTO}` }).waitFor()
  assert.equal(plano(await detalle.textContent()), 'Hoy 00:40')
  assert.equal(await marca.isVisible(), false)
  await sinEjemplo(isla)
  assert.equal(await isla.locator('img').count(), 0)
  assert.equal(await isla.evaluate(() => globalThis.__xss), undefined, 'the name of a dog ran as code')
  assert.ok(await isla.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.documentElement.scrollHeight <= innerHeight), 'the card is larger than its window')
  await isla.getByRole('button', { name: 'Cerrar la isla' }).click()
  await cerrada(isla, 'Byte: Hoy 00:40')
  assert.equal(await isla.title(), 'Byte')
  await pildora(isla, 'Byte: Hoy 00:40').press('Enter') // with the keyboard too, and the focus goes with it
  await tarjeta(isla).waitFor()
  await isla.keyboard.press('Escape')
  await cerrada(isla, 'Byte: Hoy 00:40')
  await isla.keyboard.press('Enter')
  await tarjeta(isla).waitFor()
  await isla.getByRole('button', { name: 'Abrir la app de DevDogs', exact: true }).click()
  assert.equal(await isla.title(), 'Byte app')
  await cerrada(isla, 'Byte: Hoy 00:40')
  assert.equal(await brilla(isla), false)

  await go(page, 'Agenda') // the island of the page is gone; the other one goes on. The clock is one for both windows
  await page.clock.fastForward('08:00')
  await pildora(isla, 'Byte: En 12 min').waitFor({ timeout: 30_000 })
  assert.equal(await brilla(isla), true, 'closed, a notice is seen')
  await pildora(isla, 'Byte: En 12 min').click()
  await marca.filter({ hasText: 'En 12 min' }).waitFor()

  await go(page, 'Perfil')
  await page.getByRole('button', { name: /Cerrar sesión/ }).click()
  await titulo.filter({ hasText: 'Entra a DevDogs y te cuento qué hay hoy.' }).waitFor({ timeout: 5_000 })
  assert.doesNotMatch(await isla.evaluate(() => document.body.outerHTML + document.querySelector('byte-buddy').shadowRoot.textContent), /img|Rex/)
  await sinEjemplo(isla)
  await page.waitForURL('**/login', { timeout: 30_000 })
  assert.deepEqual(errores, [])
  await page.context().close()
})

test('IS-2: office, on another week of the agenda; and when the app stops answering the island is emptied by itself', async () => {
  const page = await loginAs('OFFICE', { programa: true })
  await dice(page, `El paseo de ${CORTO} es hoy a las 00:40`)
  await limpia(page)
  const { isla, titulo } = await abrirIsla(page)
  await go(page, 'Agenda')
  await page.getByRole('button', { name: 'Semana siguiente' }).click()
  await isla.clock.runFor(20_000)
  await pildora(isla, 'Byte: Hoy 00:40').click()
  await titulo.filter({ hasText: `El paseo de ${CORTO}` }).waitFor()
  await page.goto('about:blank')
  await isla.clock.runFor(41_000)
  await titulo.filter({ hasText: 'Entra a DevDogs y te cuento qué hay hoy.' }).waitFor()
  await sinEjemplo(isla)
  await isla.keyboard.press('Escape')
  await pildora(isla, 'Byte').waitFor()
  await page.context().close()
})

test('IS-3: closing the window ends the session that is not kept, and only that one', async () => {
  const page = await loginAs('CLIENT', { programa: true, guardada: false })
  assert.equal(await page.evaluate(() => sessionStorage.getItem('dd_temporal')), '1')
  await page.evaluate(() => globalThis.__ddCerrada())
  await page.waitForURL('**/login', { timeout: 30_000 })
  assert.equal(await page.evaluate(() => globalThis.__ddUid()), '')
  await page.getByRole('checkbox', { name: 'Mantener la sesión iniciada' }).check()
  const { email, password } = credentials('CLIENT')
  await iniciar(page, email, password)
  await page.waitForURL('**/cliente', { timeout: 60_000 })
  await page.evaluate(() => globalThis.__ddCerrada())
  await page.waitForTimeout(1500)
  assert.ok(page.url().endsWith('/cliente'))
  assert.notEqual(await page.evaluate(() => globalThis.__ddUid()), '')
  await page.context().close()
})

test('IS-5: a browser offers no window for Byte', async () => {
  const page = await loginAs('CLIENT')
  await dice(page, 'El paseo de')
  assert.equal(await page.getByRole('button', { name: /Mantener a la vista|Byte/ }).count(), 0)
  await page.context().close()
})

const nombres = ['Byte a la vista', 'No mostrar a Byte']
for (const actor of ['OFFICE', 'CLIENT', 'WALKER_CO']) {
  test(`BY-1, BY-2: ${actor} has no Byte on the computer until it is chosen; it is told to the program, and stays after signing out`, async () => {
    const page = await loginAs(actor, { programa: true })
    await page.evaluate(() => { globalThis.__ordenes = []; new MutationObserver(() => { if (/byte/.test(document.title)) __ordenes.push(document.title) }).observe(document.querySelector('title'), { childList: true, characterData: true, subtree: true }) })
    const opcion = (n) => page.getByRole('group', { name: 'Byte' }).getByRole('button', { name: nombres[n], exact: true })
    const elegida = async (n) => { for (const k of [0, 1]) await page.waitForFunction(([t, si]) => [...document.querySelectorAll('.dd-isla-fila .dd-gchip')].find((b) => b.textContent === t)?.classList.contains('on') === si, [nombres[k], k === n]) }
    const pasa = () => page.clock.runFor(400) // the clock of the browser is the one of the test
    await elegida(1)
    await opcion(0).click()
    await pasa()
    await elegida(0)
    for (const n of [1, 0, 1]) await opcion(n).click() // three in a row
    await pasa()
    await elegida(1)
    assert.equal(await page.evaluate(() => __ordenes.at(-1)), 'DevDogs: byte no|Abrir DevDogs|Byte a la vista|No mostrar a Byte|Salir')
    assert.doesNotMatch(await page.title(), /DevDogs: /)
    await page.evaluate(() => globalThis.__ddByte('vista')) // the menu of the program
    await pasa()
    await elegida(0)
    await go(page, 'Perfil')
    await page.getByRole('button', { name: /Cerrar sesión/ }).click()
    await page.waitForFunction(() => location.pathname === '/login' && !globalThis.__ordenes, null, { timeout: 30_000 }) // the page starts again
    assert.equal(await page.evaluate(() => localStorage.getItem('dd_byte')), 'vista')
    await page.context().close()
  })
}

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
