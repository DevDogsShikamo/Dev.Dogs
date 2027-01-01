// The app with a screen reader (docs/sdd/TASK-051.md): what the browser tells it, as Playwright reads it (`ariaSnapshot`).
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { abrir, TAMANOS } from './_fotos.mjs'
import { entrar, ir, QUIEN, SECCIONES } from './_portales.mjs'
import { recorrer } from './_recorre.mjs'

let ui
before(async () => { ui = await abrir() }, { timeout: 60_000 })
after(() => ui?.cerrar())

// With a window open, the rest of the page is not there for a screen reader (aria-modal).
const nodos = async (page) => { const caja = page.locator('[aria-modal=true]:visible').last(); return (await ((await caja.count()) ? caja : page.locator('body')).ariaSnapshot()).split('\n').map((l) => l.trim().replace(/^- '?/, '')).filter((l) => !l.startsWith('/url')) }
const nombre = (l) => l.match(/^\w+ "((?:[^"\\]|\\.)*)"/)?.[1]
// Playwright does not look at the aria-level of an <h2>; the browser, and so a screen reader, does.
const niveles = (page) => page.locator('main :is(h1, h2, h3, h4, [role=heading]):visible').evaluateAll((hs) => hs.filter((h) => !h.closest('[aria-hidden=true]')).map((h) => +(h.getAttribute('aria-level') ?? h.tagName[1])))
// What is wrong with what is on screen, to whoever only hears it.
async function faltas(page) {
  const l = await nodos(page), mal = [], veces = {}
  for (const x of l) if (/^(button|link|textbox|searchbox|combobox|checkbox|radio|spinbutton|slider|img|dialog|navigation|complementary|region|group)\b/.test(x) && !nombre(x)) mal.push(`no name: ${x.slice(0, 60)}`)
  const menu = l.slice(l.findIndex((x) => x.startsWith('navigation')), Math.max(0, l.findIndex((x) => x.startsWith('main')))).map(nombre)
  for (const x of l) if (x.startsWith('button "')) veces[nombre(x)] = (veces[nombre(x)] ?? 0) + 1
  for (const [n, c] of Object.entries(veces)) if (c > (menu.includes(n) ? 2 : 1)) mal.push(`${c} buttons with the same name: ${n}`)
  for (const x of l) if (/^text: ([A-ZÑ]\b ?)+($|[A-ZÑ][a-záéíóúñ])/.test(x) || /^text: [A-ZÑ]$/.test(x)) mal.push(`an initial is read: ${x.slice(0, 40)}`)
  return mal
}

async function publica(ruta) {
  const context = await ui.navegador.newContext({ viewport: TAMANOS.escritorio, locale: 'es-CO', reducedMotion: 'reduce', serviceWorkers: 'block' })
  await context.route((u) => u.origin !== ui.url || u.pathname === '/_reload', (r) => r.abort())
  const page = await context.newPage()
  await page.goto(`${ui.url}/${ruta}`)
  await page.locator('.muten-outlet > *').first().waitFor()
  await page.waitForTimeout(400)
  return page
}

test('R-1, R-2: each section says its name when it opens: one main heading that takes the reading, the title of the window and the menu', { timeout: 120_000 }, async () => {
  const mal = []
  await Promise.all(Object.keys(QUIEN).map(async (quien) => {
    const page = await entrar(ui, 'escritorio', quien), di = (s, x) => mal.push(`${quien}, ${s}: ${x}`)
    for (const s of [...SECCIONES[quien].slice(1), 'Inicio']) {
      await ir(page, s)
      await page.waitForTimeout(200)
      const l = await nodos(page), n = await niveles(page), de = await page.evaluate(() => ({ foco: document.activeElement.matches('h1, [aria-level="1"]'), titulo: document.title, menu: [...document.querySelectorAll('.dd-side [aria-current=true]')].map((b) => b.textContent), h1: document.querySelector('main :is(h1, [aria-level="1"])')?.textContent }))
      if (n.filter((x) => x === 1).length !== 1) di(s, `${n.filter((x) => x === 1).length} main headings`)
      if (n[0] !== 1 || n.some((x, i) => i && x > n[i - 1] + 1)) di(s, `levels ${n.join('')}`)
      if (l.filter((x) => x.startsWith('main')).length !== 1 || !l.some((x) => x.startsWith('navigation "'))) di(s, 'no main or no menu')
      if (!de.foco) di(s, 'the reading stays where it was')
      const esperado = s.includes('/') ? de.h1 : s
      if (de.titulo !== `${esperado} | DevDogs`) di(s, `title "${de.titulo}"`)
      if (de.menu.join() !== (s.includes('/') ? '' : s)) di(s, `the menu says "${de.menu}"`)
    }
    assert.deepEqual(page.errores, [])
    await page.context().close()
  }))
  assert.equal(mal.join('\n'), '')
})

test('R-3, R-4, R-7: in every section and window each thing has a name, no two the same, and no initial is read', { timeout: 300_000 }, async () => {
  assert.equal((await recorrer(ui, { mira: faltas })).join('\n'), '')
})

const PUBLICAS = ['', 'login', 'signup', 'unirse', 'nueva-clave', 'privacidad', 'politicas', 'manual'] // in /politicas each legal document has its own title
test('R-1, R-3: the pages without a session have one main heading, their title and a name for each thing', async () => {
  const mal = []
  await Promise.all(PUBLICAS.map(async (ruta) => {
    const page = await publica(ruta), n = await niveles(page), di = (x) => mal.push(`/${ruta}: ${x}`)
    if ((ruta !== 'politicas' && n.filter((x) => x === 1).length !== 1) || n[0] !== 1 || n.some((x, i) => i && x > n[i - 1] + 1)) di(`levels ${n.join('')}`)
    if (ruta && !/^.+ \| DevDogs$/.test(await page.title())) di(`title "${await page.title()}"`)
    for (const x of await faltas(page)) di(x)
    await page.context().close()
  }))
  assert.equal(mal.join('\n'), '')
})

test('R-8: the error of a field is read with the field, until it is right', async () => {
  const page = await publica('unirse'), correo = page.getByRole('textbox', { name: 'Correo' })
  const dice = () => correo.evaluate((x) => [x.getAttribute('aria-invalid'), document.getElementById(x.getAttribute('aria-describedby'))?.textContent])
  assert.deepEqual(await dice(), [null, undefined])
  await correo.fill('ana@')
  assert.deepEqual(await dice(), ['true', 'Correo inválido'])
  await correo.fill('ana@ejemplo.com')
  assert.deepEqual(await dice(), [null, undefined])
  await page.context().close()
})

test('R-5: a search says how many it found, once', async () => {
  const page = await entrar(ui, 'escritorio', 'empresa')
  await ir(page, 'Perros')
  await page.locator('.dd-cat-search input').pressSequentially('nala', { delay: 20 })
  const voz = page.locator('body > [role=status]').filter({ hasText: 'resultado' })
  await voz.waitFor({ state: 'attached' })
  assert.equal(await voz.textContent(), '1 resultado')
  await page.locator('.dd-cat-search input').fill('')
  await page.waitForFunction((n) => [...document.querySelectorAll('body > [role=status]')].some((x) => x.textContent === `${n} resultados`), await page.locator('.dd-lista .dd-fila').count(), { timeout: 3000 })
  await page.context().close()
})

test('R-10: with the high contrast of Windows the chosen thing, the buttons and the focus are seen', async () => {
  await Promise.all(['paseador', 'cliente', 'empresa'].map(async (quien) => {
    const page = await entrar(ui, 'escritorio', quien)
    await page.emulateMedia({ forcedColors: 'active' })
    const mira = () => page.evaluate(() => {
      const est = (x) => getComputedStyle(x), menu = [...document.querySelectorAll('.dd-side button')], on = menu.find((b) => b.matches('.dd-on'))
      const lisos = [...document.querySelectorAll('.dd-content button')].filter((b) => b.checkVisibility() && parseFloat(est(b).borderTopWidth) < 1).map((b) => b.textContent.trim())
      return { elegido: est(on).backgroundColor !== est(menu.find((b) => b !== on)).backgroundColor, lisos }
    })
    for (const s of SECCIONES[quien].slice(0, 4)) { await ir(page, s); assert.deepEqual(await mira(), { elegido: true, lisos: [] }, `${quien}, ${s}`) }
    await page.keyboard.press('Tab')
    assert.ok(await page.evaluate(() => { const e = getComputedStyle(document.activeElement); return e.outlineStyle === 'solid' && parseFloat(e.outlineWidth) >= 2 }), quien)
    await page.context().close()
  }))
})
