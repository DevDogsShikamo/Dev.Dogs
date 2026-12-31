// Fixes from the functional QA review (SDD-QA, 2026-12-07) in a real browser against STAGING: the 30-day report
// counts only finished walks, an employee walker does not see "$ 0" prices, an empty rest cannot be added, a booking
// is confirmed, the client's upcoming list is in time order without finished walks, the company agenda shows the
// walker just assigned, and the company owner manages zones. Throwaway dogs, outing and walks in tenant A.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { admin, credentials, day, ids, seed, writePrestaciones } from '../security/_actors.mjs'
import { confirmByCode, iniciar, startApp } from './_app.mjs'
import { diaCorto, diaLargo } from '../../src/lib/isla.js'

const PORTAL = { OWNER: 'empresa', WALKER_CO: 'app', WALKER_IND: 'app', CLIENT: 'cliente' }
const { A } = ids.negocios
const u = ids.users
const made = { grupos: [], perros: [] }
let app, zonasAntes

before(async () => {
  await seed()
  zonasAntes = (await admin().from('negocios').select('zonas').eq('id', A).single()).data.zonas
  app = await startApp()
}, { timeout: 120_000 })
after(async () => {
  const db = admin()
  await db.from('prestaciones').delete().in('perro_id', made.perros)
  await db.from('prestaciones').delete().in('grupo_id', made.grupos)
  await db.from('grupo_membresias').delete().in('grupo_id', made.grupos)
  await db.from('grupos').delete().in('id', made.grupos)
  await db.from('perro_duenos').delete().in('perro_id', made.perros)
  await db.from('perros').delete().in('id', made.perros)
  await db.from('negocios').update({ zonas: zonasAntes }).eq('id', A)
  await app?.stop()
})

async function loginAs(actor) {
  const page = await app.newPage()
  await page.route('**/_reload', (r) => r.abort())
  await page.goto(`${app.url}/login`)
  const { email, password } = credentials(actor)
  await iniciar(page, email, password)
  await page.waitForURL(`**/${PORTAL[actor]}`, { timeout: 30_000 })
  await page.getByRole('button', { name: 'Perfil', exact: true }).first().waitFor({ timeout: 60_000 })
  await page.waitForLoadState('networkidle')
  return page
}
const go = async (page, name) => {
  await page.getByRole('button', { name, exact: true }).filter({ visible: true }).first().click()
  await page.waitForLoadState('networkidle')
}
async function until(fn, ms = 20_000) {
  for (const end = Date.now() + ms; Date.now() < end; await new Promise((r) => setTimeout(r, 500))) if (await fn()) return true
  return false
}
async function dog(nombre, dueno) {
  const db = admin()
  const { data } = await db.from('perros').insert({ negocio_id: A, nombre, activo: true }).select('id').single()
  made.perros.push(data.id)
  if (dueno) assert.equal((await db.from('perro_duenos').insert({ perro_id: data.id, dueno_id: dueno, rol: 'principal', estado: 'activo' })).error, null)
  return data.id
}
async function outing(nombre, extra = {}) {
  const { data, error } = await admin().from('grupos')
    .insert({ negocio_id: A, nombre, hora: '23:59', duracion_min: 30, servicio_id: ids.servicios.paseoA, ...extra }).select('id').single()
  assert.equal(error, null, error?.message)
  made.grupos.push(data.id)
  return data.id
}
const walk = (perro, fecha, hora, extra = {}) => ({
  negocio_id: A, perro_id: perro, tipo: 'paseo', servicio_id: ids.servicios.paseoA, precio_aplicado: 20000,
  cobrable: true, cobrado: false, detalle: { hora }, fecha, estado: 'programado', ...extra,
})

test('QA-1: the 30-day report by walker counts only finished walks', async () => {
  // What the block says for Walker Co2 (its paseos and amount), before and after a scheduled walk of that walker.
  const read = async () => {
    const page = await loginAs('OWNER')
    await go(page, 'Reportes')
    await page.getByText('Por paseador (30d)').waitFor({ timeout: 30_000 })
    const fila = page.locator('.dd-cat-item').filter({ hasText: 'Walker Co2' })
    const rows = await fila.allTextContents()
    await page.close()
    return rows.join('|')
  }
  const before = await read()
  const d = await dog('QA reporte programado')
  await writePrestaciones([walk(d, day(0), '23:58', { cuidador_id: u.WALKER_CO2, precio_aplicado: 777000 })])
  assert.equal(await read(), before, 'a scheduled walk was counted as income in the 30-day report')
})

