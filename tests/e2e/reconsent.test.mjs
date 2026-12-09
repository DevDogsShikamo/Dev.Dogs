// Policy change in a real browser against STAGING (muten dev), since 20261126100001_politica_cambios.sql: accepting
// the policy covers its future changes, so a user whose last accepted version is older is NOT stopped. The portal
// opens with a notice bar ("Revisar" opens /politicas, "Entendido" records the current version) and later logins show
// nothing. /aceptar-politica left the guard chain but still works when opened by link (the review page with the
// modal). A current user sees neither.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { admin, aprobar, credentials, seed, tempUser, DOC } from '../security/_actors.mjs'
import { startApp, acceptPolicy, consentLine, isAccepted, policyBar, policyDoc } from './_app.mjs'
import { POLITICA_VERSION, TERMINOS_NEGOCIO_VERSION, versionVisible } from '../../src/lib/politica.js'

// The version S7 seeded and S5b retired (still in `politicas`, vigente = false).
const OLD = '2026-10-14-borrador'
const GATE = 'Actualizamos nuestros Términos y Política de tratamiento de datos'
let app

before(async () => {
  await seed()
  app = await startApp()
}, { timeout: 120_000 })
after(async () => { await app?.stop() })

// A provisioned owner whose only consent record is the retired version (the business terms are accepted:
// this suite is about the policy notice; tests/e2e/aceptaciones.test.mjs covers the terms gate).
async function outdatedUser(p_rol) {
  const u = await tempUser({ verificado: false })
  const res = await u.client.rpc('provision_negocio', { p_rol, p_nombre: 'Ana Reconsent', p_negocio: 'Reconsent E2E', p_politica: POLITICA_VERSION, ...DOC })
  assert.equal(res.error, null, res.error?.message)
  assert.equal((await admin().from('consentimientos').delete().eq('user_id', u.id)).error, null)
  assert.equal((await admin().from('consentimientos').insert({ user_id: u.id, policy_version: OLD })).error, null)
  assert.equal((await admin().from('aceptaciones').insert({ user_id: u.id, tipo: 'terminos_negocio', negocio_id: res.data, version: TERMINOS_NEGOCIO_VERSION })).error, null)
  aprobar(u.id)
  return u
}
const versionsOf = async (userId) =>
  (await admin().from('consentimientos').select('policy_version').eq('user_id', userId)).data.map((r) => r.policy_version).sort()
// "Entendido" does not wait for the server (politicaVista is fire and forget): poll the record before relying on it.
async function waitVersions(userId, expected) {
  let got
  for (let i = 0; i < 30; i++) {
    got = await versionsOf(userId)
    if (JSON.stringify(got) === JSON.stringify(expected)) break
    await new Promise((r) => setTimeout(r, 500))
  }
  return got
}

async function login({ email, password }) {
  const page = await app.newPage()
  page.errors = []
  page.visited = []
  page.on('pageerror', (e) => page.errors.push(`pageerror: ${e.message}`))
  page.on('console', (m) => { if (m.type() === 'error' && /Maximum call stack|RangeError/.test(m.text())) page.errors.push(`console: ${m.text()}`) })
  page.on('framenavigated', (f) => { if (f === page.mainFrame()) page.visited.push(new URL(f.url()).pathname) })
  await page.goto(`${app.url}/login`)
  await page.getByPlaceholder('tu@correo.com').fill(email)
  await page.getByPlaceholder('••••••••').fill(password)
  await page.getByRole('button', { name: 'Entrar', exact: true }).click()
  return page
}
const settle = async (page) => { await page.waitForLoadState('networkidle'); await page.waitForTimeout(1500) }
const path = (page) => new URL(page.url()).pathname
const noErrors = (page) => assert.deepEqual(page.errors, [], 'no page error / RangeError')
const continueButton = (page) => page.getByRole('button', { name: 'Aceptar y continuar' })

