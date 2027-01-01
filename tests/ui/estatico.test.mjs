// The size of a piece does not depend on its text (docs/sdd/TASK-055.md). The invented business: no account, no staging.
import { describe, test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { abrir } from './_fotos.mjs'
import { SECCIONES, entrar, ir } from './_portales.mjs'

let ui
before(async () => { ui = await abrir() }, { timeout: 60_000 })
after(() => ui?.cerrar())
const CORTO = 'Eva', LARGO = 'Maximiliano Bartolomé de los Ángeles Restrepo Villamizar y su hermana Guillermina, los de la casa de la esquina'

// Each piece and the texts inside it that somebody can write. Hours, prices and labels of the app are not touched.
const PIEZAS = { '.dd-fila': '.nm, .meta', '.dd-cat-item:has(> .dd-fila-txt)': '.nm, .meta', '.dd-agrp-item': '.nm, .meta', '.dd-inv-item': '.em', '.dd-cat-list .dd-cat-item:has(.nmline)': '.nm, .cd',
  '.dd-isla-fila:not(.dd-ini *) > .dd-isla': '.dd-isla-texto', '.dd-cal-ev': '.dd-cal-et, .dd-cal-eav', '.dd-cal-env > .dd-fila-txt': '.nm, .meta', '.dd-perro-fact:not(.dd-cli-ancho)': '.v:not(:has(*))' }
const cambia = (page, corto, largo) => page.evaluate(([piezas, corto, largo]) => {
  const mal = new Set(), ve = (e) => e.checkVisibility({ visibilityProperty: true }) && e.offsetWidth
  const mide = (e) => { const c = e.getBoundingClientRect(); return `${Math.round(c.width)}x${Math.round(c.height)}` }
  for (const [pieza, textos] of Object.entries(piezas)) for (const e of document.querySelectorAll(`.dd-app ${pieza}`)) {
    if (!ve(e)) continue
    const t = [...e.querySelectorAll(textos)], antes = t.map((x) => x.textContent), real = mide(e)
    // A datum and what Byte says reserve two lines; the rest has to stand any length.
    const medidas = [corto, pieza.includes('fact') ? largo.slice(0, 24) : pieza.includes('isla') ? largo.slice(0, 48) : largo].map((x) => { t.forEach((n) => { n.textContent = x }); return mide(e) })
    t.forEach((n, i) => { n.textContent = antes[i] })
    if (new Set([real, ...medidas]).size > 1) mal.add(`${pieza} "${antes[0]}": ${real}, ${medidas.join(', ')}`)
  }
  // The same list, the same height; its states, the same width.
  for (const lista of document.querySelectorAll('.dd-app :is(.dd-filas, .dd-cat-list, .dd-emp-sin, .dd-cal-mgrid, .dd-perro-facts)'))
    for (const [dentro, lado] of [['.dd-fila', 'offsetHeight'], ['.dd-fila > .dd-est', 'offsetWidth'], ['.dd-cat-item:has(> .dd-fila-txt)', 'offsetHeight'], ['.dd-cal-mcell', 'offsetHeight'], ['.dd-cal-mcell', 'offsetWidth'], ['.dd-perro-fact:not(.dd-cli-ancho)', 'offsetHeight']]) {
      const lados = [...lista.querySelectorAll(`:scope > ${dentro}`)].filter(ve).map((e) => e[lado])
      if (Math.max(...lados, 0) - Math.min(...lados, 1e4) > 1) mal.add(`${dentro} ${lado}: ${[...new Set(lados)].join(', ')}`)
    }
  return [...mal]
}, [PIEZAS, corto, largo])

describe('fixed sizes', { concurrency: 3 }, () => {
for (const quien of Object.keys(SECCIONES)) for (const tamano of ['escritorio', 'telefono'])
  test(`T-1, T-2: ${quien}, ${tamano}`, async () => {
    const page = await entrar(ui, tamano, quien), mal = []
    for (const s of SECCIONES[quien]) {
      await ir(page, s)
      const mira = async (donde) => { for (const m of await cambia(page, CORTO, LARGO)) mal.push(`${donde}: ${m}`) }
      await mira(s)
      const fila = page.locator('.dd-lista .dd-fila').first()
      if (tamano === 'telefono' && await fila.count()) { await fila.click(); await page.waitForTimeout(150); await mira(`${s}, open`); await page.keyboard.press('Escape') }
      if (s === 'Agenda') for (const v of ['Día', 'Semana', 'Mes']) { const b = page.getByRole('button', { name: v, exact: true }); if (await b.count()) { await b.click(); await page.waitForTimeout(150); await mira(`${s}, ${v}`) } }
    }
    assert.deepEqual([mal, page.errores], [[], []])
    await page.context().close()
  })

test('T-3: the words of a state fit in the seven languages', async () => {
  const estados = ['Programado', 'En curso', 'Finalizado', 'No asistió', 'Cancelado', 'Sin iniciar', 'Sin paseador', 'Pendiente', 'Aprobada', 'Rechazada', 'Contagioso', 'Enfermo', 'En celo', 'Verificado', 'No salió']
  const carpeta = new URL('../../public/idiomas/', import.meta.url)
  const textos = [['es', estados], ...readdirSync(carpeta).map((f) => [f.slice(0, 2), estados.map((e) => JSON.parse(readFileSync(new URL(f, carpeta), 'utf8'))[e])])]
  for (const tamano of ['escritorio', 'telefono']) {
    const page = await entrar(ui, tamano, 'empresa')
    await ir(page, 'Agenda')
    const mal = await page.locator('.dd-filas > .dd-fila > .dd-est').first().evaluate((e, textos) => textos.flatMap(([lang, t]) => t.filter((x) => { document.documentElement.lang = lang; e.textContent = x; return !x || e.scrollWidth > e.clientWidth || e.offsetHeight > 26 }).map((x) => `${lang} ${x}`)), textos)
    assert.deepEqual(mal, [], tamano)
    await page.context().close()
  }
})

test('T-4: an event shows only whole lines, and its hours do not move with the name', async () => {
  for (const tamano of ['escritorio', 'telefono']) {
    const page = await entrar(ui, tamano, 'paseador')
    await ir(page, 'Agenda')
    for (const v of ['Día', 'Semana']) {
      await page.getByRole('button', { name: v, exact: true }).click()
      const mal = await page.locator('.dd-cal-ev').first().evaluate((e, [corto, largo]) => [1.5, 2.25, 3, 4.5, 6].flatMap((alto) => {
        e.style.setProperty('--alto', `${alto}rem`)
        const horas = new Set(), caja = e.getBoundingClientRect(), mal = []
        for (const t of [corto, largo]) {
          for (const n of e.querySelectorAll('.dd-cal-et, .dd-cal-eav')) n.textContent = t
          for (const n of e.children) {
            if (!n.checkVisibility()) continue
            const c = n.getBoundingClientRect(), linea = parseFloat(getComputedStyle(n).lineHeight) || c.height
            if (c.bottom > caja.bottom + 0.5) mal.push(`${alto}rem ${n.className} cut in half (${t.length})`)
            if (n.matches('.dd-cal-et') && Math.abs(c.height / linea - Math.round(c.height / linea)) > 0.1) mal.push(`${alto}rem half a line of the name`)
            if (n.matches('.dd-cal-etime')) horas.add(Math.round(c.top))
          }
        }
        return horas.size > 1 ? [...mal, `${alto}rem: the hours move`] : mal
      }), [CORTO, LARGO])
      assert.deepEqual(mal, [], `${tamano}, ${v}`)
    }
    await page.context().close()
  }
})

test('T-5: going through the weeks and the months moves neither the arrows nor the grid', async () => {
  for (const [ancho, alto] of [[390, 844], [1280, 800], [1500, 900], [1920, 1080]]) {
    const page = await entrar(ui, { width: ancho, height: alto }, 'independiente')
    const sitio = (selector) => page.locator(selector).filter({ visible: true }).evaluateAll((l) => l.map((e) => { const c = e.getBoundingClientRect(), s = e.closest('.dd-cal-mini, .dd-sec').getBoundingClientRect(); return [c.left, c.top - s.top].map(Math.round).join() }).join(' '))
    const pasea = async (boton, selector, donde) => {
      const sitios = new Set()
      for (let i = 0; i < 12; i++) { sitios.add(await sitio(selector)); await page.getByRole('button', { name: boton, exact: true }).filter({ visible: true }).first().click(); await page.waitForTimeout(60) }
      assert.equal(sitios.size, 1, `${ancho} ${donde}: ${[...sitios].slice(0, 3).join(' | ')}`)
    }
    await ir(page, 'Agenda')
    for (const v of ['Día', 'Semana']) { await page.getByRole('button', { name: v, exact: true }).click(); await pasea('Siguiente', '.dd-cal-bar button, .dd-cal-wk', v) }
    await pasea('Mes siguiente', '.dd-cal-mininav', 'mini')
    await page.getByRole('button', { name: 'Mes', exact: true }).click()
    await pasea('Siguiente', '.dd-cal-bar button, .dd-cal-mgrid', 'Mes')
    await page.context().close()
  }
})

test('T-6: a proposal and a note are read whole', async () => {
  for (const tamano of ['escritorio', 'telefono']) {
    const page = await entrar(ui, tamano, 'cliente')
    const entero = (l) => l.evaluate((e, t) => { e.textContent = t; return e.scrollHeight <= e.clientHeight + 1 && e.scrollWidth <= e.clientWidth + 1 }, LARGO)
    const propuesta = page.locator('.dd-propone'), alto = async (t) => { await propuesta.locator('.nm').evaluate((e, t) => { e.textContent = t }, t); return (await propuesta.boundingBox()).height }
    assert.ok(Math.abs(await alto('Agendar Baño para Nala') - await alto('Sumar a Maximiliano a la salida de las 11:00 (El Virrey) los lunes y miércoles')) <= 1, tamano)
    assert.equal(await entero(propuesta.locator('.nm')), true, tamano)
    await ir(page, 'Mis perros')
    if (tamano === 'telefono') await page.locator('.dd-lista .dd-fila').first().click()
    assert.equal(await entero(page.locator('.dd-cli-ancho .v').first()), true, tamano)
    await page.context().close()
  }
})
})
