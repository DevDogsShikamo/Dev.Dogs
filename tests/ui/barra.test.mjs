// The bar at the top of the desktop program (docs/sdd/TASK-045.md), in a browser that says it is the program.
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { TAMANOS, abrir } from './_fotos.mjs'

let ui
before(async () => { ui = await abrir() }, { timeout: 60_000 })
after(() => ui?.cerrar())

const programa = async (tamano = 'escritorio', aparte = () => {}) => {
  const page = await ui.pagina(tamano)
  await page.addInitScript(() => { window.isTauri = true })
  await page.addInitScript(aparte)
  return page
}
const entrar = async (page, ruta) => {
  await page.goto(ui.url + ruta)
  await page.locator('.muten-outlet > *').first().waitFor({ timeout: 15_000 })
}
const sinCarga = (page) => page.addStyleTag({ content: '#boot{display:none!important}' })
const boton = (page, nombre) => page.locator('.frame > .dd-barra').getByLabel(nombre, { exact: true })
const en = (page, ruta) => page.waitForURL((u) => u.pathname === ruta)

test('BA-1: the web and the phone have no bar, their arrows are untouched and the page is where it was', async () => {
  for (const app of [false, true]) {
    const page = await ui.pagina('escritorio', { app })
    await entrar(page, '/login')
    const visto = await page.evaluate(() => ({
      barra: document.querySelectorAll('.dd-barra').length, pasos: typeof window.__ddPasos, estado: history.state, lienzo: getComputedStyle(document.querySelector('.dd-lienzo')).display, arriba: document.querySelector('.glogin').getBoundingClientRect().y,
    }))
    assert.deepEqual({ ...visto, estado: visto.estado?.seccion }, { barra: 0, pasos: 'undefined', estado: undefined, lienzo: 'contents', arriba: 0 })
    await page.context().close()
  }
})

test('BA-2: the arrows go back and forward, are grey at the ends, and a new page forgets the ones ahead', async () => {
  const page = await programa()
  await entrar(page, '/login')
  await sinCarga(page)
  const grises = () => page.waitForTimeout(100).then(async () => [await boton(page, 'Atrás').isDisabled(), await boton(page, 'Adelante').isDisabled()])
  assert.deepEqual(await grises(), [true, true])
  await boton(page, 'Ayuda').click()
  await en(page, '/manual')
  assert.deepEqual(await grises(), [false, true])
  await boton(page, 'Atrás').click()
  await en(page, '/login')
  assert.deepEqual(await grises(), [true, false])
  await page.getByRole('link', { name: /Regístrate|Crear cuenta/ }).first().click()
  await en(page, '/signup')
  assert.deepEqual(await grises(), [false, true])
  await page.context().close()
})

test('BA-4: signed out there is no tray', async () => {
  const page = await programa()
  for (const ruta of ['/login', '/manual']) {
    await entrar(page, ruta)
    await page.waitForTimeout(200)
    assert.equal(await boton(page, 'Bandeja de entrada').count(), 0, ruta)
  }
  await page.context().close()
})

test('BA-5, BA-6: the buttons of the window are over the start screen and over a dialog, and each says its order and nothing else', async () => {
  const page = await programa('escritorio', () => {
    window.dichos = []
    performance.now = () => 0 // the start screen stays until it is taken away
    new MutationObserver(() => { if (window.dichos.at(-1) !== document.title) window.dichos.push(document.title) }).observe(document, { childList: true, subtree: true, characterData: true })
  })
  await entrar(page, '/catalogo')
  assert.equal(await page.evaluate(() => document.getElementById('boot').className), '', 'the start screen is still there')
  await boton(page, 'Minimizar').click({ timeout: 700 })
  await sinCarga(page)
  await page.waitForTimeout(200)
  await page.locator('.dd-cal-scrim.ui-quieta').first().evaluate((e) => e.classList.remove('ui-quieta'))
  const { y } = await page.locator('.dd-cal-scrim:not(.ui-quieta)').boundingBox()
  assert.equal(y, 36, 'the dark of a dialog starts under the bar')
  await boton(page, /Maximizar|Restaurar/).click()
  await page.waitForTimeout(200)
  await boton(page, 'Cerrar ventana').click()
  await page.waitForFunction(() => window.dichos.includes('DevDogs: cerrar') && !document.title.startsWith('DevDogs: '))
  const dichos = await page.evaluate(() => window.dichos.filter(Boolean))
  // When it opens it also says the words of the program's menu (docs/sdd/TASK-050.md, L-3).
  assert.deepEqual(dichos.filter((t) => t.startsWith('DevDogs: ') && !t.startsWith('DevDogs: byte ')), ['DevDogs: minimizar', 'DevDogs: agrandar', 'DevDogs: cerrar'])
  assert.ok(!dichos.at(-1).startsWith('DevDogs: '), 'the page keeps its own title')
  await page.context().close()
})

test('BA-5: two quick presses give one order, and the page has its title again', async () => {
  const page = await programa()
  await entrar(page, '/login')
  await sinCarga(page)
  const quedo = await page.evaluate(async () => {
    const b = document.querySelector('.frame > .dd-barra [aria-label=Minimizar]')
    b.click(); b.click()
    await new Promise((ok) => setTimeout(ok, 400))
    return document.title
  })
  assert.equal(quedo, 'Entrar | DevDogs')
  await page.context().close()
})

test('BA-7: every page starts under the bar, fills what is left and scrolls only when it has more; the bar stays', async () => {
  for (const tamano of Object.keys(TAMANOS)) {
    const page = await programa(tamano)
    for (const ruta of ['/login', '/manual', '/signup', '/catalogo', '/politicas', '/']) {
      await entrar(page, ruta)
      await sinCarga(page)
      const m = await page.evaluate(async () => {
        await document.fonts.ready
        const l = document.querySelector('.dd-lienzo'), caja = (s) => document.querySelector(s).getBoundingClientRect()
        l.scrollTo({ top: 1e6, behavior: 'instant' })
        const bajado = l.scrollTop
        return { barra: caja('.frame > .dd-barra').y, alto: caja('.frame > .dd-barra').height, lienzo: caja('.dd-lienzo').y, ventana: document.documentElement.scrollHeight - innerHeight, ancho: l.scrollWidth - l.clientWidth, bajado }
      })
      assert.deepEqual({ ...m, bajado: 0 }, { barra: 0, alto: 36, lienzo: 36, ventana: 0, ancho: 0, bajado: 0 }, `${tamano} ${ruta}`)
      if (ruta === '/manual' || (ruta === '/login' && tamano === 'escritorio')) assert.equal(m.bajado, 0, `${tamano} ${ruta} scrolls without having more to show`)
    }
    // A new page starts at its top, though the one before was at its end.
    await page.locator('.dd-lienzo').evaluate((l) => l.scrollTo({ top: 1e6, behavior: 'instant' }))
    await boton(page, 'Ayuda').click()
    await en(page, '/manual')
    await boton(page, 'Atrás').click()
    await page.waitForFunction(() => !document.querySelector('.mn') && document.querySelector('.dd-lienzo').scrollTop === 0)
    await page.context().close()
  }
})
