// Account deletion in a real browser against STAGING (TASK-030 phase D): a business owner sees that the account closes
// through support; a client with things pending sees the checklist and no delete button; a client with a pending deletion who signs in again gets the
// account back with a notice; a fresh client cancels his walk and plan from the checklist and then deletes the account.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { admin, aprobar, credentials, day, ids, seed, selfie, tempUser, writePrestaciones } from '../security/_actors.mjs'
import { AVISO_ROL_VERSION, POLITICA_VERSION } from '../../src/lib/politica.js'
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
  const { email, password } = typeof actor === 'string' ? credentials(actor) : actor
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

test('a client cancels his walk and plan from the checklist, then deletes the account and is signed out', async () => {
  const db = admin()
  const c = await tempUser({ verificado: false })
  const { A } = ids.negocios
  let dog
  try {
    assert.equal((await db.from('profiles').insert({ id: c.id, negocio_id: A, rol: 'cliente', nombre: 'Cliente E2E se va' })).error, null)
    assert.equal((await db.from('consentimientos').insert({ user_id: c.id, policy_version: POLITICA_VERSION })).error, null)
    assert.equal((await db.from('aceptaciones').insert({ user_id: c.id, tipo: 'aviso_rol', negocio_id: A, version: AVISO_ROL_VERSION })).error, null)
    aprobar(c.id)
    selfie(c.id)
    dog = (await db.from('perros').insert({ negocio_id: A, nombre: 'Perro E2E se va' }).select('id').single()).data.id
    assert.equal((await db.from('perro_duenos').insert({ perro_id: dog, dueno_id: c.id, rol: 'principal', estado: 'activo' })).error, null)
    const [walk] = (await writePrestaciones({ negocio_id: A, perro_id: dog, tipo: 'paseo', servicio_id: ids.servicios.paseoA, grupo_id: null,
      cuidador_id: u.WALKER_CO, precio_aplicado: 20000, cobrable: true, cobrado: false, detalle: { hora: '07:00' }, fecha: day(4), estado: 'programado' })).data
    const plan = (await db.from('suscripciones').insert({ negocio_id: A, servicio_id: ids.servicios.paseoA, perro_id: dog, dueno_id: c.id, estado: 'activa', precio_mensual: 1 }).select('id').single()).data

    const page = await login(c, 'cliente')
    await page.goto(`${app.url}/mis-datos`)
    await page.getByText('Para eliminar tu cuenta primero deja todo al día:').waitFor({ timeout: 30_000 })
    assert.equal(await page.getByRole('button', { name: 'Eliminar mi cuenta', exact: true }).count(), 0)
    await page.getByRole('button', { name: 'Cancelar reserva' }).click()
    await page.getByRole('button', { name: 'Cancelar reserva' }).waitFor({ state: 'detached', timeout: 20_000 })
    await page.getByRole('button', { name: 'Cancelar plan' }).click()
    await page.getByText('lo pagado de este mes no se devuelve').waitFor()
    await page.getByRole('button', { name: 'Sí, cancelar el plan' }).click()
    await page.getByRole('button', { name: 'Eliminar mi cuenta', exact: true }).click({ timeout: 20_000 })
    await page.getByRole('button', { name: 'Sí, eliminar mi cuenta' }).click()
    await page.waitForURL('**/login', { timeout: 30_000 })

    assert.equal((await db.from('prestaciones').select('estado').eq('id', walk.id).single()).data.estado, 'cancelado')
    assert.equal((await db.from('suscripciones').select('estado').eq('id', plan.id).single()).data.estado, 'cancelada')
    assert.ok((await db.from('cuenta_eliminaciones').select('user_id').eq('user_id', c.id).maybeSingle()).data, 'pending deletion')
    await page.close()
  } finally {
    if (dog) {
      await db.from('notificaciones').delete().like('resumen', '%Perro E2E se va%')
      await db.from('prestaciones').delete().eq('perro_id', dog)
      await db.from('suscripciones').delete().eq('perro_id', dog)
      await db.from('perro_duenos').delete().eq('perro_id', dog)
      await db.from('perros').delete().eq('id', dog)
    }
    await c.drop()
  }
})
