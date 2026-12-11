// Account deletion (TASK-030 phase D, D5): a client or an employee walker deletes his own account only once it is
// clean: no debt, no walk in progress, no scheduled walk, fixed outing or plan of a dog only he owns, and (walker) no
// walk or outing assigned. A business owner goes through support. Accepted, the account waits 30 days (logging in again reactivates it); then the daily purge
// anonymises it and deletes the user, keeping charges, walks and reviews without personal data.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { randomInt } from 'node:crypto'
import { admin, as, day, ids, seed, selfie, tempUser, writePrestaciones } from './_actors.mjs'
import { sql } from './_sql.mjs'
import { AUTORIZACION_DOC_VERSION, POLITICA_VERSION, AVISO_ROL_VERSION } from '../../src/lib/politica.js'

before(() => seed())
const { A } = ids.negocios
const { g1, g2 } = ids.grupos
const { paseoA } = ids.servicios
const made = { users: [], perros: [], kept: [] }
const RESENA = `Muy bien atendido ${Date.now()}`
after(async () => {
  const db = admin()
  await db.from('prestaciones').delete().in('perro_id', made.perros)
  await db.from('grupo_membresias').delete().in('perro_id', made.perros)
  await db.from('suscripciones').delete().in('perro_id', made.perros)
  await db.from('resenas').delete().in('autor_id', made.users)
  await db.from('resenas').delete().eq('texto', RESENA)
  await db.from('notificaciones').delete().like('resumen', '%Perro de quien se va%')
  await db.from('perro_duenos').delete().in('perro_id', made.perros)
  await db.from('perros').delete().in('id', made.perros)
  await db.from('cuentas_congeladas').delete().in('user_id', made.users)
  await db.from('consentimientos').delete().in('user_id', made.kept)
  await db.from('aceptaciones').delete().in('user_id', made.kept)
  for (const id of made.users) await db.auth.admin.deleteUser(id)
})

const refused = (res, re, label) => assert.match(res.error?.message ?? 'no error', re, label)
const ok = (res, label) => assert.equal(res.error ?? null, null, `${label}: ${res.error?.message}`)

// A client of tenant A with one dog of his own (principal) and, optionally, a co-owner.
async function cliente({ coOwner = false, verificado = true } = {}) {
  const u = await tempUser({ verificado })
  if (verificado) selfie(u.id)
  made.users.push(u.id)
  const db = admin()
  ok(await db.from('profiles').insert({ id: u.id, negocio_id: A, rol: 'cliente', nombre: 'Cliente que se va' }), 'profile')
  const { data: dog } = await db.from('perros').insert({ negocio_id: A, nombre: 'Perro de quien se va' }).select('id').single()
  made.perros.push(dog.id)
  ok(await db.from('perro_duenos').insert({ perro_id: dog.id, dueno_id: u.id, rol: 'principal', estado: 'activo' }), 'link')
  if (coOwner) ok(await db.from('perro_duenos').insert({ perro_id: dog.id, dueno_id: ids.users.COOWNER, rol: 'co', estado: 'activo' }), 'co')
  return { ...u, dog: dog.id }
}
const walk = (dog, spec) => writePrestaciones({
  negocio_id: A, perro_id: dog, tipo: 'paseo', servicio_id: paseoA, grupo_id: null, cuidador_id: ids.users.WALKER_CO,
  precio_aplicado: 20000, cobrable: true, cobrado: false, detalle: { hora: '07:00' }, fecha: day(3), estado: 'programado', ...spec,
}).then((r) => r.data[0].id)
const estado = async (id) => (await admin().from('prestaciones').select('estado,cuidador_id').eq('id', id).single()).data
const pendiente = async (uid) => (await admin().from('cuenta_eliminaciones').select('*').eq('user_id', uid).maybeSingle()).data

