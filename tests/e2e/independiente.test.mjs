// The independent walker has what a company has except employees (TASK-030 D4), in a real browser against STAGING:
// Reportes y cobros (month, export, pending charges), review moderation and the notifications bell. A walker employed
// by a company sees none of them.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { admin, credentials, ids, seed } from '../security/_actors.mjs'
import { startApp } from './_app.mjs'

const REF = '0d0d0d0d-0000-4000-8000-00000000b2b2'
let app
before(async () => {
  await seed()
  app = await startApp()
}, { timeout: 120_000 })
after(async () => {
  await admin().from('notificaciones').delete().eq('ref_id', REF)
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
  await page.waitForURL('**/app', { timeout: 30_000 })
  await page.getByRole('button', { name: 'Perfil', exact: true }).first().waitFor({ timeout: 60_000 })
  await page.waitForLoadState('networkidle')
  return page
}
const go = async (page, name) => {
  await page.getByRole('button', { name, exact: true }).filter({ visible: true }).first().click()
  await page.waitForLoadState('networkidle')
}

test('the independent walker opens Reportes y cobros and Reseñas from Perfil', async () => {
  const page = await loginAs('WALKER_IND')
  try {
    await go(page, 'Perfil')
    await page.getByRole('button', { name: 'Reportes y cobros' }).click()
    await page.getByText('Realizado en el mes').waitFor()
    await page.getByRole('group', { name: 'Exportar mes' }).waitFor()
    assert.equal(await page.getByText('Por paseador (30d)').count(), 0, 'no per-walker report without employees')
    await page.getByRole('button', { name: 'Volver' }).filter({ visible: true }).first().click()
    await page.getByRole('button', { name: 'Reseñas' }).click()
    await page.getByRole('heading', { name: 'Reseñas', exact: true }).waitFor()
  } finally {
    await page.close()
  }
})

test('the independent walker sees his notifications; an employee walker has no bell', async () => {
  const made = await admin().rpc('notificacion_crear', { p_neg: ids.negocios.I, p_tipo: 'reserva', p_ref: REF, p_resumen: 'QA campana independiente', p_para: 'office' })
  assert.equal(made.error, null, made.error?.message)
  const page = await loginAs('WALKER_IND')
  try {
    await page.getByRole('button', { name: 'Notificaciones' }).click()
    await page.getByRole('dialog').getByText('QA campana independiente').waitFor()
  } finally {
    await page.close()
  }
  const emp = await loginAs('WALKER_CO')
  try {
    assert.equal(await emp.getByRole('button', { name: 'Notificaciones' }).count(), 0)
    await go(emp, 'Perfil')
    assert.equal(await emp.getByRole('button', { name: 'Reportes y cobros' }).count(), 0)
  } finally {
    await emp.close()
  }
})
