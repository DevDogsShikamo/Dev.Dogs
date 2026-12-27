// S1 browser half: signup asks for a personal identity document with its authorization but never a NIT
// (PC-1a, since 20261125100002_identidad_persona.sql), the "Dueño" card
// goes to /unirse, a business or independent-walker signup provisions through the
// RPC and lands in its portal (TI-1b), and an existing login is unaffected.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { admin, aprobar, tempUser, DOC } from '../security/_actors.mjs'
import { loadConfig } from '../security/_env.mjs'
import { acceptConditions, approveHere, autoconfirmSignup, confirmByCode, fillDocument, signupByCode, startApp, acceptPolicy } from './_app.mjs'
import { POLITICA_VERSION } from '../../src/lib/politica.js'

let app
before(async () => { app = await startApp() }, { timeout: 120_000 })
after(() => app?.stop())

const PASSWORD = 'Abcdefg1'
const newPage = async (path) => {
  const page = await app.newPage()
  await page.goto(app.url + path)
  return page
}
const pathOf = (page) => new URL(page.url()).pathname

// Fills the two-step signup and submits. Returns the page after the portal is reached.
async function signUp(rol, negocio, auth = autoconfirmSignup, email = `dd-e2e-${randomUUID().slice(0, 8)}@example.com`) {
  const page = await newPage('/signup')
  const pedidos = await auth(page)
  await page.getByText(rol, { exact: true }).click()
  await page.getByRole('button', { name: 'Unirme hoy' }).click()
  await page.getByPlaceholder('Ana Rondón').fill('Ana E2E')
  await page.getByPlaceholder('+57 300 000 0000').fill('+57 300 123 4567')
  await page.getByPlaceholder('tu@correo.com').fill(email)
  await page.getByPlaceholder('••••••••').fill(PASSWORD)
  await page.getByPlaceholder('DevDogs Poblado').fill(negocio)
  await fillDocument(page)
  await acceptPolicy(page)
  await page.getByRole('button', { name: 'Crear mi cuenta' }).click()
  return { page, email, pedidos }
}

// Finds the user the browser just created and removes it (profile and tenant cascade).
async function cleanup(page) {
  // The Supabase session in localStorage names the user; Muten's persisted stores are written lazily.
  const id = await page.evaluate(() => {
    const key = Object.keys(localStorage).find((k) => /^sb-.*-auth-token$/.test(k))
    return JSON.parse(localStorage.getItem(key)).user.id
  })
  const { data } = await admin().from('profiles').select('rol, negocio_id, nombre').eq('id', id).single()
  const negocio = data && (await admin().from('negocios').select('owner_id, tipo, nombre').eq('id', data.negocio_id).single()).data
  await admin().auth.admin.deleteUser(id)
  return { id, profile: data, negocio }
}

for (const rol of ['Paseador', 'Empresa']) {
  test(`PC-1a: the ${rol} signup asks for a personal document (CC, CE, PPT or passport) and its authorization, never a NIT`, async () => {
    const page = await newPage('/signup')
    await page.getByText(rol, { exact: true }).click()
    await page.getByRole('button', { name: 'Unirme hoy' }).click()
    await page.getByPlaceholder('Ana Rondón').waitFor() // the data step is on screen
    const text = (await page.locator('body').innerText()).toLowerCase()
    // A plain regex literal: inside a template literal "\b" is a backspace and the check never matched.
    assert.ok(!/\bnit\b/.test(text), 'signup shows "NIT"')
    const tipo = page.getByLabel('Tipo de documento', { exact: true })
    assert.deepEqual(await tipo.locator('option').evaluateAll((os) => os.map((o) => o.value).filter(Boolean)), ['CC', 'CE', 'PPT', 'PAS'])
    assert.equal(await page.getByLabel('Número de documento', { exact: true }).count(), 1)
    assert.equal(await page.getByRole('button', { name: 'Autorizo el uso de mi documento para verificar mi identidad' }).count(), 1)
    assert.equal(await page.getByRole('button', { name: 'Crear mi cuenta' }).count(), 1) // data step is the last step
    await page.close()
  })
}

test('the Dueño card goes to /unirse instead of the signup form', async () => {
  const page = await newPage('/signup')
  const card = page.getByRole('link', { name: 'Dueño' })
  assert.equal(await card.getAttribute('href'), '/unirse')
  await card.click()
  await page.waitForURL('**/unirse')
  assert.equal(pathOf(page), '/unirse')
  await page.close()
})

test('TI-1b: a business signup provisions an owned empresa and lands in the company portal', async () => {
  const { page } = await signUp('Empresa', 'Peludos E2E')
  await acceptConditions(page) // new owners and clients accept the role notice or the business terms
  await approveHere(page) // verification is required: a new account waits on /mis-datos until Didit approves it
  await page.waitForURL('**/empresa', { timeout: 30_000 })
  const { profile, negocio } = await cleanup(page)
  assert.equal(profile.rol, 'empresa')
  assert.deepEqual({ tipo: negocio.tipo, nombre: negocio.nombre }, { tipo: 'empresa', nombre: 'Peludos E2E' })
  await page.close()
})

