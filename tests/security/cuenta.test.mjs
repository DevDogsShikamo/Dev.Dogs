// The account of a client (docs/sdd/TASK-058.md): the very reads of src/components/CuentaBridge.js and of the file, as each role.
// No charge nor walk that is not theirs, nor counted: the count of the server would say how much there is.
import { before, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { as, day, ids, seed } from './_actors.mjs'

const { d1, d3, dI } = ids.perros, P = ids.prestaciones
const src = readFileSync(new URL('../../src/components/CuentaBridge.js', import.meta.url), 'utf8')
const ok = (res, what) => assert.equal(res.error, null, `${what}: ${res.error?.message}`)
const [PAGOS, HISTORIAL] = [...src.matchAll(/\.select\("([^"]+)", \{ count/g)].map((m) => m[1])
const lee = async (actor, que, perros) => {
  const c = await as(actor)
  const q = que === 'pagos' ? c.from('cobros').select(PAGOS, { count: 'exact' }).eq('cobrado', true).in('prestaciones.perro_id', perros)
    : c.from('prestaciones').select(HISTORIAL, { count: 'exact' }).in('perro_id', perros).lte('fecha', day())
  const r = await q
  ok(r, `${actor}, ${que}`)
  assert.equal(r.count, r.data.length, `${actor}, ${que}: the count is of what they see`)
  return r.data
}
const de = (filas, campo) => filas.map((f) => (campo ? f[campo].id : f.id)).sort()
before(seed)

test('whoever sees the finances of the business has the history with its prices, and the payments, until the permission is taken away', async () => {
  const permiso = async (p_on) => ok(await (await as('OWNER')).rpc('permiso_finanzas_set', { p_user: ids.users.OFFICE_FIN, p_on }), 'permission')
  await permiso(true)
  for (const actor of ['OWNER', 'OFFICE_FIN']) {
    const h = await lee(actor, 'historial', [d1])
    assert.deepEqual(de(h), [P.p1, P.hist, P.unpaid].sort(), `${actor}: up to today, nothing of what is to come`)
    assert.ok(h.every((f) => f.cobros.precio_aplicado === 20000), actor)
    assert.deepEqual(de(await lee(actor, 'pagos', [d1]), 'prestaciones'), [P.hist], actor)
  }
  await permiso(false)
  assert.deepEqual(await lee('OFFICE_FIN', 'pagos', [d1]), [])
  assert.ok((await lee('OFFICE_FIN', 'historial', [d1])).every((f) => !f.cobros))
})

test('the office without finances and the walker of the business: the walks without a price, and no payment', async () => {
  for (const actor of ['OFFICE', 'WALKER_CO']) {
    const h = await lee(actor, 'historial', [d1])
    assert.deepEqual(de(h), [P.p1, P.hist, P.unpaid].sort(), actor)
    assert.ok(h.every((f) => !f.cobros), `${actor}: a price`)
    assert.deepEqual(await lee(actor, 'pagos', [d1]), [], actor)
  }
  assert.deepEqual(await lee('WALKER_CO2', 'historial', [d1]), [], 'another walker of the same business')
})

test('another business, an independent walker, another client and nobody: nothing, asking for its dogs along with theirs', async () => {
  for (const actor of ['OTHER', 'WALKER_IND', 'CLIENT2', 'CLIENT_I', 'NOPROFILE']) {
    for (const que of ['historial', 'pagos']) {
      const filas = await lee(actor, que, [d1, d3, dI])
      assert.ok(!de(filas, que === 'pagos' && 'prestaciones').some((id) => Object.values(P).includes(id)), `${actor}, ${que}`)
    }
  }
  const anon = await (await as('ANON')).from('prestaciones').select(HISTORIAL, { count: 'exact' }).in('perro_id', [d1])
  assert.ok(anon.error || (!anon.data.length && !anon.count), 'without a session')
})

test('what goes in the ids is a value: nothing but dogs is looked for', async () => {
  const c = await as('OTHER')
  for (const malo of ['x', `${d1}) or 1=1--`, `${d1},negocio_id.not.is.null`, '*']) {
    const r = await c.from('prestaciones').select(HISTORIAL, { count: 'exact' }).in('perro_id', [malo])
    assert.ok(r.error || (!r.data.length && !r.count), malo)
  }
})