test('TASK-058: by the name of the dog to the account of its owner: it is charged there, and then it is in the payments', async () => {
  const d = await dog('QA cuenta', ids.users.CLIENT3), page = await loginAs('OWNER')
  const [cobro] = (await writePrestaciones([walk(d, day(-2), '08:00', { estado: 'finalizado', precio_aplicado: 23000, cuidador_id: ids.users.WALKER_CO })])).data
  await page.reload()
  await go(page, 'Clientes')
  await page.getByLabel('Buscar clientes').fill('qa cuenta')
  const cuenta = page.locator('.dd-detalle .dd-cuenta'), suya = cuenta.locator('.dd-cat-item').filter({ hasText: 'QA cuenta' })
  assert.equal(await page.locator('.dd-lista .dd-fila').count(), 1)
  await page.locator('.dd-lista .dd-fila').click()
  await suya.getByRole('button', { name: /^Cobrado, QA cuenta/ }).click()
  await confirmByCode(page, credentials('OWNER').email) // money asks for the emailed code
  assert.ok(await until(async () => (await admin().from('cobros').select('cobrado').eq('prestacion_id', cobro.id).single()).data.cobrado))
  assert.ok(await until(async () => await suya.count() === 0), 'it is no longer to be charged')
  await cuenta.getByRole('button', { name: 'Pagos', exact: true }).click()
  await suya.filter({ hasText: /23\.000/ }).waitFor()
  assert.match(await suya.innerText(), /Pagado el/)
  await cuenta.getByRole('button', { name: 'Historial', exact: true }).click()
  await suya.filter({ hasText: /Finalizado/i }).waitFor()
  assert.match(await suya.innerText(), /Walker Co/)
  await page.close()
})

test('QA-1: a report that cannot be read says so, without amounts, and "Reintentar" brings it', async () => {
  const page = await loginAs('OWNER')
  await page.route('**/rest/v1/cobros*', (r) => r.abort())
  await page.reload()
  await page.getByRole('button', { name: 'Perfil', exact: true }).first().waitFor({ timeout: 60_000 })
  await go(page, 'Reportes')
  await page.getByRole('alert').getByText('No pudimos cargar el reporte').waitFor({ timeout: 30_000 })
  for (const t of ['Realizado en el mes', 'Todo al día — nada por cobrar.', 'Por paseador (30d)']) assert.equal(await page.getByText(t).count(), 0, t)
  await page.unroute('**/rest/v1/cobros*')
  await page.getByRole('button', { name: 'Reintentar', exact: true }).click()
  await page.getByText('Realizado en el mes').waitFor({ timeout: 30_000 })
  await page.getByText('Por paseador (30d)').waitFor({ timeout: 5_000 })
  await page.close()
})

test('QA-2: an employee walker sees the services without a "$ 0" price', async () => {
  const page = await loginAs('WALKER_CO')
  await go(page, 'Perfil')
  await page.getByRole('button', { name: 'Servicios y precios' }).click()
  await page.getByText('Bano', { exact: true }).first().waitFor({ timeout: 20_000 })
  assert.equal(await page.locator('.dd-sv-price').count(), 0, 'prices the role cannot read are shown as $ 0')
  await page.close()
})

test('QA-3: a rest without dates cannot be added', async () => {
  const page = await loginAs('WALKER_IND') // days off are the independent walker's (TASK-030)
  await go(page, 'Agenda')
  await page.getByRole('button', { name: 'Agregar descanso' }).filter({ visible: true }).first().click()
  const sheet = page.getByRole('dialog')
  const add = sheet.getByRole('button', { name: 'Agregar descanso' })
  assert.ok(await add.isDisabled(), 'the add button works with empty dates')
  await sheet.locator('input[type=date]').nth(0).fill(day(30))
  await sheet.locator('input[type=date]').nth(1).fill(day(31))
  assert.ok(await until(() => add.isEnabled(), 5000), 'the add button stays disabled with both dates')
  await page.close()
})

