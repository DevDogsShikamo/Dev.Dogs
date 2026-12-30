// The built Windows program (docs/sdd/TASK-037.md, TASK-043.md and TASK-046.md), opened for real: `npm run escritorio:pruebas`, or another copy in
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
const MUESTRA = { ...process.env, WEBVIEW2_USER_DATA_FOLDER: datos, WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: '--remote-debugging-port=0' }
let proceso, isla, pagina

async function hasta(f, que, ms = 30_000) {
  for (const fin = Date.now() + ms; Date.now() < fin; await espera(250)) { const r = await f(); if (r) return r }
  throw new Error('timed out: ' + que)
}
async function abrir() {
  rmSync(PUERTO, { force: true })
  proceso = spawn(EXE, { env: MUESTRA })
  let fallo = 'no port yet'
  const conectar = async () => chromium.connectOverCDP(`http://127.0.0.1:${readFileSync(PUERTO, 'utf8').split('\n')[0].trim()}`).catch((e) => { fallo = e.message; return null })
  const navegador = await hasta(() => existsSync(PUERTO) && conectar(), 'the program did not open its page')
    .catch((e) => { throw new Error(`${e.message}: ${fallo}; exit ${proceso.exitCode}, windows ${JSON.stringify(ventanas())}`) })
  pagina = (es) => hasta(() => navegador.contexts()[0].pages().find((p) => p.url().startsWith('https://tauri.localhost/') && p.url().endsWith('/isla.html') === es), 'our page')
  return pagina(false)
}
// Byte's island, once it was chosen.
async function conIsla() {
  isla = await pagina(true)
  await isla.waitForFunction(() => document.querySelector('byte-buddy[mode=isla]:not([style*=opacity])')) // rehearsed, it is seen
  // The mouse of whoever is at this computer goes over the island too, and folds it in the middle of a test.
  await isla.evaluate(() => { for (const q of ['pointerenter', 'pointerleave']) window.addEventListener(q, (e) => { if (e.isTrusted) e.stopImmediatePropagation() }, true); globalThis.mira = () => {} })
}
async function cerrar() {
  if (proceso.exitCode === null) { proceso.kill(); await hasta(() => proceso.exitCode !== null || proceso.signalCode, 'closing') }
  await espera(1500) // WebView2 lets go of its folder
}
after(async () => { if (proceso) await cerrar(); if (!suya) rmSync(datos, { recursive: true, force: true, maxRetries: 10, retryDelay: 500 }) })

const mira = (que) => isla.evaluate((q) => document.querySelector('byte-buddy').dispatchEvent(new PointerEvent(q, { screenX: Math.random() })), que)
// The windows of our process, as Windows sees them, and what is seen of each: [{ titulo, encima, ancho, alto, x, y, minimizada, esquina, borde }].
// "…-siw" is how the single-instance plugin hears the second start: empty, nobody sees it.
const ventanas = (orden = [], cuales = (v) => v.titulo && !v.titulo.endsWith('-siw')) => JSON.parse(execFileSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', VENTANAS, String(proceso.pid), ...orden], { encoding: 'utf8' }) || '[]').filter(cuales)
const byte = () => ventanas().find((v) => v.titulo === 'Byte')
const como = (v = byte()) => (!v ? 'no' : v.alto < 200 ? 'cerrado' : 'abierto') // its window, at 100 % or 125 %: 64 or 366 high
const sinFranja = () => { ventanas(['-Activa', byte().titulo]); const { borde } = byte(); assert.ok(borde < 25, 'Windows draws a title bar behind Byte: ' + borde) } // IS-8
const app = () => ventanas().find((v) => v.titulo === 'DevDogs Pruebas')
const centro = (v) => v.x + v.ancho / 2
const dice = () => isla.locator('byte-buddy').getAttribute('titulo')
const pastilla = () => isla.locator('byte-buddy[mode=isla]')
const flecha = async () => { if (await pastilla().count()) await pastilla().click(); await isla.locator('byte-buddy .abrir').click() }

const menu = async (baja = 0) => { await isla.evaluate(() => { document.querySelector('byte-buddy').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, composed: true })) }); return ventanas(['-Menu', String(baja)], (v) => v) }

