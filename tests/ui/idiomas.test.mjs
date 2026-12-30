// The whole app in the language of the person (docs/sdd/TASK-050.md), with the invented business of _portales.mjs.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { abrir, TAMANOS } from './_fotos.mjs'
import { ANCHOS, defectos, entrar, hablar, ir, lista, QUIEN, SECCIONES } from './_portales.mjs'
import { textosDe } from '../client/_idioma.mjs'

let ui
before(async () => { ui = await abrir() })
after(async () => { await ui.cerrar() })

// A made-up language: every text that goes through tx() comes out between these marks.
const MARCADO = "window.__ddTextos = new Proxy({}, { get: (_, k) => (typeof k === 'string' ? '⟦' + k + '⟧' : undefined) })"
const marcar = (context) => context.route('**/idiomas/en.js', (r) => r.fulfill({ contentType: 'text/javascript', body: MARCADO }))
// The words on screen, seen or heard, that are out of the marks and are not data.
// `sabe` leaves the words that are data in the page: they are too many to send with every look.
const sabe = (page, saben) => page.addInitScript((s) => { window.__datos = new Set(s) }, [...new Set(saben)])
const sinMarca = (page) => page.evaluate(() => {
  const datos = window.__datos, bien = window.__bien ??= new Set(), mal = new Set()
  const fuera = (s) => { let a; do { a = s; s = s.replace(/⟦[^⟦⟧]*⟧/g, ' ') } while (s !== a); return s }
  const mira = (e, s) => {
    if (bien.has(s)) return
    if (!fuera(s).split(/[^\p{L}]+/u).some((w) => w.length > 1 && !datos.has(w.toLowerCase()))) return bien.add(s)
    if (!e.closest('.maplibregl-map, script, style, [lang=es]:not(html)') && e.checkVisibility()) mal.add(s.trim().slice(0, 100))
  }
  for (const e of document.querySelectorAll('.frame *')) {
    for (const n of e.childNodes) if (n.nodeType === 3) mira(e, n.data)
    for (const a of ['aria-label', 'placeholder', 'alt', 'title']) if (e.hasAttribute(a)) mira(e, e.getAttribute(a))
  }
  return [...mal]
})
const palabras = (s) => s.toLowerCase().split(/[^\p{L}]+/u)
const FECHAS = ['long', 'short'].flatMap((f) => [...Array(12)].map((_, i) => new Date(2024, i, 1).toLocaleDateString('en-US', { month: f })).concat([...Array(7)].map((_, i) => new Date(2024, 0, i + 1).toLocaleDateString('en-US', { weekday: f }))))
// The names of the brands, what the phone's own words say (Intl) and the business policies, which stay in Spanish.
const FIJAS = palabras(`DevDogs Byte WhatsApp COP CSV Excel EN GMT and ago hour hours minutes day days yesterday Servicios que prestamos Recogida y entrega Cancelaciones y reprogramaciones Precios y pagos
  Requisitos para tu perro Responsabilidad, incidentes y emergencias Fotos del servicio Derecho de retracto Otras condiciones CC CE PPT PAS NIT`)