test('TI-1b: an independent-walker signup provisions an independiente and lands in the walker portal', async () => {
  const { page } = await signUp('Paseador', 'Paseos E2E')
  await acceptConditions(page) // new owners and clients accept the role notice or the business terms
  await approveHere(page)
  await page.waitForURL('**/app', { timeout: 30_000 })
  const { profile, negocio } = await cleanup(page)
  assert.equal(profile.rol, 'paseador')
  assert.deepEqual({ tipo: negocio.tipo, nombre: negocio.nombre }, { tipo: 'independiente', nombre: 'Paseos E2E' })
  await page.close()
})

test('email confirmation ON: the code is typed in the sign-up itself, a wrong one opens nothing and the data is asked once', async () => {
  const { page, email, pedidos } = await signUp('Empresa', 'Código E2E', signupByCode)
  const dialog = page.getByRole('dialog', { name: 'Confirma que eres tú' })
  await dialog.getByText(`Te enviamos un código a ${email}`).waitFor({ timeout: 30_000 })
  assert.deepEqual(pedidos, { signup: 1, resend: 0 }, 'one mail, not two')
  await dialog.getByPlaceholder('Código del correo').fill('000000')
  await dialog.getByRole('button', { name: 'Confirmar' }).click()
  await dialog.getByText('El código no es correcto o ya venció.').waitFor({ timeout: 30_000 })
  assert.equal(pathOf(page), '/signup')
  assert.equal(await page.evaluate(() => Object.keys(localStorage).some((k) => /auth-token$/.test(k))), false, 'no session')
  await dialog.getByRole('button', { name: 'Enviar otro código' }).click()
  await page.waitForFunction(() => ![...document.querySelectorAll('button')].find((b) => b.textContent === 'Enviar otro código').disabled)
  assert.equal(pedidos.resend, 1)
  await confirmByCode(page, email, { type: 'signup', password: PASSWORD })
  await acceptConditions(page) // the business exists already: no /completar-registro in between
  await approveHere(page)
  await page.waitForURL('**/empresa', { timeout: 30_000 })
  const { profile, negocio } = await cleanup(page)
  assert.equal(profile.nombre, 'Ana E2E')
  assert.deepEqual({ tipo: negocio.tipo, nombre: negocio.nombre }, { tipo: 'empresa', nombre: 'Código E2E' })
  await page.close()
})

test('someone else registered my address first with a password of theirs: once I type the code, only mine opens the account', async () => {
  const email = `dd-e2e-${randomUUID().slice(0, 8)}@example.com`
  const ajena = await admin().auth.admin.createUser({ email, password: 'Atacante9', email_confirm: false })
  assert.equal(ajena.error, null, ajena.error?.message)
  const { page } = await signUp('Paseador', 'Correo ajeno E2E', signupByCode, email)
  await confirmByCode(page, email, { type: 'signup', password: PASSWORD })
  await acceptConditions(page)
  const cfg = loadConfig()
  const entra = async (password) => (await fetch(`${cfg.url}/auth/v1/token?grant_type=password`, { method: 'POST', headers: { apikey: cfg.publishableKey, 'content-type': 'application/json' }, body: JSON.stringify({ email, password }) })).ok
  const [atacante, duena] = [await entra('Atacante9'), await entra(PASSWORD)]
  const { id } = await cleanup(page)
  assert.equal(id, ajena.data.user.id, 'Supabase kept the account of the other person')
  assert.deepEqual({ atacante, duena }, { atacante: false, duena: true })
  await page.close()
})

test('someone who left without typing the code gets it when signing in, only with the right password', async () => {
  const email = `dd-e2e-${randomUUID().slice(0, 8)}@example.com`
  const { data, error } = await admin().auth.admin.createUser({ email, password: PASSWORD, email_confirm: false })
  assert.equal(error, null, error?.message)
  try {
    const page = await newPage('/login')
    const pedidos = await signupByCode(page)
    const entrar = async (clave) => {
      await page.getByPlaceholder('tu@correo.com').fill(email)
      await page.getByPlaceholder('••••••••').fill(clave)
      await page.getByRole('button', { name: 'Entrar', exact: true }).click()
    }
    await entrar('OtraClave1')
    await page.getByText('Correo o contraseña incorrectos.').waitFor({ timeout: 30_000 })
    assert.equal(pedidos.resend, 0, 'a stranger cannot make DevDogs mail someone')
    await entrar(PASSWORD)
    await confirmByCode(page, email, { type: 'signup', password: PASSWORD })
    assert.equal(pedidos.resend, 1)
    await page.waitForURL('**/completar-registro', { timeout: 30_000 })
    await page.close()
  } finally {
    await admin().auth.admin.deleteUser(data.user.id)
  }
})

test('an existing account can still log in and reaches its portal', async () => {
  const u = await tempUser({ verificado: false })
  try {
    assert.equal((await u.client.rpc('provision_negocio', { p_rol: 'empresa', p_nombre: 'Login E2E', p_politica: POLITICA_VERSION, ...DOC })).error, null)
    aprobar(u.id)
    const page = await newPage('/login')
    await page.getByPlaceholder('tu@correo.com').fill(u.email)
    await page.getByPlaceholder('••••••••').fill(u.password)
    await page.getByRole('button', { name: 'Entrar', exact: true }).click()
    await acceptConditions(page) // new owners and clients accept the role notice or the business terms
    await page.waitForURL('**/empresa', { timeout: 30_000 })
    await page.close()
  } finally {
    await u.drop()
  }
})