test('the program', { skip: process.env.DEVDOGS_EXE || existsSync(EXE) ? false : `there is no ${EXE}` }, async (t) => {
  let page = await abrir()

  await t.test('WN-1: opens in the login, marked as a test, and calls nobody but staging', async () => {
    const otros = []
    page.on('request', (r) => { const { protocol, host } = new URL(r.url()); if (protocol.startsWith('http') && host !== 'tauri.localhost') otros.push(host) })
    await page.evaluate(() => (window.__ddLocal || localStorage).setItem('dd_idioma', 'es')) // else, the language of this Windows
    await page.reload()
    await page.waitForURL('https://tauri.localhost/login')
    await page.getByPlaceholder('tu@correo.com').waitFor()
    assert.equal(await page.locator('meta[name="dd-entorno"][content="pruebas"]').count(), 1)
    assert.equal(await page.evaluate(() => globalThis.__ddWeb), 'https://devdogs-pruebas.devdogsco.workers.dev')
    assert.equal(await page.evaluate(() => navigator.serviceWorker.getRegistrations().then((r) => r.length)), 0)
    assert.deepEqual(otros.filter((h) => !['ruutxrqocwphzufenzti.supabase.co', 'devdogs-pruebas.devdogsco.workers.dev'].includes(h)), [])
    assert.deepEqual(ventanas().map((v) => v.titulo), ['DevDogs Pruebas'], 'BY-1: no island by itself')
  })

  await t.test('R-11: what the page says to a screen reader gets to Windows', async () => {
    const hay = ventanas(['-Nombres', 'DevDogs Pruebas'], (v) => v.texto).map((v) => `${v.tipo}: ${v.texto}`)
    for (const n of ['Edit: Correo', 'Edit: Contraseña', 'Button: Entrar', 'Button: Minimizar', 'Button: Cerrar ventana', 'Hyperlink: Saltar al contenido']) assert.ok(hay.includes(n), `${n} is not in ${JSON.stringify(hay)}`)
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

  await t.test('BY-1, BY-2: Byte is there when he is chosen, in the app or in the menu, and the menu says which; the last of three in a row counts', async () => {
    const elige = (...como) => page.evaluate((como) => { for (const c of como) globalThis.__ddByte(c) }, como)
    await elige('vista')
    await conIsla()
    const vista = [['Abrir DevDogs', false], ['Byte a la vista', true], ['No mostrar a Byte', false], ['Salir', false]].map(([texto, marcado]) => ({ texto, marcado }))
    assert.deepEqual(await menu(), vista)
    await espera(500)
    assert.equal(como(), 'cerrado')
    await menu(3) // No mostrar a Byte
    await hasta(() => como() === 'no', 'he goes')
    assert.equal(await page.evaluate(() => localStorage.getItem('dd_byte')), 'no', 'and the app knows')
    await hasta(() => page.context().pages().length === 1, 'nothing of him is left working')
    await elige('vista', 'no', 'vista', 'no')
    await espera(1500)
    assert.equal(como(), 'no')
    await elige('no', 'vista', 'no', 'vista')
    await conIsla()
    assert.equal(como(), 'cerrado')
    assert.deepEqual(await menu(), vista)
    await espera(500)
  })

  await t.test('L-3, N-7: the menu speaks the language of the app, whose texts come from the site: the program does not carry them', async () => {
    assert.equal(await page.evaluate(() => fetch('/idiomas/fr.json').then((r) => r.json()).then(() => 'inside', () => 'not inside')), 'not inside')
    const pedidos = []
    await page.route('https://devdogs-pruebas.devdogsco.workers.dev/idiomas/*.json', (r) => { // the ones of this copy: the site may have others
      pedidos.push(r.request().url().split('/').pop())
      return r.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: readFileSync(join(RAIZ, 'public/idiomas', pedidos.at(-1))) })
    })
    const habla = async (id, primera) => {
      await page.evaluate((id) => (window.__ddLocal || localStorage).setItem('dd_idioma', id), id)
      await page.reload()
      await hasta(async () => { const [una] = await menu(); await espera(300); return una?.texto === primera }, primera)
    }
    await habla('fr', 'Ouvrir DevDogs')
    assert.deepEqual((await menu()).map((o) => o.texto), ['Ouvrir DevDogs', 'Byte à l’écran', 'Ne pas afficher Byte', 'Quitter'])
    await espera(300)
    await habla('ko', JSON.parse(readFileSync(join(RAIZ, 'public/idiomas/ko.json'), 'utf8'))['Abrir DevDogs'])
    await habla('es', 'Abrir DevDogs')
    assert.deepEqual(pedidos, ['fr.json', 'ko.json'])
    await page.unroute('https://devdogs-pruebas.devdogsco.workers.dev/idiomas/*.json')
    await espera(500)
  })

  await t.test('BY-6: the program tells Byte where the mouse is, and says nothing when it is still', async (este) => {
    await isla.evaluate(() => { globalThis.__visto = []; globalThis.mira = (x, y) => __visto.push([x, y]) })
    const sitios = ventanas(['-Raton'], (v) => v)
    if (!sitios.length) return este.skip('this desktop has no pointer')
    const visto = await isla.evaluate(() => __visto), [ox, oy, dpr] = await isla.evaluate(() => [screenX, screenY, devicePixelRatio])
    assert.ok(visto.length && visto.length < 25, 'ten times a second at most: ' + visto.length)
    assert.ok(visto.some(([a, b]) => sitios.some(({ x, y }) => Math.abs(a - (x / dpr - ox)) < 3 && Math.abs(b - (y / dpr - oy)) < 3)), JSON.stringify([ox, oy, dpr, visto, sitios]))
    await isla.evaluate(() => { globalThis.mira = () => {} })
  })

  await t.test('WN-3: neither a link nor a script takes the window elsewhere, nor opens a file', async () => {
    for (const a of ['file:///C:/Windows/win.ini', 'http://tauri.localhost.example/', 'ms-calculator:', 'data:text/html,x']) {
      await page.evaluate((u) => { try { window.open(u) } catch {} ; const e = document.createElement('a'); e.href = u; document.body.append(e); e.click(); e.remove() }, a)
      await espera(400)
      assert.equal(new URL(page.url()).origin, 'https://tauri.localhost', a)
    }
    await isla.evaluate(() => { location.href = '/login' })
    await espera(400)
    assert.equal(isla.url(), 'https://tauri.localhost/isla.html')
    assert.equal(ventanas().length, 2)
  })

  await t.test('A1: the island is at the middle of the top edge, and takes no click that is not on it; it opens with the pointer or a click, and folds', async () => {
    const cerrada = byte(), pantalla = await page.evaluate(() => screen.width * devicePixelRatio)
    assert.equal(cerrada.encima, true)
    assert.ok(cerrada.borde < 25, 'Windows draws a title bar behind Byte: ' + cerrada.borde)
    sinFranja()
    assert.equal(cerrada.y, 0)
    assert.ok(Math.abs(centro(cerrada) - pantalla / 2) <= 1, JSON.stringify([cerrada, pantalla]))
    assert.ok(Math.abs(cerrada.ancho / cerrada.alto - 164 / 64) < 0.1, JSON.stringify(cerrada))
    assert.equal(cerrada.esquina, false, 'what is beside the closed pill is of the window behind')
    const abierta = () => hasta(() => { const v = byte(); return v.alto > cerrada.alto * 4 && v }, 'it opens')
    const doblada = () => hasta(() => { const v = byte(); return v.alto === cerrada.alto && v }, 'it folds')
    await mira('pointerenter')
    const v = await abierta()
    assert.ok(v.y === 0 && v.esquina && Math.abs(centro(v) - centro(cerrada)) <= 1, JSON.stringify(v))
    if (process.env.DEVDOGS_FOTO) await espera(8_000) // time to look at it
    await mira('pointerleave')
    await doblada()
    await pastilla().click()
    await abierta()
    await mira('pointerleave')
    await espera(900)
    assert.ok(byte().alto > cerrada.alto * 4, 'a click keeps it open')
    sinFranja()
    await isla.locator('byte-buddy .x').click()
    const { borde } = await doblada()
    assert.ok(borde < 25, 'nor after it was used: ' + borde)
    // IS-4: any other word, or one of the main window, does nothing.
    await page.evaluate(() => { document.title = 'Byte abierta' })
    for (const t of ['Byte fuera', 'byte abierta', 'Byte app ya']) { await isla.evaluate((t) => { document.title = t }, t); await espera(300) }
    assert.equal(ventanas().filter((v) => v.alto === cerrada.alto).length, 1)
    await isla.evaluate(() => { document.title = 'Byte' })
  })

  await t.test("IS-6: it grows from the middle and never jumps, neither the card nor Byte's eyes", async () => {
    // What is seen of the island and where Byte's left eye is, in each frame: the pill, or the card cut to a part of itself.
    const mide = () => isla.evaluate(() => new Promise((listo) => {
      const cuadros = [], byte = document.querySelector('byte-buddy'), $ = (s) => byte.shadowRoot.querySelector(s)
      const cuadro = () => {
        const tarjeta = $('.panel'), c = (tarjeta || $('.surface')).getBoundingClientRect(), ojo = $(tarjeta ? '.eye.l' : '#eyeLb').getBoundingClientRect()
        const corte = tarjeta ? getComputedStyle(tarjeta).clipPath.match(/inset\((.*?)( round|\))/)[1].split(' ').map((n) => Math.max(0, parseFloat(n))) : [0]
        const [arriba, dcha = arriba, abajo = arriba, izda = dcha] = corte
        cuadros.push({ izquierda: c.left + izda, derecha: innerWidth - c.right + dcha, abajo: innerHeight - c.bottom + abajo, x: ojo.x + ojo.width / 2, y: ojo.y + ojo.height / 2, ancho: innerWidth })
        if (cuadros.length < 90) requestAnimationFrame(cuadro); else listo(cuadros)
      }
      cuadro()
      if ($('.x')) $('.x').click(); else byte.click()
    }))
    // Each value goes from one end to the other without turning back, and in more than a few steps.
    const suave = (c, campo, baja) => {
      const v = c.map((q) => (baja ? -q[campo] : q[campo]))
      assert.ok(v.every((n, i) => !i || n >= v[i - 1] - 0.6), campo + ' turns back: ' + v)
      assert.ok(new Set(v).size > 6, campo + ' jumps: ' + v)
    }
    for (const abre of [true, false]) {
      const c = await mide()
      assert.ok(c.every((q) => Math.abs(q.izquierda - q.derecha) < 1), 'the same on both sides')
      assert.equal(new Set(c.map((q) => q.ancho)).size, 1, 'its window does not change')
      assert.ok(Math.abs(c.at(-1).izquierda - (abre ? 32 : 346)) < 1, 'it ends at its size: ' + c.at(-1).izquierda)
      for (const campo of ['izquierda', 'abajo', 'x']) suave(c, campo, abre)
      suave(c, 'y', !abre)
    }
    await espera(700)
    // The pointer that leaves when the card is about to end opening: it folds always, and not at once.
    const abiertas = await isla.evaluate(async () => {
      const esp = (ms) => new Promise((r) => setTimeout(r, ms)), modo = () => document.querySelector('byte-buddy').getAttribute('mode'), malas = []
      for (let ms = 430; ms < 470; ms += 4) { abre(true); await esp(ms); const va = vuelo[0].currentTime; abre(false); await esp(va / 2); const pronto = modo(); await esp(500); if (va > 50 && pronto !== 'isla-abierta' || modo() !== 'isla' || document.title !== 'Byte') malas.push([ms, va, pronto, modo(), document.title]) }
      return malas
    })
    assert.deepEqual(abiertas, [])
  })

  await t.test('TASK-045: one bar, ours: maximises without covering the taskbar, restores and minimises; Didit, which has none, gets the one of Windows and commands nothing', async () => {
    const pulsa = async (nombre) => { await page.locator('.frame > .dd-barra').getByLabel(nombre, { exact: true }).click(); await espera(800) }
    const dentro = () => page.evaluate(() => [innerWidth, innerHeight, screen.availWidth, screen.availHeight])
    const caja = () => { const { x, y, ancho, alto } = app(); return [x, y, ancho, alto] }
    const antes = caja(), [w, h, W, H] = await dentro()
    assert.ok(w < W && h < H, `it is born inside the screen: ${[w, h, W, H]}`) // a laptop at 150 % has 1280x720
    await pulsa('Maximizar')
    assert.deepEqual((await dentro()).slice(0, 2), [W, H], 'all the screen but the taskbar')
    await pulsa('Restaurar')
    assert.deepEqual([caja(), (await dentro()).slice(0, 2)], [antes, [w, h]])

    await page.route('https://verify.didit.me/**', (r) => r.fulfill({ contentType: 'text/html', body: '<title>Didit</title>' })) // served here: nobody is called
    await page.evaluate(() => { location.href = 'https://verify.didit.me/x' })
    await page.waitForURL('https://verify.didit.me/x')
    await espera(800)
    assert.ok((await dentro())[1] < h - 15, 'the bar of Windows is there')
    for (const orden of ['minimizar', 'cerrar', 'byte no']) { await page.evaluate((o) => { document.title = 'DevDogs: ' + o }, orden); await espera(500) }
    assert.deepEqual(caja(), antes)
    assert.ok(byte(), 'BY-3')
    await page.goBack()
    await page.waitForURL('https://tauri.localhost/login')
    await page.unroute('https://verify.didit.me/**')
    await espera(1500)
    assert.deepEqual((await dentro()).slice(0, 2), [w, h], 'and ours is alone again')

    await pulsa('Minimizar')
    assert.equal(app().minimizada, true)
    await flecha()
    await hasta(() => !app().minimizada, 'the island brings it back')
  })

  await t.test('A2, A3: closing the window leaves the island; the arrow, or opening the program again, brings the app back', async () => {
    ventanas(['-Cierra', 'DevDogs Pruebas'])
    await hasta(() => !app(), 'the window hides')
    await espera(1000)
    assert.equal(proceso.exitCode, null)
    await flecha()
    await hasta(app, 'the arrow brings it back')
    ventanas(['-Minimiza', 'DevDogs Pruebas'])
    await hasta(() => app().minimizada, 'the app is minimised')
    await flecha()
    await hasta(() => !app().minimizada, 'and from there too')
    await page.locator('.frame > .dd-barra').getByLabel('Cerrar ventana').click() // the X of our bar does the same
    await hasta(() => !app(), 'the window hides')
    const otra = spawn(EXE, { env: MUESTRA })
    await hasta(() => otra.exitCode !== null, 'the second one ends by itself')
    await hasta(app, 'and shows the first')
    assert.equal(ventanas().length, 2)
  })

  await t.test('with a session: kept after a restart, told by the island, and gone from it on sign-out', { skip: existsSync(join(RAIZ, '.env.test')) ? false : 'without .env.test' }, async () => {
    const { credentials, seed } = await import('../security/_actors.mjs')
    await seed()
    const { email, password } = credentials('WALKER_CO')
    const entra = async (guardada) => {
      await page.getByPlaceholder('tu@correo.com').fill(email)
      await page.getByPlaceholder('••••••••').fill(password)
      await page.getByRole('checkbox', { name: 'Mantener la sesión iniciada' }).setChecked(guardada)
      await page.getByRole('button', { name: 'Entrar', exact: true }).click()
      await page.waitForURL('https://tauri.localhost/app', { timeout: 60_000 })
      await hasta(async () => !/Entra a DevDogs/.test(await dice()), 'the island hears from the app')
    }
    assert.match(await dice(), /Entra a DevDogs/)
    await entra(true)
    await espera(2000)
    await cerrar()
    page = await abrir()
    await page.waitForURL('https://tauri.localhost/app', { timeout: 60_000 })
    await conIsla() // BY-2: chosen once, he is there the next time
    await hasta(async () => !/Entra a DevDogs/.test(await dice()), 'the island hears from the app')
    ventanas(['-Cierra', 'DevDogs Pruebas'])
    await hasta(() => !app(), 'the window hides')
    await espera(35_000) // hidden, the app goes on answering
    assert.doesNotMatch(await dice(), /Entra a DevDogs/)
    assert.ok(page.url().endsWith('/app'), 'a kept session goes on')
    await flecha()
    await page.getByRole('button', { name: 'Perfil', exact: true }).filter({ visible: true }).first().click()
    await page.evaluate(() => { window.deAntes = true })
    await page.getByRole('button', { name: /Cerrar sesión/ }).filter({ visible: true }).first().click()
    await hasta(async () => /Entra a DevDogs/.test(await dice()), 'the island forgets', 5_000)
    await hasta(() => page.evaluate(() => !window.deAntes && location.pathname === '/login').catch(() => false), 'the page starts again')
    await entra(false) // IS-3
    ventanas(['-Cierra', 'DevDogs Pruebas'])
    await page.waitForURL('https://tauri.localhost/login', { timeout: 30_000 })
    assert.match(await dice(), /Entra a DevDogs/)
  })
})
