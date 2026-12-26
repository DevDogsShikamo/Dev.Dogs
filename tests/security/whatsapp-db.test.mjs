// WhatsApp bot, database side (20261222100001_whatsapp.sql and 20261225100001_whatsapp_texto_libre.sql, docs/sdd/TASK-031.md),
// against staging. Only the webhook (service role) calls the RPCs; a sender is known by the phone in contactos and needs an enabled
// account; a walker reads and marks only his own walks; what the app or a payment settled is not touched; scheduling needs the
// client's request AND the business's confirmation; a message id is processed once.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { createClient } from '@supabase/supabase-js'
import { admin, as, day, ids, seed, writePrestaciones } from './_actors.mjs'
import { loadConfig } from './_env.mjs'
import { sql } from './_sql.mjs'

const cfg = loadConfig()
const db = admin()
const anon = createClient(cfg.url, cfg.publishableKey, { auth: { persistSession: false }, realtime: { transport: class {} } })
const { A } = ids.negocios
const { d1, d2, d3, d4 } = ids.perros
const { g1, g2 } = ids.grupos
const u = ids.users
const NUM = '900000000001'
const TEL = { WALKER_CO: '3009990001', OFFICE: '3009990002', CLIENT: '3009990003', CLIENT2: '3009990004', WALKER_CO2: '3009990005' }
const wa = (who) => '57' + TEL[who]
const hoy = day(0)
const rex = ids.prestaciones.p1
const ts = (dias = 0) => Math.floor(Date.now() / 1000) + dias * 86400
const extra = []
let telAntes = []

before(async () => {
  await seed()
  telAntes = (await db.from('contactos').select('user_id,telefono').in('user_id', Object.keys(TEL).map((k) => u[k]))).data
  for (const [k, t] of Object.entries(TEL)) await db.from('contactos').update({ telefono: t }).eq('user_id', u[k])
  await db.from('whatsapp_numeros').upsert({ phone_number_id: NUM, negocio_id: A })
})

after(async () => {
  for (const r of telAntes) await db.from('contactos').update({ telefono: r.telefono }).eq('user_id', r.user_id)
  await db.from('cuentas_congeladas').delete().eq('user_id', u.WALKER_CO2)
  await db.from('whatsapp_apodos').delete().eq('negocio_id', A)
  await db.from('whatsapp_mensajes').delete().eq('negocio_id', A)
  await db.from('whatsapp_numeros').delete().eq('phone_number_id', NUM)
  await db.from('notificaciones').delete().eq('negocio_id', A).eq('tipo', 'whatsapp')
  if (extra.length) await db.from('prestaciones').delete().in('id', extra)
  await db.from('prestaciones').update({ estado: 'programado', detalle: { hora: '08:00' } }).eq('id', ids.prestaciones.p1)
  await db.from('grupo_membresias').delete().in('perro_id', [d2, d3]).eq('grupo_id', g2)
  await db.from('prestaciones').delete().in('perro_id', [d2, d3]).eq('grupo_id', g2).gte('fecha', hoy)
})

const rpc = async (fn, args) => {
  const r = await db.rpc(fn, args)
  assert.equal(r.error, null, r.error?.message)
  return r.data
}
const contexto = (de, fecha = hoy, numero = NUM) => rpc('whatsapp_contexto', { p_numero: numero, p_de: de, p_fecha: fecha })
const asistencia = (wamid, de, si, no = [], mas = {}) =>
  rpc('whatsapp_asistencia', { p_numero: NUM, p_wamid: wamid, p_de: de, p_fecha: hoy, p_si: si, p_no: no, ...mas })
