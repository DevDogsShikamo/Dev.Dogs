// Risk analytics, phase 1 (20261209130001_riesgo.sql): DevDogs alone reads it. No business, walker, client or API key
// can see a signal or an alert, or run the job; each signal carries its reason.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { admin, as, day, ids, seed, tempUser, writePrestaciones } from './_actors.mjs'
import { sql } from './_sql.mjs'

before(() => seed())
const made = { users: [], perros: [] }
after(async () => {
  const db = admin()
  await db.from('prestaciones').delete().in('perro_id', made.perros)
  await db.from('perro_duenos').delete().in('perro_id', made.perros)
  await db.from('perros').delete().in('id', made.perros)
  for (const id of made.users) await db.auth.admin.deleteUser(id)
})

test('RSK-1: no API role reads the risk tables or runs the job, not even the service key', async () => {
  for (const name of ['OWNER', 'WALKER_CO', 'CLIENT']) {
    const c = await as(name)
    for (const t of ['senales', 'alertas']) assert.ok((await c.schema('riesgo').from(t).select('*')).error, `${name} read riesgo.${t}`)
    assert.ok((await c.schema('riesgo').rpc('calcular')).error, `${name} ran the job`)
  }
  assert.ok((await admin().schema('riesgo').from('senales').select('*')).error, 'the service key read the signals')
  const [p] = sql(`select bool_or(has_schema_privilege(r, 'riesgo', 'usage')) esquema,
    bool_or(has_table_privilege(r, 'riesgo.senales', 'select') or has_table_privilege(r, 'riesgo.alertas', 'select') or has_table_privilege(r, 'riesgo.historial', 'select')) tablas,
    bool_or(has_function_privilege(r, 'riesgo.calcular()', 'execute')) job
    from unnest(array['anon', 'authenticated', 'service_role']) r`)
  assert.deepEqual([p.esquema, p.tablas, p.job], [false, false, false])
})

test('RSK-2: a client with unpaid services gets a payment signal with its reason; nothing is done to him', async () => {
  const c = await tempUser()
  made.users.push(c.id)
  const db = admin()
  const { A } = ids.negocios
  assert.equal((await db.from('profiles').insert({ id: c.id, negocio_id: A, rol: 'cliente', nombre: 'Cliente riesgo' })).error, null)
  const dog = (await db.from('perros').insert({ negocio_id: A, nombre: 'Perro riesgo' }).select('id').single()).data.id
  made.perros.push(dog)
  assert.equal((await db.from('perro_duenos').insert({ perro_id: dog, dueno_id: c.id, rol: 'principal', estado: 'activo' })).error, null)
  for (const d of [-40, -10]) {
    await writePrestaciones({ negocio_id: A, perro_id: dog, tipo: 'paseo', servicio_id: ids.servicios.paseoA, grupo_id: null, cuidador_id: ids.users.WALKER_CO,
      precio_aplicado: 20000, cobrable: true, cobrado: false, detalle: { hora: '07:00' }, fecha: day(d), estado: 'finalizado' })
  }
  sql('select riesgo.calcular()')
  const [s] = sql(`select nivel, puntaje, explicacion from riesgo.senales where tipo = 'pago' and sujeto = '${c.id}'`)
  assert.equal(s?.nivel, 'alto')
  assert.match(s.explicacion, /^2 de 2 servicios cobrables sin pagar \(40000 COP\); el más antiguo tiene 40 días\.$/)
  const [p] = sql(`select coalesce((select didit_estado from public.identidad_personas where user_id = '${c.id}'), '') d,
    exists (select 1 from public.cuentas_congeladas where user_id = '${c.id}') congelada`)
  assert.deepEqual([p.d, p.congelada], ['aprobado', false], 'the signal changed the account')
})

test('RSK-3: a password change followed by sensitive writes from a never-seen IP raises a takeover alert; the usual IP does not', () => {
  const [nuevo, usual] = [randomUUID(), randomUUID()]
  sql(`select public.auditoria_anotar('${usual}', 'INGRESO', 'auth.sessions', null, null, null, '203.0.113.20')`)
  sql(`do $$ begin
    perform public.auditoria_anotar('${usual}', 'UPDATE', 'auth.users', '${usual}', array['clave'], null, '203.0.113.20');
    perform public.auditoria_anotar('${usual}', 'UPDATE', 'cobros', 'x', array['cobrado'], null, '203.0.113.20');
    perform public.auditoria_anotar('${nuevo}', 'UPDATE', 'auth.users', '${nuevo}', array['clave'], null, '198.51.100.7');
    perform public.auditoria_anotar('${nuevo}', 'UPDATE', 'cobros', 'x', array['cobrado'], null, '203.0.113.99');
    perform public.auditoria_anotar('${nuevo}', 'DELETE', 'perro_duenos', 'y', null, null, '203.0.113.99');
  end $$`)
  sql('select riesgo.calcular()')
  const rows = sql(`select actor::text, explicacion, revisada_at from riesgo.alertas where tipo = 'toma_de_cuenta' and actor in ('${nuevo}', '${usual}')`)
  assert.deepEqual(rows.map((r) => r.actor), [nuevo])
  assert.match(rows[0].explicacion, /^Cambió clave y en las 24 horas siguientes hizo 2 cambios sensibles/)
  assert.equal(rows[0].revisada_at, null, 'waits for a person to review it')
  sql('select riesgo.calcular()')
  assert.equal(sql(`select count(*)::int n from riesgo.alertas where actor = '${nuevo}'`)[0].n, 1, 'the nightly rerun duplicated the alert')
})

test('RSK-4: each night is kept in the history, and a deleted person leaves no history behind', () => {
  const ido = randomUUID()
  sql(`insert into riesgo.historial (dia, tipo, negocio_id, sujeto, nivel, puntaje) values (current_date - 1, 'pago', '${ids.negocios.A}', '${ido}', 'alto', 90)`)
  sql('select riesgo.calcular()')
  const [h] = sql(`select (select count(*)::int from riesgo.senales) senales,
    (select count(*)::int from riesgo.senales s where not exists (select 1 from riesgo.historial h where h.dia = (now() at time zone 'America/Bogota')::date
      and h.tipo = s.tipo and h.negocio_id = s.negocio_id and h.sujeto = s.sujeto and h.puntaje = s.puntaje)) perdidas,
    (select count(*)::int from riesgo.historial where sujeto = '${ido}') borrado`)
  // Not a count of the day: other runs of the same day may have left signals that are gone.
  assert.ok(h.senales > 0)
  assert.equal(h.perdidas, 0, 'tonight was not kept whole')
  assert.equal(h.borrado, 0, 'the history of a deleted person stayed')
})