test('outdated consent: the portal opens with the policy bar; "Revisar" opens /politicas; "Entendido" records the version and the next login shows no bar', async () => {
  const u = await outdatedUser('paseador')
  try {
    const page = await login(u)
    await page.waitForURL('**/app', { timeout: 60_000 })
    await policyBar(page).waitFor({ timeout: 30_000 })
    assert.match(await policyBar(page).innerText(), /Actualizamos los Términos y la Política de tratamiento de datos/)
    assert.equal(await policyBar(page).getByRole('link', { name: 'Revisar' }).getAttribute('href'), '/politicas')
    assert.ok(!page.visited.includes('/aceptar-politica'), `a gate was shown: ${page.visited.join(' -> ')}`)
    assert.deepEqual(await versionsOf(u.id), [OLD], 'nothing accepted by just entering')

    await policyBar(page).getByRole('button', { name: 'Entendido' }).click()
    await policyBar(page).waitFor({ state: 'detached' })
    assert.deepEqual(await waitVersions(u.id, [OLD, POLITICA_VERSION].sort()), [OLD, POLITICA_VERSION].sort())
    noErrors(page)
    await page.close()

    const again = await login(u)
    await again.waitForURL('**/app', { timeout: 60_000 })
    await settle(again)
    assert.equal(await policyBar(again).count(), 0, 'the bar is gone once seen')
    noErrors(again)
    await again.close()
  } finally {
    await u.drop()
  }
})

test('outdated consent, review page by link: the modal shows the current version, closing it accepts nothing, accepting records it and lands in the portal', async () => {
  const u = await outdatedUser('paseador')
  try {
    const page = await login(u)
    await page.waitForURL('**/app', { timeout: 60_000 })
    await page.goto(`${app.url}/aceptar-politica`)
    await page.getByText(GATE).waitFor({ timeout: 30_000 })
    await consentLine(page).click()
    assert.match(await policyDoc(page).innerText(), new RegExp(`Versión de la política: ${versionVisible(POLITICA_VERSION)}`))
    await page.getByRole('button', { name: 'Cerrar los documentos' }).click()
    await policyDoc(page).waitFor({ state: 'detached' })
    assert.equal(await isAccepted(page), false)
    assert.equal(await continueButton(page).isDisabled(), true)
    assert.deepEqual(await versionsOf(u.id), [OLD])

    assert.equal(await acceptPolicy(page), versionVisible(POLITICA_VERSION))
    await continueButton(page).click()
    await page.waitForURL('**/app', { timeout: 60_000 })
    await settle(page)
    assert.deepEqual(await versionsOf(u.id), [OLD, POLITICA_VERSION].sort())
    assert.equal(await policyBar(page).count(), 0)
    noErrors(page)
    await page.close()
  } finally {
    await u.drop()
  }
})

test('outdated consent: "Cerrar sesión" on the review page leaves for /login, accepts nothing, and the page is closed without a session', async () => {
  const u = await outdatedUser('empresa')
  try {
    const page = await login(u)
    await page.waitForURL('**/empresa', { timeout: 60_000 })
    await page.goto(`${app.url}/aceptar-politica`)
    await page.getByText(GATE).waitFor({ timeout: 30_000 })
    await page.getByRole('button', { name: 'Cerrar sesión' }).click()
    await page.waitForURL('**/login', { timeout: 60_000 })
    await settle(page)
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('muten:auth:loggedIn') ?? 'false')), false)
    assert.deepEqual(await versionsOf(u.id), [OLD])
    await page.goto(`${app.url}/aceptar-politica`)
    await settle(page)
    assert.equal(path(page), '/login', 'the review page is closed without a session')
    noErrors(page)
    await page.close()
  } finally {
    await u.drop()
  }
})

test('current consent: login goes straight to the portal and the gate redirects back to it', async () => {
  const page = await login(credentials('CLIENT'))
  await page.waitForURL('**/cliente', { timeout: 60_000 })
  await settle(page)
  assert.equal(path(page), '/cliente')
  assert.ok(!page.visited.includes('/aceptar-politica'), `the gate was shown: ${page.visited.join(' -> ')}`)
  await page.goto(`${app.url}/aceptar-politica`)
  await page.waitForURL('**/cliente', { timeout: 30_000 })
  await settle(page)
  assert.equal(path(page), '/cliente')
  assert.equal(await page.getByText(GATE).count(), 0)
  assert.equal(await policyBar(page).count(), 0, 'a current user sees no policy bar')
  noErrors(page)
  await page.close()
})