test('CE-1: a client must leave everything clean first: he cancels his booking, outing and plan himself, then the account waits 30 days', async () => {
  const c = await cliente()
  const future = await walk(c.dog, { fecha: day(4) })
  ok(await admin().from('grupo_membresias').insert({ grupo_id: g2, perro_id: c.dog, recurrencia: { tipo: 'diario' } }), 'membership')
  const { data: plan } = await admin().from('suscripciones').insert({ negocio_id: A, servicio_id: paseoA, perro_id: c.dog, dueno_id: c.id, estado: 'activa', precio_mensual: 1 }).select('id').single()
  const refusedNow = await c.client.rpc('cuenta_eliminar')
  for (const r of [/paseos_programados/, /salida_fija/, /plan_activo/]) refused(refusedNow, r)
  assert.equal(await pendiente(c.id), null, 'nothing pending while it is not clean')
  assert.equal((await estado(future)).estado, 'programado', 'the refusal changes nothing')

  const p = await c.client.rpc('cuenta_pendientes')
  ok(p, 'cuenta_pendientes')
  assert.deepEqual(p.data.paseos.map((x) => [x.id, x.cancelable]), [[future, true]])
  assert.deepEqual(p.data.salidas.map((x) => [x.grupo, x.perro_id]), [[g2, c.dog]])
  assert.deepEqual(p.data.planes.map((x) => x.id), [plan.id])

  ok(await c.client.rpc('reserva_cancelar', { p_id: future }), 'cancel booking')
  ok(await c.client.rpc('cliente_salida_retirar', { p_grupo: g2, p_perro: c.dog }), 'leave outing')
  ok(await c.client.rpc('cliente_plan_cancelar', { p_plan: plan.id }), 'cancel plan')
  const pl = (await admin().from('suscripciones').select('estado,fin').eq('id', plan.id).single()).data
  assert.equal(pl.estado, 'cancelada')
  assert.ok(pl.fin >= day(0), 'the paid month runs to its end: nothing is refunded')
  assert.equal((await admin().from('grupo_membresias').select('activo').eq('perro_id', c.dog).single()).data.activo, false)

  const res = await c.client.rpc('cuenta_eliminar')
  ok(res, 'cuenta_eliminar')
  const days = (Date.parse(res.data) - Date.now()) / 864e5
  assert.ok(days > 29 && days < 31, `deleted in ~30 days (${days})`)
  assert.ok(await pendiente(c.id), 'pending deletion')
  const sol = (await admin().from('solicitudes_datos').select('tipo,estado').eq('user_id', c.id)).data
  assert.deepEqual(sol, [{ tipo: 'supresion', estado: 'respondida' }], 'the legal request is on record, answered with the date')
})

test('CE-2: debt blocks the deletion and nothing changes', async () => {
  const c = await cliente()
  await walk(c.dog, { fecha: day(-3), estado: 'finalizado' })
  const future = await walk(c.dog, { fecha: day(5) })
  refused(await c.client.rpc('cuenta_eliminar'), /deuda_pendiente/)
  assert.equal((await estado(future)).estado, 'programado')
  assert.equal(await pendiente(c.id), null)
})

test('CE-3: a walk in progress blocks the deletion', async () => {
  const c = await cliente()
  await walk(c.dog, { fecha: day(0), estado: 'en_curso', cobrable: false })
  refused(await c.client.rpc('cuenta_eliminar'), /paseo_en_curso/)
})

test('CE-4: a business owner deletes through support', async () => {
  refused(await (await as('OWNER')).rpc('cuenta_eliminar'), /dueno_soporte/)
  refused(await (await as('WALKER_IND')).rpc('cuenta_eliminar'), /dueno_soporte/)
})

test('CE-5: logging in again reactivates the account and closes the request', async () => {
  const c = await cliente()
  ok(await c.client.rpc('cuenta_eliminar'), 'cuenta_eliminar')
  const back = await c.client.rpc('cuenta_reactivar')
  ok(back, 'cuenta_reactivar')
  assert.equal(back.data, true)
  assert.equal(await pendiente(c.id), null)
  const [sol] = (await admin().from('solicitudes_datos').select('estado,respuesta').eq('user_id', c.id)).data
  assert.equal(sol.estado, 'respondida')
  assert.match(sol.respuesta, /reactiv/i)
  assert.equal((await c.client.rpc('cuenta_reactivar')).data, false, 'nothing pending any more')
})

