// F5a UI polish in a real browser against STAGING: the walker portal shows the signed-in walker (no placeholder
// name); a delete asks first and "Cancelar" keeps the item; Reservar keeps outings without a service and products
// out; the pickup and drop-off times of a finished walk reach the client, the business agenda and the walker; the
// business agenda moves to the next and previous week. Throwaway rows in tenant A, removed in after().
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { admin, credentials, day, ids, seed, writePrestaciones } from '../security/_actors.mjs'
import { iniciar, startApp } from './_app.mjs'

const A = ids.negocios.A
const u = ids.users
const PORTAL = { OWNER: 'empresa', WALKER_CO: 'app', CLIENT: 'cliente' }
const SVC = 'Svc Pulido E2E'
const SNACK = 'Snack Pulido E2E'
const ZONA = 'Zona Pulido E2E'
const MIN_GRUPO = 'Minutos Pulido E2E'
const made = { prestaciones: [], grupos: [], servicios: [] }
let app

async function cleanup() {
  const db = admin()
  if (made.prestaciones.length) await db.from('prestaciones').delete().in('id', made.prestaciones)
  if (made.grupos.length) await db.from('grupos').delete().in('id', made.grupos)
  await db.from('grupos').delete().eq('negocio_id', A).eq('nombre', MIN_GRUPO)
  for (const s of (await db.from('servicios').select('id').eq('negocio_id', A).in('nombre', [SVC, SNACK])).data) {
    await db.from('prestaciones').delete().eq('servicio_id', s.id)
    await db.from('tarifas').delete().eq('servicio_id', s.id)
    await db.from('servicios').delete().eq('id', s.id)
  }
}
before(async () => {
  await seed()
  await cleanup()
  const db = admin()
  for (const [nombre, tipo] of [[SVC, 'bano'], [SNACK, 'comida']]) {
    const { data } = await db.from('servicios').insert({ negocio_id: A, tipo, nombre, activo: true }).select('id').single()
    made.servicios.push(data.id)
    assert.equal((await db.from('tarifas').insert({ servicio_id: data.id, negocio_id: A, precio: 9000 })).error, null)
  }
  // An outing without a service: nothing to book.
  const { data: g } = await db.from('grupos').insert({ negocio_id: A, nombre: 'Sin servicio E2E', zona: ZONA, hora: '23:55', duracion_min: 60 }).select('id').single()
  made.grupos.push(g.id)
  // Luna (CLIENT's dog): a walk finished today with its pickup and drop-off times, and a walk in 9 days.
  const walk = { negocio_id: A, perro_id: ids.perros.d2, tipo: 'paseo', servicio_id: ids.servicios.paseoA, grupo_id: null, cuidador_id: u.WALKER_CO, precio_aplicado: 20000 }
  const { data: rows } = await writePrestaciones([
    { ...walk, fecha: day(0), estado: 'finalizado', detalle: { hora: '23:57', hora_recibido: '10:05', hora_entrega: '11:10' } },
    { ...walk, fecha: day(9), estado: 'programado', detalle: { hora: '23:56' } },
  ])
  made.prestaciones.push(...rows.map((r) => r.id))
  app = await startApp()
}, { timeout: 120_000 })
after(async () => {
  await cleanup()
  await app?.stop()
})

