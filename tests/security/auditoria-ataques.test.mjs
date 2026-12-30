// Security audit 2026-12-08: each finding replayed as a real attack against STAGING through the public API, the way
// an attacker would call it (his own JWT + the publishable key). Every test asserts the SAFE outcome: a failing test
// is a confirmed vulnerability, and the same test proves the fix later. Each test cleans up what it created, also
// when the attack works (a due deletion or a broken membership left behind would break staging's nightly jobs).
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { randomInt } from 'node:crypto'
import { admin, as, day, ids, seed, selfie, tempUser, writePrestaciones } from './_actors.mjs'
import { sql } from './_sql.mjs'
import { AUTORIZACION_DOC_VERSION, AVISO_ROL_VERSION, POLITICA_VERSION } from '../../src/lib/politica.js'

before(() => seed())
const { A, I } = ids.negocios
const { g2 } = ids.grupos
const { d0, d2 } = ids.perros
const { paseoA } = ids.servicios
const u = ids.users
const made = { users: [], perros: [], servicios: [] }

after(async () => {
  const db = admin()
  await db.from('perros').update({ foto_at: null }).in('id', made.perros)
  await db.from('prestaciones').delete().in('perro_id', made.perros)
  await db.from('grupo_membresias').delete().in('perro_id', made.perros)
  await db.from('suscripciones').delete().in('perro_id', made.perros)
  await db.from('notificaciones').delete().like('resumen', '%Perro ataque%')
  await db.from('perro_duenos').delete().in('perro_id', made.perros)
  await db.from('perros').delete().in('id', made.perros)
  await db.from('tarifas').delete().in('servicio_id', made.servicios)
  await db.from('servicios').delete().in('id', made.servicios)
  await db.from('cuenta_eliminaciones').delete().in('user_id', made.users)
  await db.from('cuentas_congeladas').delete().in('user_id', made.users)
  await db.from('consentimientos').delete().in('user_id', made.users)
  await db.from('aceptaciones').delete().in('user_id', made.users)
  for (const id of made.users) await db.auth.admin.deleteUser(id)
})

const ok = (res, label) => assert.equal(res.error ?? null, null, `${label}: ${res.error?.message}`)
const doc = () => String(randomInt(1e8, 1e9)) // 9 digits, never a leading zero

// A signed-up user of tenant A (client unless said otherwise) who accepted everything, with one dog of his own.
async function persona({ rol = 'cliente', perro = true, verificado = true } = {}) {
  const t = await tempUser({ verificado })
  made.users.push(t.id)
  const db = admin()
  ok(await db.from('profiles').insert({ id: t.id, negocio_id: A, rol, nombre: 'Persona ataque' }), 'profile')
  ok(await db.from('consentimientos').insert({ user_id: t.id, policy_version: POLITICA_VERSION }), 'consent')
  if (rol === 'cliente') ok(await db.from('aceptaciones').insert({ user_id: t.id, tipo: 'aviso_rol', negocio_id: A, version: AVISO_ROL_VERSION }), 'aviso')
  if (!perro) return t
  const { data } = await db.from('perros').insert({ negocio_id: A, nombre: 'Perro ataque' }).select('id').single()
  made.perros.push(data.id)
  ok(await db.from('perro_duenos').insert({ perro_id: data.id, dueno_id: t.id, rol: 'principal', estado: 'activo' }), 'link')
  return { ...t, dog: data.id }
}
const identidad = async (t, numero, tipo = 'CC') =>
  t.client.rpc('identidad_registrar', { p_tipo: tipo, p_numero: numero, p_autorizacion: AUTORIZACION_DOC_VERSION })
const congelar = (id) => admin().rpc('cuenta_congelar', { p_user: id, p_motivo: 'Auditoría: intento de fraude', p_por: 'Auditoría' })

