// Buttons and their layout (docs/sdd/TASK-035.md).
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { abrir } from './_fotos.mjs'

let ui, page
before(async () => {
  ui = await abrir()
  page = await ui.pagina('telefono')
  await page.goto(`${ui.url}/catalogo`)
  await page.locator('#ui-colores').waitFor({ timeout: 15_000 })
  await page.addStyleTag({ content: '#boot{display:none!important} *{transition:none!important}' })
}, { timeout: 60_000 })
after(() => ui?.cerrar())

const BOTONES = '.ui-pieza :is(.dd-cat-add,.dd-gchip,.dd-cat-icon,.dd-fac-exp,.dd-pf-opt,.dd-pf-logout,.dd-cal-navbtn,.dd-cal-hoy,.dd-cal-sheet-x)'

test('B1: a button has a solid lower edge and sinks when pressed', async () => {
  for (const nombre of ['Guardar', 'Cancelar', 'Otra']) {
    const b = page.locator('.ui-pieza').getByRole('button', { name: nombre, exact: true }).first()
    await b.scrollIntoViewIfNeeded()
    const estado = () => b.evaluate((e) => { const c = getComputedStyle(e); return { sombra: c.boxShadow, baja: new DOMMatrix(c.transform).m42 } })
    const quieto = await estado()
    assert.match(quieto.sombra, / 0px 4px 0px 0px/, nombre)
    assert.equal(quieto.baja, 0)
    await b.hover()
    await page.mouse.down()
    const apretado = await estado()
    await page.mouse.up()
    assert.equal(apretado.baja, 4, nombre)
    assert.match(apretado.sombra, / 0px 0px 0px 0px/, nombre)
  }
  const apagado = page.getByRole('button', { name: 'Sin datos', exact: true })
  assert.equal(await apagado.evaluate((e) => getComputedStyle(e).boxShadow), 'none')
  assert.notEqual(await apagado.evaluate((e) => getComputedStyle(e).backgroundColor), await page.locator('#ui-botones').getByRole('button', { name: 'Guardar', exact: true }).evaluate((e) => getComputedStyle(e).backgroundColor))
})

test('B1: cancelling does not look like removing', async () => {
  const cara = (nombre) => page.locator('#ui-listas').getByRole('button', { name: nombre, exact: true }).first().evaluate((e) => getComputedStyle(e).backgroundColor)
  assert.equal(await cara('Cancelar'), 'rgb(255, 255, 255)')
  assert.equal(await cara('Sí, eliminar'), 'rgb(180, 35, 24)')
})

test('B2, B3: the text can be read and the button can be touched', async () => {
  const mal = await page.locator(BOTONES).evaluateAll((botones) => {
    const luz = (c) => { const [r, g, b] = c.match(/[\d.]+/g).map(Number).map((v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 }); return 0.2126 * r + 0.7152 * g + 0.0722 * b }
    return botones.filter((b) => !b.disabled && b.checkVisibility()).flatMap((b) => {
      const c = getComputedStyle(b)
      const nombre = b.textContent.trim() || b.getAttribute('aria-label')
      const [x, y] = [luz(c.color), luz(c.backgroundColor)].sort((m, n) => n - m)
      const contraste = (x + 0.05) / (y + 0.05)
      return [...(contraste < 4.5 ? [`${nombre}: contrast ${contraste.toFixed(1)}`] : []), ...(b.offsetHeight < 40 ? [`${nombre}: ${b.offsetHeight / 16}rem high`] : [])]
    })
  })
  assert.deepEqual([...new Set(mal)], [])
})

test('B4: the phone menu has 6 places at most and "Más" keeps every section', () => {
  for (const p of ['cliente', 'dashboard', 'empresa']) {
    const src = readFileSync(new URL(`../../src/pages/${p}/${p}.muten`, import.meta.url), 'utf8').replace(/\r\n/g, '\n')
    // { section: role condition } of a block: `when auth.x { Button -> go("s") … }` or a bare Button.
    const secciones = (bloque) => Object.fromEntries([...bloque.matchAll(/(?:when (auth\.\w+) \{\s*)?Button -> go\("(\w+)"\)/g)].map((m) => [m[2], m[1] || '']))
    const barra = src.slice(src.indexOf('Sidebar class("dd-side")'), src.indexOf('Page class("dd-content")'))
    const menu = src.slice(src.indexOf('Nav class("dd-tabbar")'))
    const nav = menu.slice(0, menu.indexOf('\n  }'))
    assert.ok((nav.match(/Button ->/g) || []).length <= 6, `${p}: too many places`)
    const mas = src.includes('# ---- Más ----') ? src.slice(src.indexOf('# ---- Más ----'), src.indexOf('# ---- fin de Más ----')) : ''
    assert.deepEqual({ ...secciones(nav), ...secciones(mas) }, secciones(barra), p)
  }
})

test('B5: no text with {…} where Muten does not fill it: inside aria() and in the arguments of an action', () => {
  const malos = readdirSync(new URL('../../src/', import.meta.url), { recursive: true }).filter((f) => f.endsWith('.muten'))
    .flatMap((f) => (readFileSync(new URL(`../../src/${f.replaceAll('\\', '/')}`, import.meta.url), 'utf8').match(/(aria|-> [\w$.]+)\([^)]*"[^")]*\{[^)]*\)/g) || []).map((a) => `${f}: ${a}`))
  assert.deepEqual(malos, [], 'write "Editar " + p.nombre')
})