async function loginAs(actor) {
  const page = await app.newPage()
  await page.goto(`${app.url}/login`)
  const { email, password } = credentials(actor)
  await iniciar(page, email, password)
  await page.waitForURL(`**/${PORTAL[actor]}`, { timeout: 60_000 })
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
const shown = (loc) => loc.first().waitFor({ timeout: 15_000 }).then(() => true, () => false)
const gone = (loc) => until(async () => (await loc.count()) === 0, 15_000)

test('the walker portal greets the signed-in walker, with no placeholder name and no dead bell', async () => {
  const page = await loginAs('WALKER_CO')
  assert.ok(await shown(page.locator('.dd-gn', { hasText: 'Walker Co' })), 'the greeting shows the walker')
  assert.equal(await page.getByText('Carlos Ruiz').count(), 0, 'no placeholder name')
  assert.equal(await page.getByRole('button', { name: 'Notificaciones' }).count(), 0, 'no bell without notifications')
  await go(page, 'Perfil')
  assert.equal(await page.getByRole('button', { name: 'Notificaciones' }).count(), 0, 'no dead Notificaciones option')
  await page.getByRole('button', { name: 'Ayuda y soporte', exact: true }).click()
  assert.ok(await shown(page.getByRole('dialog').getByText('Tenant A SAS')), 'the help sheet shows the business contact')
  await page.close()
})

test('the walker sees the pickup and drop-off times of a finished walk', async () => {
  const page = await loginAs('WALKER_CO')
  await go(page, 'Grupos')
  await page.locator('.dd-lista .dd-fila', { hasText: '23:57' }).first().click()
  const outing = page.getByRole('region', { name: 'Modo paseo' })
  assert.ok(await shown(outing.getByText('Recibido 10:05')), 'pickup time')
  assert.ok(await shown(outing.getByText('Entregado 11:10')), 'drop-off time')
  await page.close()
})

test('deleting a service asks first: "Cancelar" keeps it, "Sí, eliminar" removes it', async () => {
  const page = await loginAs('OWNER')
  await go(page, 'Servicios')
  await page.locator('.dd-lista .dd-fila', { hasText: SVC }).click()
  const row = page.locator('.dd-detalle')
  await row.getByRole('button', { name: 'Eliminar servicio' }).click()
  const confirm = row.getByRole('group', { name: 'Confirmar' })
  assert.ok(await shown(confirm), 'a confirmation is asked')
  await confirm.getByRole('button', { name: 'Cancelar', exact: true }).click()
  assert.ok(await gone(confirm), 'the confirmation closes')
  await page.waitForTimeout(1500)
  const activo = async () => (await admin().from('servicios').select('activo').eq('id', made.servicios[0]).single()).data.activo
  assert.equal(await activo(), true, 'cancelling keeps the service')
  assert.ok(await shown(page.getByText(SVC, { exact: true })), 'still listed')

  await row.getByRole('button', { name: 'Eliminar servicio' }).click()
  await confirm.getByRole('button', { name: 'Sí, eliminar', exact: true }).click()
  assert.ok(await until(async () => (await activo()) === false), 'confirming removes the service')
  await page.close()
})

test('Reservar: outings without a service and products are not offered; services sit in their own tab', async () => {
  const page = await loginAs('CLIENT')
  await go(page, 'Reservar')
  assert.ok(await shown(page.locator('.dd-lista .dd-fila', { hasText: 'Norte' })), 'precondition: an outing with a service')
  assert.equal(await page.getByText(ZONA).count(), 0, 'an outing without a service is not offered')
  assert.equal(await page.getByText('Bano', { exact: true }).count(), 0, 'services are in their own tab')
  await page.getByRole('button', { name: 'Servicios', exact: true }).click()
  assert.ok(await shown(page.getByText('Bano', { exact: true })), 'the service is offered')
  assert.equal(await page.getByText(SNACK, { exact: true }).count(), 0, 'a product is not a service')
  assert.equal(await page.getByText(ZONA).count(), 0, 'no outings in the services tab')
  await page.close()
})

// The client's walk finished today is with the past ones; what it says is in its detail.
async function finished(page) {
  await go(page, 'Agenda')
  await go(page, 'Anteriores')
  await page.locator('.dd-lista .dd-fila', { hasText: '23:57' }).click()
  const detail = page.locator('.dd-detalle')
  assert.ok(await shown(detail.getByRole('heading', { name: '23:57' })), 'the walk opens')
  return detail
}

test('the client sees the pickup and drop-off times of a finished walk in the Agenda', async () => {
  const page = await loginAs('CLIENT')
  const detail = await finished(page)
  for (const [k, v] of [['Recibido', '10:05'], ['Entregado', '11:10']]) {
    assert.ok(await shown(detail.locator('.dd-perro-fact', { hasText: k }).getByText(v, { exact: true })), k)
  }
  await page.close()
})

test('the business agenda shows the times and moves to the next and previous week', async () => {
  const page = await loginAs('OWNER')
  await go(page, 'Agenda')
  const filas = page.locator('.dd-lista .dd-fila'), dia = (n) => page.locator('.dd-dia').nth(n).click()
  const hoy = filas.filter({ hasText: '23:57' })
  await hoy.click()
  const dato = (nombre) => page.locator('.dd-detalle .dd-perro-fact', { hasText: nombre })
  assert.ok(await shown(dato('Recibido').getByText('10:05')), 'pickup time in the agenda')
  assert.ok(await shown(dato('Entregado').getByText('11:10')), 'drop-off time in the agenda')
  const next = filas.filter({ hasText: '23:56' })
  for (let n = 1; n < 7; n++) { await dia(n); assert.equal(await next.count(), 0, 'a walk in 9 days is not in this week') }

  await page.getByRole('button', { name: 'Semana siguiente' }).click()
  await dia(2)
  assert.ok(await shown(next), 'next week shows the walk in 9 days')
  assert.ok(await gone(hoy), 'next week no longer shows today')
  await page.getByRole('button', { name: 'Semana anterior' }).click()
  assert.ok(await gone(next), 'back to this week')
  assert.ok(await shown(hoy), 'today again')
  await page.getByRole('button', { name: 'Semana siguiente' }).click()
  await dia(2)
  assert.ok(await shown(next), 'next week again')
  await page.locator('.dd-lista').getByRole('button', { name: 'Hoy', exact: true }).click()
  assert.ok(await shown(hoy), '"Hoy" goes back to this week')
  await page.close()
})

test('P3b: state codes read as Spanish labels for the client and the business', async () => {
  const cli = await loginAs('CLIENT')
  const detail = await finished(cli)
  assert.ok(await shown(detail.getByText('Finalizado', { exact: true })), 'the client reads "Finalizado"')
  assert.equal(await cli.getByText('finalizado', { exact: true }).count(), 0, 'no raw code')
  await cli.close()
  const own = await loginAs('OWNER')
  await go(own, 'Agenda')
  const hoy = own.locator('.dd-lista .dd-fila', { hasText: '23:57' })
  assert.ok(await shown(hoy.getByText('Finalizado', { exact: true })), 'the business agenda reads "Finalizado"')
  await own.close()
})

test('P3b: the schedule editor blocks a slot that ends before it starts', async () => {
  const page = await loginAs('WALKER_CO')
  await go(page, 'Perfil')
  await page.getByRole('button', { name: 'Mi horario', exact: true }).click()
  const [desde, hasta] = await page.locator('.dd-hor-franja input').all()
  const save = page.getByRole('button', { name: 'Guardar horario', exact: true })
  await desde.fill('12')
  await hasta.fill('9')
  assert.ok(await shown(page.getByText(/^Revisa las horas/)), 'a clear message')
  assert.equal(await save.isDisabled(), true, 'saving is blocked')
  await hasta.fill('14')
  assert.ok(await gone(page.getByText(/^Revisa las horas/)), 'the message goes away')
  assert.equal(await save.isDisabled(), false, 'saving is allowed again')
  await page.close()
})

test('P3b: an outing can start at any minute and needs a name; the owner has Perros in the phone menu', async () => {
  const page = await loginAs('OWNER')
  await go(page, 'Salidas')
  await page.getByRole('button', { name: 'Agregar salida', exact: true }).filter({ visible: true }).first().click()
  const save = page.getByRole('button', { name: 'Guardar salida', exact: true })
  assert.equal(await save.isDisabled(), true, 'no name, no save')
  await page.getByPlaceholder('Salida Chapinero').fill(MIN_GRUPO)
  const [hora, minuto] = await page.locator('.dd-grow input').all()
  await hora.fill('21')
  await minuto.fill('40')
  await save.click()
  const stored = async () => (await admin().from('grupos').select('id,hora').eq('negocio_id', A).eq('nombre', MIN_GRUPO).maybeSingle()).data
  assert.ok(await until(async () => (await stored())?.hora === '21:40'), 'stored with its minutes')

  await page.setViewportSize({ width: 390, height: 844 })
  await page.locator('.dd-tabbar').getByRole('button', { name: 'Más', exact: true }).click()
  await page.getByRole('dialog', { name: 'Más secciones' }).getByRole('button', { name: 'Perros', exact: true }).click()
  assert.ok(await shown(page.getByRole('heading', { name: 'Perros', exact: true })), 'Perros opens from the phone menu')
  await page.close()
})