test('ATK-1: an owner\'s malformed recurrence must not stop the nightly agenda job for every business', async () => {
  const owner = await as('OWNER')
  const ins = await owner.from('grupo_membresias').insert({ grupo_id: g2, perro_id: d0, recurrencia: { tipo: 'cada_n_dias', ancla: 'x' } })
  try {
    const job = await admin().rpc('agenda_extender')
    assert.equal(job.error?.message ?? null, null, `agenda_extender broke for everyone (insert ${ins.error ? 'refused' : 'accepted'})`)
  } finally {
    await admin().from('grupo_membresias').delete().eq('grupo_id', g2).eq('perro_id', d0)
  }
})

test('ATK-2: a client whose dog has a photo must not stop the nightly purge of every account', async () => {
  const db = admin()
  const c = await persona()
  ok(await db.from('perros').update({ foto_at: new Date().toISOString() }).eq('id', c.dog), 'photo (as the Worker sets it)')
  selfie(c.id)
  ok(await c.client.rpc('cuenta_eliminar'), 'cuenta_eliminar')
  ok(await db.from('cuenta_eliminaciones').update({ eliminar_at: new Date(Date.now() - 6e4).toISOString() }).eq('user_id', c.id), 'due')
  try {
    const purge = await db.rpc('cuentas_purgar')
    assert.equal(purge.error?.message ?? null, null, 'the purge aborted for every account')
    assert.ok((await db.auth.admin.getUserById(c.id)).error, 'the account was deleted')
    made.users.splice(made.users.indexOf(c.id), 1)
    const cola = (await db.from('r2_por_borrar').select('motivo').eq('clave', 'p/' + A + '/' + c.dog + '.jpg')).data
    assert.deepEqual(cola, [{ motivo: 'cuenta_purgada' }], 'the photo file is queued for deletion')
  } finally {
    await db.from('r2_por_borrar').delete().like('clave', '%' + c.dog + '%')
    await db.from('cuenta_eliminaciones').delete().eq('user_id', c.id)
  }
})

test('ATK-3a: a client whose identity was rejected cannot book through the API', async () => {
  const c = await persona({ verificado: false })
  ok(await identidad(c, doc()), 'document')
  sql(`update public.identidad_personas set didit_estado = 'rechazado' where user_id = '${c.id}'`)
  const res = await c.client.rpc('reservar', { p_perro: c.dog, p_servicio: paseoA, p_grupo: null, p_fecha: day(3) })
  assert.ok(res.error, 'a rejected identity booked a walk')
})

test('ATK-3b: an account frozen for fraud cannot book through the API', async () => {
  const c = await persona({ verificado: false })
  ok(await identidad(c, doc()), 'document')
  sql(`update public.identidad_personas set didit_estado = 'aprobado' where user_id = '${c.id}'`)
  ok(await congelar(c.id), 'freeze')
  const res = await c.client.rpc('reservar', { p_perro: c.dog, p_servicio: paseoA, p_grupo: null, p_fecha: day(3) })
  assert.ok(res.error, 'a frozen account booked a walk')
})

test('ATK-3c: a brand-new unverified signup cannot become an owner and write business tables', async () => {
  const t = await tempUser({ verificado: false })
  made.users.push(t.id)
  const prov = await t.client.rpc('provision_negocio', {
    p_rol: 'empresa', p_nombre: 'Atacante', p_politica: POLITICA_VERSION, p_doc_tipo: 'CC', p_doc_numero: doc(),
    p_doc_autorizacion: AUTORIZACION_DOC_VERSION, p_negocio: 'Negocio ataque',
  })
  if (prov.error) return // refused before verification: safe
  const g = await t.client.from('grupos').insert({ negocio_id: prov.data, nombre: 'G ataque', hora: '08:00' }).select('id')
  assert.ok(g.error || !g.data?.length, 'an unverified signup owns a business and writes its tables')
})

