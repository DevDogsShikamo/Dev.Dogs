// Browser E2E harness: starts its OWN `muten dev` server, opens Chromium and points
// the app at STAGING through window.__DD_CFG (honoured by src/lib/authActions.ts only
// on localhost / 127.0.0.1). Import-safe: nothing starts until startApp() is called.
import { spawn, spawnSync } from 'node:child_process'
import { createServer } from 'node:http'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { loadConfig } from '../security/_env.mjs'
import { admin, aprobar } from '../security/_actors.mjs'

const ROOT = fileURLToPath(new URL('../../', import.meta.url))
const MUTEN = fileURLToPath(new URL('../../node_modules/@muten/core/dist/bin/muten.js', import.meta.url))

// muten dev takes 5173 when free and otherwise a free port, and prints the URL. It listens on IPv4, while
// Chromium resolves "localhost" to ::1 first: another dev server on [::1]:5173 (any other project) would
// answer instead. So the browser is pointed at 127.0.0.1, which the app and the Worker treat as local too.
function startServer() {
  const child = spawn(process.execPath, [MUTEN, 'dev', ROOT], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] })
  const url = new Promise((resolve, reject) => {
    let out = ''
    const timer = setTimeout(() => reject(new Error(`muten dev did not report a URL:\n${out}`)), 90_000)
    child.stdout.on('data', (chunk) => {
      out += chunk
      const m = out.match(/http:\/\/localhost:(\d+)\//)
      if (m) {
        clearTimeout(timer)
        resolve(`http://127.0.0.1:${m[1]}`)
      }
    })
    child.on('exit', (code) => reject(new Error(`muten dev exited with ${code}:\n${out}`)))
  })
  return { child, url }
}

// Production build served statically (dist/ from `muten bundle`), with the SPA fallback hosting gives.
// The dev server injects inline scripts of its own (error overlay), which no CSP can allow, so the
// CSP spec runs against the bundle built by `npm run build` (the CSP meta is added by that build only).
function startBundle() {
  const build = spawnSync('npm run build', { cwd: ROOT, encoding: 'utf8', shell: true }) // muten bundle + CSP injection
  if (build.status !== 0) throw new Error(`npm run build failed:
${build.stdout}
${build.stderr}`)
  const dist = join(ROOT, 'dist')
  const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2' }
  const http = createServer((req, res) => {
    const file = normalize(join(dist, decodeURIComponent(new URL(req.url, 'http://x').pathname)))
    const hit = file.startsWith(dist) && existsSync(file) && statSync(file).isFile() ? file : join(dist, 'index.html')
    res.writeHead(200, { 'content-type': types[extname(hit)] || 'application/octet-stream' })
    res.end(readFileSync(hit))
  })
  const url = new Promise((resolve) => http.listen(0, '127.0.0.1', () => resolve(`http://127.0.0.1:${http.address().port}`)))
  return { child: { kill: () => http.close() }, url, http }
}

// Fills the sign-in page and sends it; where it lands is for the test to wait.
export async function iniciar(page, email, password) {
  await page.getByPlaceholder('tu@correo.com').fill(email)
  await page.getByPlaceholder('••••••••').fill(password)
  await page.getByRole('button', { name: 'Entrar', exact: true }).click()
}

