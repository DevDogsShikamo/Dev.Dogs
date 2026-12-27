// Mandatory verification in a real browser against STAGING (20261201100002_documento_unico.sql, SDD-6 page): an account
// whose document is not approved by Didit ends the guard chain on /verificar-documento, a three-step page (data, document,
// optional face) where each step asks its authorization in a toast and only "Permitir" goes on; the face toast opens Didit
// with the face check, "Continuar sin rostro" without it. An account without a document gives it in step 2; en_uso goes
// to support; no_coincide and rechazado retry; an account created before the cut-off keeps its portal during the grace
// period, with a reminder bar that opens this page.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { admin, aprobar, ids, seed, tempUser, DOC } from '../security/_actors.mjs'
import { sql } from '../security/_sql.mjs'
import { startApp } from './_app.mjs'
import { POLITICA_VERSION, TERMINOS_NEGOCIO_VERSION } from '../../src/lib/politica.js'

let app
before(async () => {
  await seed()
  app = await startApp()
}, { timeout: 120_000 })
after(async () => { await app?.stop() })

const path = (page) => new URL(page.url()).pathname

// An independent walker with every document accepted and its identity document declared, not verified.
async function walker() {
  const u = await tempUser({ verificado: false })
  const res = await u.client.rpc('provision_negocio', { p_rol: 'paseador', p_nombre: 'Ana Verifica', p_negocio: 'Verifica E2E', p_politica: POLITICA_VERSION, ...DOC })
  assert.equal(res.error, null, res.error?.message)
  assert.equal((await admin().from('aceptaciones').insert({ user_id: u.id, tipo: 'terminos_negocio', negocio_id: res.data, version: TERMINOS_NEGOCIO_VERSION })).error, null)
  return u
}
async function login({ email, password }) {
  const page = await app.newPage()
  // muten dev keeps one /_reload stream open per load and Chromium allows 6 per host: these tests reload many times.
  await page.route('**/_reload', (r) => r.abort())
  await page.goto(`${app.url}/login`)
  await page.getByPlaceholder('tu@correo.com').fill(email)
  await page.getByPlaceholder('••••••••').fill(password)
  await page.getByRole('button', { name: 'Entrar', exact: true }).click()
  return page
}
const estado = (id, e) => sql(`update public.identidad_personas set didit_estado = '${e}' where user_id = '${id}'`)
const toast = (page) => page.getByRole('alertdialog')
const button = (page, name) => page.getByRole('button', { name, exact: true })
// Steps 1 and 2 with their authorizations, up to step 3.
async function toStep3(page) {
  await page.getByText('Paso 1 de 3').waitFor({ timeout: 30_000 })
  await button(page, 'Continuar').click()
  await button(page, 'Guardar y continuar').click()
  await page.getByText('Paso 2 de 3').waitFor()
  await button(page, 'Continuar').click()
  await button(page, 'Permitir').click()
  await page.getByText('Paso 3 de 3 · opcional').waitFor()
}

test('unverified: the chain ends on /verificar-documento; each step waits for its toast; the face toast and "sin rostro" open Didit', async () => {
  const u = await walker()
  try {
    const page = await login(u)
    await page.waitForURL('**/verificar-documento', { timeout: 60_000 })
    for (const target of ['/app', '/empresa', '/cliente']) {
      await page.goto(`${app.url}${target}`)
      await page.waitForURL('**/verificar-documento', { timeout: 30_000 })
    }
    // Step 1: the toast asks; "Editar" keeps the step, "Guardar y continuar" goes on.
    await page.getByText('Paso 1 de 3').waitFor({ timeout: 30_000 })
    assert.equal(await page.getByLabel('Nombre', { exact: true }).inputValue(), 'Ana Verifica')
    await button(page, 'Continuar').click()
    await toast(page).waitFor()
    await button(page, 'Editar').click()
    await toast(page).waitFor({ state: 'detached' })
    assert.equal(await page.getByText('Paso 1 de 3').count(), 1)
    await button(page, 'Continuar').click()
    await button(page, 'Guardar y continuar').click()
    // Step 2: "Ahora no" keeps the step, "Permitir" goes on.
    await page.getByText('Paso 2 de 3').waitFor()
    await page.getByText('Documento: CC 1012345678').waitFor()
    await button(page, 'Continuar').click()
    assert.match(await toast(page).innerText(), /Didit usará tu cámara para fotografiar tu documento/)
    await button(page, 'Ahora no').click()
    assert.equal(await page.getByText('Paso 2 de 3').count(), 1)
    await button(page, 'Continuar').click()
    await button(page, 'Permitir').click()
    await page.getByText('Paso 3 de 3 · opcional').waitFor()

    // Didit itself is not opened: the Edge Function answers with a URL of this app, so the redirect is observable.
    const bodies = []
    await page.route('**/functions/v1/didit-sesion', (route) => {
      if (route.request().method() === 'POST') bodies.push(route.request().postDataJSON())
      if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' } })
      return route.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*' }, json: { url: `${app.url}/privacidad` } })
    })
    await button(page, 'Verificar con mi rostro').click()
    assert.match(await toast(page).innerText(), /Es opcional: puedes continuar sin rostro\./)
    assert.deepEqual(bodies, [], 'nothing is sent before "Permitir"')
    await button(page, 'Permitir').click()
    await page.waitForURL('**/privacidad', { timeout: 30_000, waitUntil: 'commit' })
    await page.goto(`${app.url}/verificar-documento`, { waitUntil: 'commit' })
    await toStep3(page)
    await button(page, 'Continuar sin rostro').click()
    await page.waitForURL('**/privacidad', { timeout: 30_000, waitUntil: 'commit' })
    assert.deepEqual(bodies, [{ facial: true }, { facial: false }])
    await page.close()
  } finally {
    await u.drop()
  }
})

