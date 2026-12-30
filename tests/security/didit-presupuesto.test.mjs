// RDP: the monthly Didit budget (20261216100001). The cap and the spend estimate are for didit-sesion (service
// role) only; a session that would pass the cap is refused; the deletion selfie leaves its express biometric
// authorization in registro_legal. Staging keeps tope_usd null (sandbox key, and the suite opens fake sessions).
import { after, test } from 'node:test'
import assert from 'node:assert/strict'
import { createClient } from '@supabase/supabase-js'
import { admin, as, ids, seed, selfie, tempUser } from './_actors.mjs'
import { loadConfig } from './_env.mjs'
import { sql } from './_sql.mjs'

const cfg = loadConfig()
const anon = createClient(cfg.url, cfg.publishableKey, { auth: { persistSession: false }, realtime: { transport: class {} } })
const [{ tope }] = sql('select tope_usd::text tope from public.didit_presupuesto')
const users = []
after(async () => {
  sql(`update public.didit_presupuesto set tope_usd = ${tope === null ? 'null' : tope} where id`)
  for (const u of users) await u.drop()
})

test('RDP-1: no API caller reads the budget or asks the cap, the service key included only through didit-sesion', async () => {
  await seed()
  const client = await as('CLIENT')
  for (const [who, c] of [['anon', anon], ['CLIENT', client]]) {
    assert.ok((await c.rpc('didit_cupo', { p_facial: false })).error, `${who} asked the cap`)
    assert.ok((await c.rpc('didit_gasto_mes')).error, `${who} read the spend`)
    for (const fn of ['didit_turno_tomar', 'didit_turno_soltar']) assert.ok((await c.rpc(fn, { p_user: ids.users.CLIENT })).error, `${who} called ${fn}`)
    const n = await c.from('didit_turnos').select('*')
    assert.ok(n.error || n.data.length === 0, `${who} read the turns`)
    const t = await c.from('didit_presupuesto').select('*')
    assert.ok(t.error || t.data.length === 0, `${who} read the budget table`)
  }
  assert.equal((await admin().rpc('didit_cupo', { p_facial: false })).error, null, 'didit-sesion cannot ask the cap')
})

test('RDP-2: a selfie adds the face price to the month and records its authorization; past the cap no session fits', async () => {
  const u = await tempUser()
  users.push(u)
  const antes = Number(sql('select public.didit_gasto_mes() g')[0].g)
  selfie(u.id)
  const despues = Number(sql('select public.didit_gasto_mes() g')[0].g)
  assert.equal(Math.round((despues - antes) * 1000), 330, 'the selfie is not counted at the face price')
  const log = sql(`select version from public.registro_legal where user_id = '${u.id}' and documento = 'autorizacion_biometrica_supresion'`)
  assert.deepEqual(log.map((r) => r.version), ['2026-12-10-borrador'], 'the express authorization of the selfie was not recorded')
  // 0.20 left: a document check (0.15) fits, a face check (0.33) does not; no cap lets both through.
  sql(`update public.didit_presupuesto set tope_usd = ${(despues + 0.2).toFixed(2)} where id`)
  const cupo = (f) => sql(`select public.didit_cupo(${f}) c`)[0].c
  assert.deepEqual([cupo(false), cupo(true)], [true, false])
  sql(`update public.didit_presupuesto set tope_usd = ${(despues - 0.01).toFixed(2)} where id`)
  assert.deepEqual([cupo(false), cupo(true)], [false, false])
  sql('update public.didit_presupuesto set tope_usd = null where id')
  assert.deepEqual([cupo(false), cupo(true)], [true, true])
})

// TASK-057 A1, in the database.
const tomar = async (id) => { const r = await admin().rpc('didit_turno_tomar', { p_user: id }); assert.equal(r.error, null, r.error?.message); return r.data }
const soltar = (id) => admin().rpc('didit_turno_soltar', { p_user: id })

test('A1: of 20 requests at once one gets the turn; it comes back when given back, or alone after 5 minutes', async () => {
  const u = await tempUser()
  users.push(u)
  const res = await Promise.all(Array.from({ length: 20 }, () => tomar(u.id)))
  assert.deepEqual([res.filter((r) => r === null).length, res.filter((r) => r === 'en_curso').length], [1, 19])
  await soltar(u.id)
  assert.equal(await tomar(u.id), null, 'given back')
  assert.equal(await tomar(u.id), 'en_curso')
  sql(`update public.didit_turnos set tomado_at = now() - interval '6 minutes' where user_id = '${u.id}'`)
  assert.equal(await tomar(u.id), null, 'a turn nobody gave back')
  await soltar(u.id)
})

test('A1: the turn of somebody else counts in the budget at the price of the face', async () => {
  const [a, b] = [await tempUser(), await tempUser()]
  users.push(a, b)
  const cupo = () => sql('select public.didit_cupo(false) c')[0].c
  const gasto = Number(sql('select public.didit_gasto_mes() g')[0].g)
  sql(`update public.didit_presupuesto set tope_usd = ${(gasto + 0.2).toFixed(2)} where id`)
  assert.equal(await tomar(a.id), null)
  assert.equal(cupo(), true, 'its own turn is not counted twice')
  assert.equal(await tomar(b.id), null)
  assert.equal(cupo(), false, 'two at once would pass the cap together')
  await soltar(a.id); await soltar(b.id)
  assert.equal(cupo(), true)
  sql('update public.didit_presupuesto set tope_usd = null where id')
})

test('A1b: 6 sessions in 30 days per person, selfies included', async () => {
  const u = await tempUser()
  users.push(u)
  for (let i = 0; i < 5; i++) selfie(u.id)
  assert.equal(await tomar(u.id), null, 'five')
  await soltar(u.id)
  selfie(u.id)
  assert.equal(await tomar(u.id), 'limite_mes', 'six')
  sql(`update public.reverificaciones set creada_at = now() - interval '31 days' where user_id = '${u.id}'`)
  assert.equal(await tomar(u.id), null, 'the ones of last month')
  await soltar(u.id)
})