test('ATK-4: a client cannot book a monthly-plan service without an active plan (free walks)', async () => {
  const db = admin()
  const { data: s } = await db.from('servicios').insert({ negocio_id: A, tipo: 'paseo', nombre: 'Plan ataque', modelo_cobro: 'mensual', activo: true }).select('id').single()
  made.servicios.push(s.id)
  ok(await db.from('tarifas').insert({ servicio_id: s.id, negocio_id: A, precio: 0, precio_mensual: 90000 }), 'tarifa')
  const c = await persona()
  const res = await c.client.rpc('reservar', { p_perro: c.dog, p_servicio: s.id, p_grupo: null, p_fecha: day(4) })
  if (!res.error) {
    const cobro = (await db.from('cobros').select('precio_aplicado,cobrable').eq('prestacion_id', res.data).single()).data
    assert.fail(`booked without a plan: price ${cobro.precio_aplicado}, cobrable ${cobro.cobrable}`)
  }
})

test('ATK-5a: Didit cannot hand a new account the document of an account frozen for fraud', async () => {
  const frozen = await persona({ perro: false, verificado: false })
  const real = doc()
  ok(await identidad(frozen, real), 'fraudster document')
  ok(await congelar(frozen.id), 'freeze')
  const again = await persona({ perro: false, verificado: false })
  ok(await identidad(again, doc()), 'new account declares a made-up number')
  const sesion = `atk-${again.id}`
  sql(`update public.identidad_personas set didit_sesion = '${sesion}' where user_id = '${again.id}'`)
  const res = await admin().rpc('didit_resultado', { p_sesion: sesion, p_status: 'Approved', p_docs: [real], p_vendor: again.id, p_tipo: 'CC' })
  ok(res, 'didit_resultado')
  assert.notEqual(res.data, 'aprobado', 'the frozen document came back approved on a new account')
})

test('ATK-5b: a leading zero does not get the frozen document past the block', async () => {
  const frozen = await persona({ perro: false, verificado: false })
  const real = doc()
  ok(await identidad(frozen, real), 'fraudster document')
  ok(await congelar(frozen.id), 'freeze')
  const again = await persona({ perro: false, verificado: false })
  const res = await identidad(again, `0${real}`)
  assert.match(res.error?.message ?? 'accepted', /documento_bloqueado/, 'the same document with a leading zero opened a new account')
})

test('ATK-6a: an owner cannot put a client\'s dog in a recurring outing without the client\'s approval', async () => {
  const owner = await as('OWNER')
  const res = await owner.from('grupo_membresias').insert({ grupo_id: g2, perro_id: d2 })
  try {
    assert.ok(res.error, 'the owner enrolled a client\'s dog directly, skipping the proposal')
  } finally {
    await admin().from('grupo_membresias').delete().eq('grupo_id', g2).eq('perro_id', d2)
  }
})

test('ATK-6b: an owner cannot make a walker of another business the walker of his outing', async () => {
  const owner = await as('OWNER')
  await owner.from('grupos').update({ cuidador_id: u.WALKER_IND }).eq('id', g2)
  try {
    const { data } = await admin().from('grupos').select('cuidador_id').eq('id', g2).single()
    assert.notEqual(data.cuidador_id, u.WALKER_IND, `the walker of tenant I (${I}) is now assigned to tenant A's outing`)
  } finally {
    await admin().from('grupos').update({ cuidador_id: u.WALKER_CO2 }).eq('id', g2)
  }
})

test('ATK-7: the same booking cannot be made twice (double charge, a walker\'s slot filled by one client)', async () => {
  const c = await persona()
  const args = { p_perro: c.dog, p_servicio: paseoA, p_grupo: null, p_fecha: day(20) }
  ok(await c.client.rpc('reservar', args), 'first booking')
  const second = await c.client.rpc('reservar', args)
  assert.ok(second.error, 'the same dog was booked twice for the same service and day')
})