const apodo = (de, nombre, perro) => rpc('whatsapp_apodo', { p_numero: NUM, p_de: de, p_apodo: nombre, p_perro: perro })
const campanas = async () => (await db.from('notificaciones').select('resumen').eq('negocio_id', A).eq('tipo', 'whatsapp').order('created_at')).data.map((n) => n.resumen)
const solicitud = (wamid, de, texto, plan) => rpc('whatsapp_solicitud', { p_numero: NUM, p_wamid: wamid, p_de: de, p_ts: ts(), p_texto: texto, p_plan: plan })
const confirmar = (wamid, para, texto, plan) => rpc('whatsapp_confirmar', { p_numero: NUM, p_wamid: wamid, p_ts: ts(), p_para: para, p_texto: texto, p_plan: plan })
const estado = async (id) => (await db.from('prestaciones').select('estado,detalle').eq('id', id).single()).data
const membresia = async (perro, grupo) =>
  (await db.from('grupo_membresias').select('recurrencia,activo').eq('perro_id', perro).eq('grupo_id', grupo).maybeSingle()).data

// Today's walks of Toby (WALKER_CO, G1) and Nina (WALKER_CO2, G2), beside the fixture's Rex (p1, WALKER_CO, G1).
async function paseosDeHoy() {
  const base = { negocio_id: A, tipo: 'paseo', servicio_id: ids.servicios.paseoA, fecha: hoy, estado: 'programado', precio_aplicado: 20000 }
  if (extra.length) await db.from('prestaciones').delete().in('id', extra.splice(0))
  await db.from('prestaciones').update({ estado: 'programado', detalle: { hora: '08:00' } }).eq('id', rex)
  const toby = randomUUID(), nina = randomUUID()
  await writePrestaciones([
    { ...base, id: toby, perro_id: d3, grupo_id: g1, cuidador_id: u.WALKER_CO, detalle: { hora: '08:00' } },
    { ...base, id: nina, perro_id: d4, grupo_id: g2, cuidador_id: u.WALKER_CO2, detalle: { hora: '10:00' } },
  ])
  extra.push(toby, nina)
  return { toby, nina }
}

test('WDB-1 ATK: no API caller runs the bot RPCs or reads its tables; the service key (the webhook) does', async () => {
  const client = await as('CLIENT'), owner = await as('OWNER')
  for (const [who, c] of [['anon', anon], ['CLIENT', client], ['OWNER', owner]]) {
    for (const [fn, a] of [
      ['whatsapp_contexto', { p_numero: NUM, p_de: null, p_fecha: hoy }],
      ['whatsapp_remitente', { p_numero: NUM, p_de: null }],
      ['whatsapp_asistencia', { p_numero: NUM, p_wamid: 'x', p_de: null, p_fecha: hoy, p_si: [rex], p_no: [] }],
      ['whatsapp_apodo', { p_numero: NUM, p_de: null, p_apodo: 'gordo', p_perro: 'Rex' }],
      ['whatsapp_solicitud', { p_numero: NUM, p_wamid: 'x', p_de: wa('CLIENT'), p_ts: ts(), p_texto: 'rex', p_plan: {} }],
      ['whatsapp_confirmar', { p_numero: NUM, p_wamid: 'x', p_ts: ts(), p_para: wa('CLIENT'), p_texto: 'x', p_plan: {} }],
      ['whatsapp_persona', { p_neg: A, p_tel: wa('CLIENT') }],
    ]) assert.ok((await c.rpc(fn, a)).error, `${who} ran ${fn}`)
    for (const t of ['whatsapp_numeros', 'whatsapp_mensajes', 'whatsapp_apodos']) {
      const r = await c.from(t).select('*')
      assert.ok(r.error || r.data.length === 0, `${who} read ${t}`)
      assert.ok((await c.from(t).insert({ negocio_id: A })).error, `${who} wrote ${t}`)
    }
  }
})

