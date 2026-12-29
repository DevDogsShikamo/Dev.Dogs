// Business closures in a real browser against STAGING (TASK-030 phase A): the company owner adds and removes days
// without service from the Agenda; an employee walker has no "Descanso" button; the independent walker does.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { admin, credentials, day, ids, seed } from '../security/_actors.mjs'
import { startApp } from './_app.mjs'
import { diaCorto } from '../../src/lib/isla.js'

const PORTAL = { OWNER: 'empresa', WALKER_CO: 'app', WALKER_IND: 'app' }
const { A, I } = ids.negocios
const reset = () => admin().from('negocios').update({ cierres: [] }).in('id', [A, I])
let app

before(async () => {
  await seed()
  await reset()
  app = await startApp()
}, { timeout: 120_000 })
after(async () => {
  await reset()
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
const go = async (page, name) => {
  await page.getByRole('button', { name, exact: true }).filter({ visible: true }).first().click()
  await page.waitForLoadState('networkidle')
}
const cierres = async (neg) => (await admin().from('negocios').select('cierres').eq('id', neg).single()).data.cierres
async function until(fn, ms = 20_000) {
  for (const end = Date.now() + ms; Date.now() < end; await new Promise((r) => setTimeout(r, 500))) if (await fn()) return true
  return false
}

test('the company owner adds days without service in the Agenda and removes them', async () => {
  const page = await loginAs('OWNER')
  try {
    await go(page, 'Agenda')
    const box = page.getByRole('group', { name: 'Días sin servicio' })
    await box.locator('input[type=date]').nth(0).fill(day(60))
    await box.locator('input[type=date]').nth(1).fill(day(61))
    await box.getByPlaceholder('Motivo (opcional), p. ej. Festivo').fill('Inventario')
    await box.getByRole('button', { name: 'Agregar días sin servicio' }).click()
    assert.ok(await until(async () => (await cierres(A)).length === 1), 'the closure was stored')
    assert.deepEqual((await cierres(A)).map((c) => [c.desde, c.hasta, c.nota]), [[day(60), day(61), 'Inventario']])
    await box.getByText(`${diaCorto(day(60))} → ${diaCorto(day(61))}`).waitFor()
    await box.getByRole('button', { name: 'Quitar días sin servicio' }).click()
    await page.getByRole('button', { name: 'Sí, quitar' }).click()
    assert.ok(await until(async () => (await cierres(A)).length === 0), 'the closure was removed')
  } finally {
    await page.close()
  }
})

test('an employee walker cannot set days off; the independent walker can', async () => {
  const emp = await loginAs('WALKER_CO')
  try {
    await go(emp, 'Agenda')
    await emp.getByRole('button', { name: 'Día', exact: true }).first().waitFor()
    assert.equal(await emp.getByRole('button', { name: 'Agregar descanso' }).count(), 0)
  } finally {
    await emp.close()
  }
  const ind = await loginAs('WALKER_IND')
  try {
    await go(ind, 'Agenda')
    await ind.getByRole('button', { name: 'Agregar descanso' }).filter({ visible: true }).first().click()
    const sheet = ind.getByRole('dialog')
    await sheet.locator('input[type=date]').nth(0).fill(day(70))
    await sheet.locator('input[type=date]').nth(1).fill(day(70))
    await sheet.getByRole('button', { name: 'Agregar descanso', exact: true }).click()
    assert.ok(await until(async () => (await cierres(I)).length === 1), 'the day off is a closure of his business')
  } finally {
    await ind.close()
  }
})