// L-3: each piece goes through some sections and presses every kind of button there, and those of the window it opens.
const PIEZAS = Object.keys(QUIEN).flatMap((q) => Array.from({ length: Math.ceil(SECCIONES[q].length / 2) }, (_, i) => [q, SECCIONES[q].slice(i * 2, i * 2 + 2)]))
const PORTAL = { oficina: 'empresa', independiente: 'paseador' }, hechos = new Set() // a button that two roles have opens the same window: pressed once
async function recorrer([quien, secciones]) {
  const page = await entrar(ui, 'escritorio', quien), mal = new Map()
  // The rows and the notices are what somebody wrote; the codes of the database ("no_asistio") are not a text to show.
  const saben = [...FIJAS, ...palabras(FECHAS.join(' ')), ...palabras([...JSON.stringify(page.tablas).matchAll(/"([^"]*)"/g)].map((m) => m[1]).filter((s) => !/^[a-z_]+$/.test(s)).join(' ')), ...palabras('Portería torre Carlos Medina reservó un baño para Kira Diego Navarro canceló el paseo de Luna del jueves Ana Torres dejó una reseña de 5 estrellas')]
  await sabe(page, saben)
  await marcar(page.context())
  await hablar(ui, page, 'en')
  page.setDefaultTimeout(4000)
  const mira = async (donde) => { for (const x of await sinMarca(page)) if (!mal.has(x)) mal.set(x, donde) }
  const botones = () => page.locator('.dd-content button:visible:not([disabled])')
  for (const s of secciones) {
    await ir(page, s)
    await page.waitForTimeout(150)
    await mira(s)
    // One of each kind: rows and days of a list are the same but for their data.
    const clases = await botones().evaluateAll((bs) => bs.map((b) => (/dd-(fila|dia|cal-)/.test(b.className) ? b.className : (b.getAttribute('aria-label') || b.textContent).replace(/[^⟦]*⟧|\d/g, (x) => x.replace(/\d| [A-ZÁÉÍÓÚ]\S*(?=⟧)/g, '')))))
    for (const i of clases.map((_, i) => i).filter((i) => clases.indexOf(clases[i]) === i && !/Cerrar sesión|Idioma/.test(clases[i]))) {
      const clave = [PORTAL[quien] ?? quien, s, clases[i]].join()
      if (hechos.has(clave)) continue
      hechos.add(clave)
      await ir(page, s)
      const b = botones().nth(i)
      if (!(await b.count())) continue
      await b.evaluate((x) => x.click())
      await page.waitForTimeout(80)
      await mira(`${s} > ${clases[i]}`)
      const caja = page.locator('[role=dialog]:visible').last()
      for (const c of (await caja.count()) ? (await caja.locator('button:visible:not([disabled], .dd-cal-sheet-x)').all()).slice(0, 10) : []) { await c.evaluate((x) => x.click(), null, { timeout: 500 }).catch(() => {}); await page.waitForTimeout(30); await mira(`${s} > ${clases[i]} > window`) }
      for (let n = 0; n < 3 && (await page.locator('[role=dialog]:visible').count()); n++) { await page.keyboard.press('Escape'); await page.waitForTimeout(30) }
      if (await page.locator('[role=dialog]:visible').count() || !(await page.locator('.dd-side').count())) { await page.goto(`${ui.url}/app`); await lista(page) } // a window that is seen only once
    }
  }
  assert.deepEqual(page.errores, [], quien)
  await page.context().close()
  return [...mal].map(([x, donde]) => `${quien}, ${donde}: ${x}`)
}
test('L-3: in a made-up language every section and window of the three portals has only marked texts and data', { timeout: 300_000 }, async () => {
  const cola = [...PIEZAS], mal = []
  await Promise.all(Array.from({ length: 6 }, async () => { while (cola.length) mal.push(...(await recorrer(cola.shift()))) }))
  assert.deepEqual(mal, [])
})

const PUBLICAS = ['', 'login', 'signup', 'unirse', 'nueva-clave', 'privacidad', 'politicas', 'manual']
const visita = async (locale, tamano = 'escritorio') => {
  const context = await ui.navegador.newContext({ viewport: TAMANOS[tamano] ?? tamano, locale, reducedMotion: 'reduce', serviceWorkers: 'block', bypassCSP: true })
  await context.route((u) => u.origin !== ui.url, (r) => r.abort())
  return context
}
test('L-3: the pages without a session too; the legal documents are Spanish and say so', async () => {
  await Promise.all(PUBLICAS.map(async (ruta) => {
    const context = await visita('en-US')
    await marcar(context)
    const page = await context.newPage()
    await sabe(page, [...FIJAS, ...(ruta === 'manual' ? palabras('Portada Índice') : [])])
    await page.goto(`${ui.url}/${ruta}`)
    await page.locator('.muten-outlet > *').first().waitFor()
    await page.waitForTimeout(400)
    assert.deepEqual(await sinMarca(page), [], '/' + ruta)
    if (ruta === 'signup') for (const rol of ['Paseador', 'Empresa']) { await page.reload(); await page.getByRole('button', { name: rol }).first().click(); await page.waitForTimeout(100); assert.deepEqual(await sinMarca(page), [], `signup ${rol}`) }
    if (/privacidad|politicas/.test(ruta)) {
      assert.ok(await page.locator('[lang=es] h1, [lang=es] h2').count() > 3, ruta)
      assert.match(await page.locator('.pv-otro').first().textContent(), /^⟦Este documento está en español/)
    }
    await context.close()
  }))
})

test('L-5: the window changes the language, keeps the section, stays without a session, and gives the focus back', async () => {
  const page = await entrar(ui, 'escritorio', 'cliente')
  await ir(page, 'Perfil')
  await page.getByRole('button', { name: 'Idioma y letra' }).click()
  const ventana = page.getByRole('dialog', { name: 'Idioma y letra' })
  assert.equal(await ventana.getByRole('button', { name: 'Español' }).getAttribute('aria-pressed'), 'true')
  await page.keyboard.press('Escape')
  await page.waitForFunction(() => document.activeElement.textContent === 'Idioma y letra', null, { timeout: 2000 })
  await page.getByRole('button', { name: 'Idioma y letra' }).click()
  await ventana.getByRole('button', { name: 'Français' }).click()
  await page.waitForFunction(() => document.documentElement.lang === 'fr')
  await page.locator('.dd-side .dd-on', { hasText: 'Profil' }).waitFor()
  await page.getByRole('button', { name: textosDe('fr')['Cerrar sesión'] }).first().click()
  const fin = page.getByRole('dialog').getByRole('button', { name: textosDe('fr')['Cerrar sesión'] })
  if (await fin.count()) await fin.click()
  await page.waitForURL('**/login')
  await page.getByRole('button', { name: textosDe('fr')['Entrar'] }).waitFor()
  assert.equal(await page.evaluate(() => document.documentElement.lang), 'fr')
  await page.context().close()
})

test('L-6: when the file of the language is not there, the app opens in Spanish', async () => {
  const context = await visita('en-US'), page = await context.newPage()
  await context.route('**/idiomas/**', (r) => r.fulfill({ status: 404, body: '' }))
  await page.goto(`${ui.url}/login`)
  await page.getByRole('button', { name: 'Entrar' }).waitFor()
  assert.equal(await page.evaluate(() => document.documentElement.lang), 'es')
  await context.close()
})

test('L-4: a dog called "Guardar" and a note that says "Hoy" are shown as they were written', async () => {
  const page = await entrar(ui, 'escritorio', 'empresa', { cambia: (t) => { t.perros[0].nombre = 'Guardar'; t.perros[0].tips = 'Hoy'; t.perros[1].nombre = '%1 <b>x</b>' } })
  await hablar(ui, page, 'en')
  await ir(page, textosDe('en').Perros)
  await page.locator('.dd-fila', { hasText: 'Guardar' }).first().click()
  assert.ok(await page.locator('.dd-detalle').getByText('Hoy', { exact: true }).count())
  assert.ok(await page.getByText('%1 <b>x</b>').count())
  await page.context().close()
})

test('L-8: in every language and at every width no button cuts its text and nothing goes sideways', { timeout: 300_000 }, async () => {
  const mal = []
  await Promise.all(['en', 'pt', 'fr'].flatMap((id) => ['empresa', 'independiente', 'cliente'].map(async (quien) => {
    const page = await entrar(ui, 'escritorio', quien), menu = page.locator('.dd-side .dd-lnk'), opciones = page.locator('button.dd-pf-opt:not(.dd-pf-idioma)')
    await hablar(ui, page, id)
    const mide = async (donde) => { for (const [width, height] of ANCHOS) { await page.setViewportSize({ width, height }); await page.waitForTimeout(40); for (const d of await defectos(page)) mal.push(`${id}, ${quien}, ${donde}, ${width}: ${d}`) } }
    for (let i = 0; i < await menu.count(); i++) {
      await menu.nth(i).evaluate((b) => b.click())
      await page.waitForTimeout(150)
      await mide(await menu.nth(i).textContent())
      for (let j = 0, n = await opciones.count(); j < n; j++) {
        await menu.nth(i).evaluate((b) => b.click())
        const nombre = await opciones.nth(j).textContent()
        await opciones.nth(j).evaluate((b) => b.click())
        await page.waitForTimeout(150)
        await mide(nombre)
        await page.keyboard.press('Escape')
      }
    }
    await page.context().close()
  })))
  assert.deepEqual(mal, [])
})