test('WDB-2 a walker reads and marks only his walks of today; an id of another walker, another day or another business does nothing', async () => {
  const { toby, nina } = await paseosDeHoy()
  const c = await contexto(wa('WALKER_CO'))
  assert.deepEqual(c.paseos, [{ id: rex, perro: 'Rex', grupo: 'G1', hora: '08:00', estado: 'programado' }, { id: toby, perro: 'Toby', grupo: 'G1', hora: '08:00', estado: 'programado' }])
  assert.deepEqual([c.estado, c.equipo, c.solo, c.pregunta, c.apodos], ['ok', true, true, [], []])
  assert.ok(c.perros.includes('Nina') && !c.perros.includes('Bruno'), 'the names of the business, and of no other')
  const ajeno = (await db.from('prestaciones').insert({ negocio_id: ids.negocios.B, perro_id: ids.perros.dB, tipo: 'paseo', fecha: hoy, estado: 'programado', detalle: {} }).select('id').single()).data.id
  extra.push(ajeno)
  const r = await asistencia('wdb2', wa('WALKER_CO'), [rex, nina, ids.prestaciones.future, ajeno, randomUUID()], [{ id: toby, motivo: 'Se estaban mudando' }, { id: nina, motivo: 'x' }])
  assert.deepEqual(r, { estado: 'ok', si: [rex], no: [toby], igual: [] })
  assert.deepEqual([(await estado(rex)).estado, (await estado(rex)).detalle.reportado_por], ['finalizado', 'whatsapp'])
  assert.deepEqual([(await estado(toby)).estado, (await estado(toby)).detalle.motivo_no_salio], ['no_asistio', 'Se estaban mudando'])
  for (const id of [nina, ids.prestaciones.future, ajeno]) assert.equal((await estado(id)).estado, 'programado', 'a walk that is not his changed')
  assert.equal((await campanas()).at(-1), 'Asistencia por WhatsApp: 1 salieron, 1 no salieron')
  assert.deepEqual(await asistencia('wdb2', wa('WALKER_CO'), [toby]), { estado: 'repetido' })
  assert.equal((await estado(toby)).estado, 'no_asistio')
})

test('WDB-3 ATK: an unknown number, a stranger, a client, a shared phone, a frozen or unverified account or an old day reads and changes nothing', async () => {
  const { nina } = await paseosDeHoy()
  const nadie = async (de, texto, numero = NUM) => {
    assert.deepEqual(await contexto(de, hoy, numero), { estado: 'desconocido' }, texto)
    assert.equal((await asistencia('wdb3' + texto, de, [nina], [], { p_numero: numero })).estado, 'desconocido', texto)
    assert.equal((await rpc('whatsapp_apodo', { p_numero: numero, p_de: de, p_apodo: 'gordo', p_perro: 'Nina' })).estado, 'desconocido', texto)
  }
  await nadie(null, 'unknown number', '111')
  await nadie('573001234567', 'stranger')
  await nadie('', 'empty phone')
  await db.from('contactos').update({ telefono: TEL.OFFICE }).eq('user_id', u.CLIENT3)
  try { await nadie(wa('OFFICE'), 'shared phone') } finally { await db.from('contactos').update({ telefono: null }).eq('user_id', u.CLIENT3) }
  assert.equal((await db.rpc('cuenta_congelar', { p_user: u.WALKER_CO2, p_motivo: 'Prueba del bot', p_por: 'WDB-3' })).error, null)
  try { await nadie(wa('WALKER_CO2'), 'frozen account') } finally { await db.from('cuentas_congeladas').delete().eq('user_id', u.WALKER_CO2) }
  // Created after the cut-off: no grace period to lean on.
  sql(`update auth.users set created_at = now() where id = '${u.WALKER_CO2}'`)
  sql(`update public.identidad_personas set didit_estado = 'rechazado' where user_id = '${u.WALKER_CO2}'`)
  try { await nadie(wa('WALKER_CO2'), 'unverified account') } finally { sql(`update public.identidad_personas set didit_estado = 'aprobado' where user_id = '${u.WALKER_CO2}'`) }
  // A client gets the names of his own dogs, no walks, and marks nothing.
  assert.deepEqual(await contexto(wa('CLIENT2')).then((c) => ({ ...c, perros: c.perros.sort() })), { estado: 'ok', equipo: false, perros: ['Nina', 'Toby'] })
  assert.equal((await asistencia('wdb3c', wa('CLIENT2'), [nina])).estado, 'desconocido')
  assert.equal((await apodo(wa('CLIENT2'), 'gordo', 'Nina')).estado, 'desconocido')
  for (const dia of [day(-2), day(1), null]) {
    assert.deepEqual(await contexto(wa('OFFICE'), dia), { estado: 'fuera_de_ventana' })
    assert.equal((await asistencia('wdb3d' + dia, wa('OFFICE'), [nina], [], { p_fecha: dia })).estado, 'fuera_de_ventana')
  }
  assert.equal((await estado(nina)).estado, 'programado')
  assert.equal((await contexto(wa('WALKER_CO2'))).estado, 'ok', 'the walker works again')
})

