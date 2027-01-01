// TASK-036 in a real browser against STAGING: each role does in the app what the database allows it, and only that.
// Route of an outing, Reprogramar and Mover (owner and office), relations of a dog (owner), co-owners and name of the
// business (independent walker), and nothing of that for the company walker. Rows of the fixture tenants; seed() in
// before() leaves them clean, and after() removes what is left.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { admin, as, credentials, day, ids, seed, writePrestaciones } from '../security/_actors.mjs'
import { confirmByCode, iniciar, startApp } from './_app.mjs'

const { d0, d1, d3, d5, dI } = ids.perros
const { g1, g2 } = ids.grupos
const PORTAL = { OWNER: 'empresa', OFFICE: 'empresa', WALKER_CO: 'app', WALKER_IND: 'app' }
const PUNTO = { lat: 4.65331, lng: -74.08361, nota: 'Portería verde' }
let app

const limpiar = async () => {
  const db = admin()
  await db.from('perro_recogida').delete().in('perro_id', [d1, d3])
  await db.from('perros').update({ incompatibles: [] }).in('id', [d1, d3, d5])
  await db.from('propuestas').delete().eq('perro_id', d1)
  await db.from('grupos').update({ hora: '08:00' }).eq('id', g1) // seed() runs once per process
  await db.from('negocios').update({ nombre: 'Tenant I' }).eq('id', ids.negocios.I)
}
before(async () => {
  await seed()
  await limpiar()
  // Tomorrow's outing G1: Rex with a pickup point, Toby without one, Max cancelled.
  const base = { negocio_id: ids.negocios.A, tipo: 'paseo', servicio_id: ids.servicios.paseoA, grupo_id: g1, cuidador_id: ids.users.WALKER_CO, fecha: day(1), precio_aplicado: 20000, detalle: { hora: '08:00' } }
  const res = await writePrestaciones([
    { ...base, perro_id: d1, estado: 'programado' }, { ...base, perro_id: d3, estado: 'programado' }, { ...base, perro_id: d5, estado: 'cancelado' },
  ])
  assert.equal(res.error ?? null, null)
  assert.equal((await admin().from('perro_recogida').insert({ perro_id: d1, negocio_id: ids.negocios.A, ...PUNTO })).error, null)
  app = await startApp()
}, { timeout: 120_000 })
after(async () => {
  await limpiar()
  await seed()
  await app?.stop()
}, { timeout: 120_000 })

