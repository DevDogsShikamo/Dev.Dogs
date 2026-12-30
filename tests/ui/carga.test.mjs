// The start screen (docs/sdd/TASK-044.md, DC-2 and DC-3): it covers the page until it can be used, and never for ever.
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { abrir } from './_fotos.mjs'

let ui
before(async () => { ui = await abrir() }, { timeout: 60_000 })
after(() => ui?.cerrar())

const tapa = (page) => page.evaluate(() => !!document.elementFromPoint(innerWidth / 2, innerHeight / 2)?.closest('#boot'))
const seVa = (page) => page.waitForFunction(() => getComputedStyle(document.getElementById('boot')).visibility === 'hidden', null, { timeout: 3000 })
const entrar = async (opciones = {}) => {
  const page = await ui.pagina('escritorio', opciones)
  if (opciones.programa) await page.addInitScript(() => { window.isTauri = true })
  if (opciones.sin) await page.route(opciones.sin, (r) => r.abort())
  if (opciones.reloj) await page.clock.install()
  await page.goto(ui.url + '/login')
  return page
}

test('DC-2: it covers the page while its data is being read, for a second at least, and then goes', async () => {
  const page = await entrar({ programa: true })
  await seVa(page)
  await page.evaluate(() => { document.querySelector('.muten-outlet').insertAdjacentHTML('beforeend', '<div class="skel-col" id="leyendo"></div>'); window.__ddCarga() })
  await page.evaluate(() => { window.escrito = 0; new MutationObserver((m) => { window.escrito += m.length }).observe(document.querySelector('#boot p'), { childList: true }) })
  await page.waitForTimeout(1700)
  assert.equal(await tapa(page), true, 'a list is still being read')
  assert.equal(await page.evaluate(() => window.escrito), 0, 'a screen reader would say the line again and again')
  await page.evaluate(() => document.getElementById('leyendo').remove())
  await seVa(page)
  await page.evaluate(() => window.__ddCarga())
  await page.waitForTimeout(600)
  assert.equal(await tapa(page), true, 'the page is ready, but it does not blink')
  await seVa(page)
  await page.context().close()
})

test('DC-2: a list that never comes does not leave the page covered', async () => {
  const page = await entrar()
  await seVa(page)
  await page.clock.install()
  await page.evaluate(() => { document.querySelector('.muten-outlet').insertAdjacentHTML('beforeend', '<div class="skel-col"></div>'); window.__ddCarga() })
  await page.clock.runFor(5500)
  assert.equal(await tapa(page), true)
  await page.clock.runFor(700)
  await seVa(page)
  await page.context().close()
})

test('DC-2: an app that does not start says so and can be tried again', async () => {
  const page = await entrar({ sin: /assets\/boot\.js/, reloj: true })
  assert.equal(await page.getByRole('button', { name: 'Reintentar' }).isVisible(), false)
  await page.clock.runFor(6200)
  await page.getByText('Está tardando más de lo normal. Revisa tu conexión.').waitFor({ timeout: 2000 })
  await page.evaluate(() => document.getAnimations().forEach((a) => { a.currentTime = 9000 }))
  assert.equal(await tapa(page), true, 'never an empty window')
  await page.unroute(/assets\/boot\.js/)
  await page.getByRole('button', { name: 'Reintentar' }).click()
  await page.getByLabel('Correo').waitFor()
  await page.clock.runFor(1200)
  await seVa(page)
  await page.context().close()
})

test('DC-2: without boot.js the page uncovers itself', async () => {
  const page = await entrar({ sin: /\d\/boot\.js/ })
  assert.equal(await tapa(page), true)
  await page.evaluate(() => document.getElementById('boot').getAnimations().forEach((a) => { a.currentTime = 8500 }))
  await seVa(page)
  await page.context().close()
})

test('DC-3: the apps say something useful while they load, and only what is true there', async () => {
  const dicho = async (opciones) => {
    const page = await entrar(opciones)
    const frases = new Set()
    for (let n = 0; n < 25; n++) frases.add(await page.evaluate(() => { window.__ddCarga(); return document.querySelector('#boot p').textContent }))
    await page.context().close()
    return [...frases]
  }
  const programa = await dicho({ programa: true }), telefono = await dicho({ app: true })
  for (const f of [...programa, ...telefono]) assert.ok(f && f.split(' ').length <= 9, f)
  assert.ok(programa.length > 1 && programa.some((f) => /(Ctrl|Cmd) K/.test(f)), programa.join('|'))
  assert.ok(telefono.length > 1 && !telefono.some((f) => /Ctrl|Cmd|Esc\b|Alt/.test(f)), telefono.join('|'))
  assert.deepEqual(await dicho({}), [''], 'the web says nothing')
})