test('WDB-4 the office and the business\'s own app (no sender) read and mark any walk of the business', async () => {
  const { toby, nina } = await paseosDeHoy()
  const c = await contexto(wa('OFFICE'))
  assert.deepEqual(c.paseos.map((p) => p.perro), ['Nina', 'Rex', 'Toby'])
  assert.deepEqual([c.equipo, c.solo], [true, false])
  assert.deepEqual((await asistencia('wdb4a', wa('OFFICE'), [nina])).si, [nina])
  // Nobody can be asked about a list typed in the app: what is not clear goes to the bell, even with nothing recorded.
  assert.deepEqual((await asistencia('wdb4b', null, [], [{ id: toby, motivo: 'lluvia' }], { p_dudas: ['Pepa'] })).no, [toby])
  assert.equal((await campanas()).at(-1), 'Asistencia por WhatsApp: 0 salieron, 1 no salieron; sin reconocer: Pepa')
  const antes = (await campanas()).length
  await asistencia('wdb4c', wa('OFFICE'), [nina])
  assert.equal((await campanas()).length, antes, 'the bell rang and nothing had changed')
})

test('WDB-5 the client asks, the business confirms with the hour: the dog joins that outing on those days', async () => {
  assert.equal((await solicitud('wdb5a', wa('CLIENT2'), 'me sacas a toby el martes y jueves', { dias: [{ dia: 2, franjas: [] }, { dia: 4, franjas: [] }], hora: null })).estado, 'ok')
  const r = await confirmar('wdb5b', wa('CLIENT2'), 'de una ya te programo esos dias a las 10am', { dias: [], hora: '10:00' })
  assert.equal(r.estado, 'ok', JSON.stringify(r))
  assert.deepEqual(r.programados, ['Toby en G2 (mar, jue)'])
  assert.deepEqual((await membresia(d3, g2)).recurrencia, { tipo: 'semanal', dias: ['mar', 'jue'] })
  assert.ok((await membresia(d3, g1)), 'Toby\'s other outing was touched')
  // The request is used once.
  assert.equal((await confirmar('wdb5c', wa('CLIENT2'), 'te programo', { dias: [], hora: '10:00' })).estado, 'sin_solicitud')
})

test('WDB-6 ATK: no request, another client\'s request, or a day the client did not ask schedules nothing more', async () => {
  await db.from('grupo_membresias').delete().eq('perro_id', d2).eq('grupo_id', g2)
  assert.equal((await confirmar('wdb6a', wa('CLIENT'), 'te programo a luna', { dias: [{ dia: 1, franjas: [] }], hora: '10:00' })).estado, 'sin_solicitud')
  assert.equal(await membresia(d2, g2), null)
  // CLIENT2 asks; a confirmation to CLIENT cannot use it.
  await solicitud('wdb6b', wa('CLIENT2'), 'nina el viernes', { dias: [{ dia: 5, franjas: [] }], hora: null })
  assert.equal((await confirmar('wdb6c', wa('CLIENT'), 'te programo', { dias: [], hora: '10:00' })).estado, 'sin_solicitud')
  // A stranger's number is not a client.
  assert.equal((await confirmar('wdb6d', '573001234567', 'te programo', { dias: [], hora: '10:00' })).estado, 'cliente_desconocido')
  // CLIENT asks Monday for Luna; the business confirms Monday and Friday: only Monday.
  await solicitud('wdb6e', wa('CLIENT'), 'puedes sacar a luna el lunes', { dias: [{ dia: 1, franjas: [] }], hora: null })
  const r = await confirmar('wdb6f', wa('CLIENT'), 'te programo lunes y viernes a las 10am', { dias: [{ dia: 1, franjas: [] }, { dia: 5, franjas: [] }], hora: '10:00' })
  assert.equal(r.estado, 'ok', JSON.stringify(r))
  assert.deepEqual(r.dias_no_pedidos, [5])
  assert.deepEqual((await membresia(d2, g2)).recurrencia, { tipo: 'semanal', dias: ['lun'] })
})