async function login(actor) {
  const page = await app.newPage()
  await page.addInitScript(() => {
    window.__geo = 0
    for (const k of ['getCurrentPosition', 'watchPosition']) navigator.geolocation[k] = () => { window.__geo++ }
  })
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
async function until(fn, what, ms = 20_000) {
  for (const end = Date.now() + ms; Date.now() < end; await new Promise((r) => setTimeout(r, 400))) { const v = await fn(); if (v) return v }
  assert.fail(`timed out: ${what}`)
}
const horas = async (fecha) => [...new Set((await admin().from('prestaciones').select('detalle').eq('grupo_id', g1).eq('fecha', fecha).eq('estado', 'programado')).data.map((p) => p.detalle.hora))]
// The outing of G1 tomorrow, in the agenda.
const detalle = (page) => page.locator('.dd-detalle')
const fila = (page, nombre) => page.locator('.dd-lista .dd-fila').filter({ has: page.getByText(nombre, { exact: true }) })
async function salida(page) {
  await page.locator('.dd-dia').nth(1).click()
  await fila(page, 'G1').filter({ hasText: 'Walker Co ·', hasNotText: 'Cancelado' }).click()
  return detalle(page)
}
const dialogo = (page, name) => page.getByRole('dialog', { name })

test('P1: the owner sees the route of an outing, without giving a location and without a trace on the device', { timeout: 180_000 }, async () => {
  const page = await login('OWNER')
  await go(page, 'Agenda')
  await (await salida(page)).getByRole('button', { name: 'Ver ruta' }).click()
  const mapa = page.locator('.dd-mapa-sheet')
  await mapa.getByRole('heading', { name: 'Ruta · G1 08:00' }).waitFor()
  await mapa.locator('.dd-mapa-parada', { hasText: 'Rex' }).getByText('Portería verde').waitFor({ timeout: 30_000 })
  await mapa.locator('.dd-mapa-parada', { hasText: 'Toby' }).getByText('Sin punto de recogida').waitFor()
  assert.equal(await mapa.locator('.dd-mapa-parada').count(), 2, 'a cancelled dog is no stop')
  assert.equal(await mapa.getByRole('button', { name: 'Cómo llegar' }).count(), 1)
  await mapa.locator('.dd-mapa-pin', { hasText: 'Rex' }).waitFor({ timeout: 60_000 })
  assert.equal(await page.evaluate(() => window.__geo), 0, 'the office was asked for its location')
  assert.equal(await page.evaluate(() => JSON.stringify(localStorage).includes('Portería verde')), false, 'a pickup point was stored')
  await mapa.getByRole('button', { name: 'Cerrar mapa' }).click()
  await mapa.waitFor({ state: 'detached' })

  // From Salidas: today's. p1 (Rex, 08:00) is today's walk of G1.
  await go(page, 'Salidas')
  await fila(page, 'G1').click()
  await page.getByRole('button', { name: 'Ver la ruta de hoy de G1' }).click()
  await mapa.getByRole('heading', { name: 'Ruta de hoy · G1' }).waitFor()
  await mapa.locator('.dd-mapa-parada', { hasText: 'Rex' }).waitFor({ timeout: 30_000 })
  assert.equal(await mapa.locator('.dd-mapa-parada').count(), 1)
  await mapa.getByRole('button', { name: 'Cerrar mapa' }).click()

  // An outing nobody goes in, and a read that fails: the sheet says which one it is.
  await fila(page, 'G2').click()
  await page.getByRole('button', { name: 'Ver la ruta de hoy de G2' }).click()
  await mapa.getByText('Ningún perro sale ese día en esta salida.').waitFor({ timeout: 30_000 })
  await mapa.getByRole('button', { name: 'Cerrar mapa' }).click()
  await page.route('**/rest/v1/rpc/recogida_de', (r) => r.abort())
  await fila(page, 'G1').click()
  await page.getByRole('button', { name: 'Ver la ruta de hoy de G1' }).click()
  await mapa.getByText('No se pudo cargar la ruta.').waitFor({ timeout: 30_000 })
  assert.equal(await mapa.locator('.dd-mapa-parada').count(), 0, 'a stop without its point after a failed read')
  await page.close()
})

test('P2 and P3: Reprogramar one day (office), for good (owner); "Siempre" is not offered with another day', { timeout: 240_000 }, async () => {
  const office = await login('OFFICE')
  await go(office, 'Agenda')
  await (await salida(office)).getByRole('button', { name: 'Reprogramar' }).click()
  let d = dialogo(office, 'Reprogramar salida')
  await d.getByRole('heading', { name: 'Reprogramar G1 · Mañana' }).waitFor()
  await d.getByLabel('Día', { exact: true }).fill(day(2))
  await d.getByText('Cambia de día solo esta salida').waitFor()
  assert.equal(await d.getByRole('button', { name: 'Siempre a esa hora' }).count(), 0)
  await d.getByLabel('Día', { exact: true }).fill(day(1))
  await d.getByLabel('Hora', { exact: true }).fill('9')
  await d.getByLabel('Minuto', { exact: true }).fill('30')
  await d.getByRole('button', { name: 'Guardar', exact: true }).click()
  await until(async () => (await horas(day(1))).join() === '09:30', 'the hour of that day')
  assert.deepEqual(await horas(day(7)), ['08:00'], 'another day moved too')
  await office.close()

  const owner = await login('OWNER')
  await go(owner, 'Agenda')
  await (await salida(owner)).getByRole('button', { name: 'Reprogramar' }).click()
  d = dialogo(owner, 'Reprogramar salida')
  await d.getByLabel('Hora', { exact: true }).fill('7')
  await d.getByLabel('Minuto', { exact: true }).fill('0')
  await d.getByRole('button', { name: 'Siempre a esa hora' }).click()
  await d.getByRole('button', { name: 'Guardar', exact: true }).click()
  await until(async () => (await horas(day(7))).join() === '07:00', 'the hour for good')
  assert.equal((await admin().from('grupos').select('hora').eq('id', g1).single()).data.hora, '07:00')
  await owner.close()
})

test('P3 and P4: the office proposes moving a dog and nothing moves before the client answers; it edits no relation', { timeout: 180_000 }, async () => {
  const page = await login('OFFICE')
  await go(page, 'Salidas')
  await fila(page, 'G1').click()
  await detalle(page).locator('.dd-cat-item', { hasText: 'Rex' }).getByRole('button', { name: 'Cambiar días' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Mover a otra salida' }).click()
  const d = dialogo(page, 'Mover a otra salida')
  await d.getByRole('heading', { name: 'Mover a Rex' }).waitFor()
  assert.equal(await d.getByRole('button', { name: /^G1/ }).count(), 0, 'its own outing is offered')
  await d.getByRole('button', { name: /^G2/ }).click()
  await d.getByLabel('Desde qué día').fill(day(1))
  await d.getByRole('button', { name: 'Proponer el cambio' }).click()
  const p = await until(async () => (await admin().from('propuestas').select('tipo,grupo_id,modo,fecha').eq('perro_id', d1).eq('estado', 'pendiente')).data[0], 'the proposal')
  assert.deepEqual(p, { tipo: 'mover', grupo_id: g2, modo: 'hoy', fecha: day(1) })
  assert.equal((await admin().from('prestaciones').select('id').eq('perro_id', d1).eq('grupo_id', g2)).data.length, 0, 'moved before the answer')

  await go(page, 'Perros')
  await fila(page, 'Rex').click()
  const editar = detalle(page).getByRole('button', { name: 'Editar Rex', exact: true })
  await editar.waitFor()
  assert.equal(await page.getByRole('button', { name: /^Eliminar/ }).count(), 0, 'the office removes dogs')
  assert.equal(await page.getByRole('button', { name: /^(Agregar|Editar|Quitar) relación/ }).count(), 0, 'the office edits relations')
  await editar.click()
  assert.deepEqual(await page.getByRole('group', { name: 'Partes del perro' }).getByRole('button').allInnerTexts(), ['Foto', 'Recogida'])
  await page.getByRole('dialog').getByRole('button', { name: 'Recogida', exact: true }).click()
  await page.getByText('Punto de recogida').first().waitFor()
  await page.getByText('Los datos de Rex los cambia el dueño del negocio.').waitFor()
  assert.equal(await page.getByRole('button', { name: 'Guardar perro' }).count(), 0, 'the office edits the data of a dog')
  assert.equal(await page.getByText('Agregar co-dueño').count(), 0, 'the office edits owners')
  await page.getByRole('dialog').getByRole('button', { name: 'Cerrar', exact: true }).click()
  await go(page, 'Perfil')
  assert.equal(await page.getByRole('button', { name: 'Cambiar nombre' }).count(), 0, 'the office renames the business')
  await page.close()
})

test('P5: the owner says how a dog gets on with another one; both dogs show it, and it can be removed', { timeout: 180_000 }, async () => {
  const relaciones = async (id) => (await admin().from('perros').select('incompatibles').eq('id', id).single()).data.incompatibles
  const page = await login('OWNER')
  await go(page, 'Perros')
  await fila(page, 'Rex').click()
  const hoja = detalle(page)
  await hoja.getByRole('button', { name: 'Agregar relación' }).click()
  const relacion = dialogo(page, 'Relación con otro perro')
  await relacion.getByRole('button', { name: 'Toby', exact: true }).click()
  await relacion.locator('.dd-nivel-no_tolera').click()
  await relacion.getByRole('button', { name: 'Guardar relación' }).click()
  await until(async () => (await relaciones(d1))[0]?.id === d3 && (await relaciones(d3))[0]?.id === d1, 'the relation in both dogs')
  await hoja.locator('.dd-rel-open', { hasText: 'Toby' }).click()
  await hoja.locator('.dd-rel-open', { hasText: 'Rex' }).waitFor()
  await hoja.getByRole('button', { name: /^Quitar relación/ }).click()
  await hoja.getByRole('button', { name: 'Sí, quitar' }).click()
  await until(async () => !(await relaciones(d1)).length && !(await relaciones(d3)).length, 'the relation is gone from both')
  await page.close()
})

test('P6: the independent walker adds and removes a co-owner and renames the business', { timeout: 240_000 }, async () => {
  // A second client of tenant I for this test: COOWNER belongs to A, so the principal is made co-owner instead.
  const db = admin()
  const duenos = async () => (await db.from('perro_duenos').select('dueno_id,rol,estado').eq('perro_id', dI).eq('estado', 'activo')).data
  await db.from('perro_duenos').delete().eq('perro_id', dI)
  const page = await login('WALKER_IND')
  await go(page, 'Perros')
  await page.locator('.dd-lista .dd-fila', { hasText: 'Kira' }).click()
  await page.getByRole('button', { name: 'Editar Kira' }).click()
  const hoja = page.getByRole('dialog').filter({ hasText: 'Datos del perro' })
  await hoja.getByRole('button', { name: 'Dueños', exact: true }).click()
  await hoja.getByRole('button', { name: /como co-dueño$/ }).first().click()
  await confirmByCode(page, credentials('WALKER_IND').email)
  await until(async () => (await duenos()).some((d) => d.dueno_id === ids.users.CLIENT_I && d.rol === 'co'), 'the co-owner')
  await hoja.getByRole('button', { name: 'Quitar co-dueño' }).click()
  await hoja.getByRole('button', { name: 'Sí, quitar' }).click()
  await until(async () => !(await duenos()).length, 'the co-owner is gone')
  await hoja.getByRole('button', { name: 'Cerrar', exact: true }).click()

  await go(page, 'Perfil')
  await page.getByRole('button', { name: 'Cambiar nombre' }).click()
  await page.getByPlaceholder('Nombre del negocio').fill('Paseos Ind E2E')
  await page.getByRole('button', { name: 'Guardar nombre' }).click()
  await page.locator('.dd-pf-team').getByText('Paseos Ind E2E', { exact: true }).waitFor({ timeout: 30_000 })
  await page.close()
})

test('P7: the company walker has none of it, and the database refuses a direct call, also from another business', { timeout: 180_000 }, async () => {
  const page = await login('WALKER_CO')
  await go(page, 'Perfil')
  assert.equal(await page.getByRole('button', { name: 'Cambiar nombre' }).count(), 0)
  await go(page, 'Perros')
  await page.locator('.dd-lista .dd-fila', { hasText: 'Rex' }).click()
  const hoja = page.getByRole('region', { name: 'Ficha del perro' })
  await hoja.getByRole('heading', { name: 'Rex', exact: true }).waitFor()
  assert.equal(await hoja.getByRole('button', { name: /relación/ }).count(), 0)
  assert.equal(await hoja.getByRole('button', { name: /^(Editar|Eliminar) / }).count(), 0)
  await page.close()

  for (const actor of ['WALKER_CO', 'CLIENT', 'OTHER', 'WALKER_IND']) {
    const db = await as(actor)
    const calls = {
      bloque_reprogramar: { p_grupo: g1, p_fecha_old: day(1), p_fecha_new: day(1), p_hora: '06:00', p_modo: 'siempre' },
      propuesta_crear: { p_tipo: 'mover', p_perro: d0, p_grupo: g2, p_modo: 'siempre', p_fecha: day(1) },
      coduenio_agregar: { p_perro: d3, p_dueno: ids.users.CLIENT },
      ...(actor === 'CLIENT' ? {} : { recogida_de: { p_perro: d1 } }), // Rex is the client's
    }
    for (const [fn, args] of Object.entries(calls)) assert.ok((await db.rpc(fn, args)).error, `${actor} may call ${fn}`)
    await db.from('perros').update({ incompatibles: [{ id: d3, nivel: 'no_tolera' }] }).eq('id', d1)
    assert.deepEqual((await admin().from('perros').select('incompatibles').eq('id', d1).single()).data.incompatibles, [], `${actor} writes a relation`)
  }
  assert.notEqual((await admin().from('grupos').select('hora').eq('id', g1).single()).data.hora, '06:00')
})