test('QA-4: the client sees a confirmation after booking an outing', async () => {
  const g = await outing('QA salida reservable')
  const d = await dog('QA perro reserva', u.CLIENT)
  const page = await loginAs('CLIENT')
  await go(page, 'Reservar')
  await page.locator('.dd-lista .dd-fila').filter({ hasText: '23:59' }).first().click()
  await page.locator('.dd-detalle').getByRole('button', { name: 'Reservar', exact: true }).click()
  const sheet = page.getByRole('dialog').last()
  await sheet.getByRole('button', { name: 'QA perro reserva', exact: true }).click()
  await sheet.locator('input[type=date]').fill(day(1))
  await sheet.getByRole('button', { name: 'Confirmar reserva' }).click()
  await page.getByText('Reserva confirmada.').first().waitFor({ timeout: 15_000 })
  assert.ok(await until(async () => (await admin().from('prestaciones').select('id').eq('perro_id', d).eq('grupo_id', g)).data.length === 1), 'the booking was not recorded')
  await page.close()
})

test('QA-5: upcoming walks are in time order and a finished walk is not upcoming', async () => {
  const d = await dog('QA perro orden', u.CLIENT)
  await writePrestaciones([
    walk(d, day(1), '15:30'),
    walk(d, day(1), '08:00'),
    walk(d, day(0), '00:01', { estado: 'finalizado' }),
  ])
  const page = await loginAs('CLIENT')
  const items = page.locator('.dd-fila').filter({ hasText: 'QA perro orden' }), EN_ORDEN = ['08:00 · QA perro orden', '15:30 · QA perro orden']
  await page.locator('.dd-semana').getByRole('button', { name: new RegExp(`^${diaLargo(day(1))}:`) }).click({ timeout: 30_000 })
  assert.ok(await until(async () => (await items.count()) >= 2), 'the walks of tomorrow did not load')
  assert.deepEqual(await items.locator('.nm').allTextContents(), EN_ORDEN, 'Inicio')
  await go(page, 'Agenda')
  assert.deepEqual(await items.locator('.nm').allTextContents(), EN_ORDEN, 'Agenda')
  await items.first().click()
  await page.locator('.dd-detalle').getByRole('heading', { name: `${diaCorto(day(1))} 08:00` }).waitFor()
  await go(page, 'Anteriores')
  assert.deepEqual(await items.locator('.nm').allTextContents(), ['00:01 · QA perro orden'], 'the finished one is with the past ones')
  await page.close()
})

test('QA-6: the company agenda shows the walker just assigned from Salidas, without a reload', async () => {
  const g = await outing('QA salida sin paseador')
  const d = await dog('QA perro asignar')
  await writePrestaciones([walk(d, day(0), '23:59', { grupo_id: g })])
  const page = await loginAs('OWNER')
  await go(page, 'Agenda')
  await go(page, 'Salidas')
  const salida = page.locator('.dd-lista .dd-fila').filter({ hasText: 'QA salida sin paseador' })
  await salida.click()
  await page.locator('.dd-detalle').getByRole('button', { name: /^Asignar paseador/ }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Walker Co', exact: true }).click()
  await salida.filter({ hasText: 'Walker Co ·' }).waitFor({ timeout: 15_000 })
  await go(page, 'Agenda')
  const row = salida.filter({ hasText: '23:59' }).filter({ hasText: 'QA perro asignar' })
  assert.ok(await until(async () => (await row.allInnerTexts()).some((t) => t.includes('Walker Co'))), 'the agenda kept the old walker')
  await page.close()
})

test('QA-7: the company owner adds a zone, uses it in a new outing and removes it', async () => {
  const zona = `QA zona ${Date.now() % 100000}`
  const page = await loginAs('OWNER')
  await go(page, 'Servicios')
  await page.locator('.dd-zn-add input').fill(zona)
  await page.getByRole('button', { name: 'Agregar zona' }).click()
  await page.getByText(zona, { exact: true }).waitFor({ timeout: 15_000 })
  await go(page, 'Salidas')
  await page.getByRole('button', { name: 'Agregar salida', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: zona, exact: true }).waitFor({ timeout: 10_000 })
  await page.getByRole('dialog').getByRole('button', { name: 'Cerrar' }).click()
  await go(page, 'Servicios')
  await page.locator('.dd-zn-chip').filter({ hasText: zona }).getByRole('button').click()
  await page.getByRole('button', { name: 'Sí, quitar' }).click()
  assert.ok(await until(async () => !((await admin().from('negocios').select('zonas').eq('id', A).single()).data.zonas || []).includes(zona)), 'the zone was not removed')
  await page.close()
})