test('ATK-8: a client who owes money cannot leave the business (the debtor would vanish from its records)', async () => {
  const c = await persona()
  await writePrestaciones({ negocio_id: A, perro_id: c.dog, tipo: 'paseo', servicio_id: paseoA, grupo_id: null, cuidador_id: u.WALKER_CO,
    precio_aplicado: 20000, cobrable: true, cobrado: false, detalle: { hora: '07:00' }, fecha: day(-2), estado: 'finalizado' })
  const res = await c.client.rpc('miembro_salir')
  assert.ok(res.error, 'a client with an unpaid walk left the business')
})

test('ATK-9: a former co-owner is not blocked from deleting his account by a debt on the dog he no longer shares', async () => {
  const principal = await persona()
  const ex = await persona({ perro: false })
  ok(await admin().from('perro_duenos').insert({ perro_id: principal.dog, dueno_id: ex.id, rol: 'co', estado: 'inactivo' }), 'old link')
  await writePrestaciones({ negocio_id: A, perro_id: principal.dog, tipo: 'paseo', servicio_id: paseoA, grupo_id: null, cuidador_id: u.WALKER_CO,
    precio_aplicado: 20000, cobrable: true, cobrado: false, detalle: { hora: '07:00' }, fecha: day(-1), estado: 'finalizado' })
  selfie(ex.id)
  const res = await ex.client.rpc('cuenta_eliminar')
  assert.equal(res.error?.message ?? null, null, 'blocked by a debt he did not incur')
})

test('ATK-L3: a walker removed from the business no longer sees the walk photos he uploaded', async () => {
  const db = admin()
  const w = await persona({ rol: 'paseador', perro: false })
  const { data: foto } = await db.from('paseo_fotos').insert({ negocio_id: A, subido_por: w.id, estado: 'lista', bytes: 100,
    expires_at: new Date(Date.now() + 864e5).toISOString() }).select('id').single()
  try {
    assert.equal((await w.client.from('paseo_fotos').select('id').eq('id', foto.id)).data.length, 1, 'sees it while employed')
    ok(await (await as('OWNER')).rpc('miembro_dar_de_baja', { p_usuario: w.id }), 'the owner removes him')
    const after = await w.client.from('paseo_fotos').select('id').eq('id', foto.id)
    assert.deepEqual(after.data ?? [], [], 'the former walker still reads the photo')
  } finally {
    await db.from('paseo_fotos').delete().eq('id', foto.id)
  }
})

test('ATK-15: a table created by a future migration is not open to signed-in users by default', () => {
  let msg = ''
  try {
    sql(`do $$ begin create table public.atk_tabla_nueva (id int);
      raise exception 'ATK15 select=% insert=% delete=%', has_table_privilege('authenticated', 'public.atk_tabla_nueva', 'SELECT'),
        has_table_privilege('authenticated', 'public.atk_tabla_nueva', 'INSERT'), has_table_privilege('authenticated', 'public.atk_tabla_nueva', 'DELETE'); end $$`)
  } catch (e) { msg = String(e.message) } // the raise rolls the table back
  assert.match(msg, /ATK15 select=f insert=f delete=f/, msg.slice(0, 200))
})

test('ATK-16: every sensitive write is logged with who, what and from where, and nobody can read or rewrite the log through the API', async () => {
  const c = await persona()
  const res = await (await as('OWNER')).from('perros').update({ nombre: 'Perro auditado' }).eq('id', c.dog).select('id')
  assert.equal(res.data?.length, 1, `the business renames the dog: ${res.error?.message}`)
  const [row] = sql(`select actor, rol, operacion, columnas, valores, ip, agente from public.auditoria
    where tabla = 'perros' and fila = '${c.dog}' and operacion = 'UPDATE' order by id desc limit 1`)
  assert.ok(row, 'the rename left no audit row')
  assert.equal(row.actor, ids.users.OWNER)
  assert.equal(row.rol, 'authenticated')
  assert.deepEqual(String(row.columnas).replace(/[{}]/g, '').split(','), ['nombre'])
  assert.ok(!JSON.stringify(row.valores ?? {}).includes('Perro auditado'), 'a personal value was copied into the log')
  assert.ok(row.ip, 'no IP recorded')
  assert.ok(row.agente, 'no user agent recorded')
  const read = await c.client.from('auditoria').select('id').limit(1)
  assert.ok(read.error || read.data.length === 0, 'a signed-in user read the audit log')
  assert.ok((await admin().from('auditoria').delete().eq('fila', c.dog)).error, 'support deleted audit rows')
  assert.throws(() => sql(`delete from public.auditoria where fila = '${c.dog}'`), /auditoria_inmutable/)
})