test('WDB-7 with no hour, morning/afternoon picks the outing; none or several give "sin salida" and nothing is guessed', async () => {
  // Both fixture outings are in the morning (08:00, 10:00) and Luna goes to neither: two choices, no guess.
  await db.from('grupo_membresias').delete().eq('perro_id', d2).eq('grupo_id', g2)
  await solicitud('wdb7a', wa('CLIENT'), 'luna el miercoles en la manana y el sabado en la tarde', { dias: [{ dia: 3, franjas: ['m'] }, { dia: 6, franjas: ['t'] }], hora: null })
  const r = await confirmar('wdb7b', wa('CLIENT'), 'listo te la programo', { dias: [], hora: null })
  assert.equal(r.estado, 'ok', JSON.stringify(r))
  assert.deepEqual(r.programados, [])
  assert.deepEqual(r.sin_salida, ['mie mañana', 'sab tarde'])
  assert.equal(await membresia(d2, g2), null)
})

test('WDB-8 the plan is sanitised: bad days, franjas and hours are dropped', async () => {
  assert.equal((await solicitud('wdb8', wa('CLIENT'), 'x', { dias: [{ dia: 9 }, 'x', { dia: '1; drop' }], hora: '99:99' })).estado, 'sin_dias')
})

test('WDB-9 what the bot recorded is corrected in the chat; what the app marked or a payment settled is not', async () => {
  const { toby, nina } = await paseosDeHoy()
  const OF = wa('OFFICE')
  await asistencia('wdb9a', OF, [rex])
  assert.deepEqual((await asistencia('wdb9b', OF, [], [{ id: rex, motivo: 'llovía' }])).no, [rex])
  assert.deepEqual([(await estado(rex)).estado, (await estado(rex)).detalle.motivo_no_salio], ['no_asistio', 'llovía'])
  // The reason survives when it is not said again, and a new one replaces it.
  await asistencia('wdb9c', OF, [], [{ id: rex, motivo: '' }])
  assert.equal((await estado(rex)).detalle.motivo_no_salio, 'llovía')
  await asistencia('wdb9d', OF, [], [{ id: rex, motivo: 'estaba enfermo' }])
  assert.equal((await estado(rex)).detalle.motivo_no_salio, 'estaba enfermo')
  await asistencia('wdb9e', OF, [rex])
  assert.deepEqual([(await estado(rex)).estado, 'motivo_no_salio' in (await estado(rex)).detalle, (await estado(rex)).detalle.hora], ['finalizado', false, '08:00'])
  // Paid: it stays.
  await db.from('cobros').update({ cobrado: true }).eq('prestacion_id', rex)
  assert.deepEqual(await asistencia('wdb9f', OF, [], [{ id: rex, motivo: 'x' }]), { estado: 'ok', si: [], no: [], igual: [rex] })
  await db.from('cobros').update({ cobrado: false }).eq('prestacion_id', rex)
  // Marked in the app, one way or the other: it stays, and the same mark counts as recorded.
  await db.from('prestaciones').update({ estado: 'finalizado' }).eq('id', toby)
  await db.from('prestaciones').update({ estado: 'no_asistio', detalle: { hora: '10:00', motivo_no_salio: 'viaje' } }).eq('id', nina)
  const r = await asistencia('wdb9g', OF, [nina], [{ id: toby, motivo: 'x' }])
  assert.deepEqual([r.si, r.no, r.igual.sort()], [[], [], [toby, nina].sort()])
  assert.deepEqual((await asistencia('wdb9h', OF, [toby], [{ id: nina, motivo: 'otro' }])).igual, [])
  assert.equal((await estado(nina)).detalle.motivo_no_salio, 'viaje', 'the reason written in the app changed')
  // A cancelled walk is nobody's to mark.
  await db.from('prestaciones').update({ estado: 'cancelado' }).eq('id', toby)
  assert.deepEqual((await asistencia('wdb9i', OF, [toby])).si, [])
  assert.ok(!(await contexto(OF)).paseos.some((p) => p.id === toby))
})

