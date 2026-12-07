// Business closures (TASK-030 phase A): only the owner sets the days the business does not work. Inside a closure
// no walk is booked, rescheduled or materialised, and the editable walks already there are cancelled (history kept).
// The independent walker's days off are his business's closures.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { admin, as, day, ids, seed, writePrestaciones } from './_actors.mjs'

before(() => seed())
const { A, B, I } = ids.negocios
const reset = () => admin().from('negocios').update({ cierres: [] }).in('id', [A, B, I])
after(reset)

const add = (who, desde, hasta, nota = 'QA cierre') => who.rpc('negocio_cierre_agregar', { p_desde: desde, p_hasta: hasta, p_nota: nota })
const cierres = async (neg) => (await admin().from('negocios').select('cierres').eq('id', neg).single()).data.cierres
const book = (fecha) => ({ p_perro: ids.perros.d1, p_servicio: ids.servicios.banoA, p_grupo: null, p_fecha: fecha })

test('CI-1: only the owner sets closures; office, walker and client are refused', async () => {
  await reset()
  for (const name of ['OFFICE', 'WALKER_CO', 'CLIENT']) {
    const res = await add(await as(name), day(30), day(31))
    assert.match(res.error?.message ?? 'no error', /no_autorizado/, name)
  }
  assert.deepEqual(await cierres(A), [])
  const ok = await add(await as('OWNER'), day(30), day(31))
  assert.equal(ok.error, null, ok.error?.message)
  assert.deepEqual((await cierres(A)).map((c) => [c.desde, c.hasta, c.nota]), [[day(30), day(31), 'QA cierre']])
})

test('CI-2: a closure validates its range', async () => {
  await reset()
  const owner = await as('OWNER')
  for (const [d, h] of [[day(5), day(4)], [day(-1), day(2)], [day(1), day(400)]]) {
    assert.match((await add(owner, d, h)).error?.message ?? 'no error', /rango_invalido/, `${d}..${h}`)
  }
  assert.match((await add(owner, day(1), day(2), 'x'.repeat(121))).error?.message ?? 'no error', /nota_larga/)
})

test('CI-3: a closure cancels the editable walks in its range and blocks booking there until it is removed', async () => {
  await reset()
  const owner = await as('OWNER')
  const client = await as('CLIENT')
  const res = await writePrestaciones([40, 42].map((n) => ({
    negocio_id: A, perro_id: ids.perros.d2, tipo: 'paseo', servicio_id: ids.servicios.paseoA, cuidador_id: ids.users.WALKER_CO,
    precio_aplicado: 20000, cobrable: true, cobrado: false, detalle: { hora: '08:00' }, fecha: day(n), estado: 'programado',
  })))
  assert.equal(res.error ?? null, null, res.error?.message)
  const [inside, outside] = res.data.map((r) => r.id)
  const created = []
  try {
    const ok = await add(owner, day(40), day(41))
    assert.equal(ok.error, null, ok.error?.message)
    assert.equal(ok.data, 1, 'walks cancelled')
    const rows = (await admin().from('prestaciones').select('id,estado,detalle').in('id', [inside, outside])).data
    const by = Object.fromEntries(rows.map((r) => [r.id, r]))
    assert.equal(by[inside].estado, 'cancelado')
    assert.equal(by[inside].detalle.cancelado_por, 'cierre')
    assert.equal(by[outside].estado, 'programado')

    assert.match((await client.rpc('reservar', book(day(41)))).error?.message ?? 'no error', /negocio_cerrado/)
    const fine = await client.rpc('reservar', book(day(42)))
    assert.equal(fine.error, null, fine.error?.message)
    created.push(fine.data)

    const quit = await owner.rpc('negocio_cierre_quitar', { p_desde: day(40) })
    assert.equal(quit.error, null, quit.error?.message)
    assert.deepEqual(await cierres(A), [])
    assert.equal(quit.data, 1, 'walks given back')
    assert.equal((await admin().from('prestaciones').select('estado').eq('id', inside).single()).data.estado, 'programado', 'the walk the closure cancelled comes back')
    const again = await client.rpc('reservar', book(day(41)))
    assert.equal(again.error, null, again.error?.message)
    created.push(again.data)
  } finally {
    await admin().from('prestaciones').delete().in('id', [inside, outside, ...created])
  }
})

