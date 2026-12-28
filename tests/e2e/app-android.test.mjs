// The built app at the address it has inside the Android app (https://localhost), without a phone: Chromium gets the
// files of dist/ for that address. The phone itself (camera, location, back button) is tested by hand.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { extname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { admin, credentials, identidades, ids, seed } from '../security/_actors.mjs'
import { loadConfig } from '../security/_env.mjs'

const ROOT = fileURLToPath(new URL('../../', import.meta.url))
const DIST = join(ROOT, 'dist')
const TIPOS = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2' }
const PROD = 'agutaluxzruuthbbagkh.supabase.co'
const hoy = () => new Date(Date.now() - 5 * 3600e3).toISOString().slice(0, 10)
let browser
let fecha

before(async () => {
  await seed()
  const paseo = admin().from('prestaciones')
  fecha = (await paseo.select('fecha').eq('id', ids.prestaciones.p1).single()).data.fecha
  await admin().from('prestaciones').update({ fecha: hoy(), estado: 'programado' }).eq('id', ids.prestaciones.p1)
  // Production does not resolve in this browser: nothing here can reach it.
  browser = await chromium.launch({ args: [`--host-resolver-rules=MAP ${PROD} ~NOTFOUND, MAP devdogs-fotos.devdogsco.workers.dev ~NOTFOUND`] })
}, { timeout: 120_000 })
after(async () => {
  await browser?.close()
  await admin().from('prestaciones').update({ fecha, estado: 'programado' }).eq('id', ids.prestaciones.p1)
})

// The phone's side of the plugins the app uses: it answers as Android does and notes what it was asked.
function telefono() {
  const t = { puestos: new Map(), archivos: new Map(), compartidos: [], borrados: 0, permiso: 'prompt', widget: [], fijados: 0 }
  const metodos = {
    LocalNotifications: {
      getPending: () => ({ notifications: [...t.puestos.values()] }),
      cancel: ({ notifications }) => { for (const n of notifications) t.puestos.delete(n.id) },
      schedule: ({ notifications }) => { for (const n of notifications) t.puestos.set(n.id, n) },
      checkPermissions: () => ({ display: t.permiso }),
      requestPermissions: () => { t.permiso = 'granted'; return { display: t.permiso } },
      removeAllDeliveredNotifications: () => { t.borrados++ },
    },
    Filesystem: {
      rmdir: ({ path }) => { for (const k of t.archivos.keys()) if (k.startsWith(path)) t.archivos.delete(k) },
      writeFile: ({ path, data }) => { t.archivos.set(path, Buffer.from(data, 'base64').toString()); return { uri: `file:///cache/${path}` } },
    },
    Byte: { poner: ({ datos }) => { t.widget.push(datos) }, fijar: () => { t.fijados++ }, addListener: () => {} }, // nativo/android
    Share: { share: ({ files }) => { t.compartidos.push(...files) } },
  }
  t.responder = (plugin, metodo, opciones) => metodos[plugin][metodo](opciones)
  t.PluginHeaders = Object.entries(metodos).map(([name, m]) => ({ name, methods: Object.keys(m).map((k) => ({ name: k, rtype: k === 'addListener' ? 'none' : 'promise' })) }))
  return t
}
async function hasta(condicion, que) {
  for (let i = 0; i < 60; i++) { if (condicion()) return; await new Promise((r) => setTimeout(r, 500)) }
  assert.fail(que)
}

// Builds with `script` and opens the app the way Capacitor serves it. Returns the page and the hosts it called.
async function abrir(script, tel, ruta = '/login') {
  const r = spawnSync(`npm run ${script}`, { cwd: ROOT, encoding: 'utf8', shell: true })
  assert.equal(r.status, 0, r.stdout + r.stderr)
  const context = await browser.newContext({ serviceWorkers: 'block' })
  const hosts = new Set()
  const csp = []
  context.on('request', (q) => { if (/^https?:/.test(q.url())) hosts.add(new URL(q.url()).host) })
  context.on('console', (m) => { if (/content security policy/i.test(m.text())) csp.push(m.text()) })
  // The attack: an address that looks local plus the test hook of the local server.
  await context.addInitScript(() => { window.Capacitor = {}; window.__DD_CFG = { url: 'https://atacante.example', key: 'x', fotos: 'https://atacante.example' } })
  if (tel) {
    await context.exposeFunction('__nativo', tel.responder)
    await context.addInitScript((PluginHeaders) => { window.androidBridge = {}; window.__oyentes = {}; window.Capacitor = { PluginHeaders, nativePromise: (...a) => window.__nativo(...a), nativeCallback: (_p, _m, { eventName }, cb) => { window.__oyentes[eventName] = cb; return '1' } } }, tel.PluginHeaders)
  }
  await context.route('https://localhost/**', (route) => {
    const file = join(DIST, decodeURIComponent(new URL(route.request().url()).pathname))
    const hit = file.startsWith(DIST) && existsSync(file) && statSync(file).isFile() ? file : join(DIST, 'index.html')
    return route.fulfill({ contentType: TIPOS[extname(hit)] || 'application/octet-stream', body: readFileSync(hit) })
  })
  const page = await context.newPage()
  await page.goto('https://localhost' + ruta)
  return { page, hosts, csp }
}

