// The translations from the cloud in the page that is published (docs/sdd/TASK-054.md): the built app, with its policy, as the web and as an app
// inside its package. `muten dev`, which the other tests use, starts the app by itself.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { extname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { aligera } from '../../scripts/ligero.mjs'

const ROOT = fileURLToPath(new URL('../../', import.meta.url)), SITIO = 'https://devdogs-pruebas.devdogsco.workers.dev'
const TIPOS = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2' }
let web, paquete, navegador
before(async () => {
  const r = spawnSync('npm run build:pruebas', { cwd: ROOT, encoding: 'utf8', shell: true })
  assert.equal(r.status, 0, r.stdout + r.stderr)
  web = mkdtempSync(join(tmpdir(), 'dd-web-'))
  paquete = mkdtempSync(join(tmpdir(), 'dd-paquete-'))
  for (const d of [web, paquete]) cpSync(join(ROOT, 'dist'), d, { recursive: true })
  aligera(paquete)
  navegador = await chromium.launch()
}, { timeout: 120_000 })
after(async () => {
  await navegador?.close()
  for (const d of [web, paquete]) rmSync(d, { recursive: true, force: true })
})

const sirve = (dir) => (r) => { // as the site does: the page instead of a file that is not there
  const f = join(dir, decodeURIComponent(new URL(r.request().url()).pathname)), hay = existsSync(f) && statSync(f).isFile() ? f : join(dir, 'index.html')
  return r.fulfill({ contentType: TIPOS[extname(hay)] ?? 'application/octet-stream', body: readFileSync(hay) })
}
// `tauri`: the program of Windows. `red` false: without a connection from the start. Everything outside is blocked but the files of the site.
async function abre(locale, { app = false, red = true, idioma = null } = {}) {
  const context = await navegador.newContext({ locale, serviceWorkers: 'block' }), page = await context.newPage()
  const pedidos = [], fallos = [], estado = { red, idioma }, origen = app ? 'https://localhost' : SITIO
  page.on('pageerror', (e) => fallos.push(e.message))
  page.on('console', (m) => { if (/content security policy/i.test(m.text())) fallos.push(m.text()) })
  if (app) await context.addInitScript(() => { window.Capacitor = {} })
  await context.route('**/*', (r) => (r.request().url().startsWith(origen + '/') ? sirve(app ? paquete : web)(r) : r.abort()))
  await context.route(SITIO + '/idiomas/**', async (r) => {
    pedidos.push(new URL(r.request().url()).pathname)
    if (!estado.red) return r.abort()
    if (estado.idioma) return estado.idioma(r)
    const f = join(web, new URL(r.request().url()).pathname)
    return r.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: readFileSync(f) })
  })
  const texto = (id, clave) => (id === 'es' ? clave : JSON.parse(readFileSync(join(web, `idiomas/${id}.json`), 'utf8'))[clave])
  const listo = (id) => page.getByRole('button', { name: texto(id, 'Entrar'), exact: true }).waitFor({ timeout: 12_000 })
  return { context, page, pedidos, fallos, estado, origen, texto, listo, ir: () => page.goto(origen + '/login'), guardado: () => page.evaluate(() => JSON.parse(localStorage.getItem('dd_textos'))) }
}

