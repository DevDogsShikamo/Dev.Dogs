// Account deletion in a real browser against STAGING (TASK-030 phase D): a business owner sees that the account closes
// through support; a client with things pending sees the checklist and no delete button; a client with a pending deletion who signs in again gets the
// account back with a notice. The accepted deletion itself is covered server-side (tests/security/cuenta-eliminar).
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { admin, credentials, ids, seed } from '../security/_actors.mjs'
import { startApp } from './_app.mjs'

const u = ids.users
let app
const clean = () => admin().from('cuenta_eliminaciones').delete().in('user_id', [u.OWNER, u.CLIENT2])

before(async () => {
  await seed()
  await clean()
  app = await startApp()
}, { timeout: 120_000 })
after(async () => {
  await clean()
  await app?.stop()
})

async function login(actor, portal) {
  const page = await app.newPage()
  await page.route('**/_reload', (r) => r.abort())
  const { email, password } = credentials(actor)
  await page.goto(`${app.url}/login`)
  await page.getByPlaceholder('tu@correo.com').fill(email)
  await page.getByPlaceholder('••••••••').fill(password)
  await page.getByRole('button', { name: 'Entrar', exact: true }).click()
  await page.waitForURL(`**/${portal}`, { timeout: 60_000 })
  await page.waitForLoadState('networkidle')
  return page
}

test('a business owner sees that the account closes through support, with no delete button', async () => {
  const page = await login('OWNER', 'empresa')
  try {
    await page.goto(`${app.url}/mis-datos`)
    await page.getByText(`Correo: ${credentials('OWNER').email}`).waitFor({ timeout: 30_000 })
    await page.getByText('Eres dueño de un negocio: el cierre de tu cuenta se hace por soporte.').waitFor({ timeout: 20_000 })
    assert.equal(await page.getByRole('button', { name: 'Eliminar mi cuenta', exact: true }).count(), 0)
  } finally { await page.close() }
})

test('a client with walks, outings or plans pending sees the checklist and cannot delete yet', async () => {
  const page = await login('CLIENT', 'cliente')
  try {
    await page.goto(`${app.url}/mis-datos`)
    await page.getByText(`Correo: ${credentials('CLIENT').email}`).waitFor({ timeout: 30_000 })
    await page.getByText('Para eliminar tu cuenta primero deja todo al día:').waitFor({ timeout: 20_000 })
    assert.equal(await page.getByRole('button', { name: 'Eliminar mi cuenta', exact: true }).count(), 0)
  } finally { await page.close() }
})

test('a client with a pending deletion who signs in again gets the account back', async () => {
  const db = admin()
  assert.equal((await db.from('cuenta_eliminaciones').insert({ user_id: u.CLIENT2, eliminar_at: new Date(Date.now() + 864e5 * 20).toISOString() })).error, null)
  const page = await login('CLIENT2', 'cliente')
  try {
    await page.getByText('Reactivamos tu cuenta: ya no se eliminará.').waitFor({ timeout: 30_000 })
    assert.equal((await db.from('cuenta_eliminaciones').select('user_id').eq('user_id', u.CLIENT2)).data.length, 0)
  } finally { await page.close() }
})