test('CE-6: the purge anonymises and deletes the user; charges, walks and reviews stay; a co-owner keeps the dog', async () => {
  const c = await cliente({ coOwner: true })
  const paid = await walk(c.dog, { fecha: day(-5), estado: 'finalizado', cobrado: true })
  ok(await admin().from('resenas').insert({ negocio_id: A, autor_id: c.id, rating: 5, texto: RESENA, publicar_nombre: false }), 'review')
  ok(await c.client.rpc('cuenta_eliminar'), 'cuenta_eliminar')
  ok(await admin().from('cuenta_eliminaciones').update({ eliminar_at: new Date(Date.now() - 6e4).toISOString() }).eq('user_id', c.id), 'due')
  const purge = await admin().rpc('cuentas_purgar')
  ok(purge, 'cuentas_purgar')
  assert.ok(purge.data >= 1)
  assert.ok((await admin().auth.admin.getUserById(c.id)).error, 'the auth user is gone')
  assert.equal((await admin().from('profiles').select('id').eq('id', c.id).maybeSingle()).data, null)
  assert.ok((await admin().from('cobros').select('prestacion_id').eq('prestacion_id', paid).maybeSingle()).data, 'the charge stays')
  assert.ok((await admin().from('prestaciones').select('id').eq('id', paid).maybeSingle()).data, 'the walk stays')
  const rs = (await admin().from('resenas').select('autor_id,texto').eq('negocio_id', A).eq('texto', RESENA)).data
  assert.deepEqual(rs.map((r) => r.autor_id), [null], 'the review stays, without its author')
  const links = (await admin().from('perro_duenos').select('dueno_id,rol,estado').eq('perro_id', c.dog)).data
  assert.deepEqual(links, [{ dueno_id: ids.users.COOWNER, rol: 'principal', estado: 'activo' }], 'the co-owner becomes the principal')
  made.users.splice(made.users.indexOf(c.id), 1)
})

test('CE-7: the purge re-checks: debt that appeared meanwhile keeps the account', async () => {
  const c = await cliente()
  ok(await c.client.rpc('cuenta_eliminar'), 'cuenta_eliminar')
  await walk(c.dog, { fecha: day(-1), estado: 'finalizado' })
  ok(await admin().from('cuenta_eliminaciones').update({ eliminar_at: new Date(Date.now() - 6e4).toISOString() }).eq('user_id', c.id), 'due')
  ok(await admin().rpc('cuentas_purgar'), 'cuentas_purgar')
  assert.equal((await admin().auth.admin.getUserById(c.id)).error, null, 'the user with debt was deleted')
})

test('CE-8: an employee walker with walks assigned cannot leave until the business reassigns them', async () => {
  const w = await tempUser()
  selfie(w.id)
  made.users.push(w.id)
  ok(await admin().from('profiles').insert({ id: w.id, negocio_id: A, rol: 'paseador', nombre: 'Paseador que se va' }), 'profile')
  const { data: dog } = await admin().from('perros').insert({ negocio_id: A, nombre: 'Perro del paseo' }).select('id').single()
  made.perros.push(dog.id)
  const future = await walk(dog.id, { fecha: day(6), cuidador_id: w.id })
  refused(await w.client.rpc('cuenta_eliminar'), /paseos_asignados/)
  assert.equal((await w.client.rpc('cuenta_pendientes')).data.asignados, 1)
  ok(await admin().from('prestaciones').update({ cuidador_id: ids.users.WALKER_CO }).eq('id', future), 'the boss reassigns')
  ok(await w.client.rpc('cuenta_eliminar'), 'cuenta_eliminar')
  assert.equal((await estado(future)).cuidador_id, ids.users.WALKER_CO)
})