test('CI-4: rescheduling into a closed day is refused', async () => {
  await reset()
  const client = await as('CLIENT')
  const b = await client.rpc('reservar', book(day(43)))
  assert.equal(b.error, null, b.error?.message)
  try {
    assert.equal((await add(await as('OWNER'), day(44), day(44))).error, null)
    const r = await client.rpc('reserva_reprogramar', { p_prestacion: b.data, p_fecha: day(44) })
    assert.match(r.error?.message ?? 'no error', /negocio_cerrado/)
    assert.equal((await admin().from('prestaciones').select('estado').eq('id', b.data).single()).data.estado, 'programado', 'the original walk stays')
  } finally {
    await admin().from('prestaciones').delete().eq('perro_id', ids.perros.d1).in('fecha', [day(43), day(44)])
  }
})

test('CI-5: the outings skip a closed day when they create walks', async () => {
  await reset()
  const owner = await as('OWNER')
  const db = admin()
  const { data: dog } = await db.from('perros').insert({ negocio_id: A, nombre: 'QA cierre salida' }).select('id').single()
  try {
    assert.equal((await add(owner, day(3), day(4))).error, null)
    const r = await owner.rpc('grupo_agregar_perro', { p_grupo: ids.grupos.g1, p_perro: dog.id, p_dias: null })
    assert.equal(r.error, null, r.error?.message)
    const fechas = (await db.from('prestaciones').select('fecha').eq('perro_id', dog.id).eq('grupo_id', ids.grupos.g1)).data.map((x) => x.fecha)
    assert.ok(fechas.includes(day(5)), 'walks are created outside the closure')
    assert.ok(!fechas.includes(day(3)) && !fechas.includes(day(4)), 'no walk inside the closure')
  } finally {
    await db.from('prestaciones').delete().eq('perro_id', dog.id)
    await db.from('grupo_membresias').delete().eq('perro_id', dog.id)
    await db.from('perros').delete().eq('id', dog.id)
  }
})

test('CI-6: the independent walker sets his own days off as closures of his business', async () => {
  await reset()
  const ok = await add(await as('WALKER_IND'), day(20), day(22), 'Vacaciones')
  assert.equal(ok.error, null, ok.error?.message)
  assert.deepEqual((await cierres(I)).map((c) => c.desde), [day(20)])
  assert.deepEqual(await cierres(A), [], 'another business is untouched')
})

test('CI-7: overlapping closures are refused and removing an unknown one says so', async () => {
  await reset()
  const owner = await as('OWNER')
  assert.equal((await add(owner, day(50), day(52))).error, null)
  assert.match((await add(owner, day(52), day(53))).error?.message ?? 'no error', /cierre_solapado/)
  assert.match((await owner.rpc('negocio_cierre_quitar', { p_desde: day(51) })).error?.message ?? 'no error', /cierre_no_existe/)
})

test('CI-8: a finished monthly charge on a closed day is still stored (mensualidades_generar)', async () => {
  await reset()
  assert.equal((await add(await as('OWNER'), day(1), day(1))).error, null)
  const res = await writePrestaciones([{
    negocio_id: A, perro_id: ids.perros.d2, tipo: 'paseo', servicio_id: ids.servicios.paseoA, precio_aplicado: 100000,
    cobrable: true, cobrado: false, detalle: { mensualidad: day(1).slice(0, 7) }, fecha: day(1), estado: 'finalizado',
  }])
  try {
    assert.equal(res.error ?? null, null, res.error?.message)
  } finally {
    if (res.data) await admin().from('prestaciones').delete().in('id', res.data.map((r) => r.id))
  }
})
