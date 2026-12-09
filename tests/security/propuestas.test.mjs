// Proposals (TASK-030 phase C, D3): the client books by himself; the business schedules or changes a client's walk
// only through a proposal the client approves. Joining a fixed outing and moving a dog to another outing (solo hoy or
// siempre) are proposals too; a dog with no owner is applied at once. Approval books through the client's own RPCs
// (reservar / reserva_reprogramar) or the internal outing functions.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { admin, as, day, ids, seed } from './_actors.mjs'

before(() => seed())
const { A } = ids.negocios
const { d0, d1, d2 } = ids.perros
const { g1, g2 } = ids.grupos
const { banoA } = ids.servicios
const FAR = [45, 46, 47, 48, 49].map((n) => day(n))

async function clean() {
  const db = admin()
  await db.from('propuestas').delete().in('perro_id', [d0, d1, d2])
  await db.from('prestaciones').delete().in('perro_id', [d0, d1, d2]).in('fecha', FAR)
  await db.from('prestaciones').delete().eq('perro_id', d0)
  await db.from('prestaciones').delete().eq('perro_id', d2).eq('grupo_id', g2)
  await db.from('grupo_membresias').delete().eq('perro_id', d2).eq('grupo_id', g2)
  await db.from('grupo_membresias').delete().eq('perro_id', d0)
}
after(clean)

const crear = async (who, args) => (await as(who)).rpc('propuesta_crear', args)
const responder = async (who, id, aprobar) => (await as(who)).rpc('propuesta_responder', { p_id: id, p_aprobar: aprobar })
const walks = async (perro, fecha) =>
  (await admin().from('prestaciones').select('id,grupo_id,estado,servicio_id').eq('perro_id', perro).eq('fecha', fecha).neq('estado', 'cancelado')).data
const prop = async (id) => (await admin().from('propuestas').select('*').eq('id', id).single()).data
const refused = (res, re, label) => assert.match(res.error?.message ?? 'no error', re, label)

test('PR-1: the business proposes a booking; nothing is booked until the client approves it', async () => {
  await clean()
  const made = await crear('OWNER', { p_tipo: 'reserva', p_perro: d1, p_servicio: banoA, p_fecha: FAR[0] })
  assert.equal(made.error, null, made.error?.message)
  assert.equal(made.data.estado, 'pendiente')
  assert.deepEqual(await walks(d1, FAR[0]), [], 'no walk before the approval')
  const mine = await (await as('CLIENT')).rpc('propuestas_mias')
  assert.equal(mine.error, null, mine.error?.message)
  const p = mine.data.find((x) => x.id === made.data.id)
  assert.ok(p, 'the client sees the proposal')
  assert.equal(p.perro, 'Rex')
  const ok = await responder('CLIENT', made.data.id, true)
  assert.equal(ok.error, null, ok.error?.message)
  const w = await walks(d1, FAR[0])
  assert.equal(w.length, 1)
  assert.equal(w[0].servicio_id, banoA)
  const row = await prop(made.data.id)
  assert.equal(row.estado, 'aprobada')
  assert.equal(row.resultado_id, w[0].id)
  refused(await responder('CLIENT', made.data.id, true), /propuesta_respondida/, 'answered twice')
  assert.equal((await (await as('CLIENT')).rpc('propuestas_mias')).data.filter((x) => x.id === made.data.id).length, 0, 'an answered proposal leaves the list')
})

test('PR-2: the client can reject; another client and an unknown id get the same refusal', async () => {
  await clean()
  const made = await crear('OWNER', { p_tipo: 'reserva', p_perro: d1, p_servicio: banoA, p_fecha: FAR[1] })
  assert.equal(made.error, null, made.error?.message)
  assert.equal((await (await as('CLIENT2')).rpc('propuestas_mias')).data.filter((x) => x.id === made.data.id).length, 0)
  refused(await responder('CLIENT2', made.data.id, true), /no_autorizado/, 'another client')
  refused(await responder('CLIENT2', '0d0d0d0d-0000-4000-8000-0000000000ee', true), /no_autorizado/, 'unknown id')
  const no = await responder('COOWNER', made.data.id, false)
  assert.equal(no.error, null, no.error?.message)
  assert.equal((await prop(made.data.id)).estado, 'rechazada')
  assert.deepEqual(await walks(d1, FAR[1]), [])
})

test('PR-3: only the business staff proposes, for dogs of its own business, with valid data', async () => {
  await clean()
  for (const who of ['CLIENT', 'WALKER_CO', 'OTHER']) {
    refused(await crear(who, { p_tipo: 'reserva', p_perro: d1, p_servicio: banoA, p_fecha: FAR[2] }), /no_autorizado/, who)
  }
  refused(await crear('OWNER', { p_tipo: 'reserva', p_perro: d1, p_servicio: banoA, p_fecha: day(-1) }), /fecha_invalida/, 'past date')
  refused(await crear('OWNER', { p_tipo: 'otra', p_perro: d1, p_fecha: FAR[2] }), /tipo_invalido/, 'unknown type')
  assert.equal((await crear('OFFICE', { p_tipo: 'reserva', p_perro: d1, p_servicio: banoA, p_fecha: FAR[2] })).error, null, 'office staff')
  refused(await crear('OWNER', { p_tipo: 'reserva', p_perro: d1, p_servicio: banoA, p_fecha: FAR[2] }), /propuesta_duplicada/, 'same pending proposal')
})

