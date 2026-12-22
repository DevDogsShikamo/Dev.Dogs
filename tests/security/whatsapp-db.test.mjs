// WhatsApp bot, database side (20261222100001_whatsapp.sql, docs/sdd/TASK-031.md), against staging. Only the webhook
// (service role) calls the three RPCs; a sender is known by the phone in contactos; a walker marks only his own walks;
// scheduling needs the client's request AND the business's confirmation; a message id is processed once.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { createClient } from '@supabase/supabase-js'
import { admin, as, day, ids, seed, writePrestaciones } from './_actors.mjs'
import { loadConfig } from './_env.mjs'

const cfg = loadConfig()
const anon = createClient(cfg.url, cfg.publishableKey, { auth: { persistSession: false }, realtime: { transport: class {} } })
const { A } = ids.negocios
const { d1, d2, d3, d4 } = ids.perros
const { g1, g2 } = ids.grupos
const u = ids.users
const NUM = '900000000001'
const TEL = { WALKER_CO: '3009990001', OFFICE: '3009990002', CLIENT: '3009990003', CLIENT2: '3009990004' }
const wa = (who) => '57' + TEL[who]
const hoy = day(0)
const ts = (dias = 0) => Math.floor(Date.now() / 1000) + dias * 86400
const extra = []
let telAntes = []

before(async () => {
  await seed()
  const db = admin()
  telAntes = (await db.from('contactos').select('user_id,telefono').in('user_id', Object.keys(TEL).map((k) => u[k]))).data
  for (const [k, t] of Object.entries(TEL)) await db.from('contactos').update({ telefono: t }).eq('user_id', u[k])
  await db.from('whatsapp_numeros').upsert({ phone_number_id: NUM, negocio_id: A })
})

after(async () => {
  const db = admin()
  for (const r of telAntes) await db.from('contactos').update({ telefono: r.telefono }).eq('user_id', r.user_id)
  await db.from('whatsapp_mensajes').delete().eq('negocio_id', A)
  await db.from('whatsapp_numeros').delete().eq('phone_number_id', NUM)
  await db.from('notificaciones').delete().eq('negocio_id', A).eq('tipo', 'whatsapp')
  if (extra.length) await db.from('prestaciones').delete().in('id', extra)
  await db.from('prestaciones').update({ estado: 'programado', detalle: { hora: '08:00' } }).eq('id', ids.prestaciones.p1)
  await db.from('grupo_membresias').delete().in('perro_id', [d2, d3]).eq('grupo_id', g2)
  await db.from('prestaciones').delete().in('perro_id', [d2, d3]).eq('grupo_id', g2).gte('fecha', hoy)
})

const rpc = async (fn, args) => {
  const r = await admin().rpc(fn, args)
  assert.equal(r.error, null, r.error?.message)
  return r.data
}
const asistencia = (wamid, de, grupos, no = [], t = ts()) =>
  rpc('whatsapp_asistencia', { p_numero: NUM, p_wamid: wamid, p_de: de, p_ts: t, p_grupos: grupos, p_no: no })
const solicitud = (wamid, de, texto, plan) => rpc('whatsapp_solicitud', { p_numero: NUM, p_wamid: wamid, p_de: de, p_ts: ts(), p_texto: texto, p_plan: plan })
const confirmar = (wamid, para, texto, plan) => rpc('whatsapp_confirmar', { p_numero: NUM, p_wamid: wamid, p_ts: ts(), p_para: para, p_texto: texto, p_plan: plan })
const estado = async (id) => (await admin().from('prestaciones').select('estado,detalle').eq('id', id).single()).data
const membresia = async (perro, grupo) =>
  (await admin().from('grupo_membresias').select('recurrencia,activo').eq('perro_id', perro).eq('grupo_id', grupo).maybeSingle()).data

// Today's walks of Toby (WALKER_CO, G1) and Nina (WALKER_CO2, G2), beside the fixture's Rex (p1, WALKER_CO, G1).
async function paseosDeHoy() {
  const base = { negocio_id: A, tipo: 'paseo', servicio_id: ids.servicios.paseoA, fecha: hoy, estado: 'programado', precio_aplicado: 20000 }
  if (extra.length) await admin().from('prestaciones').delete().in('id', extra.splice(0))
  const toby = randomUUID(), nina = randomUUID()
  await writePrestaciones([
    { ...base, id: toby, perro_id: d3, grupo_id: g1, cuidador_id: u.WALKER_CO, detalle: { hora: '08:00' } },
    { ...base, id: nina, perro_id: d4, grupo_id: g2, cuidador_id: u.WALKER_CO2, detalle: { hora: '10:00' } },
  ])
  extra.push(toby, nina)
  return { toby, nina }
}

