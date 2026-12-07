// Deleting an outing (grupo_eliminar) must not take away a walk that was only moved into it for one day
// ("Solo hoy", mover_perro modo hoy): the dog is still a member of its own outing, so that walk comes back there
// (agenda_materializar). A dog that is a member of the deleted outing loses its future walks, as before.
// Throwaway dogs and outing in tenant A.
import { before, test } from 'node:test'
import assert from 'node:assert/strict'
import { admin, as, day, ids, seed, writePrestaciones } from './_actors.mjs'
import { dropDog } from './_attacks.mjs'

before(() => seed())

const { A } = ids.negocios
const { g1 } = ids.grupos
const u = ids.users

async function outing() {
  const { data, error } = await admin().from('grupos')
    .insert({ negocio_id: A, nombre: 'Salida QA borrar', hora: '23:30', duracion_min: 30, servicio_id: ids.servicios.paseoA, cuidador_id: u.WALKER_CO2 })
    .select('id').single()
  assert.equal(error, null, error?.message)
  return data.id
}
// A dog in `grupo` (every day) with a programado walk there on day(2).
async function dogIn(grupo, nombre) {
  const db = admin()
  const { data: dog } = await db.from('perros').insert({ negocio_id: A, nombre }).select('id').single()
  assert.equal((await db.from('grupo_membresias').insert({ grupo_id: grupo, perro_id: dog.id, recurrencia: { tipo: 'diario' } })).error, null)
  const res = await writePrestaciones([{
    negocio_id: A, perro_id: dog.id, tipo: 'paseo', servicio_id: ids.servicios.paseoA, grupo_id: grupo, cuidador_id: u.WALKER_CO,
    precio_aplicado: 20000, cobrable: true, cobrado: false, detalle: { hora: '08:00' }, fecha: day(2), estado: 'programado',
  }])
  assert.equal(res.error ?? null, null, res.error?.message)
  return dog.id
}
const walksOn = async (dog, fecha) =>
  (await admin().from('prestaciones').select('grupo_id,estado').eq('perro_id', dog).eq('fecha', fecha).eq('tipo', 'paseo').neq('estado', 'cancelado')).data
const dropOuting = async (id) => {
  await admin().from('prestaciones').delete().eq('grupo_id', id)
  await admin().from('grupo_membresias').delete().eq('grupo_id', id)
  await admin().from('grupos').delete().eq('id', id)
}

test('GE-1: a walk moved "solo hoy" into a deleted outing goes back to the dog\'s own outing', async () => {
  const x = await outing()
  const dog = await dogIn(g1, 'Movido solo hoy')
  try {
    const owner = await as('OWNER')
    const moved = await owner.rpc('mover_perro', { p_perro: dog, p_grupo: x, p_modo: 'hoy', p_fecha: day(2) })
    assert.equal(moved.error, null, moved.error?.message)
    assert.deepEqual((await walksOn(dog, day(2))).map((w) => w.grupo_id), [x], 'fixture: the walk was not moved')
    const del = await owner.rpc('grupo_eliminar', { p_grupo: x })
    assert.equal(del.error, null, del.error?.message)
    const left = await walksOn(dog, day(2))
    assert.deepEqual(left.map((w) => [w.grupo_id, w.estado]), [[g1, 'programado']], 'the moved walk was lost with the outing')
  } finally {
    await dropDog(dog)
    await dropOuting(x)
  }
})

test('GE-2: a member of the deleted outing loses its future walk there (unchanged)', async () => {
  const x = await outing()
  const dog = await dogIn(x, 'Miembro de la salida')
  try {
    const del = await (await as('OWNER')).rpc('grupo_eliminar', { p_grupo: x })
    assert.equal(del.error, null, del.error?.message)
    assert.deepEqual(await walksOn(dog, day(2)), [], 'the walk of a member of the deleted outing survived')
  } finally {
    await dropDog(dog)
    await dropOuting(x)
  }
})