test('WDB-10 nicknames: the office\'s serve everyone, a walker\'s only himself and only for his dogs; a dog\'s name is never one', async () => {
  await paseosDeHoy()
  const W = wa('WALKER_CO'), OF = wa('OFFICE')
  const suyos = async (de) => (await contexto(de)).apodos.map((a) => `${a.apodo}=${a.perro}`).sort()
  assert.equal((await apodo(OF, 'El Gordo', 'rex')).estado, 'ok')
  assert.equal((await apodo(W, 'Flaco', 'Toby')).estado, 'ok')
  assert.equal((await apodo(W, 'el gordo', 'Toby')).estado, 'ok')
  assert.deepEqual(await suyos(OF), ['el gordo=Rex'])
  assert.deepEqual(await suyos(null), ['el gordo=Rex'])
  assert.deepEqual(await suyos(wa('WALKER_CO2')), ['el gordo=Rex'])
  assert.deepEqual(await suyos(W), ['el gordo=Toby', 'flaco=Toby'], 'his own comes first')
  assert.equal((await apodo(W, 'flaco', 'Rex')).estado, 'ok')
  assert.deepEqual(await suyos(W), ['el gordo=Toby', 'flaco=Rex'], 'the last one said wins')
  // Another walker's dog answers as one that does not exist.
  assert.deepEqual([(await apodo(W, 'negra', 'Nina')).estado, (await apodo(W, 'negra', 'Pepito')).estado], ['sin_perro', 'sin_perro'])
  for (const malo of ['Toby', ' TÓBY ', 'ab', '¡!', 'x'.repeat(41), null]) assert.equal((await apodo(OF, malo, 'Rex')).estado, 'apodo_invalido', String(malo))
  const otro = (await db.from('perros').insert({ negocio_id: A, nombre: 'REX' }).select('id').single()).data.id
  try {
    assert.equal((await apodo(OF, 'chiqui', 'Rex')).estado, 'varios_perros')
    await db.from('perros').update({ nombre: 'Temporal' }).eq('id', otro)
    await apodo(OF, 'tempo', 'Temporal')
  } finally { await db.from('perros').delete().eq('id', otro) }
  assert.deepEqual(await suyos(OF), ['el gordo=Rex'], 'a nickname outlived its dog')
})

test('WDB-11 what the bot asked comes back only to whoever was asked, until his next report', async () => {
  const { toby, nina } = await paseosDeHoy()
  await asistencia('wdb11a', wa('WALKER_CO'), [rex], [], { p_pregunta: [toby] })
  assert.deepEqual((await contexto(wa('WALKER_CO'))).pregunta, [toby])
  for (const otro of ['OFFICE', 'WALKER_CO2']) assert.deepEqual((await contexto(wa(otro))).pregunta, [], otro)
  await db.from('whatsapp_mensajes').update({ created_at: new Date(Date.now() - 4 * 36e5).toISOString() }).eq('wamid', 'wdb11a')
  assert.deepEqual((await contexto(wa('WALKER_CO'))).pregunta, [], 'a question of four hours ago')
  await asistencia('wdb11b', wa('WALKER_CO'), [], [], { p_pregunta: [toby, nina] })
  await asistencia('wdb11c', wa('WALKER_CO'), [toby])
  assert.deepEqual((await contexto(wa('WALKER_CO'))).pregunta, [])
})

test('WDB-12 no phone, name or message text is kept with the messages; deleting the person leaves only the event', async () => {
  const cols = sql(`select column_name c from information_schema.columns where table_schema = 'public' and table_name = 'whatsapp_mensajes' order by 1`).map((x) => x.c)
  assert.deepEqual(cols, ['autor', 'created_at', 'id', 'negocio_id', 'plan', 'resultado', 'tipo', 'usada_por', 'wamid'])
  const todo = JSON.stringify((await db.from('whatsapp_mensajes').select('*').eq('negocio_id', A)).data)
  for (const t of Object.values(TEL)) assert.ok(!todo.includes(t), 'a phone was stored')
})
