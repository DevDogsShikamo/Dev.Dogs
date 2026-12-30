// The walker's home is the published one, point by point, with the menu's icons drawn in line (docs/sdd/TASK-049.md).
// The pictures of docs/ui/inicio/ come from `main` at a7fb6ba and are not renewed by `npm run ui:aceptar`: only the owner changes them.
// To take them: INICIO=<folder> node --test tests/ui/inicio.test.mjs
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { APROBADAS, DIFERENCIAS, abrir, difieren } from './_fotos.mjs'
import { ANCHOS, defectos, entrar } from './_portales.mjs'

let ui
before(async () => { ui = await abrir() }, { timeout: 60_000 })
after(() => ui?.cerrar())

// The user's picture: no outings, the legal data missing, and the notice of the identity document.
const sin = (t) => { t.prestaciones = []; t.grupos = []; t.negocio_identidad = []; t.rpc = { mi_verificacion: { estado: 'pendiente', gracia_hasta: '2026-12-31T15:59:00Z' } } }
const ANCHO = { 900: { width: 900, height: 700 }, 1900: { width: 1900, height: 850 } }
// On the published site the notice covered the language button and pushed the name at the foot of the menu out of the window: not so here.
const TAPADO = '.dd-langtoggle,.dd-foot{visibility:hidden!important}'
// Not compared: the icons the owner changed (the menu's and those of the bar at the top, with the bell at the right), the button the web no longer has and the outings, which are rows now.
const FUERA = '.dd-side .dd-lnk svg,.dd-tabbar svg,.dd-cifra svg,.dd-cifras .dd-bell,.dd-campana{visibility:hidden!important} .dd-isla-fijar,.dd-camino,.dd-salidas{display:none!important} .dd-inicio-lado{position:static!important}'

test('I-1: the home and the menu are the published ones', { timeout: 120_000 }, async () => {
  const mal = []
  await Promise.all([['sin', 'telefono'], ['sin', 900], ['sin', 'escritorio'], ['sin', 1900], ['con', 'telefono'], ['con', 'escritorio']].map(async ([caso, tam]) => {
    const page = await entrar(ui, ANCHO[tam] ?? tam, 'independiente', { cambia: caso === 'sin' ? sin : undefined })
    await page.addStyleTag({ content: FUERA + (caso === 'sin' ? TAPADO : '') })
    if (caso === 'sin') await page.locator('.dd-idbar').waitFor()
    await page.waitForFunction(() => document.querySelector('.dd-isla-texto')?.textContent && customElements.get('byte-buddy'))
    await page.waitForTimeout(300)
    const nombre = `${caso}-${tam}.png`, png = await page.screenshot()
    if (process.env.INICIO) { mkdirSync(process.env.INICIO, { recursive: true }); return writeFileSync(join(process.env.INICIO, nombre), png) }
    const d = await difieren(readFileSync(join(APROBADAS, 'inicio', nombre)), png)
    if (!d) return
    mal.push(`${nombre}: ${d}`)
    mkdirSync(DIFERENCIAS, { recursive: true }); writeFileSync(join(DIFERENCIAS, `inicio-${nombre}`), png)
  }))
  assert.deepEqual(mal, [], 'see tests/ui/_diferencias/')
})

// Three outings of the day, one of each state, and a very long name.
const tres = (t) => {
  const mios = t.grupos.filter((g) => g.negocio_id === t.grupos.at(-1).negocio_id), hoy = t.prestaciones.filter((p) => p.grupo_id === mios[0].id && p.fecha === '2026-09-15')
  const otra = (hora, estado, n) => t.prestaciones.push(...hoy.map((p, i) => ({ ...p, id: p.id.replace(/^\d{8}/, `9${n}00000${i}`), estado, detalle: { ...p.detalle, hora } })))
  otra('08:00', 'finalizado', 1); otra('16:00', 'programado', 2)
  t.profiles.forEach((p) => { p.nombre = p.nombre + ' de la Santísima Trinidad y del Perpetuo Socorro' })
}

