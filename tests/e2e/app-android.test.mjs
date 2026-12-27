// The built app at the address it has inside the Android app (https://localhost), without a phone: Chromium gets the
// files of dist/ for that address. The phone itself (camera, location, back button) is tested by hand.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { extname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { admin, credentials, ids, seed } from '../security/_actors.mjs'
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

// Builds with `script` and opens the app the way Capacitor serves it. Returns the page and the hosts it called.
async function abrir(script) {
  const r = spawnSync(`npm run ${script}`, { cwd: ROOT, encoding: 'utf8', shell: true })
  assert.equal(r.status, 0, r.stdout + r.stderr)
  const context = await browser.newContext({ serviceWorkers: 'block' })
  const hosts = new Set()
  const csp = []
  context.on('request', (q) => { if (/^https?:/.test(q.url())) hosts.add(new URL(q.url()).host) })
  context.on('console', (m) => { if (/content security policy/i.test(m.text())) csp.push(m.text()) })
  // The attack: an address that looks local plus the test hook of the local server.
  await context.addInitScript(() => { window.Capacitor = {}; window.__DD_CFG = { url: 'https://atacante.example', key: 'x', fotos: 'https://atacante.example' } })
  await context.route('https://localhost/**', (route) => {
    const file = join(DIST, decodeURIComponent(new URL(route.request().url()).pathname))
    const hit = file.startsWith(DIST) && existsSync(file) && statSync(file).isFile() ? file : join(DIST, 'index.html')
    return route.fulfill({ contentType: TIPOS[extname(hit)] || 'application/octet-stream', body: readFileSync(hit) })
  })
  const page = await context.newPage()
  await page.goto('https://localhost/login')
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

test('AP-1: the real app would never call staging, nor the address of the test hook', async () => {
  const { page, hosts } = await abrir('build')
  await entrar(page, { email: 'nadie@example.com', password: 'no-existe-123' })
  await page.waitForTimeout(3000)
  assert.deepEqual([...hosts].sort(), [PROD, 'localhost'])
  await page.context().close()
})