// ---- evidence (20261208170001): the person behind an action can be named, even after the account is gone ----
const sesionDe = async (client) => {
  const { data } = await client.auth.getSession()
  return JSON.parse(Buffer.from(data.session.access_token.split('.')[1], 'base64url').toString()).session_id
}

test('ATK-17: a sign-in is logged with its session, and an action through the API names that same session', async () => {
  const c = await persona()
  const sesion = await sesionDe(c.client)
  const [ingreso] = sql(`select actor, ip, agente from public.auditoria where operacion = 'INGRESO' and sesion = '${sesion}'`)
  assert.ok(ingreso, 'the sign-in left no audit row')
  assert.equal(ingreso.actor, c.id)
  assert.ok(ingreso.ip && ingreso.agente, 'the sign-in has no IP or device')
  ok(await c.client.rpc('miembro_salir'), 'the client leaves the business')
  const [accion] = sql(`select actor, sesion, metodo, aal from public.auditoria
    where tabla = 'perro_duenos' and operacion = 'UPDATE' and actor = '${c.id}' order by id desc limit 1`)
  assert.ok(accion, 'leaving left no audit row')
  assert.deepEqual([accion.sesion, accion.metodo, accion.aal], [sesion, 'otp', 'aal1']) // the test session confirmed an emailed code
})

test('ATK-18: a password or email change is logged, so a takeover shows before the actions that follow it', async () => {
  const c = await persona({ perro: false })
  ok(await c.client.auth.updateUser({ password: `${c.password}-nueva` }), 'password change')
  const [row] = sql(`select actor, columnas from public.auditoria where tabla = 'auth.users' and fila = '${c.id}' and operacion = 'UPDATE' order by id desc limit 1`)
  assert.ok(row, 'the password change left no audit row')
  assert.equal(row.actor, c.id)
  assert.match(String(row.columnas), /clave/)
})

test('ATK-19: deleting an account leaves a sealed file that names the person, opened only by support with a reason', async () => {
  const c = await persona({ perro: false })
  const [{ numero }] = sql(`select public.identidad_descifrar(doc_cifrado) numero from public.identidad_personas where user_id = '${c.id}'`)
  const { error } = await admin().auth.admin.deleteUser(c.id)
  assert.equal(error, null)
  made.users.splice(made.users.indexOf(c.id), 1)
  try {
    const sinMotivo = await admin().rpc('expediente_abrir', { p_user: c.id, p_motivo: '', p_por: 'Auditoría' })
    assert.match(sinMotivo.error?.message ?? '', /motivo_requerido/)
    const abierto = await admin().rpc('expediente_abrir', { p_user: c.id, p_motivo: 'Prueba de auditoría: requerimiento simulado', p_por: 'Auditoría' })
    assert.equal(abierto.error, null, abierto.error?.message)
    assert.equal(abierto.data.length, 1, 'no sealed file for the deleted account')
    assert.ok(abierto.data[0].doc_numero === numero, 'the sealed file does not hold the person\'s document') // never print the number
    assert.deepEqual([abierto.data[0].nombre, abierto.data[0].correo], ['Persona ataque', c.email])
    const [lectura] = sql(`select valores from public.auditoria where operacion = 'LECTURA' and fila = '${c.id}' order by id desc limit 1`)
    assert.match(JSON.stringify(lectura?.valores ?? ''), /requerimiento simulado/)
    const otro = await (await as('OWNER'))
    assert.ok((await otro.rpc('expediente_abrir', { p_user: c.id, p_motivo: 'Curiosidad del dueño del negocio', p_por: 'Dueño' })).error, 'a signed-in user opened a sealed file')
    const tabla = await otro.from('expedientes').select('user_id').eq('user_id', c.id)
    assert.ok(tabla.error || tabla.data.length === 0, 'a signed-in user read the sealed files')
  } finally {
    sql(`delete from public.expedientes where user_id = '${c.id}'`)
  }
})

