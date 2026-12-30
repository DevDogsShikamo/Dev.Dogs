// Byte's island on the computer (docs/sdd/TASK-046.md): minimised at the top edge, and looking at the mouse. Its page is the one of the program
// (src-tauri/isla), served here beside the component. What the program does with it is in tests/windows/.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { abrir } from './_fotos.mjs'

let app
before(async () => { app = await abrir() }, { timeout: 60_000 })
after(() => app?.cerrar())

const espera = (page, ms) => page.waitForTimeout(ms)
async function isla(byte = '', { reducida = false } = {}) {
  const page = await app.pagina('escritorio')
  await page.emulateMedia({ reducedMotion: reducida ? 'reduce' : 'no-preference' })
  await page.context().route(/\/isla\.(html|js|css)$/, (r) => r.fulfill({ path: new URL('../../src-tauri/isla' + new URL(r.request().url()).pathname, import.meta.url).pathname.slice(process.platform === 'win32' ? 1 : 0) }))
  await page.setViewportSize({ width: 824, height: 366 })
  await page.addInitScript((b) => { if (b) localStorage.setItem('dd_byte', b) }, byte)
  await page.goto(app.url + '/isla.html')
  await page.waitForFunction(() => document.querySelector('byte-buddy[mode=isla]:not([style*=opacity])')) // rehearsed
  return page
}
const ojo = (page) => page.evaluate(() => { const { x, y, width, height } = document.querySelector('byte-buddy').shadowRoot.querySelector('#eyeLb').getBoundingClientRect(); return { x: x + width / 2, y: y + height / 2 } }) // its middle: a blink does not move it
const caja = (page) => page.locator('byte-buddy').evaluate((b) => { const { top, bottom } = b.shadowRoot.querySelector('.surface').getBoundingClientRect(); return { top, bottom } })
const pasa = (page, que) => page.evaluate((q) => document.querySelector('byte-buddy').dispatchEvent(new PointerEvent(q, { screenX: Math.random() * 1000 })), que)
const titulo = (page, t) => page.waitForFunction((t) => document.title === t, t, { timeout: 5_000 })

test('BY-6: closed, his eyes go to the side of the mouse wherever it is, smoothly, and end still', async () => {
  const page = await isla()
  const centro = await ojo(page)
  for (const [x, y, dx, dy] of [[1400, 900, 1, 1], [-600, 900, -1, 1]]) {
    const pasos = await page.evaluate(async ([x, y]) => {
      const o = document.querySelector('byte-buddy').shadowRoot.querySelector('#eyeLb'), v = []
      globalThis.mira(x, y) // the program says where the pointer is (src-tauri/src/main.rs)
      for (const fin = performance.now() + 2600; performance.now() < fin;) { await new Promise(requestAnimationFrame); const c = o.getBoundingClientRect(); v.push(c.x + c.width / 2) }
      return v
    }, [x, y])
    const fin = await ojo(page)
    assert.ok((fin.x - centro.x) * dx > 1 && (fin.y - centro.y) * dy > 0.5, `he looks at ${x}, ${y}: ${JSON.stringify([centro, fin])}`)
    assert.ok(pasos.every((n, i) => !i || Math.abs(n - pasos[i - 1]) < 0.6), 'without a jump: ' + pasos)
  }
  // The mouse still: nothing is drawn but the blink, 0.18 s every three seconds or more.
  const dibujos = await page.evaluate(() => new Promise((listo) => {
    let n = 0
    const o = new MutationObserver((c) => { n += c.length })
    o.observe(document.querySelector('byte-buddy').shadowRoot, { subtree: true, attributes: true, attributeFilter: ['transform', 'style', 'cx'] })
    let cuadros = 0
    const antes = n, fin = performance.now() + 2500, cuadro = () => { cuadros++; if (performance.now() < fin) requestAnimationFrame(cuadro); else listo({ dibujos: (n - antes) / 10, cuadros }) } // ten attributes in each drawing
    cuadro()
  }))
  assert.ok(dibujos.dibujos < dibujos.cuadros / 3, JSON.stringify(dibujos))
  await page.context().close()
})

