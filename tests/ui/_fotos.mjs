// Pictures of the UI (docs/sdd/TASK-034.md). Starts `muten dev` and photographs the catalogue and the entry pages with
// every host but the dev server blocked: no account and no staging data. Run it by hand (`npm run ui:aceptar`) to write
// the approved pictures in docs/ui/.
import { spawn } from 'node:child_process'
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { chromium } from 'playwright'
import sharp from 'sharp'

const ROOT = fileURLToPath(new URL('../../', import.meta.url))
const MUTEN = join(ROOT, 'node_modules/@muten/core/dist/bin/muten.js')
export const APROBADAS = join(ROOT, 'docs/ui')
export const DIFERENCIAS = fileURLToPath(new URL('./_diferencias/', import.meta.url))
export const TAMANOS = { telefono: { width: 390, height: 844 }, escritorio: { width: 1280, height: 800 } }
// Entry pages, each left in the state that shows its pieces: a role chosen, a field with its error.
const ENTRADA = {
  login: (page) => page.evaluate(() => document.activeElement.blur()), // ready to type on a computer (TASK-044)
  signup: (page) => page.getByRole('button', { name: 'Paseador' }).click(),
  unirse: (page) => page.getByLabel('Correo').fill('correo'),
}

// Without motion and without the start screen, which covers the page for a second.
// The catalogue as tall as it is: on the computer a portal scrolls inside its frame and a tall piece would be cut.
const ENTERO = '.frame{height:auto!important} .dd-lienzo,.muten-outlet,.muten-outlet>.dd-app{flex:none!important} .dd-app>.dd-content{overflow:visible!important}'
const QUIETO = '#boot{display:none!important} *,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important}'

const PUNTOS = 0.0005 // share of the points that may differ: text drawing, never a colour, a size or a missing piece
// Why two pictures are not the same ('' when they are).
export async function difieren(a, b) {
  const [x, y] = await Promise.all([a, b].map((png) => sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true })))
  if (x.info.width !== y.info.width || x.info.height !== y.info.height) return `${x.info.width}x${x.info.height} → ${y.info.width}x${y.info.height}`
  let distintos = 0
  for (let i = 0; i < x.data.length; i += 4) if (Math.max(Math.abs(x.data[i] - y.data[i]), Math.abs(x.data[i + 1] - y.data[i + 1]), Math.abs(x.data[i + 2] - y.data[i + 2])) > 24) distintos++
  return distintos > (x.data.length / 4) * PUNTOS ? `${distintos} points` : ''
}

export async function abrir() {
  const child = spawn(process.execPath, [MUTEN, 'dev', ROOT], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] })
  const url = await new Promise((resolve, reject) => {
    let out = ''
    child.stdout.on('data', (d) => { out += d; const m = out.match(/http:\/\/localhost:(\d+)\//); if (m) resolve(`http://127.0.0.1:${m[1]}`) })
    child.on('exit', (code) => reject(new Error(`muten dev exited with ${code}:\n${out}`)))
  })
  const browser = await chromium.launch()
  // The server of another test file, when it starts, makes this one say "reload" in the middle of a test: nobody listens.
  const contexto = browser.newContext.bind(browser)
  browser.newContext = async (o) => { const c = await contexto(o); await c.route('**/_reload', (r) => r.fulfill({ status: 204 })); return c }
  const pagina = async (tamano, { app = false } = {}) => {
    const context = await browser.newContext({ viewport: TAMANOS[tamano], reducedMotion: 'reduce', serviceWorkers: 'block', bypassCSP: true, locale: 'es-CO' })
    if (app) await context.addInitScript(() => { window.Capacitor = {} })
    await context.route((u) => u.origin !== url, (r) => r.abort())
    return context.newPage()
  }
  const quieta = async (page) => {
    await page.addStyleTag({ content: QUIETO })
    await page.evaluate(async () => { await document.fonts.ready; await Promise.all([...document.images].map((i) => i.decode().catch(() => {}))) })
    // The app starts with it ticked and the web does not (TASK-040, S9): the pictures compare the look.
    for (const caja of await page.getByRole('checkbox', { name: 'Mantener la sesión iniciada' }).all()) await caja.evaluate((e) => { if (e.checked) e.click() })
  }
  return {
    url,
    pagina,
    navegador: browser,
    quieta,
    // { name: png } of every piece of the catalogue and of the entry pages, and the classes seen on them.
    async fotos(tamano, opciones) {
      const page = await pagina(tamano, opciones)
      const fotos = {}
      const clases = new Set()
      const mirar = async () => { for (const c of await page.evaluate(() => [...document.querySelectorAll('[class]')].flatMap((e) => [...e.classList]))) clases.add(c) }
      await page.goto(`${url}/catalogo`)
      await page.locator('#ui-colores').waitFor({ timeout: 15_000 })
      await quieta(page)
      await page.addStyleTag({ content: ENTERO })
      await mirar()
      for (const pieza of await page.locator('.ui-pieza').all()) {
        // Alone on the page: a piece that grows must not move the others by half a point and change their pictures.
        // Cut out of the whole page: a piece about as tall as the window comes out of `locator.screenshot` with its last points unpainted.
        await pieza.evaluate((e) => { document.querySelectorAll('.ui-pieza').forEach((x) => { x.style.display = x === e ? '' : 'none' }) })
        const { x, y, width, height } = await pieza.boundingBox()
        fotos[(await pieza.getAttribute('id')).slice(3)] = await page.screenshot({ fullPage: true, clip: { x, y: y + (await page.evaluate(() => scrollY)), width, height } })
      }
      for (const [ruta, preparar] of Object.entries(ENTRADA)) {
        await page.goto(`${url}/${ruta}`)
        await page.locator('.muten-outlet > *').first().waitFor()
        await quieta(page)
        await preparar(page)
        await mirar()
        fotos[ruta] = await page.screenshot()
      }
      await page.context().close()
      return { fotos, clases }
    },
    async cerrar() {
      await browser.close()
      if (process.platform === 'win32') spawn('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' })
      else child.kill()
    },
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const ui = await abrir()
  try {
    rmSync(DIFERENCIAS, { recursive: true, force: true })
    await Promise.all(Object.keys(TAMANOS).map(async (tamano) => {
      const { fotos } = await ui.fotos(tamano)
      rmSync(join(APROBADAS, tamano), { recursive: true, force: true })
      mkdirSync(join(APROBADAS, tamano), { recursive: true })
      for (const [nombre, png] of Object.entries(fotos)) writeFileSync(join(APROBADAS, tamano, `${nombre}.png`), png)
      console.log(`${tamano}: ${Object.keys(fotos).join(', ')}`)
    }))
  } finally { await ui.cerrar() }
}
