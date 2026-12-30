// TASK-057 R5: one account cannot fill the legal queue or the database. Throwaway people only.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { admin, as, ids, seed, tempUser } from './_actors.mjs'

const users = []
before(() => seed())
after(async () => { for (const u of users) await u.drop() })

test('A6: 10 requests without an answer; the 11th is refused, also when they arrive together, and an answer makes room', async () => {
  const u = await tempUser({ verificado: false, confirmado: false })
  users.push(u)
  const pide = () => u.client.rpc('solicitud_datos_crear', { p_tipo: 'consulta', p_detalle: 'x' })
  const res = await Promise.all(Array.from({ length: 14 }, pide))
  assert.equal(res.filter((r) => !r.error).length, 10)
  for (const r of res.filter((r) => r.error)) assert.match(r.error.message, /solicitudes_tope/)
  const [una] = (await admin().from('solicitudes_datos').select('id').eq('user_id', u.id).limit(1)).data
  assert.equal((await admin().from('solicitudes_datos').update({ estado: 'respondida' }).eq('id', una.id)).error, null)
  assert.equal((await pide()).error, null, 'an answered request still counts')
})

test('A6: a client registers up to 20 active dogs', async () => {
  const u = await tempUser()
  users.push(u)
  assert.equal((await admin().from('profiles').insert({ id: u.id, nombre: 'Tope', rol: 'cliente', negocio_id: ids.negocios.A })).error, null)
  const nombre = `tope-${u.id.slice(0, 8)}`
  try {
    const res = await Promise.all(Array.from({ length: 22 }, () => u.client.rpc('crear_mi_perro', { p_nombre: nombre })))
    assert.deepEqual([res.filter((r) => !r.error).length, res.filter((r) => /perros_tope/.test(r.error?.message ?? '')).length], [20, 2], JSON.stringify(res.find((r) => r.error)?.error))
  } finally {
    const suyos = (await admin().from('perros').select('id').eq('nombre', nombre)).data.map((p) => p.id)
    await admin().from('perro_duenos').delete().in('perro_id', suyos)
    await admin().from('perros').delete().in('id', suyos)
  }
})

test('A6: the schedule, the days off and the areas have a size', async () => {
  const grande = 'x'.repeat(100_000)
  const walker = await as('WALKER_CO'), owner = await as('OWNER')
  for (const campo of ['horario', 'vacaciones']) {
    const antes = (await admin().from('profiles').select(campo).eq('id', ids.users.WALKER_CO).single()).data
    assert.equal((await walker.from('profiles').update({ [campo]: { n: grande } }).eq('id', ids.users.WALKER_CO)).error?.code, '23514', campo)
    assert.equal((await walker.from('profiles').update(antes).eq('id', ids.users.WALKER_CO)).error, null, `${campo}: its own value`)
  }
  assert.equal((await owner.from('negocios').update({ zonas: [grande] }).eq('id', ids.negocios.A)).error?.code, '23514', 'zonas')
})