test('BY-6: opened and folded while he looks to one side, his eyes do not jump', async () => {
  const page = await isla()
  await page.evaluate(() => globalThis.mira(1400, 900))
  await espera(page, 2500)
  const mirando = await ojo(page)
  await page.locator('byte-buddy').click()
  await titulo(page, 'Byte abierta')
  await espera(page, 700)
  const pasos = await page.evaluate(() => new Promise((listo) => {
    const v = [], byte = document.querySelector('byte-buddy'), fin = performance.now() + 900
    const cuadro = () => { const { x, width } = (byte.shadowRoot.querySelector('.eye.l') || byte.shadowRoot.querySelector('#eyeLb')).getBoundingClientRect(); v.push(x + width / 2); if (performance.now() < fin) requestAnimationFrame(cuadro); else listo(v) }
    cuadro()
    byte.shadowRoot.querySelector('.x').click()
  }))
  assert.ok(pasos.every((n, i) => !i || n >= pasos[i - 1] - 0.6), 'they turn back: ' + pasos)
  await titulo(page, 'Byte')
  const vuelta = await ojo(page)
  assert.ok(Math.abs(vuelta.x - mirando.x) < 1 && Math.abs(vuelta.y - mirando.y) < 1, JSON.stringify([mirando, vuelta]))
  await page.context().close()
})

test('BY-6: with reduced motion he does not follow the mouse', async () => {
  const page = await isla('', { reducida: true })
  const antes = await ojo(page)
  await page.evaluate(() => globalThis.mira(1400, 900))
  await espera(page, 1000)
  assert.deepEqual(await ojo(page), antes)
  await page.context().close()
})

test('BY-4: minimised, only his lower edge is seen; the pointer brings him down, a click opens him, and he goes up again', async () => {
  const page = await isla('minimizado')
  const arriba = async () => { await titulo(page, 'Byte minimizada'); const c = await caja(page); assert.ok(c.bottom > 5 && c.bottom <= 9, JSON.stringify(c)) }
  const abajo = async () => { await titulo(page, 'Byte'); await espera(page, 500); assert.ok(Math.abs((await caja(page)).top - 4) < 1, JSON.stringify(await caja(page))) }
  await arriba()
  await pasa(page, 'pointerenter')
  await abajo()
  await espera(page, 500)
  assert.equal(await page.title(), 'Byte', 'the pointer does not open him')
  await pasa(page, 'pointerleave')
  await arriba()
  await page.locator('byte-buddy').focus()
  await page.keyboard.press('Enter') // clicked where only the edge is seen
  await titulo(page, 'Byte abierta')
  await espera(page, 700)
  await pasa(page, 'pointerleave')
  await espera(page, 600)
  assert.equal(await page.title(), 'Byte abierta', 'opened by hand, he stays')
  await page.keyboard.press('Escape')
  await arriba()
  await page.context().close()
})

test('BY-2, BY-5: he hears the choice at once; minimised, a notice brings him down until the pointer passes or the outing starts', async () => {
  const page = await isla()
  const otra = await page.context().newPage() // it speaks as the app does
  await otra.goto(app.url + '/isla.html')
  await otra.evaluate(() => localStorage.setItem('dd_byte', 'minimizado'))
  await titulo(page, 'Byte minimizada')
  const dice = (aviso) => otra.evaluate((aviso) => new BroadcastChannel('byte').postMessage({ titulo: 'El paseo de Nala', cuando: 'Hoy 15:00', aviso, luego: [], lang: 'es' }), aviso)
  await dice('En 15 min')
  await titulo(page, 'Byte')
  await dice('En 14 min')
  await espera(page, 600)
  assert.equal(await page.title(), 'Byte', 'he stays')
  await pasa(page, 'pointerenter')
  await pasa(page, 'pointerleave')
  await titulo(page, 'Byte minimizada')
  await dice('En 13 min')
  await espera(page, 500)
  assert.equal(await page.title(), 'Byte minimizada', 'seen once, he does not insist')
  await dice('')
  await dice('En 15 min')
  await titulo(page, 'Byte')
  await espera(page, 500)
  await dice('')
  await titulo(page, 'Byte minimizada')
  await otra.evaluate(() => localStorage.setItem('dd_byte', 'vista'))
  await titulo(page, 'Byte')
  await page.context().close()
})