test('PR-4: joining a fixed outing is a proposal; the business cannot add an owned dog directly', async () => {
  await clean()
  refused(await (await as('OWNER')).rpc('grupo_agregar_perro', { p_grupo: g2, p_perro: d2 }), /requiere_aprobacion/, 'direct join')
  const made = await crear('OWNER', { p_tipo: 'salida', p_perro: d2, p_grupo: g2, p_dias: [1, 2, 3, 4, 5, 6, 7] })
  assert.equal(made.error, null, made.error?.message)
  assert.equal(made.data.estado, 'pendiente')
  assert.equal((await admin().from('grupo_membresias').select('id').eq('perro_id', d2).eq('grupo_id', g2)).data.length, 0)
  const ok = await responder('CLIENT', made.data.id, true)
  assert.equal(ok.error, null, ok.error?.message)
  assert.equal((await admin().from('grupo_membresias').select('id').eq('perro_id', d2).eq('grupo_id', g2)).data.length, 1)
  assert.ok((await admin().from('prestaciones').select('id').eq('perro_id', d2).eq('grupo_id', g2)).data.length > 0, 'its walks are created')
})

test('PR-5: moving an owned dog to another outing for one day is a proposal; approved, the walk moves', async () => {
  await clean()
  refused(await (await as('OWNER')).rpc('mover_perro', { p_perro: d1, p_grupo: g2, p_modo: 'hoy', p_fecha: FAR[3] }), /requiere_aprobacion/, 'direct move')
  const made = await crear('OWNER', { p_tipo: 'mover', p_perro: d1, p_grupo: g2, p_modo: 'hoy', p_fecha: FAR[3] })
  assert.equal(made.error, null, made.error?.message)
  assert.equal((await responder('CLIENT', made.data.id, true)).error, null)
  assert.deepEqual((await walks(d1, FAR[3])).map((w) => w.grupo_id), [g2])
})

test('PR-6: a dog with no owner is applied at once (nobody to ask)', async () => {
  await clean()
  const made = await crear('OWNER', { p_tipo: 'salida', p_perro: d0, p_grupo: g2, p_dias: [1, 3, 5] })
  assert.equal(made.error, null, made.error?.message)
  assert.equal(made.data.estado, 'aplicada')
  assert.equal((await admin().from('grupo_membresias').select('id').eq('perro_id', d0).eq('grupo_id', g2)).data.length, 1)
  refused(await crear('OWNER', { p_tipo: 'reserva', p_perro: d0, p_servicio: banoA, p_fecha: FAR[4] }), /perro_sin_dueno/, 'a booking needs an owner')
})

test('PR-7: the business proposes another date for a booking; approved, it is rescheduled', async () => {
  await clean()
  const b = await (await as('CLIENT')).rpc('reservar', { p_perro: d1, p_servicio: banoA, p_grupo: null, p_fecha: FAR[2] })
  assert.equal(b.error, null, b.error?.message)
  const made = await crear('OWNER', { p_tipo: 'reprogramar', p_perro: d1, p_prestacion: b.data, p_fecha: FAR[4] })
  assert.equal(made.error, null, made.error?.message)
  assert.equal((await responder('CLIENT', made.data.id, true)).error, null)
  assert.deepEqual(await walks(d1, FAR[2]), [], 'the old date is cancelled')
  assert.equal((await walks(d1, FAR[4])).length, 1)
})

test('PR-8: a proposal whose date has passed cannot be approved and leaves the list', async () => {
  await clean()
  const made = await crear('OWNER', { p_tipo: 'reserva', p_perro: d1, p_servicio: banoA, p_fecha: FAR[0] })
  assert.equal(made.error, null, made.error?.message)
  assert.equal((await admin().from('propuestas').update({ fecha: day(-2) }).eq('id', made.data.id)).error, null)
  refused(await responder('CLIENT', made.data.id, true), /propuesta_vencida/)
  assert.equal((await (await as('CLIENT')).rpc('propuestas_mias')).data.filter((x) => x.id === made.data.id).length, 0)
})

test('PR-9: nobody writes walks directly through the API, the owner included', async () => {
  const owner = await as('OWNER')
  const res = await owner.from('prestaciones').insert({ negocio_id: A, perro_id: d2, servicio_id: banoA, tipo: 'bano', fecha: FAR[1] })
  assert.ok(res.error, 'the owner inserted a walk directly')
  const upd = await owner.from('prestaciones').update({ fecha: FAR[1] }).eq('negocio_id', A).select('id')
  assert.ok(upd.error || upd.data.length === 0, 'the owner moved walks directly')
})

test('PR-10: the business sees the proposals it sent', async () => {
  await clean()
  const made = await crear('OWNER', { p_tipo: 'reserva', p_perro: d1, p_servicio: banoA, p_fecha: FAR[0] })
  assert.equal(made.error, null, made.error?.message)
  const sent = await (await as('OFFICE')).rpc('propuestas_negocio')
  assert.equal(sent.error, null, sent.error?.message)
  assert.ok(sent.data.find((x) => x.id === made.data.id && x.estado === 'pendiente'))
  refused(await (await as('CLIENT')).rpc('propuestas_negocio'), /no_autorizado/)
})
