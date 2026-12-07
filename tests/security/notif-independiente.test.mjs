// Notifications for the independent walker (TASK-030 D4: everything a company has except employees): his business
// receives them (notificacion_crear no longer filters tipo 'empresa') and he reads and marks them like a company
// owner. His clients and an employee walker of a company still get 42501.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { admin, as, ids, seed } from './_actors.mjs'

before(() => seed())
const { I } = ids.negocios
const REF = '0d0d0d0d-0000-4000-8000-00000000a1a1'
const clean = () => admin().from('notificaciones').delete().eq('ref_id', REF)
after(clean)

test('NI-1: a notification of an independent business is stored and its owner reads, counts and marks it', async () => {
  await clean()
  const made = await admin().rpc('notificacion_crear', { p_neg: I, p_tipo: 'reserva', p_ref: REF, p_resumen: 'QA independiente', p_para: 'office' })
  assert.equal(made.error, null, made.error?.message)
  const ind = await as('WALKER_IND')
  const mine = await ind.rpc('notificaciones_mias', {})
  assert.equal(mine.error, null, mine.error?.message)
  const n = mine.data.find((x) => x.ref_id === REF)
  assert.ok(n, 'the independent walker sees his notification')
  assert.equal(n.leida, false)
  const count = await ind.rpc('notificaciones_sin_leer')
  assert.equal(count.error, null, count.error?.message)
  assert.ok(count.data >= 1)
  assert.equal((await ind.rpc('notificacion_leer', { p_id: n.id })).error, null)
  assert.equal((await ind.rpc('notificaciones_leer_todas')).error, null)
  assert.equal((await ind.rpc('notificaciones_mias', {})).data.find((x) => x.ref_id === REF).leida, true)
})

test('NI-2: his client and a company walker cannot read notifications', async () => {
  for (const name of ['CLIENT_I', 'WALKER_CO']) {
    const res = await (await as(name)).rpc('notificaciones_mias', {})
    assert.match(res.error?.message ?? 'no error', /no_autorizado/, name)
  }
})