test('WDB-1 ATK: no API caller runs the bot RPCs or reads its tables; the service key (the webhook) does', async () => {
  const client = await as('CLIENT')
  for (const [who, c] of [['anon', anon], ['CLIENT', client]]) {
    for (const [fn, a] of [
      ['whatsapp_asistencia', { p_numero: NUM, p_wamid: 'x', p_de: wa('CLIENT'), p_ts: ts(), p_grupos: [], p_no: [] }],
      ['whatsapp_solicitud', { p_numero: NUM, p_wamid: 'x', p_de: wa('CLIENT'), p_ts: ts(), p_texto: 'rex', p_plan: {} }],
      ['whatsapp_confirmar', { p_numero: NUM, p_wamid: 'x', p_ts: ts(), p_para: wa('CLIENT'), p_texto: 'x', p_plan: {} }],
      ['whatsapp_persona', { p_neg: A, p_tel: wa('CLIENT') }],
    ]) assert.ok((await c.rpc(fn, a)).error, `${who} ran ${fn}`)
    for (const t of ['whatsapp_numeros', 'whatsapp_mensajes']) {
      const r = await c.from(t).select('*')
      assert.ok(r.error || r.data.length === 0, `${who} read ${t}`)
    }
  }
})

test('WDB-2 a walker\'s list marks his walks of today: done, not done with the reason; others\' dogs are not his', async () => {
  const { toby, nina } = await paseosDeHoy()
  const r = await asistencia('wdb2', wa('WALKER_CO'), [{ grupo: 'g1', nombres: ['rex', 'noexiste'] }],
    [{ nombre: 'toby', motivo: 'Se estaban mudando' }, { nombre: 'nina' }])
  assert.deepEqual(r, { estado: 'ok', salieron: 1, no_salieron: 1, sin_reconocer: ['noexiste', 'nina'], ambiguos: [] })
  assert.equal((await estado(ids.prestaciones.p1)).estado, 'finalizado')
  const t = await estado(toby)
  assert.equal(t.estado, 'no_asistio')
  assert.equal(t.detalle.motivo_no_salio, 'Se estaban mudando')
  assert.equal((await estado(nina)).estado, 'programado', 'a walker marked another walker\'s walk')
  const n = (await admin().from('notificaciones').select('resumen').eq('negocio_id', A).eq('tipo', 'whatsapp')).data
  assert.ok(n.some((x) => /1 salieron, 1 no salieron; sin reconocer: noexiste, nina/.test(x.resumen)), 'the office was not told')
  assert.deepEqual(await asistencia('wdb2', wa('WALKER_CO'), [{ grupo: '', nombres: ['rex'] }]), { estado: 'repetido' })
})

test('WDB-3 ATK: an unknown number, a stranger, a client, a shared phone or an old message changes nothing', async () => {
  const { nina } = await paseosDeHoy()
  const g = [{ grupo: '', nombres: ['nina'] }]
  assert.equal((await rpc('whatsapp_asistencia', { p_numero: '111', p_wamid: 'wdb3a', p_de: null, p_ts: ts(), p_grupos: g, p_no: [] })).estado, 'numero_desconocido')
  assert.equal((await asistencia('wdb3b', '573001234567', g)).estado, 'remitente_desconocido')
  assert.equal((await asistencia('wdb3c', wa('CLIENT2'), g)).estado, 'remitente_desconocido')
  assert.equal((await asistencia('wdb3d', wa('OFFICE'), g, [], ts(-3))).estado, 'fuera_de_ventana')
  await admin().from('contactos').update({ telefono: TEL.OFFICE }).eq('user_id', u.CLIENT3)
  try {
    assert.equal((await asistencia('wdb3e', wa('OFFICE'), g)).estado, 'remitente_desconocido', 'a shared phone picked someone')
  } finally {
    await admin().from('contactos').update({ telefono: null }).eq('user_id', u.CLIENT3)
  }
  assert.equal((await estado(nina)).estado, 'programado')
})

test('WDB-4 the office and the business\'s own app (no sender) mark any walk of the business', async () => {
  const { toby, nina } = await paseosDeHoy()
  assert.equal((await asistencia('wdb4a', wa('OFFICE'), [{ grupo: 'G2', nombres: ['Nina'] }])).salieron, 1)
  assert.equal((await estado(nina)).estado, 'finalizado')
  assert.equal((await asistencia('wdb4b', null, [], [{ nombre: 'toby', motivo: 'lluvia' }])).no_salieron, 1)
  assert.equal((await estado(toby)).estado, 'no_asistio')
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
  await admin().from('grupo_membresias').delete().eq('perro_id', d2).eq('grupo_id', g2)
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
  await admin().from('grupo_membresias').delete().eq('perro_id', d2).eq('grupo_id', g2)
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