test('I-2: every outing is a row that opens its walk, and nothing is drawn as a path', { timeout: 60_000 }, async () => {
  const page = await entrar(ui, 'escritorio', 'independiente', { cambia: tres })
  const filas = page.locator('.dd-salida')
  assert.deepEqual(await filas.evaluateAll((l) => l.map((e) => e.querySelector('.dd-salida-h').textContent)), ['08:00', '09:30', '16:00'])
  assert.deepEqual(await filas.evaluateAll((l) => l.map((e) => (e.querySelector('.dd-salida-ok') ? 'hecha' : e.querySelector('.dd-salida-e')?.textContent ?? ''))), ['hecha', 'En curso', ''])
  assert.equal(await page.getByText('1 de 3 terminados').count(), 1)
  assert.equal(await page.locator('.dd-camino, .dd-nodo').count(), 0)
  assert.equal(await page.getByRole('button', { name: 'Mantener a la vista' }).count(), 0, 'the web has no button to keep Byte in view')
  await page.getByRole('button', { name: 'Ver el grupo de las 16:00' }).click()
  await page.getByRole('button', { name: 'Iniciar paseo' }).waitFor()
  assert.deepEqual(page.errores, [])
})

test('I-4: the icons of the bar at the top are the menu\'s, and the bell is at the right, not under its count', { timeout: 60_000 }, async () => {
  for (const tam of ['telefono', 'escritorio', 900, 1900]) {
    const page = await entrar(ui, ANCHO[tam] ?? tam, 'independiente')
    const v = await page.evaluate(() => {
      const caja = (c) => { const e = document.querySelector(c); return e?.checkVisibility() ? e.getBoundingClientRect().toJSON() : null }
      const trazo = (c) => document.querySelector(c + ' svg').innerHTML
      return { iguales: [...document.querySelectorAll('.dd-cifra:not(.dd-campana)')].map((e, i) => e.querySelector('svg').innerHTML === trazo(['.dd-side .dd-lnk:nth-of-type(3)', '.dd-side .dd-lnk:nth-of-type(4)'][i])),
        campana: caja('.dd-campana'), dibujo: caja('.dd-campana svg'), cuenta: caja('.dd-campana .dd-bell-badge'), idioma: caja('.dd-langtoggle'), ultima: caja('.dd-cifra:nth-of-type(2)'), rem: parseFloat(getComputedStyle(document.documentElement).fontSize), ancho: innerWidth }
    })
    assert.deepEqual(v.iguales, [true, true], String(tam))
    const hueco = (v.idioma ? v.idioma.left : v.ancho) - v.campana.right
    assert.ok(hueco >= 0 && hueco <= 2 * v.rem, `${tam}: the bell is ${hueco} points from its place`)
    assert.ok(v.campana.left > v.ultima.right, `${tam}: the bell is over the numbers`)
    const tapa = Math.max(0, v.dibujo.right - v.cuenta.left) * Math.max(0, v.cuenta.bottom - v.dibujo.top)
    assert.ok(tapa < v.dibujo.width * v.dibujo.height * 0.35, `${tam}: its count covers the bell`)
    await page.context().close()
  }
})

test('I-3: nothing sideways, cut or small for a finger at any width, in both languages', { timeout: 90_000 }, async () => {
  const mal = []
  await Promise.all([tres, sin].map(async (cambia) => {
    const page = await entrar(ui, 'escritorio', 'independiente', { cambia })
    await page.getByRole('button', { name: 'Cambiar idioma / Switch language' }).click()
    await page.getByText('Good morning,').waitFor()
    for (const lengua of ['en', 'es']) {
      for (const [width, height] of ANCHOS) {
        await page.setViewportSize({ width, height }); await page.waitForTimeout(60)
        for (const d of await defectos(page)) mal.push(`${lengua} ${width}: ${d}`)
      }
      if (lengua === 'en') await page.getByRole('button', { name: 'Cambiar idioma / Switch language' }).click()
    }
    assert.deepEqual(page.errores, [])
  }))
  assert.deepEqual(mal, [])
})