test('back from Didit after a long while: the page re-reads the result by itself, without a click', async () => {
  const u = await walker()
  try {
    estado(u.id, 'en_proceso')
    const page = await login(u)
    await page.waitForURL('**/verificar-documento', { timeout: 60_000 })
    await page.getByRole('heading', { name: 'Estamos revisando' }).waitFor({ timeout: 30_000 })
    // The app stays open behind Didit: its 3 minutes of re-reading are over when the person comes back.
    await page.evaluate(() => { for (let i = 0; i < 99999; i++) clearInterval(i) })
    aprobar(u.id)
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
    await page.waitForURL('**/app', { timeout: 30_000 })
    await page.close()
  } finally {
    await u.drop()
  }
})

test('without a document: step 2 asks for it (PPT accepted) and then offers to continue; "Cerrar sesión" leaves', async () => {
  const u = await tempUser({ verificado: false })
  try {
    assert.equal((await admin().from('profiles').insert({ id: u.id, negocio_id: ids.negocios.A, rol: 'paseador', nombre: 'Sin Documento' })).error, null)
    assert.equal((await admin().from('consentimientos').insert({ user_id: u.id, policy_version: POLITICA_VERSION })).error, null)
    const page = await login(u)
    await page.waitForURL('**/verificar-documento', { timeout: 60_000 })
    await page.getByText('Paso 1 de 3').waitFor({ timeout: 30_000 })
    await button(page, 'Continuar').click()
    await button(page, 'Guardar y continuar').click()
    await page.getByText('Tu cuenta no tiene documento registrado.', { exact: false }).waitFor()
    const save = button(page, 'Guardar documento')
    await page.getByLabel('Tipo de documento', { exact: true }).selectOption('PPT')
    await page.getByLabel('Número de documento', { exact: true }).fill('6763636')
    assert.equal(await save.isDisabled(), true, 'the authorization is missing')
    await page.getByRole('button', { name: 'Autorizo el uso de mi documento para verificar mi identidad' }).click()
    await save.click()
    await page.getByText('Documento: PPT 6763636').waitFor({ timeout: 30_000 })
    await button(page, 'Continuar').waitFor()
    assert.equal(path(page), '/verificar-documento')
    await button(page, 'Cerrar sesión').click()
    await page.waitForURL('**/login', { timeout: 30_000 })
    await page.close()
  } finally {
    await u.drop()
  }
})

test('en_uso shows the support case with no steps; no_coincide shows the retry notice with the steps', async () => {
  const u = await walker()
  try {
    estado(u.id, 'en_uso')
    let page = await login(u)
    await page.waitForURL('**/verificar-documento', { timeout: 60_000 })
    await page.getByText('ya está verificado en otra cuenta', { exact: false }).waitFor({ timeout: 30_000 })
    assert.equal(await page.getByText('Paso 1 de 3').count(), 0)
    await page.close()
    estado(u.id, 'no_coincide')
    page = await login(u)
    await page.waitForURL('**/verificar-documento', { timeout: 60_000 })
    await page.getByText('Didit no pudo leer el número de tu documento', { exact: false }).waitFor({ timeout: 30_000 })
    await page.getByText('Paso 1 de 3').waitFor()
    await page.close()
  } finally {
    await u.drop()
  }
})

test('grace period: an account created before the cut-off opens its portal with a reminder bar that opens the steps', async () => {
  const u = await walker()
  const [g] = sql('select corte, limite from public.verificacion_gracia')
  try {
    sql(`update public.verificacion_gracia set corte = now() + interval '1 day'`)
    const page = await login(u)
    await page.waitForURL('**/app', { timeout: 60_000 })
    const bar = page.locator('.dd-idbar')
    await bar.waitFor({ timeout: 30_000 })
    assert.match(await bar.innerText(), /Verifica tu documento de identidad antes del .+ para seguir usando DevDogs\./)
    await bar.getByRole('link', { name: 'Verificar' }).click()
    await page.waitForURL('**/verificar-documento', { timeout: 30_000 })
    await page.getByText('Paso 1 de 3').waitFor({ timeout: 30_000 })
    await page.close()
  } finally {
    sql(`update public.verificacion_gracia set corte = '${g.corte}', limite = '${g.limite}'`)
    await u.drop()
  }
})