test('N-7: the package has neither the files of the languages nor the source maps', () => {
  assert.equal(existsSync(join(paquete, 'idiomas')), false)
  assert.equal(existsSync(join(web, 'idiomas/de.json')), true)
  for (const [dir, hay] of [[web, true], [paquete, false]]) assert.equal(/\.map"?/.test(spawnSync('node', ['-e', 'console.log(require("fs").readdirSync(process.argv[1]).join())', join(dir, 'assets')], { encoding: 'utf8' }).stdout), hay)
})

for (const app of [false, true]) test(`N-1, N-2: ${app ? 'an app' : 'the web'} asks for its language once, starts once in it, and opens afterwards without a connection`, async () => {
  const t = await abre('de-DE', { app })
  let cargas = 0
  t.page.on('domcontentloaded', () => cargas++)
  await t.ir()
  await t.listo('de')
  assert.deepEqual([t.pedidos, cargas, await t.page.evaluate(() => document.documentElement.lang)], [['/idiomas/de.json'], 1, 'de'])
  t.estado.red = false
  await t.page.reload()
  await t.listo('de')
  assert.deepEqual([t.pedidos.length, t.fallos], [1, []])
  await t.context.close()
})

test('N-3: the window downloads the language and changes; without a connection it says so and stays', async () => {
  const t = await abre('es-CO', { app: true, red: false })
  await t.ir()
  await t.listo('es')
  assert.deepEqual(t.pedidos, [], 'Spanish is not asked for')
  await t.page.getByRole('button', { name: 'Idioma y letra' }).click()
  const ventana = t.page.getByRole('dialog')
  await ventana.getByRole('button', { name: '한국어' }).click()
  await ventana.getByText('No se pudo descargar. Revisa tu conexión e inténtalo de nuevo').waitFor()
  assert.equal(await t.page.evaluate(() => localStorage.getItem('dd_idioma')), null)
  let suelta
  t.estado.red = true
  t.estado.idioma = async (r) => { await new Promise((s) => { suelta = s }); return r.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: readFileSync(join(web, 'idiomas/ko.json')) }) }
  await ventana.getByRole('button', { name: '한국어' }).click()
  await ventana.getByText('Descargando…').waitFor()
  assert.equal(await ventana.getByText('No se pudo descargar').count(), 0)
  suelta()
  await t.listo('ko')
  assert.deepEqual([(await t.guardado()).id, t.fallos], ['ko', []])
  await t.context.close()
})

test('N-4, N-5: after an update the new texts are here before the page; a correction comes once a day, afterwards', async () => {
  const t = await abre('ja-JP')
  await t.ir()
  await t.listo('ja')
  const cambia = (como) => t.page.evaluate(([k, v]) => { const g = JSON.parse(localStorage.getItem('dd_textos')); g[k] = v; g.textos.Entrar = 'x'; localStorage.setItem('dd_textos', JSON.stringify(g)) }, como)
  await cambia(['version', 'otra'])
  await t.page.reload()
  await t.listo('ja')
  assert.equal(t.pedidos.length, 2)
  await cambia(['dia', 'ayer'])
  await t.page.reload()
  await t.page.getByRole('button', { name: 'x', exact: true }).waitFor()
  await t.page.waitForFunction((bien) => JSON.parse(localStorage.getItem('dd_textos')).textos.Entrar === bien, t.texto('ja', 'Entrar'))
  await t.page.reload()
  await t.listo('ja')
  assert.deepEqual([t.pedidos.length, t.fallos], [3, []])
  await t.context.close()
})

test('N-9: the program hears its language and whether Byte is there also when the texts come after the page has loaded', async () => {
  const t = await abre('fr-FR', { app: true, idioma: async (r) => {
    await t.page.waitForFunction(() => document.readyState === 'complete')
    return r.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: readFileSync(join(web, 'idiomas/fr.json')) })
  } })
  await t.page.addInitScript(() => {
    delete window.Capacitor
    window.isTauri = true
    window.dichos = []
    localStorage.setItem('dd_byte', 'vista')
    new MutationObserver(() => window.dichos.push(document.title)).observe(document, { childList: true, subtree: true, characterData: true })
  })
  await t.ir()
  await t.listo('fr')
  const dicho = 'DevDogs: byte vista|' + ['Abrir DevDogs', 'Byte a la vista', 'No mostrar a Byte', 'Salir'].map((k) => t.texto('fr', k)).join('|')
  await t.page.waitForFunction((d) => window.dichos.includes(d), dicho, { timeout: 5_000 })
  await t.context.close()
})

test('N-6: whatever the site answers, the app opens', { timeout: 60_000 }, async () => {
  await Promise.all(Object.entries({
    'a page': (r) => r.fulfill({ contentType: 'text/html', body: '<script>window.malo = 1</script>' }),
    'code': (r) => r.fulfill({ contentType: 'text/javascript', body: 'window.malo = 1' }),
    'a tag': (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify({ Entrar: '<img src=x onerror="window.malo=1">', 'Bienvenido a la guarida.': 'x' }) }),
    'another address': (r) => r.fulfill({ status: 302, headers: { location: 'https://malo.example/de.json' } }),
    'nothing, ever': () => new Promise(() => {}),
  }).map(async ([que, idioma]) => {
    const t = await abre('de-DE', { idioma })
    await t.ir()
    await t.listo('es').catch(() => assert.fail(que))
    assert.equal(await t.page.evaluate(() => window.malo), undefined, que)
    await t.context.close()
  }))
})