test('ATK-20: changing or removing an audit row breaks the chain, and the check names the row', () => {
  assert.equal(sql('select public.auditoria_verificar() roto')[0].roto, null, 'the chain is already broken')
  for (const [nombre, cambio] of [['altered', `update public.auditoria set rol = rol || '-x' where id = v_id`], ['removed', `delete from public.auditoria where id = v_id`]]) {
    let msg = ''
    try {
      sql(`do $$ declare v_id bigint; v_mas bigint; begin
        select id into v_id from public.auditoria order by id desc offset 3 limit 1;
        -- ids can skip (rolled-back writes): the second real row after v_id.
        select id into v_mas from public.auditoria where id > v_id order by id offset 1 limit 1;
        alter table public.auditoria disable trigger trg_auditoria_inmutable;
        ${cambio};
        raise exception 'ATK20 roto=% esperado=% tramo=% fuera=%', public.auditoria_verificar(), v_id,
          public.auditoria_verificar(v_id - 10, v_mas), coalesce(public.auditoria_verificar(v_mas, null)::text, 'intacto'); end $$`)
    } catch (e) { msg = String(e.message) } // the raise rolls the tampering back
    const m = msg.match(/ATK20 roto=(\d+) esperado=(\d+) tramo=(\d+) fuera=(\w+)/)
    assert.ok(m, `${nombre}: ${msg.slice(-300)}`)
    assert.ok(Number(m[1]) >= Number(m[2]), `${nombre}: the check did not flag the row`)
    // A stretch around the row sees it; a stretch after it does not (each row is checked against its predecessor).
    assert.equal(m[3], m[1], `${nombre}: the stretch check missed the row`)
    assert.equal(m[4], 'intacto', `${nombre}: a stretch after the row was flagged`)
  }
})

test('ATK-21: the public seal shows only a day and a hash, and a copy of it exposes a rewritten history', async () => {
  sql('select public.auditoria_sellar()')
  const { createClient } = await import('@supabase/supabase-js')
  const { loadConfig } = await import('./_env.mjs')
  const cfg = loadConfig()
  const anon = createClient(cfg.url, cfg.publishableKey, { auth: { persistSession: false }, realtime: { transport: class {} } })
  const { data, error } = await anon.rpc('auditoria_sello_publico')
  assert.equal(error, null, error?.message)
  assert.deepEqual(Object.keys(data[0]).sort(), ['dia', 'hash'])
  assert.ok((await anon.rpc('auditoria_sello_confirmar', { p_hash: data[0].hash })).error, 'an anonymous caller ran the check')
  assert.equal((await admin().rpc('auditoria_sello_confirmar', { p_hash: data[0].hash })).data, true, 'the intact history does not match its seal')
  // Rewriting the sealed row (as a database admin could) must no longer match the copy kept outside.
  let msg = ''
  try {
    sql(`do $$ begin alter table public.auditoria disable trigger trg_auditoria_inmutable;
      update public.auditoria set rol = rol || '-x' where hash = decode('${data[0].hash}', 'hex');
      raise exception 'ATK21 confirma=%', public.auditoria_sello_confirmar('${data[0].hash}'); end $$`)
  } catch (e) { msg = String(e.message) }
  assert.match(msg, /ATK21 confirma=f/, msg.slice(-300))
})