test('CE-11: purging a walker keeps the photos of the walks he did, without his link', async () => {
  const w = await tempUser()
  selfie(w.id)
  made.users.push(w.id)
  const db = admin()
  ok(await db.from('profiles').insert({ id: w.id, negocio_id: A, rol: 'paseador', nombre: 'Paseador con fotos' }), 'profile')
  const { data: dog } = await db.from('perros').insert({ negocio_id: A, nombre: 'Perro con fotos' }).select('id').single()
  made.perros.push(dog.id)
  const done = await walk(dog.id, { fecha: day(-2), estado: 'finalizado', cobrado: true, cuidador_id: w.id })
  const { data: foto } = await db.from('paseo_fotos').insert({ negocio_id: A, subido_por: w.id, estado: 'lista', bytes: 100, expires_at: new Date(Date.now() + 864e5).toISOString() }).select('id').single()
  try {
    ok(await db.from('paseo_foto_perros').insert({ foto_id: foto.id, prestacion_id: done, perro_id: dog.id, subido_por: w.id }), 'photo of the walk')
    ok(await w.client.rpc('cuenta_eliminar'), 'cuenta_eliminar')
    ok(await db.from('cuenta_eliminaciones').update({ eliminar_at: new Date(Date.now() - 6e4).toISOString() }).eq('user_id', w.id), 'due')
    ok(await db.rpc('cuentas_purgar'), 'cuentas_purgar')
    assert.ok((await db.auth.admin.getUserById(w.id)).error, 'the walker is gone')
    made.users.splice(made.users.indexOf(w.id), 1)
    assert.deepEqual((await db.from('paseo_fotos').select('subido_por').eq('id', foto.id)).data, [{ subido_por: null }], 'the photo stays')
    assert.deepEqual((await db.from('paseo_foto_perros').select('subido_por').eq('foto_id', foto.id)).data, [{ subido_por: null }], 'still tied to the walk')
    assert.equal((await estado(done)).cuidador_id, null, 'the walk stays without its walker')
  } finally {
    await db.from('paseo_fotos').delete().eq('id', foto.id)
  }
})

test('CE-12: an account frozen for fraud cannot be deleted or purged, and its document cannot open another account', async () => {
  const db = admin()
  const c = await cliente({ verificado: false }) // declares its own document below
  const doc = String(randomInt(1e9, 1e10))
  ok(await c.client.rpc('identidad_registrar', { p_tipo: 'CC', p_numero: doc, p_autorizacion: AUTORIZACION_DOC_VERSION }), 'document')
  ok(await c.client.rpc('cuenta_eliminar'), 'asked before the report')
  refused(await c.client.rpc('cuenta_congelar', { p_user: c.id, p_motivo: 'yo mismo', p_por: 'yo' }), /permission denied|not find/, 'only support freezes')
  assert.deepEqual((await c.client.from('cuentas_congeladas').select('*')).data ?? [], [], 'nobody reads the frozen list through the API')
  ok(await db.rpc('cuenta_congelar', { p_user: c.id, p_motivo: 'Cobro con tarjeta robada', p_por: 'Soporte E2E' }), 'support freezes')
  assert.equal(await pendiente(c.id), null, 'the pending deletion is withdrawn')
  refused(await c.client.rpc('cuenta_eliminar'), /cuenta_congelada/)
  assert.equal((await c.client.rpc('cuenta_pendientes')).data.congelada, true)
  ok(await db.from('cuenta_eliminaciones').insert({ user_id: c.id, eliminar_at: new Date(Date.now() - 6e4).toISOString() }), 'forced due')
  ok(await db.rpc('cuentas_purgar'), 'cuentas_purgar')
  assert.equal((await db.auth.admin.getUserById(c.id)).error, null, 'the purge keeps a frozen account')
  await db.from('cuenta_eliminaciones').delete().eq('user_id', c.id)
  const other = await tempUser({ verificado: false })
  made.users.push(other.id)
  refused(await other.client.rpc('identidad_registrar', { p_tipo: 'CC', p_numero: doc, p_autorizacion: AUTORIZACION_DOC_VERSION }), /documento_bloqueado/)
  ok(await other.client.rpc('identidad_registrar', { p_tipo: 'CC', p_numero: String(randomInt(1e9, 1e10)), p_autorizacion: AUTORIZACION_DOC_VERSION }), 'another document is fine')
})