async function entrar(page, { email, password }) {
  await page.getByPlaceholder('tu@correo.com').fill(email)
  await page.getByPlaceholder('••••••••').fill(password)
  await page.getByRole('button', { name: 'Entrar', exact: true }).click()
}

test('AP-1: the test app signs a walker in, shows the day and talks only to staging', async () => {
  const { page, hosts, csp } = await abrir('build:pruebas')
  await entrar(page, credentials('WALKER_CO'))
  await page.waitForURL('https://localhost/app', { timeout: 30_000 })
  await page.getByText(/^Tienes 1 grupo/).first().waitFor({ timeout: 30_000 })
  await page.waitForLoadState('networkidle')
  const { url, fotosUrl } = loadConfig()
  const permitidos = ['localhost', new URL(url).host, fotosUrl && new URL(fotosUrl).host]
  assert.deepEqual([...hosts].filter((h) => !permitidos.includes(h)), [])
  assert.deepEqual(csp, [], 'nothing blocked by the CSP')
  await page.context().close()
})

test('AP-5: the phone gets a notice 15 minutes before the outing, with the name and the hour only; a cancelled one goes away, and so does everything on sign-out', async () => {
  const manana = new Date(Date.now() - 5 * 3600e3 + 864e5).toISOString().slice(0, 10)
  const p1 = () => admin().from('prestaciones')
  const { detalle } = (await p1().select('detalle').eq('id', ids.prestaciones.p1).single()).data
  await p1().update({ fecha: manana, estado: 'programado', detalle: { ...detalle, hora: '08:00' } }).eq('id', ids.prestaciones.p1)
  const id = Date.parse(`${manana}T08:00:00-05:00`) / 60000
  const tel = telefono()
  tel.puestos.set(7, { id: 7 }) // left by whoever used this phone before
  const { page } = await abrir('build:pruebas', tel)
  try {
    await hasta(() => tel.puestos.size === 0 && tel.borrados > 0, 'without a session nothing stays scheduled')
    assert.equal(tel.permiso, 'prompt', 'nobody is asked for a permission at the door')
    assert.equal(await page.evaluate(() => globalThis.__ddWeb), 'https://devdogs-pruebas.devdogsco.workers.dev')
    await entrar(page, credentials('WALKER_CO'))
    await page.waitForURL('https://localhost/app', { timeout: 30_000 })
    await hasta(() => tel.puestos.has(id), 'the notice was not scheduled')
    const { schedule, ...aviso } = tel.puestos.get(id)
    assert.deepEqual(aviso, { id, title: 'DevDogs', body: 'El paseo de Rex es hoy a las 08:00', largeIcon: 'byte_aviso', isExactNotification: false })
    assert.equal(+new Date(schedule.at), id * 60000 - 15 * 60000)

    const refrescar = () => page.evaluate(() => window.dispatchEvent(new Event('supa:refresh')))
    await page.context().setOffline(true)
    await refrescar()
    await page.waitForTimeout(4000)
    assert.ok(tel.puestos.has(id), 'without a signal the notice stays')
    await page.context().setOffline(false)
    await p1().update({ estado: 'cancelado' }).eq('id', ids.prestaciones.p1)
    await refrescar()
    await hasta(() => !tel.puestos.has(id), 'the notice of a cancelled outing stayed')

    await p1().update({ estado: 'programado' }).eq('id', ids.prestaciones.p1)
    await refrescar()
    await hasta(() => tel.puestos.has(id), 'the notice did not come back')
    await page.evaluate(() => globalThis.__supa.auth.signOut())
    await page.waitForURL('**/login', { timeout: 30_000 })
    await hasta(() => tel.puestos.size === 0, 'a notice outlived the session')
  } finally {
    await page.context().close()
    await p1().update({ fecha: hoy(), estado: 'programado', detalle }).eq('id', ids.prestaciones.p1)
  }
})