test('ATK-22: support finds a deleted person by document or email, sees the timeline and gets an evidence package', async () => {
  const c = await persona()
  const [{ numero }] = sql(`select public.identidad_descifrar(doc_cifrado) numero from public.identidad_personas where user_id = '${c.id}'`)
  ok(await c.client.rpc('miembro_salir'), 'an action before leaving')
  const desde = new Date(Date.now() - 36e5).toISOString()
  assert.equal((await admin().auth.admin.deleteUser(c.id)).error, null)
  made.users.splice(made.users.indexOf(c.id), 1)
  const motivo = { p_motivo: 'Prueba ATK-22: requerimiento simulado', p_por: 'Auditoría' }
  try {
    const porDoc = await admin().rpc('caso_buscar', { p_doc_tipo: 'CC', p_doc_numero: numero, p_correo: null, p_user: null, ...motivo })
    assert.equal(porDoc.error, null, porDoc.error?.message)
    assert.deepEqual(porDoc.data.map((r) => [r.user_id, r.estado]), [[c.id, 'borrada']])
    const porCorreo = await admin().rpc('caso_buscar', { p_doc_tipo: null, p_doc_numero: null, p_correo: c.email.toUpperCase(), p_user: null, ...motivo })
    assert.deepEqual(porCorreo.data?.map((r) => r.user_id), [c.id], porCorreo.error?.message)
    assert.match((await admin().rpc('caso_buscar', { p_doc_tipo: 'CC', p_doc_numero: numero, p_correo: null, p_user: null, p_motivo: '', p_por: 'x' })).error?.message ?? '', /motivo_requerido/)
    const hasta = new Date(Date.now() + 6e4).toISOString()
    const linea = await admin().rpc('caso_linea_tiempo', { p_users: [c.id], p_desde: desde, p_hasta: hasta, ...motivo })
    const ops = new Set(linea.data.map((r) => `${r.operacion}:${r.tabla}`))
    for (const e of ['INGRESO:auth.sessions', 'UPDATE:perro_duenos', 'DELETE:auth.users']) assert.ok(ops.has(e), `the timeline misses ${e}`)
    const pkg = await admin().rpc('caso_evidencia', { p_users: [c.id], p_desde: desde, p_hasta: hasta, ...motivo })
    assert.equal(pkg.error, null, pkg.error?.message)
    assert.equal(pkg.data.cadena_integra, true)
    assert.ok(pkg.data.filas.length >= 3 && pkg.data.filas.every((f) => /^[0-9a-f]{64}$/.test(f.hash)))
    assert.ok(!JSON.stringify(pkg.data).includes(numero), 'the package carries the document number') // never print it
    const owner = await as('OWNER')
    assert.ok((await owner.rpc('caso_buscar', { p_doc_tipo: 'CC', p_doc_numero: numero, p_correo: null, p_user: null, ...motivo })).error, 'a signed-in user searched cases')
  } finally {
    sql(`delete from public.expedientes where user_id = '${c.id}'`)
  }
})

