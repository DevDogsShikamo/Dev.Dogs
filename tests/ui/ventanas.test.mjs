// The windows that open on top (docs/sdd/TASK-048.md), on the one that adds a dog to an outing and the one that registers a dog.
import { describe, test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { abrir } from './_fotos.mjs'
import { ANCHOS, defectos, entrar, ir } from './_portales.mjs'

let ui
before(async () => { ui = await abrir() }, { timeout: 60_000 })
after(() => ui?.cerrar())

const rem = 16
const caja = (l) => l.evaluate((e) => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, ancho: r.width, alto: r.height, bajo: r.bottom } })
const quieta = (a, b) => assert.ok(a.every((c, i) => Object.keys(c).every((k) => Math.abs(c[k] - b[i][k]) < 1)), JSON.stringify([a, b])) // a point of rounding
const agregar = async (tamano, opciones) => {
  const page = await entrar(ui, tamano, 'empresa', opciones)
  page.setDefaultTimeout(5000)
  await ir(page, 'Salidas')
  await page.locator('.dd-lista .dd-fila').first().click()
  const boton = page.locator('.dd-detalle').getByRole('button', { name: 'Agregar perro' })
  await boton.click()
  const hoja = page.locator('.dd-cal-sheet')
  await hoja.waitFor()
  return Object.assign(page, { hoja, boton, pie: hoja.locator('.dd-hoja-pie'), cartas: hoja.locator('.dd-gsvc').first().locator('.dd-gchip') })
}
const muchos = (t) => {
  const uno = t.perros[0]
  t.perros.push(...Array.from({ length: 300 }, (_, i) => ({ ...uno, id: uno.id.slice(0, -3) + (500 + i), nombre: i === 0 ? 'Maximiliano'.repeat(10) : i === 1 ? '<img src=x onerror="window.colado=1">' : `Perro ${i}`, foto_at: null })))
}

