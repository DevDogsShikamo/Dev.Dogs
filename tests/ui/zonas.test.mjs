// The three zones (docs/sdd/TASK-047.md), on the client's "Mis perros": the invented business, no account and no staging.
import { describe, test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { abrir } from './_fotos.mjs'
import { ANCHOS, defectos, entrar, ir, refrescar } from './_portales.mjs'

let ui
before(async () => { ui = await abrir() }, { timeout: 60_000 })
after(() => ui?.cerrar())

const enPerros = async (tamano, opciones) => {
  const page = await entrar(ui, tamano, 'cliente', opciones)
  await ir(page, 'Mis perros')
  return Object.assign(page, { filas: page.locator('.dd-lista .dd-fila'), ficha: page.locator('.dd-detalle') })
}
const titulo = (page) => page.ficha.locator('h2').innerText()
const foco = (page) => page.evaluate(() => document.activeElement.getAttribute('aria-label') || document.activeElement.textContent.trim())

// Each test has its own page and its own rows: three at a time.
describe('zones', { concurrency: 3 }, () => {
test('Z-2: the computer shows the first one without asking for it, and changing asks the server for nothing', async () => {
  const page = await enPerros('escritorio')
  assert.equal(await titulo(page), 'Rocky')
  const antes = page.pedidos.length
  await page.filas.filter({ hasText: 'Nala' }).click()
  assert.equal(await titulo(page), 'Nala')
  assert.deepEqual([page.pedidos.slice(antes), await page.filas.evaluateAll((l) => l.map((f) => f.getAttribute('aria-current')))], [[], ['false', 'true']])
  assert.deepEqual(page.errores, [])
  await page.context().close()
})

test('Z-2: on the phone the detail that was not opened is not there for the keyboard nor a screen reader', async () => {
  const page = await enPerros('telefono')
  assert.equal(await page.ficha.isVisible(), false)
  assert.equal(await page.getByRole('button', { name: 'Editar' }).count(), 0)
  await page.context().close()
})

test('Z-3: the open one leaves the list', async () => {
  for (const tamano of ['escritorio', 'telefono']) {
    const page = await enPerros(tamano)
    await page.filas.filter({ hasText: 'Nala' }).click()
    const quita = (nombre) => { page.tablas.perro_duenos = page.tablas.perro_duenos.filter((d) => d.perros.nombre !== nombre); page.tablas.perros = page.tablas.perros.filter((p) => p.nombre !== nombre) }
    quita('Nala')
    await refrescar(page)
    // The computer shows the next one, whole; the phone goes back to its list.
    if (tamano === 'escritorio') assert.deepEqual([await titulo(page), await page.ficha.locator('.dd-det-cuerpo').count()], ['Rocky', 1])
    else assert.equal(await page.ficha.isVisible(), false)
    quita('Rocky')
    await refrescar(page)
    assert.deepEqual([await page.filas.count(), await page.ficha.count(), await page.locator('.dd-nada').isVisible()], [0, 0, true])
    await page.context().close()
  }
})

test('Z-5 and Z-6: long names, 300 rows and code in a name, at every width', async () => {
  const largo = 'Maximiliano'.repeat(10), malo = '<img src=x onerror="window.colado=1">'
  const page = await enPerros('escritorio', { cambia: (t) => {
    const uno = t.perro_duenos[0]
    t.perro_duenos = Array.from({ length: 300 }, (_, i) => { const id = uno.perro_id.slice(0, -3) + (500 + i); const perros = { ...uno.perros, id, nombre: i === 0 ? largo : i === 1 ? malo : `Perro ${i}`, raza: i ? 'Criollo' : largo, foto_at: null, tips: i ? null : largo }; t.perros.push(perros); return { ...uno, id, perro_id: id, perros } })
  } })
  assert.equal(await page.filas.count(), 300)
  for (const [width, height] of ANCHOS) {
    await page.setViewportSize({ width, height })
    for (const nombre of [largo, malo]) {
      const fila = page.filas.filter({ hasText: nombre }).first()
      await fila.click()
      assert.deepEqual(await defectos(page), [], `${width}x${height}, the detail`)
      const cerrar = page.getByRole('button', { name: 'Volver a la lista' })
      if (await cerrar.isVisible()) { await cerrar.click(); assert.deepEqual(await defectos(page), [], `${width}x${height}, the list`) }
    }
    // On the computer what scrolls is the list, not the page.
    if (width >= 1024) assert.equal(await page.evaluate(() => document.scrollingElement.scrollHeight <= innerHeight + 1 && document.querySelector('.dd-content').scrollHeight <= document.querySelector('.dd-content').clientHeight + 1), true, `${width}: the page scrolls`)
  }
  assert.equal(await page.evaluate(() => window.colado), undefined)
  await page.context().close()
})

test('Z-7: with the keys alone: Enter opens, Escape closes and the focus goes back to the row', async () => {
  const page = await enPerros('telefono')
  await page.filas.nth(1).focus()
  await page.keyboard.press('Enter')
  await page.waitForTimeout(100)
  assert.equal(await foco(page), 'Volver a la lista')
  await page.keyboard.press('Escape')
  await page.waitForTimeout(100)
  assert.equal(await page.ficha.isVisible(), false)
  assert.match(await foco(page), /^N?Nala/)
  await page.context().close()
})

test('Z-7: the Back of the phone closes what is on top, then the detail, and no Back is lost', async () => {
  const page = await enPerros('telefono')
  await page.evaluate(() => history.replaceState(null, '', '/cliente?antes'))
  await page.evaluate(() => history.pushState(null, '', '/cliente')) // a page before the portal
  const atras = async () => { await page.goBack().catch(() => {}); await page.waitForTimeout(250) }
  const abre = async () => { await page.filas.nth(1).click(); await page.waitForTimeout(100) }
  await abre()
  await page.getByRole('button', { name: 'Editar' }).click()
  await atras()
  assert.deepEqual([await page.locator('.dd-cal-scrim').count(), await page.ficha.isVisible()], [0, true], 'first the sheet')
  await atras()
  assert.deepEqual([await page.ficha.isVisible(), await page.evaluate(() => location.search)], [false, ''], 'then the detail')
  await abre()
  await ir(page, 'Agenda') // the detail goes with its section
  await page.waitForTimeout(250)
  await atras()
  assert.equal(await page.evaluate(() => location.search), '?antes', 'this Back is for the page')
  assert.deepEqual(page.errores, [])
  await page.context().close()
})

test('Z-8: the motion is short, only moves and fades, and stops for who asks for it', async () => {
  const mira = (page) => page.evaluate(() => document.getAnimations().filter((a) => a.effect.target?.closest?.('.dd-app')).flatMap((a) => {
    const { duration, iterations } = a.effect.getComputedTiming(), otras = a.effect.getKeyframes().flatMap(Object.keys).filter((k) => !['opacity', 'transform', 'offset', 'computedOffset', 'easing', 'composite'].includes(k))
    return duration > 300 || iterations > 1 || otras.length ? [`${a.animationName ?? a.transitionProperty} ${duration} ${otras}`] : []
  }))
  const page = await enPerros('telefono', { movimiento: true })
  await page.filas.nth(1).click()
  assert.deepEqual(await mira(page), [])
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.keyboard.press('Escape')
  await page.waitForTimeout(100)
  await page.filas.nth(0).click()
  assert.deepEqual(await page.evaluate(() => document.getAnimations().filter((a) => a.effect.target?.closest?.('.dd-detalle') && a.effect.getComputedTiming().duration > 1).map((a) => a.animationName)), [])
  await page.context().close()
})

test('Z-10: a long text in a row goes on to a second line, and only from there on it ends in dots', async () => {
  for (const tamano of ['escritorio', 'telefono']) {
    const page = await enPerros(tamano)
    const mira = (texto) => page.filas.first().evaluate((f, t) => [...f.querySelectorAll('.nm, .meta')].map((e) => { e.textContent = t; return [e.scrollWidth <= e.clientWidth + 1 && e.scrollHeight <= e.clientHeight + 1, Math.round(e.clientHeight / parseFloat(getComputedStyle(e).lineHeight))] }), texto)
    for (const [entero] of await mira('Nina · Pasar a Salida Chapinero · 4/1')) assert.equal(entero, true, tamano)
    for (const [entero, lineas] of await mira('Buen servicio, llegaron diez minutos tarde. '.repeat(8))) assert.deepEqual([entero, lineas], [false, 2], tamano)
    await page.context().close()
  }
})

test('Z-11: on the phone the bar of the new terms gives its width to the text, without the icon', async () => {
  const page = await enPerros('telefono', { cambia: (t) => { t.rpc = { consentimiento_pendiente: '2026-12-26-borrador' } } })
  const barra = page.locator('.dd-polbar'), texto = barra.locator('span:not(.mu-icon)')
  await barra.waitFor()
  assert.equal(await barra.locator('.mu-icon').isVisible(), false)
  assert.ok(await texto.evaluate((e) => e.clientHeight / parseFloat(getComputedStyle(e).lineHeight)) <= 3.1, 'three lines at most')
  await page.context().close()
})

test('Z-9: what could not be read is said, with no detail and no empty drawing in its place', async () => {
  const page = await enPerros('escritorio', { cambia: (t) => { delete t.perro_duenos } })
  assert.deepEqual([await page.ficha.count(), await page.locator('.dd-nada').count(), await page.getByRole('button', { name: 'Reintentar' }).first().isVisible()], [0, 0, true])
  await page.context().close()
})
})