test('ATK-23: money, people and legal-data actions need a code confirmed in the last 15 minutes, not just the password', async () => {
  const { createClient } = await import('@supabase/supabase-js')
  const { loadConfig } = await import('./_env.mjs')
  const { confirmar, credentials } = await import('./_actors.mjs')
  const cfg = loadConfig()
  const owner = createClient(cfg.url, cfg.publishableKey, { auth: { persistSession: false, autoRefreshToken: false }, realtime: { transport: class {} } })
  ok(await owner.auth.signInWithPassword(credentials('OWNER')), 'password sign-in')
  const pide = await owner.rpc('cobro_marcar', { p_prestacion: ids.prestaciones.unpaid })
  assert.match(pide.error?.message ?? '', /confirmacion_requerida/, 'a password-only session marked a charge as paid')
  for (const [fn, args] of [['miembro_dar_de_baja', { p_usuario: ids.users.OFFICE }], ['permiso_finanzas_set', { p_user: ids.users.OFFICE, p_on: true }],
    ['coduenio_quitar', { p_perro: ids.perros.d1, p_dueno: ids.users.COOWNER }]]) {
    assert.match((await owner.rpc(fn, args)).error?.message ?? '', /confirmacion_requerida/, `${fn} without a code`)
  }
  // TASK-057 A3: whoever works in the business sees its clients and dogs. A client sees nothing of it.
  const invita = (p_rol) => owner.rpc('invitacion_crear', { p_rol, p_email: `atk23-${p_rol}@example.com` })
  for (const rol of ['empresa', 'paseador']) assert.match((await invita(rol)).error?.message ?? '', /confirmacion_requerida/, `invited ${rol} without a code`)
  assert.equal((await invita('cliente')).error, null, 'a client is invited without a code')
  await confirmar(owner, credentials('OWNER').email)
  const res = await owner.rpc('cobro_marcar', { p_prestacion: ids.prestaciones.unpaid })
  assert.doesNotMatch(res.error?.message ?? '', /confirmacion_requerida/, 'a confirmed session is still asked')
  await admin().from('cobros').update({ cobrado: false, confirmado_por: null, confirmado_at: null }).eq('prestacion_id', ids.prestaciones.unpaid)
  // A code confirmed 16 minutes ago no longer counts.
  let msg = ''
  try {
    sql(`do $$ begin perform set_config('request.jwt.claims', json_build_object('role', 'authenticated',
      'amr', json_build_array(json_build_object('method', 'otp', 'timestamp', extract(epoch from now())::bigint - 960)))::text, true);
      perform public.confirmacion_exigir(); end $$`)
  } catch (e) { msg = String(e.message) }
  assert.match(msg, /confirmacion_requerida/, 'a stale confirmation was accepted')
})

test('ATK-24: deleting a verified account needs a fresh selfie on the same document; the browser cannot fake one', async () => {
  const c = await persona({ perro: false })
  assert.match((await c.client.rpc('cuenta_eliminar')).error?.message ?? '', /reverificacion_requerida/, 'deleted without a selfie')
  for (const [fn, args] of [['didit_reverificacion_guardar', { p_user: c.id, p_sesion: 'x' }], ['didit_reverificacion_estado', { p_user: c.id }],
    ['reverificacion_resultado', { p_sesion: 'x', p_status: 'Approved', p_docs: ['1'], p_vendor: c.id, p_facial: true }]]) {
    assert.match((await c.client.rpc(fn, args)).error?.message ?? '', /permission denied/, `the browser called ${fn}`)
  }
  // Approved by Didit but without liveness/face match, or on someone else's document: still refused.
  const fake = (facial, doc) => sql(`do $$ declare s text := 'test-' || gen_random_uuid(); begin
    perform public.didit_reverificacion_guardar('${c.id}', s);
    perform public.didit_resultado(s, 'Approved', array['${doc}', null], '${c.id}', 'CC', ${facial});
    update public.reverificaciones set creada_at = now() - interval '11 minutes' where sesion = s; end $$`)
  const mine = sql(`select public.identidad_descifrar(doc_cifrado) d from public.identidad_personas where user_id = '${c.id}'`)[0].d
  fake(false, mine)
  fake(true, String(randomInt(1e9, 1e10)))
  assert.match((await c.client.rpc('cuenta_eliminar')).error?.message ?? '', /reverificacion_requerida/, 'a selfie without face match or on another document counted')
  // A session opened minutes ago and not decided yet: wait, not a new one.
  sql(`select public.didit_reverificacion_guardar('${c.id}', 'test-' || gen_random_uuid())`)
  assert.match((await c.client.rpc('cuenta_eliminar')).error?.message ?? '', /reverificacion_pendiente/)
  selfie(c.id)
  ok(await c.client.rpc('cuenta_eliminar'), 'a valid selfie lets the person delete the account')
})
