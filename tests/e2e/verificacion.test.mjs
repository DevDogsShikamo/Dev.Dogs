// Mandatory verification in a real browser against STAGING (20261201100002_documento_unico.sql): an account whose
// document is not approved by Didit only opens Mis datos (the chain ends on /verificar-documento), which says why, verifies there and lets it sign out; an account
// without a document gives it there; the support cases (no_coincide, en_uso) offer no new Didit session; an account
// created before the cut-off keeps its portal during the grace period, with a reminder bar.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { admin, ids, seed, tempUser, DOC } from '../security/_actors.mjs'
import { sql } from '../security/_sql.mjs'
import { startApp } from './_app.mjs'
import { POLITICA_VERSION, TERMINOS_NEGOCIO_VERSION } from '../../src/lib/politica.js'

let app
before(async () => {
  await seed()
  app = await startApp()
}, { timeout: 120_000 })
after(async () => { await app?.stop() })

const GATE = 'Verifica tu documento para usar DevDogs'
const path = (page) => new URL(page.url()).pathname

// An independent walker with every document accepted and its identity document declared, not verified.
async function walker() {
  const u = await tempUser()
  const res = await u.client.rpc('provision_negocio', { p_rol: 'paseador', p_nombre: 'Ana Verifica', p_negocio: 'Verifica E2E', p_politica: POLITICA_VERSION, ...DOC })
  assert.equal(res.error, null, res.error?.message)
  assert.equal((await admin().from('aceptaciones').insert({ user_id: u.id, tipo: 'terminos_negocio', negocio_id: res.data, version: TERMINOS_NEGOCIO_VERSION })).error, null)
  return u
}
async function login({ email, password }) {
  const page = await app.newPage()
  await page.goto(`${app.url}/login`)
  await page.getByPlaceholder('tu@correo.com').fill(email)
  await page.getByPlaceholder('••••••••').fill(password)
  await page.getByRole('button', { name: 'Entrar', exact: true }).click()
  return page
}
const estado = (id, e) => sql(`update public.identidad_personas set didit_estado = '${e}' where user_id = '${id}'`)

test('unverified: the chain ends on /verificar-documento, no portal by URL, "Verificar mi documento" opens Didit, "Cerrar sesión" leaves', async () => {
  const u = await walker()
  try {
    const page = await login(u)
    await page.waitForURL('**/verificar-documento', { timeout: 60_000 })
    await page.getByRole('heading', { name: GATE }).waitFor({ timeout: 30_000 })
    for (const target of ['/app', '/empresa', '/cliente']) {
      await page.goto(`${app.url}${target}`)
      await page.waitForURL('**/verificar-documento', { timeout: 30_000 })
    }
    await page.getByText('Estado: sin verificar.').waitFor({ timeout: 30_000 })
    // Didit itself is not opened: the Edge Function answers with a URL of this app, so the redirect is observable.
    let calls = 0
    await page.route('**/functions/v1/didit-sesion', (route) => {
      calls++
      if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' } })
      return route.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*' }, json: { url: `${app.url}/privacidad` } })
    })
    await page.getByRole('button', { name: 'Verificar mi documento' }).click()
    await page.waitForURL('**/privacidad', { timeout: 30_000 })
    assert.ok(calls >= 1)
    await page.goto(`${app.url}/mis-datos`)
    await page.getByRole('button', { name: 'Cerrar sesión' }).click()
    await page.waitForURL('**/login', { timeout: 30_000 })
    await page.close()
  } finally {
    await u.drop()
  }
})

test('without a document: Mis datos asks for it (PPT accepted) and then offers the verification', async () => {
  const u = await tempUser()
  try {
    assert.equal((await admin().from('profiles').insert({ id: u.id, negocio_id: ids.negocios.A, rol: 'paseador', nombre: 'Sin Documento' })).error, null)
    assert.equal((await admin().from('consentimientos').insert({ user_id: u.id, policy_version: POLITICA_VERSION })).error, null)
    const page = await login(u)
    await page.waitForURL('**/verificar-documento', { timeout: 60_000 })
    await page.getByText('Tu cuenta no tiene documento registrado.').waitFor({ timeout: 30_000 })
    const save = page.getByRole('button', { name: 'Guardar documento' })
    await page.getByLabel('Tipo de documento', { exact: true }).selectOption('PPT')
    await page.getByLabel('Número de documento', { exact: true }).fill('6763636')
    assert.equal(await save.isDisabled(), true, 'the authorization is missing')
    await page.getByRole('button', { name: 'Autorizo el uso de mi documento para verificar mi identidad' }).click()
    await save.click()
    await page.getByText('Documento: PPT 6763636').waitFor({ timeout: 30_000 })
    await page.getByRole('button', { name: 'Verificar mi documento' }).waitFor()
    assert.equal(path(page), '/verificar-documento')
    await page.close()
  } finally {
    await u.drop()
  }
})

test('support cases: no_coincide and en_uso point to Rectificación and offer no new verification', async () => {
  const u = await walker()
  try {
    for (const [e, text] of [['no_coincide', 'no coincide con el número que registraste'], ['en_uso', 'ya está verificado en otra cuenta']]) {
      estado(u.id, e)
      const page = await login(u)
      await page.waitForURL('**/verificar-documento', { timeout: 60_000 })
      await page.getByText(text, { exact: false }).waitFor({ timeout: 30_000 })
      assert.equal(await page.getByRole('button', { name: 'Verificar mi documento' }).count(), 0, e)
      await page.close()
    }
  } finally {
    await u.drop()
  }
})

test('grace period: an account created before the cut-off opens its portal with a reminder bar', async () => {
  const u = await walker()
  const [g] = sql('select corte, limite from public.verificacion_gracia')
  try {
    sql(`update public.verificacion_gracia set corte = now() + interval '1 day'`)
    const page = await login(u)
    await page.waitForURL('**/app', { timeout: 60_000 })
    const bar = page.locator('.dd-idbar')
    await bar.waitFor({ timeout: 30_000 })
    assert.match(await bar.innerText(), /Verifica tu documento de identidad antes del .+ para seguir usando DevDogs\./)
    assert.equal(await bar.getByRole('link', { name: 'Verificar' }).getAttribute('href'), '/mis-datos')
    await page.close()
  } finally {
    sql(`update public.verificacion_gracia set corte = '${g.corte}', limite = '${g.limite}'`)
    await u.drop()
  }
})