describe('windows', { concurrency: 3 }, () => {
test('V-1: wide and in the centre on the computer, as wide as the screen on the phone', async () => {
  for (const tamano of ['escritorio', 'telefono']) {
    const page = await agregar(tamano), c = await caja(page.hoja), v = page.viewportSize()
    if (tamano === 'escritorio') {
      assert.equal(c.ancho, 44 * rem)
      assert.ok(Math.abs(c.x + c.ancho / 2 - v.width / 2) < 2 && Math.abs(c.y + c.alto / 2 - v.height / 2) < 2, JSON.stringify(c))
    } else assert.deepEqual([c.x, c.ancho, Math.round(c.bajo)], [0, v.width, v.height])
    assert.ok(c.alto <= v.height * (tamano === 'escritorio' ? 0.86 : 0.92) + 1, `${c.alto}`)
    await page.context().close()
  }
})

test('V-2: with 300 dogs the head and the foot stay in sight, and the page behind does not move', async () => {
  for (const tamano of ['escritorio', 'telefono']) {
    const page = await agregar(tamano, { cambia: muchos })
    assert.ok(await page.cartas.count() > 300)
    const antes = [await caja(page.hoja.locator('h3')), await caja(page.pie)]
    await page.hoja.evaluate((e) => { e.scrollTop = e.scrollHeight })
    assert.ok(await page.hoja.evaluate((e) => e.scrollTop > 1000))
    quieta([await caja(page.hoja.locator('h3')), await caja(page.pie)], antes)
    const c = await caja(page.hoja)
    assert.ok(antes[0].y > c.y && Math.round(antes[1].bajo) === Math.round(c.bajo), 'head and foot inside the window')
    assert.equal(await page.evaluate(() => scrollY), 0)
    await page.context().close()
  }
})

test('V-3: two fields per row on the computer, one on the phone; cards of one size', async () => {
  for (const [tamano, porFila, alto] of [['escritorio', 2, 3.25], ['telefono', 1, 3]]) {
    const page = await agregar(tamano), cartas = await Promise.all((await page.cartas.all()).map(caja))
    assert.equal(new Set(cartas.map((c) => Math.round(c.ancho))).size, 1)
    assert.ok(cartas.every((c) => c.alto >= alto * rem), JSON.stringify(cartas))
    assert.equal(cartas.filter((c) => c.y === cartas[0].y).length, tamano === 'escritorio' ? 3 : 2)
    await page.keyboard.press('Escape')
    await ir(page, 'Perros')
    await page.locator('.dd-content').getByRole('button', { name: /Agregar/ }).filter({ visible: true }).first().click()
    const campos = await Promise.all((await page.locator('.dd-cal-sheet form .mu-field').all()).map(caja))
    assert.equal(campos.filter((c) => c.y === campos[0].y).length, porFila)
    assert.ok(campos.every((c) => c.alto >= 3 * rem))
    await page.context().close()
  }
})

test('V-4: choosing marks one, says it and writes it in the foot', async () => {
  const page = await agregar('escritorio'), guardar = page.pie.getByRole('button', { name: 'Guardar' })
  assert.deepEqual([await guardar.isDisabled(), await page.pie.locator('.dd-hoja-res').innerText()], [true, 'Elige un perro'])
  const [uno, otro] = [page.cartas.nth(0), page.cartas.nth(1)]
  await uno.click(); await otro.click()
  assert.deepEqual([await uno.getAttribute('aria-pressed'), await otro.getAttribute('aria-pressed'), await guardar.isDisabled()], ['false', 'true', false])
  assert.ok((await page.pie.locator('.dd-hoja-res').innerText()).startsWith((await otro.innerText()).trim()))
  await page.hoja.getByRole('button', { name: 'Lunes a viernes' }).click()
  assert.match(await page.pie.locator('.dd-hoja-res').innerText(), /Lunes a viernes/)
  for (const d of ['Lun', 'Mar', 'Mié', 'Jue', 'Vie']) await page.hoja.getByLabel(d).uncheck()
  assert.deepEqual([await guardar.isDisabled(), await page.pie.locator('.dd-hoja-res .meta').innerText()], [true, 'Elige al menos un día'])
  await page.hoja.getByLabel('Mar').check(); await page.hoja.getByLabel('Sáb').check()
  assert.equal(await page.pie.locator('.dd-hoja-res .meta').innerText(), 'Mar, Sáb')
  await guardar.click()
  assert.deepEqual([page.escrituras.length, page.escrituras[0].rpc, page.errores], [1, 'propuesta_crear', []])
  await page.context().close()
})

test('V-5: the keyboard goes in, stays in and comes back', async () => {
  const page = await agregar('escritorio'), dentro = () => page.evaluate(() => document.querySelector('.dd-cal-sheet').contains(document.activeElement))
  assert.equal(await dentro(), true)
  await page.keyboard.press('Shift+Tab'); assert.equal(await dentro(), true)
  const paradas = await page.hoja.locator('button:enabled, input').count()
  for (let i = 0; i < paradas + 2; i++) { await page.keyboard.press('Tab'); assert.equal(await dentro(), true, `Tab ${i}`) }
  await page.keyboard.press('Escape')
  assert.equal(await page.hoja.count(), 0)
  await page.waitForFunction(() => document.activeElement.textContent.trim() === 'Agregar perro', null, { timeout: 1000 })
  await page.context().close()
})

test('V-6: at every width, with 300 dogs, a name of 110 letters and code in a name', async () => {
  const page = await agregar('escritorio', { cambia: muchos })
  await page.cartas.filter({ hasText: 'MaximilianoMaximiliano' }).click()
  for (const [width, height] of ANCHOS) {
    await page.setViewportSize({ width, height })
    assert.deepEqual(await defectos(page), [], `${width}x${height}`)
    await page.pie.getByRole('button', { name: 'Guardar' }).click({ trial: true })
  }
  assert.equal(await page.evaluate(() => window.colado), undefined)
  await page.context().close()
})

test('V-7: it opens from its centre in less than 0.3 s, and still for who asked for no motion', async () => {
  for (const movimiento of [true, false]) {
    const page = await entrar(ui, 'escritorio', 'empresa', { movimiento })
    await ir(page, 'Salidas')
    const { centros, dura } = await page.evaluate(async () => {
      await Promise.all(document.getAnimations().map((a) => a.finished))
      const cuadro = () => new Promise(requestAnimationFrame), lista = [], hoja = () => document.querySelector('.dd-cal-sheet'), anima = () => hoja()?.getAnimations() ?? []
      ;[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Agregar perro' && b.offsetParent).click()
      let dura = 0
      for (const fin = performance.now() + 300; performance.now() < fin || anima().some((a) => a.playState === 'running'); await cuadro()) { // a busy computer paints late
        dura = Math.max(dura, ...anima().map((a) => a.effect.getComputedTiming().endTime))
        const r = hoja()?.getBoundingClientRect()
        if (r) lista.push([r.x + r.width / 2, r.y + r.height / 2, r.width])
      }
      const r = hoja().getBoundingClientRect()
      return { centros: [...lista, [r.x + r.width / 2, r.y + r.height / 2, r.width]], dura }
    })
    assert.ok(movimiento ? dura > 0 && dura < 300 : dura === 0, `${dura} ms`)
    assert.ok(centros.length > 3, `${centros.length} pictures`)
    for (const eje of [0, 1]) { const l = centros.map((c) => c[eje]); assert.ok(Math.max(...l) - Math.min(...l) < 1, `axis ${eje}: ${l}`) }
    const anchos = centros.map((c) => c[2])
    assert.equal(anchos.at(-1), 44 * rem)
    if (movimiento) assert.ok(anchos[0] < 44 * rem && anchos.every((a, i) => !i || a >= anchos[i - 1] - 0.01), `${anchos}`)
    await page.context().close()
  }
})
})
