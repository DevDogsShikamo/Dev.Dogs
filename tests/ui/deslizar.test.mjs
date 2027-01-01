// What the wheel and the touchpad may move: only what has more to show.
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { TAMANOS, abrir } from './_fotos.mjs'

let ui
before(async () => { ui = await abrir() }, { timeout: 60_000 })
after(() => ui?.cerrar())

const entrar = async (page, ruta) => {
  await page.goto(ui.url + ruta)
  await page.locator('.muten-outlet > *').first().waitFor({ timeout: 15_000 })
  await page.addStyleTag({ content: '#boot{display:none!important} *{animation:none!important}' })
}

test('D1: a page that fits does not scroll, with or without a notice above it', async () => {
  for (const tamano of Object.keys(TAMANOS)) {
    const page = await ui.pagina(tamano)
    for (const ruta of ['/catalogo', '/manual']) {
      await entrar(page, ruta)
      const alto = () => page.evaluate(() => [document.documentElement.scrollHeight, innerHeight])
      await page.addStyleTag({ content: '.dd-content > *{display:none!important}' }) // the catalogue, left without content
      const [solo, ventana] = await alto()
      await page.evaluate(() => { const aviso = document.createElement('div'); aviso.className = 'mu-stack dd-polbar'; aviso.textContent = 'Aviso'; document.querySelector('.frame').prepend(aviso) })
      assert.deepEqual([solo, (await alto())[0]], [ventana, ventana], `${tamano} ${ruta}`)
    }
    await page.context().close()
  }
})

test('D2: with a sheet open, the page behind stays still', async () => {
  const page = await ui.pagina('escritorio')
  await entrar(page, '/catalogo')
  const hoja = page.locator('.dd-cal-scrim.ui-quieta').first()
  await hoja.waitFor()
  await hoja.evaluate((e) => e.classList.remove('ui-quieta'))
  const { width, height } = TAMANOS.escritorio
  for (const [x, y] of [[width / 2, height - 40], [20, 20]]) { // the sheet, and the dark around it
    await page.mouse.move(x, y)
    await page.mouse.wheel(0, 3000)
    await page.waitForTimeout(200)
    assert.equal(await page.evaluate(() => scrollY), 0)
  }
  await page.context().close()
})

test('D3: in the desktop program the window does not stretch at the edges; the web and the phone keep their gestures', async () => {
  for (const [programa, esperado] of [[true, 'none'], [false, 'auto']]) {
    const page = await ui.pagina('escritorio')
    if (programa) await page.addInitScript(() => { window.isTauri = true })
    await entrar(page, '/login')
    assert.equal(await page.evaluate(() => getComputedStyle(document.documentElement).overscrollBehavior), esperado)
    await page.context().close()
  }
})