export async function startApp({ bundle = false } = {}) {
  const cfg = loadConfig() // refuses production values
  const server = bundle ? startBundle() : startServer()
  const url = await server.url
  const browser = await chromium.launch()
  return {
    url,
    // One context per page: sessions in localStorage must not leak between tests.
    // The page CSP (meta in index.html) is bypassed except for the CSP spec ({ csp: true }), which
    // runs under the real policy; there the production Supabase and photo Worker origins in the meta are
    // swapped for the staging ones (the only edit), because the app talks to staging through __DD_CFG.
    async newPage({ csp = false } = {}) {
      const context = await browser.newContext({ bypassCSP: !csp, locale: 'es-CO' })
      await context.addInitScript(({ url, key, fotos }) => { window.__DD_CFG = { url, key, fotos } }, { url: cfg.url, key: cfg.publishableKey, fotos: cfg.fotosUrl })
      // The step-up dialog asks Supabase to email a code (POST /auth/v1/otp): no real mail from tests; confirmByCode
      // types a code the admin API issues instead.
      await context.route('**/auth/v1/otp*', (route) => route.request().method() === 'OPTIONS'
        ? route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'POST, OPTIONS' } })
        : route.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*' }, json: {} }))
      if (csp) {
        const stagingHost = new URL(cfg.url).host
        await context.route(/^https?:\/\/(localhost|127\.0\.0\.1)[:/][^?]*$/, async (route) => {
          if (route.request().resourceType() !== 'document') return route.continue()
          const res = await route.fetch()
          const body = (await res.text()).replaceAll('agutaluxzruuthbbagkh.supabase.co', stagingHost).replaceAll('devdogs-fotos.devdogsco.workers.dev', cfg.fotosUrl ? new URL(cfg.fotosUrl).host : 'devdogs-fotos.devdogsco.workers.dev')
          return route.fulfill({ response: res, body })
        })
      }
      return context.newPage()
    },
    async stop() {
      await browser.close()
      // taskkill /T because the dev server is a child of node on Windows too.
      if (bundle) server.http.close()
      else if (process.platform === 'win32') spawn('taskkill', ['/PID', String(server.child.pid), '/T', '/F'], { stdio: 'ignore' })
      else server.child.kill()
    },
  }
}

// Production has email confirmation OFF, so auth.signUp returns a session at once.
// Staging has it ON and a tiny built-in SMTP quota ("email rate limit exceeded"), so
// this stands in for that one Auth call: the user is created confirmed through the
// service role and the page gets the session a password grant returns, in the shape
// signUp expects. Everything after it (provisioning, routing) is the real app.
export async function autoconfirmSignup(page) {
  const cfg = loadConfig()
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'POST, OPTIONS' }
  await page.route('**/auth/v1/signup*', async (route) => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors })
    const { email, password, data } = route.request().postDataJSON()
    const created = await admin().auth.admin.createUser({ email, password, email_confirm: true, user_metadata: data })
    if (created.error) return route.fulfill({ status: 422, headers: cors, json: { msg: created.error.message } })
    const res = await fetch(`${cfg.url}/auth/v1/token?grant_type=password`, {
      method: 'POST',
      headers: { apikey: cfg.publishableKey, 'content-type': 'application/json' },
      body: JSON.stringify({ email, password }),
    })
    return route.fulfill({ status: res.status, headers: cors, json: await res.json() })
  })
}

// With email confirmation ON (staging, and production once it opens): the user is created unconfirmed, no session comes
// back and no mail goes out. Returns how many times each of the two mails was asked for.
export async function signupByCode(page) {
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'POST, OPTIONS' }
  const pedidos = { signup: 0, resend: 0 }
  await page.route(/\/auth\/v1\/(signup|resend)/, async (route) => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors })
    const { email, password, data } = route.request().postDataJSON()
    if (route.request().url().includes('/resend')) { pedidos.resend++; return route.fulfill({ status: 200, headers: cors, json: {} }) }
    pedidos.signup++
    const link = await admin().auth.admin.generateLink({ type: 'signup', email, password, options: { data } })
    if (link.error) return route.fulfill({ status: 422, headers: cors, json: { msg: link.error.message } })
    return route.fulfill({ status: 200, headers: cors, json: link.data.user })
  })
  return pedidos
}

// Consent: one line opens the policy in a modal, and its "Acepto" unlocks only once the document is
// scrolled to the end. acceptPolicy returns the version the modal showed.
export const consentLine = (page) => page.getByRole('button', { name: /(Leer y aceptar|Aceptaste) los Términos y la Política de tratamiento de datos/ })
export const isAccepted = async (page) => /Aceptaste/.test(await consentLine(page).innerText())
export const policyDoc = (page) => page.locator('#dd-politica-doc')
export const acceptButton = (page) => page.getByRole('button', { name: 'Acepto los Términos y la Política de tratamiento de datos' })
export async function acceptPolicy(page) {
  await consentLine(page).click()
  const version = (await policyDoc(page).innerText()).match(/Versión de la política: (\S+)/)?.[1]
  await policyDoc(page).evaluate((el) => { el.scrollTop = el.scrollHeight })
  await acceptButton(page).click()
  await policyDoc(page).waitFor({ state: 'detached' })
  return version
}