test('AW-1 to AW-3: Byte\'s widget says the next outing and nothing else, its buttons open only screens of that role, and signing out without a signal empties it', async () => {
  const manana = new Date(Date.now() - 5 * 3600e3 + 864e5).toISOString().slice(0, 10)
  const p1 = () => admin().from('prestaciones')
  const { detalle } = (await p1().select('detalle').eq('id', ids.prestaciones.p1).single()).data
  await p1().update({ fecha: manana, estado: 'programado', detalle: { ...detalle, hora: '08:00' } }).eq('id', ids.prestaciones.p1)
  assert.equal((await admin().from('negocio_identidad').update({ telefono: '300 123 4567' }).eq('negocio_id', ids.negocios.A)).error, null)
  const tel = telefono()
  const { page } = await abrir('build:pruebas', tel, '/')
  const tocar = (a) => page.evaluate((a) => window.__oyentes.ir({ a }), a)
  try {
    await page.waitForURL('https://localhost/login', { timeout: 30_000 }) // not the public page
    await hasta(() => tel.widget.at(-1) === '', 'without a session the widget is empty')
    const { email, password } = credentials('CLIENT')
    await tocar('perfil') // tapped before signing in: it waits
    await entrar(page, { email, password })
    await page.waitForURL('https://localhost/cliente', { timeout: 30_000 })
    await page.getByRole('button', { name: 'Escribir por WhatsApp' }).waitFor({ timeout: 30_000 })

    await hasta(() => tel.widget.at(-1), 'the widget was not filled')
    const { cuadros, botones } = JSON.parse(tel.widget.at(-1))
    assert.deepEqual(botones, [{ texto: 'Programar', ir: 'reservar' }, { texto: 'Conectar', ir: 'perfil' }])
    assert.ok(cuadros.some((c) => c.texto === 'El paseo de Rex es hoy a las 08:00' && c.cara === 'aviso' && c.desde === Date.parse(manana + 'T07:45:00-05:00')))
    for (const c of cuadros) assert.deepEqual(Object.keys(c), ['desde', 'texto', 'cara'])
    for (const dato of [email, '300 123 4567', ids.users.CLIENT]) assert.ok(!tel.widget.at(-1).includes(dato), dato)

    await page.context().route('https://wa.me/**', (r) => r.fulfill({ body: 'ok' }))
    const [chat] = await Promise.all([page.context().waitForEvent('page'), page.getByRole('button', { name: 'Escribir por WhatsApp' }).click()])
    assert.equal(new URL(chat.url()).href, 'https://wa.me/573001234567')
    await chat.close()

    await tocar('reservar')
    await page.getByRole('heading', { name: 'Reservar', exact: true }).waitFor()
    await tocar('perfil')
    await page.waitForFunction(() => { const y = document.getElementById('dd-contacto')?.getBoundingClientRect().top; return y >= 0 && y < 200 }) // straight to the contact
    await tocar('reservar')
    await page.getByRole('heading', { name: 'Reservar', exact: true }).waitFor()
    for (const ajena of ['invitar', 'gruposadmin', 'x', '"><img src=x>', '']) await tocar(ajena)
    await page.waitForTimeout(500)
    assert.ok(await page.getByRole('heading', { name: 'Reservar', exact: true }).isVisible(), 'a screen of another role was obeyed')

    await page.goto('https://localhost/mis-datos')
    await page.getByRole('button', { name: 'Descargar mis datos' }).waitFor({ timeout: 30_000 })
    await tocar('reservar') // from a page that is not the portal
    await page.waitForURL('https://localhost/cliente', { timeout: 30_000 })
    await page.getByRole('heading', { name: 'Reservar', exact: true }).waitFor({ timeout: 30_000 })

    await page.reload()
    await page.getByRole('button', { name: 'Mantener a la vista' }).click()
    await hasta(() => tel.fijados === 1, 'Android was not asked to place the widget')

    await hasta(() => tel.widget.at(-1), 'the widget was emptied with the session open')
    await tocar('perfil')
    await page.context().setOffline(true)
    await page.getByRole('button', { name: 'Cerrar sesión' }).click()
    await hasta(() => tel.widget.at(-1) === '', 'a dog\'s name outlived the session on the home screen')
  } finally {
    await page.context().close()
    await p1().update({ fecha: hoy(), estado: 'programado', detalle }).eq('id', ids.prestaciones.p1)
    await identidades()
  }
})

test('a download opens the phone\'s share sheet with the file, and the copy is deleted the next time the app opens', async () => {
  const tel = telefono()
  const { page } = await abrir('build:pruebas', tel)
  const { email, password } = credentials('WALKER_CO')
  await entrar(page, { email, password })
  await page.waitForURL('https://localhost/app', { timeout: 30_000 })
  await page.goto('https://localhost/mis-datos')
  await page.getByRole('button', { name: 'Descargar mis datos' }).click()
  await hasta(() => tel.compartidos.length === 1, 'nothing was shared')
  assert.deepEqual(tel.compartidos, ['file:///cache/exportes/mis-datos-devdogs.json'])
  assert.equal(JSON.parse(tel.archivos.get('exportes/mis-datos-devdogs.json')).cuenta.email, email)
  await page.reload()
  await hasta(() => tel.archivos.size === 0, 'the copy stayed on the phone')
  await page.context().close()
})

test('AP-1: the real app would never call staging, nor the address of the test hook', async () => {
  const { page, hosts } = await abrir('build')
  await entrar(page, { email: 'nadie@example.com', password: 'no-existe-123' })
  await page.waitForTimeout(3000)
  assert.deepEqual([...hosts].sort(), [PROD, 'localhost'])
  await page.context().close()
})
