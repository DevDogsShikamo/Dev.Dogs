// The size of the letters and the help of each screen (docs/sdd/TASK-052.md), with the invented business of _portales.mjs.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { abrir, TAMANOS } from './_fotos.mjs'
import { ANCHOS, defectos, entrar, hablar, ir, lista, QUIEN, SECCIONES } from './_portales.mjs'
import { textosDe } from '../client/_idioma.mjs'

let ui
before(async () => { ui = await abrir() }, { timeout: 60_000 })
after(() => ui?.cerrar())
const mide = (page) => page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).fontSize))
const agranda = async (page) => { await page.evaluate(() => window.__ddLocal.setItem('dd_letra', 'muy-grande')); await page.reload(); await lista(page); assert.ok((await mide(page)) > 16, 'the letters are big') }

test('M-1, M-3: the window makes the letters bigger at once; it stays after loading again and signing out, and the bar of the phone says its names', async () => {
  const page = await entrar(ui, 'telefono', 'cliente')
  const palabras = () => page.locator('.dd-tabbar button').evaluateAll((bs) => bs.map((b) => getComputedStyle(b, '::after').content.replaceAll('"', '')))
  assert.deepEqual([await mide(page), (await palabras())[0]], [16, 'none'])
  await ir(page, 'Perfil')
  await page.getByRole('button', { name: 'Idioma y letra' }).click()
  await page.getByRole('button', { name: 'Muy grande' }).click()
  assert.equal(await mide(page), 20.8)
  assert.deepEqual(await palabras(), ['Inicio', 'Mis perros', 'Reservar', 'Tienda', 'Agenda', 'Perfil'])
  await page.reload()
  assert.equal(await mide(page), 20.8, 'before the page is drawn')
  await page.evaluate(() => { sessionStorage.clear(); for (const k of Object.keys(localStorage)) if (k.startsWith('sb-')) localStorage.removeItem(k) })
  await page.goto(`${ui.url}/login`)
  assert.equal(await mide(page), 20.8, 'signed out')
  await page.evaluate(() => window.__ddLocal.setItem('dd_letra', 'enorme'))
  await page.reload()
  assert.equal(await mide(page), 16, 'M-6: a size that is not in the list')
  await page.context().close()
})

// The entries of the walker's Perfil by their whole name: the shorter one of SECCIONES is not a text to translate.
const OPCIONES = ['Servicios y precios', 'Mis grupos', 'Mi horario', 'Invitar clientes', 'Datos legales del negocio', 'Políticas de tu negocio', 'Incidentes', 'Planes mensuales', 'Reportes y cobros', 'Reseñas']
const pagina = async (quien, idioma) => { const page = await entrar(ui, 'escritorio', quien); if (idioma !== 'es') await hablar(ui, page, idioma); await agranda(page); return page }
for (const idioma of ['es', 'en', 'pt', 'fr', 'de', 'ja', 'ko']) test(`M-2: with the biggest letters nothing is cut nor goes sideways in any section (${idioma})`, { timeout: 180_000 }, async () => {
  const mal = []
  await Promise.all(Object.keys(QUIEN).filter((q) => idioma === 'es' || q !== 'oficina').map(async (quien) => {
    const page = await pagina(quien, idioma), dic = idioma === 'es' ? null : textosDe(idioma)
    for (const s of SECCIONES[quien]) {
      await ir(page, s.split('/').map((x, i) => { const es = i ? OPCIONES.find((o) => o.startsWith(x)) : x; return dic?.[es] ?? es }).join('/'))
      for (const [width, height] of idioma === 'es' ? ANCHOS : [[390, 844], [1280, 800]]) {
        await page.setViewportSize({ width, height })
        await ui.quieta(page)
        for (const d of await defectos(page)) mal.push(`${quien}, ${s}, ${width}: ${d}`)
      }
    }
    await page.context().close()
  }))
  assert.equal(mal.join('\n'), '')
})

test('the bar of the phone covers nothing at the end of a page, with small or big letters', async () => {
  const mal = []
  await Promise.all(['cliente', 'paseador', 'independiente', 'empresa'].flatMap((quien) => [false, true].map(async (grande) => {
    const page = await entrar(ui, 'telefono', quien)
    if (grande) await agranda(page)
    for (const s of SECCIONES[quien]) {
      await ir(page, s)
      const debajo = await page.evaluate(() => {
        for (const e of [document.scrollingElement, ...document.querySelectorAll('.dd-content')]) e.scrollTo(0, 1e6)
        const barra = document.querySelector('.dd-tabbar').getBoundingClientRect().top
        return [...document.querySelectorAll('.dd-content button')].filter((b) => b.checkVisibility() && b.getBoundingClientRect().bottom > barra).map((b) => b.getAttribute('aria-label') || b.textContent)
      })
      if (debajo.length) mal.push(`${quien}, ${s}${grande ? ', big' : ''}: ${debajo}`)
    }
    await page.context().close()
  })))
  assert.equal(mal.join('\n'), '')
})

// The size of each text on screen, in its order. What is only drawn (a picture made of letters) is not there to be read.
const letras = (page) => page.evaluate(() => [...document.querySelectorAll('.muten-outlet *')].map((e, i) => [e, i]).filter(([e]) => [...e.childNodes].some((n) => n.nodeType === 3 && n.data.trim()) && e.checkVisibility() && !e.closest('[aria-hidden=true]')).map(([e, i]) => [`${i} ${e.classList} "${e.textContent.trim().slice(0, 30)}"`, parseFloat(getComputedStyle(e).fontSize)]))
test('M-2: the pages without a session too: every text grows, none goes sideways', async () => {
  const mal = []
  await Promise.all(['', 'login', 'signup', 'unirse', 'nueva-clave', 'privacidad', 'politicas', 'manual'].map(async (ruta) => {
    const context = await ui.navegador.newContext({ viewport: TAMANOS.telefono, locale: 'es-CO', reducedMotion: 'reduce', serviceWorkers: 'block' })
    await context.route((u) => u.origin !== ui.url || u.pathname === '/_reload', (r) => r.abort())
    const page = await context.newPage()
    await page.goto(`${ui.url}/${ruta}`)
    await page.locator('.muten-outlet > *').first().waitFor()
    for (const [width, height] of ANCHOS) {
      await page.setViewportSize({ width, height })
      const mira = async (cual) => { await page.evaluate((c) => { c ? document.documentElement.dataset.letra = c : delete document.documentElement.dataset.letra }, cual); await page.waitForTimeout(150); return letras(page) }
      const antes = new Map(await mira()), crece = await page.evaluate(() => { document.documentElement.dataset.letra = 'muy-grande'; return parseFloat(getComputedStyle(document.documentElement).fontSize) / 16 })
      for (const [e, px] of await mira('muy-grande')) if (antes.has(e) && px < 18 && px < antes.get(e) * crece * 0.98) mal.push(`/${ruta}, ${width}: ${e} ${antes.get(e)} -> ${px}`)
      const largo = await page.evaluate(() => document.documentElement.scrollWidth)
      if (largo > width + 1) mal.push(`/${ruta}, ${width}: the page scrolls sideways: ${largo}`)
    }
    await context.close()
  }))
  assert.equal(mal.join('\n'), '')
})
