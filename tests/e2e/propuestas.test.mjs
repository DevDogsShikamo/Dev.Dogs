// Proposals in a real browser against STAGING (TASK-030 D3): the company proposes a service for a client's dog from
// its Agenda; the client sees it on his home and approves it; only then the walk exists.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { admin, credentials, day, ids, seed } from '../security/_actors.mjs'
import { startApp } from './_app.mjs'

const PORTAL = { OWNER: 'empresa', CLIENT: 'cliente' }
const { d1 } = ids.perros
const FECHA = day(52)
let app
const clean = async () => {
  await admin().from('propuestas').delete().eq('perro_id', d1)
  await admin().from('prestaciones').delete().eq('perro_id', d1).eq('fecha', FECHA)
}
before(async () => {
  await seed()
  await clean()
  app = await startApp()
}, { timeout: 120_000 })
after(async () => {
  await clean()
  await app?.stop()
})

async function loginAs(actor) {
  const page = await app.newPage()
  await page.route('**/_reload', (r) => r.abort())
  await page.goto(`${app.url}/login`)
  const { email, password } = credentials(actor)
  await page.getByPlaceholder('tu@correo.com').fill(email)
  await page.getByPlaceholder('••••••••').fill(password)
  await page.getByRole('button', { name: 'Entrar', exact: true }).click()
  await page.waitForURL(`**/${PORTAL[actor]}`, { timeout: 30_000 })
  await page.getByRole('button', { name: 'Perfil', exact: true }).first().waitFor({ timeout: 60_000 })
  await page.waitForLoadState('networkidle')
  return page
}
async function until(fn, ms = 20_000) {
  for (const end = Date.now() + ms; Date.now() < end; await new Promise((r) => setTimeout(r, 500))) if (await fn()) return true
  return false
}
const walks = async () => (await admin().from('prestaciones').select('id').eq('perro_id', d1).eq('fecha', FECHA).neq('estado', 'cancelado')).data

test('the company proposes a service and the client approves it; the walk exists only after', async () => {
  const owner = await loginAs('OWNER')
  try {
    await owner.getByRole('button', { name: 'Agenda', exact: true }).filter({ visible: true }).first().click()
    const box = owner.getByRole('group', { name: 'Programar para un cliente' })
    await box.getByRole('button', { name: 'Proponer servicio' }).click()
    await box.getByRole('button', { name: 'Rex', exact: true }).click()
    await box.getByRole('button', { name: 'Bano', exact: true }).click()
    await box.locator('input[type=date]').fill(FECHA)
    await box.getByRole('button', { name: 'Enviar al cliente' }).click()
    await owner.getByText('Enviado al cliente').first().waitFor()
    assert.ok(await until(async () => (await admin().from('propuestas').select('id').eq('perro_id', d1).eq('estado', 'pendiente')).data.length === 1))
    assert.deepEqual(await walks(), [], 'nothing booked before the approval')
  } finally {
    await owner.close()
  }
  const client = await loginAs('CLIENT')
  try {
    const box = client.getByRole('group', { name: 'Propuestas de tu negocio' })
    await box.getByText(/Agendar .* para Rex/).waitFor()
    await box.getByRole('button', { name: 'Aprobar' }).first().click()
    assert.ok(await until(async () => (await walks()).length === 1), 'the walk was booked on approval')
  } finally {
    await client.close()
  }
})
