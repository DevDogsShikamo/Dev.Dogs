// The built Windows program (docs/sdd/TASK-037.md), opened for real: `npm run windows:pruebas`, or another copy in
// DEVDOGS_EXE (GitHub installs it first). Playwright drives its WebView2 through the debugging port that Microsoft documents for tests, with a
// throwaway data folder. The part with a session needs .env.test: GitHub has none and skips it.
import { after, test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const RAIZ = fileURLToPath(new URL('../../', import.meta.url))
const EXE = process.env.DEVDOGS_EXE || join(RAIZ, 'src-tauri/target/release/devdogs.exe')
const VENTANAS = join(RAIZ, 'tests/windows/ventanas.ps1')
const suya = process.env.WEBVIEW2_USER_DATA_FOLDER // given by whoever runs it: never deleted here
const datos = suya || mkdtempSync(join(tmpdir(), 'devdogs-'))
const espera = (ms) => new Promise((r) => setTimeout(r, ms))
const PUERTO = join(datos, 'EBWebView/DevToolsActivePort') // WebView2 picks a free port and writes it here
let proceso

async function hasta(f, que, ms = 30_000) {
  for (const fin = Date.now() + ms; Date.now() < fin; await espera(250)) { const r = await f(); if (r) return r }
  throw new Error('timed out: ' + que)
}
async function abrir() {
  rmSync(PUERTO, { force: true })
  proceso = spawn(EXE, { env: { ...process.env, WEBVIEW2_USER_DATA_FOLDER: datos, WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: '--remote-debugging-port=0' } })
  let fallo = 'no port yet'
  const conectar = async () => chromium.connectOverCDP(`http://127.0.0.1:${readFileSync(PUERTO, 'utf8').split('\n')[0].trim()}`).catch((e) => { fallo = e.message; return null })
  const navegador = await hasta(() => existsSync(PUERTO) && conectar(), 'the program did not open its page')
    .catch((e) => { throw new Error(`${e.message}: ${fallo}; exit ${proceso.exitCode}, windows ${JSON.stringify(ventanas())}`) })
  return hasta(() => navegador.contexts()[0].pages().find((p) => p.url().startsWith('https://tauri.localhost/')), 'our page')
}
async function cerrar() {
  if (proceso.exitCode === null) { proceso.kill(); await hasta(() => proceso.exitCode !== null || proceso.signalCode, 'closing') }
  await espera(1500) // WebView2 lets go of its folder
}
after(async () => { if (proceso) await cerrar(); if (!suya) rmSync(datos, { recursive: true, force: true, maxRetries: 10, retryDelay: 500 }) })

// The windows of our process, as Windows sees them: [{ titulo, encima, ancho, alto, x, y, minimizada }].
const ventanas = (orden = []) => JSON.parse(execFileSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', VENTANAS, String(proceso.pid), ...orden], { encoding: 'utf8' }) || '[]').filter((v) => v.titulo)
const byte = () => ventanas().find((v) => v.titulo === 'Byte')
// A click of the person: the browser asks for one before it opens a floating window.
const fijar = async (page) => {
  await page.evaluate(() => { document.addEventListener('click', () => { documentPictureInPicture.requestWindow({ width: 300, height: 90 }).then((w) => { w.document.body.textContent = 'Nala' }) }, { once: true, capture: true }) })
  await page.mouse.click(5, 300)
  await page.waitForFunction(() => documentPictureInPicture.window?.document.body.textContent === 'Nala')
}

test('the program', { skip: process.env.DEVDOGS_EXE || existsSync(EXE) ? false : `there is no ${EXE}` }, async (t) => {
  let page = await abrir()

  await t.test('WN-1: opens in the login, marked as a test, and calls nobody but staging', async () => {
    const otros = []
    page.on('request', (r) => { const { protocol, host } = new URL(r.url()); if (protocol.startsWith('http') && host !== 'tauri.localhost') otros.push(host) })
    await page.reload()
    await page.waitForURL('https://tauri.localhost/login')
    await page.getByPlaceholder('tu@correo.com').waitFor()
    assert.equal(await page.locator('meta[name="dd-entorno"][content="pruebas"]').count(), 1)
    assert.equal(await page.evaluate(() => globalThis.__ddWeb), 'https://devdogs-pruebas.devdogsco.workers.dev')
    assert.equal(await page.evaluate(() => navigator.serviceWorker.getRegistrations().then((r) => r.length)), 0)
    assert.deepEqual(otros.filter((h) => h !== 'ruutxrqocwphzufenzti.supabase.co'), [])
    assert.deepEqual(ventanas().map((v) => v.titulo), ['DevDogs Pruebas'])
  })

  await t.test('WN-2: foreign code in the page cannot call Windows', async () => {
    const intentos = await page.evaluate(() => Promise.all([
      ['plugin:opener|open_url', { url: 'https://example.com' }], ['plugin:opener|open_path', { path: 'C:/Windows' }],
      ['plugin:window|close', { label: 'main' }], ['plugin:webview|create_webview_window', { options: { label: 'x', url: 'https://example.com' } }],
      ['plugin:event|emit', { event: 'x' }], ['plugin:path|resolve_directory', { directory: 1 }],
    ].map(([c, a]) => Promise.race([window.__TAURI_INTERNALS__.invoke(c, a).then(() => c + ' worked', () => ''), new Promise((r) => setTimeout(r, 4000, ''))]))))
    assert.deepEqual(intentos.filter(Boolean), [])
    assert.equal(await page.evaluate(() => typeof window.__TAURI__), 'undefined')
    assert.equal(ventanas().length, 1)
  })

  await t.test('WN-3: neither a link nor a script takes the window elsewhere, nor opens a file', async () => {
    for (const a of ['file:///C:/Windows/win.ini', 'http://tauri.localhost.example/', 'ms-calculator:', 'data:text/html,x']) {
      await page.evaluate((u) => { try { window.open(u) } catch {} ; const e = document.createElement('a'); e.href = u; document.body.append(e); e.click(); e.remove() }, a)
      await espera(400)
      assert.equal(new URL(page.url()).origin, 'https://tauri.localhost', a)
    }
    assert.equal(ventanas().length, 1)
  })

  await t.test('WN-4: Byte stays above the other programs in a small window, and goes when the page is loaded again', async () => {
    await fijar(page)
    const v = await hasta(byte, 'the window of Byte')
    assert.equal(v.encima, true)
    assert.ok(v.alto < v.ancho && v.ancho < 900, JSON.stringify(v))
    const titulo = (t) => page.evaluate((t) => { documentPictureInPicture.window.document.title = t }, t)
    await page.evaluate(() => { document.title = 'Byte fuera' }) // BP-5: the main window is not listened to, nor any other word
    for (const t of ['Byte cerrar', 'DevDogs Pruebas', 'byte fuera', 'Byte fuera ya']) { await titulo(t); await espera(300) }
    assert.deepEqual(ventanas().map((v) => v.titulo).sort(), ['Byte', 'DevDogs Pruebas'])
    await titulo('Byte fuera') // as signOut does, and then the page is loaded again
    await hasta(() => !byte(), 'Byte leaves with his frame')
    await page.reload()
    await fijar(page)
    await hasta(byte, 'Byte comes back')
    await page.reload()
    await hasta(() => !byte(), 'and leaves')
  })

  await t.test('WN-4: with a session: it is still there after a restart, and signing out closes Byte', { skip: existsSync(join(RAIZ, '.env.test')) ? false : 'without .env.test' }, async () => {
    const { credentials, seed } = await import('../security/_actors.mjs')
    await seed()
    const { email, password } = credentials('WALKER_CO')
    await page.getByPlaceholder('tu@correo.com').fill(email)
    await page.getByPlaceholder('••••••••').fill(password)
    await page.getByRole('button', { name: 'Entrar', exact: true }).click()
    await page.waitForURL('https://tauri.localhost/app', { timeout: 60_000 })
    await espera(2000)
    await cerrar()
    page = await abrir()
    await page.waitForURL('https://tauri.localhost/app', { timeout: 60_000 })
    for (let i = 0; i < 2; i++) await page.getByRole('button', { name: 'Mantener a la vista' }).click()
    await hasta(byte, 'the window of Byte')
    assert.equal(ventanas().filter((v) => v.titulo === 'Byte').length, 1)
    assert.match(await page.evaluate(() => documentPictureInPicture.window.document.querySelector('.dd-isla').textContent), /\S/)
    const pulsa = (s) => page.evaluate((s) => documentPictureInPicture.window.document.querySelector(s).click(), s)
    const pildora = byte()
    await pulsa('.dd-isla-pildora')
    const tarjeta = await hasta(() => { const v = byte(); return v.alto > pildora.alto * 2 && v }, 'the pill unfolds')
    assert.ok(Math.abs(pildora.x + pildora.ancho / 2 - tarjeta.x - tarjeta.ancho / 2) <= 1 && tarjeta.y === pildora.y, JSON.stringify([pildora, tarjeta]))
    ventanas(['-Minimiza', 'DevDogs Pruebas'])
    const app = () => ventanas().find((v) => v.titulo === 'DevDogs Pruebas')
    await hasta(() => app().minimizada, 'the app is minimised')
    await pulsa('.dd-isla-abrir')
    await hasta(() => !app().minimizada, 'Byte brings the app back')
    if (process.env.DEVDOGS_FOTO) await espera(20_000) // time to look at it
    await espera(500) // the title goes back to "Byte abierta"
    await pulsa('.dd-isla-pildora')
    await hasta(() => byte().alto === pildora.alto, 'and folds')
    await pulsa('.dd-isla-quitar')
    await hasta(() => !byte(), 'the x takes it away')
    await page.getByRole('button', { name: 'Mantener a la vista' }).click()
    await hasta(byte, 'and it can come back')
    await page.getByRole('button', { name: 'Perfil', exact: true }).filter({ visible: true }).first().click()
    await page.getByRole('button', { name: /Cerrar sesión/ }).filter({ visible: true }).first().click()
    await hasta(() => !byte(), 'Byte leaves with the session')
    await page.waitForURL('https://tauri.localhost/login', { timeout: 30_000 })
  })

  await t.test('WN-4: closing the app closes Byte, and nothing goes on running', async () => {
    await cerrar() // the sign-out may still be loading the page again
    page = await abrir()
    await page.getByPlaceholder('tu@correo.com').waitFor()
    await fijar(page)
    await hasta(byte, 'the window of Byte')
    ventanas(['-Cierra', 'DevDogs Pruebas'])
    await hasta(() => proceso.exitCode !== null, 'the program ends')
    assert.equal(proceso.exitCode, 0)
  })
})