// Identity document of every new account (20261125100002_identidad_persona.sql): type, number and the authorization,
// asked by signup, /unirse and /completar-registro. Call it BEFORE any "disabled until X" assertion, so X is the only
// thing missing. The authorization is a toggle: one click ticks it.
export async function fillDocument(page, { tipo = 'CC', numero = '1012345678' } = {}) {
  await page.getByLabel('Tipo de documento', { exact: true }).selectOption(tipo)
  await page.getByLabel('Número de documento', { exact: true }).fill(numero)
  await page.getByRole('button', { name: 'Autorizo el uso de mi documento para verificar mi identidad' }).click()
}
// The signed-in browser's own identity row (identidad_personas is not readable by the service role).
export const myIdentity = (page) => page.evaluate(() => globalThis.__supa.rpc('mi_identidad').then((r) => r.data))

// Mandatory verification (20261201100002_documento_unico.sql): an account created in the browser ends the guard chain on
// /verificar-documento (the three-step verification page) until Didit approves it. This approves it in the database and reloads: the
// page re-reads the state, its guard turns false and the chain goes on to the portal. Returns the user id and the identity row as declared (approving gives the account a fresh number).
export async function approveHere(page) {
  await page.waitForURL('**/verificar-documento', { timeout: 60_000 })
  await page.getByText('Paso 1 de 3').waitFor({ timeout: 30_000 }) // the three-step verification page (SDD-6)
  const id = await page.evaluate(() => JSON.parse(localStorage.getItem(Object.keys(localStorage).find((k) => /^sb-.*-auth-token$/.test(k)))).user.id)
  const identity = await myIdentity(page)
  aprobar(id)
  await page.reload()
  return { id, identity }
}

// Policy-change notice (20261126100001_politica_cambios.sql): a bar in the shell, not a gate. The Didit bar shares
// the dd-polbar class, so the policy one is told apart by dd-idbar.
export const policyBar = (page) => page.locator('.dd-polbar:not(.dd-idbar)')

// Acceptance gate (/aceptar-condiciones): the role notice (client) or the Términos para negocios (owner) opens
// in the same modal, and "Entiendo y acepto" unlocks once the document is read to the end (a document that
// fits unlocks on the first pointer move over it). New owners and new clients pass it before their portal.
export const conditionsButton = (page) => page.getByRole('button', { name: 'Leer y aceptar' })
export const understandButton = (page) => page.getByRole('button', { name: 'Entiendo y acepto' })
export async function acceptConditions(page) {
  await page.waitForURL('**/aceptar-condiciones', { timeout: 60_000 })
  await conditionsButton(page).click()
  await policyDoc(page).evaluate((el) => { el.scrollTop = el.scrollHeight })
  await policyDoc(page).hover()
  await understandButton(page).click()
  await policyDoc(page).waitFor({ state: 'detached' })
}

// The step-up dialog (src/lib/confirmar.ts) is open: type the one-time code the admin API issues for `email`
// (the mail is stubbed in newPage) and confirm; the refused action then runs again on its own.
// `link` says which mail it was: the step-up code by default, or { type: 'signup', password } / { type: 'recovery' }.
export async function confirmByCode(page, email, link = { type: 'magiclink' }) {
  const dialog = page.getByRole('dialog', { name: 'Confirma que eres tú' })
  await dialog.waitFor({ timeout: 30_000 })
  const { data, error } = await admin().auth.admin.generateLink({ ...link, email })
  if (error) throw new Error(`code for ${email}: ${error.message}`)
  await dialog.getByPlaceholder('Código del correo').fill(data.properties.email_otp)
  await dialog.getByRole('button', { name: 'Confirmar' }).click()
  await dialog.waitFor({ state: 'detached', timeout: 30_000 })
}