test('CE-13: the purge keeps the acceptances of the policy and the other documents', async () => {
  const db = admin()
  const c = await cliente()
  made.kept.push(c.id)
  ok(await db.from('consentimientos').insert({ user_id: c.id, policy_version: POLITICA_VERSION }), 'consent')
  ok(await db.from('aceptaciones').insert({ user_id: c.id, tipo: 'aviso_rol', negocio_id: A, version: AVISO_ROL_VERSION }), 'acceptance')
  ok(await c.client.rpc('cuenta_eliminar'), 'cuenta_eliminar')
  ok(await db.from('cuenta_eliminaciones').update({ eliminar_at: new Date(Date.now() - 6e4).toISOString() }).eq('user_id', c.id), 'due')
  ok(await db.rpc('cuentas_purgar'), 'cuentas_purgar')
  assert.ok((await db.auth.admin.getUserById(c.id)).error, 'the user is gone')
  made.users.splice(made.users.indexOf(c.id), 1)
  assert.equal((await db.from('consentimientos').select('policy_version').eq('user_id', c.id)).data.length, 1, 'the policy consent stays')
  assert.equal((await db.from('aceptaciones').select('tipo').eq('user_id', c.id)).data.length, 1, 'the role notice acceptance stays')
  assert.deepEqual(await sql(`select user_id from public.identidad_personas where user_id = '${c.id}'`), [], 'the identity record goes')
})

test('CE-10: a client cancels only his own plan and outing; the business is notified', async () => {
  const c = await cliente()
  const other = await cliente()
  ok(await admin().from('grupo_membresias').insert({ grupo_id: g1, perro_id: other.dog, recurrencia: { tipo: 'diario' } }), 'membership')
  const { data: plan } = await admin().from('suscripciones').insert({ negocio_id: A, servicio_id: paseoA, perro_id: other.dog, dueno_id: other.id, estado: 'activa', precio_mensual: 1 }).select('id').single()
  refused(await c.client.rpc('cliente_plan_cancelar', { p_plan: plan.id }), /no_autorizado/, 'plan of another client')
  refused(await c.client.rpc('cliente_salida_retirar', { p_grupo: g1, p_perro: other.dog }), /no_autorizado/, 'outing of another client')
  refused(await (await as('OWNER')).rpc('cliente_plan_cancelar', { p_plan: plan.id }), /no_autorizado/, 'the business uses its own function')
  ok(await other.client.rpc('cliente_plan_cancelar', { p_plan: plan.id }), 'own plan')
  ok(await other.client.rpc('cliente_salida_retirar', { p_grupo: g1, p_perro: other.dog }), 'own outing')
  refused(await other.client.rpc('cliente_plan_cancelar', { p_plan: plan.id }), /plan_invalido/, 'twice')
  const n = (await admin().from('notificaciones').select('tipo,ref_id').eq('negocio_id', A).in('ref_id', [plan.id, g1])).data
  assert.ok(n.some((x) => x.tipo === 'cancelacion' && x.ref_id === plan.id), 'plan notice')
  assert.ok(n.some((x) => x.tipo === 'cancelacion' && x.ref_id === g1), 'outing notice')
  await admin().from('notificaciones').delete().in('ref_id', [plan.id, g1])
})

test('CE-9: nobody reads or writes the pending deletions through the API', async () => {
  const c = await cliente()
  for (const db of [c.client, await as('OWNER')]) {
    const r = await db.from('cuenta_eliminaciones').select('*')
    assert.ok(r.error || r.data.length === 0)
    const w = await db.from('cuenta_eliminaciones').insert({ user_id: c.id, eliminar_at: new Date().toISOString() })
    assert.ok(w.error, 'direct insert')
  }
})
