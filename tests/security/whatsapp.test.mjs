// WhatsApp bot (docs/sdd/TASK-031.md): the webhook handler and the conversation, no network (_whatsapp.mjs keeps the walks in
// memory). The many ways of writing are in whatsapp-frases.test.mjs; the database side (who may do what, corrections, scheduling)
// is tested against staging in whatsapp-db.test.mjs.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { leerApodos } from '../../supabase/functions/whatsapp-webhook/asistencia.js'
import { esConfirmacion, norm, parseHora, parsePlan } from '../../supabase/functions/whatsapp-webhook/parser.js'
import { handle } from '../../supabase/functions/whatsapp-webhook/handler.js'
import { chat, firmar, marca, NUMERO, post, SECRET, sobre, TEL } from './_whatsapp.mjs'

const walk = (perro, grupo, hora, mas) => ({ id: `${perro} ${hora}`, perro, grupo, hora, ...mas })
const DIA = [walk('Nala', 'Grupo Norte', '08:00'), walk('Ruffo', 'Grupo Norte', '08:00'), walk('Mora', 'Grupo Norte', '08:00'),
  walk('Gaia', 'Grupo Sur', '10:00'), walk('Toby', 'Grupo Sur', '10:00')]

test('WA-1 the attendance message of the owner is read: groups, names, who did not go and why', async () => {
  const c = chat({ paseos: DIA })
  const r = await c.escribe('Grupo 1: Nala, ruffo / grupo 2: Gaia, Toby / No salieron: Mora (Se estaban mudando)')
  assert.equal(c.estado(), 'Nala:si Ruffo:si Mora:no(Se estaban mudando) Gaia:si Toby:si')
  assert.equal(r.texto, '✅ Salieron hoy: Nala, Ruffo, Gaia y Toby.\n❌ No salió hoy: Mora (Se estaban mudando).')
  assert.deepEqual(r.botones, [])
})

test('WA-2 a misspelt name is corrected and the reply shows what was written; what nobody mentioned is listed', async () => {
  const c = chat({ paseos: DIA })
  const r = await c.escribe('salieorn nalla y rufo, mora no xq estaba enferma')
  assert.equal(c.estado(), 'Nala:si Ruffo:si Mora:no(estaba enferma) Gaia:- Toby:-')
  assert.equal(r.texto, '✅ Salieron hoy: Nala («nalla») y Ruffo («rufo»).\n❌ No salió hoy: Mora (estaba enferma).\nMe faltan por marcar: Gaia y Toby.')
})

test('WA-3 what is not about attendance gets no reply and changes nothing', async () => {
  const c = chat({ paseos: DIA })
  for (const t of ['¿Nala sale hoy?', '¿todo bien?', 'gracias!!', 'voy en camino', 'jaja', '👍']) assert.equal((await c.escribe(t)).texto, null, t)
  assert.equal(c.llamadas.filter(([fn]) => fn !== 'whatsapp_contexto').length, 0)
})

test('WA-4 the plan: days, morning/afternoon per day, ranges and the hour', () => {
  assert.deepEqual(parsePlan('Listo Ana te programo a ruffo para que salga lunes: manana/tarde martes: tarde jueves: manana viernes: manana'), {
    dias: [{ dia: 1, franjas: ['m', 't'] }, { dia: 2, franjas: ['t'] }, { dia: 4, franjas: ['m'] }, { dia: 5, franjas: ['m'] }],
    hora: null,
  })
  assert.deepEqual(parsePlan('me sacas a Ruffo lunes y martes en la mañana').dias, [{ dia: 1, franjas: ['m'] }, { dia: 2, franjas: ['m'] }])
  assert.deepEqual(parsePlan('de una, ya te programo esos días a las 8am'), { dias: [], hora: '08:00' })
})

test('WA-5 hours; "las dos" may be two dogs, and two different hours are none', () => {
  for (const [t, h] of [['a las 8am', '08:00'], ['8:30 a.m.', '08:30'], ['a las 3 pm', '15:00'], ['a las 3', '15:00'], ['12 pm', '12:00'], ['12am', '00:00'],
    ['a las ocho y media', '08:30'], ['8 de la noche', '20:00'], ['a la 1', '13:00'], ['a las 25', null], ['sin hora', null], ['sácame a las dos', null],
    ['a las 8 y a las 10', null], ['de 8 a 10 am', null]]) assert.equal(parseHora(t), h, t)
})

test('WA-6 the key phrase confirms; a question or a negation does not', () => {
  for (const t of ['De una, ya te programo esos días a las 8am', 'Listo Ana te programo a Ruffo', 'Te los agendo', 'Quedan programados 👍']) assert.equal(esConfirmacion(t), true, t)
  for (const t of ['¿Te programo el lunes?', 'No te programo el martes, no hay cupo', 'hola', 'programa del lunes']) assert.equal(esConfirmacion(t), false, t)
})

test('WA-7 norm matches the SQL wa_norm rule', () => {
  assert.equal(norm('  Ñoño-Pérez  JR. '), 'nono perez jr')
})

test('WA-8 ATK: no signature, a wrong secret or a changed body is refused before any work', async () => {
  const c = chat({ paseos: DIA })
  const raw = JSON.stringify(sobre({ from: TEL, id: 'w', type: 'text', text: { body: 'salieron todos' } }))
  for (const sig of ['', 'sha256=00', firmar(raw, 'otro'), firmar(raw + ' ')]) {
    const res = await handle(new Request('https://fn/w', { method: 'POST', body: raw, headers: { 'x-hub-signature-256': sig } }), c.deps)
    assert.equal(res.status, 401)
  }
  assert.equal((await handle(post(JSON.parse(raw)), { ...c.deps, secret: '' })).status, 401)
  assert.equal(c.llamadas.length, 0)
})

test('WA-9 ATK: the subscription check answers only with the right verify token', async () => {
  const { deps } = chat({ paseos: [] })
  const g = (q, d = deps) => handle(new Request('https://fn/w?' + q, { method: 'GET' }), d)
  const ok = await g('hub.mode=subscribe&hub.verify_token=tok&hub.challenge=123')
  assert.equal(ok.status, 200)
  assert.equal(await ok.text(), '123')
  assert.equal((await g('hub.mode=subscribe&hub.verify_token=mal&hub.challenge=123')).status, 403)
  assert.equal((await g('hub.mode=subscribe&hub.challenge=123')).status, 403)
  assert.equal((await g('hub.mode=subscribe&hub.verify_token=&hub.challenge=1', { ...deps, verifyToken: '' })).status, 403)
})

test('WA-10 the walks go to the database by id, with the sender, the day of the message and the reasons', async () => {
  const c = chat({ paseos: DIA })
  await c.escribe('Salieron Nala y Ruffo. Mora no (mudanza). Toby no sé')
  assert.deepEqual(c.llamadas.map(([fn]) => fn), ['whatsapp_contexto', 'whatsapp_asistencia'])
  assert.deepEqual(c.llamadas[0][1], { p_numero: NUMERO, p_de: TEL, p_fecha: '2026-12-25' })
  assert.deepEqual(c.llamadas[1][1], { p_numero: NUMERO, p_de: TEL, p_wamid: 'wamid.1', p_fecha: '2026-12-25',
    p_si: ['Nala 08:00', 'Ruffo 08:00'], p_no: [{ id: 'Mora 08:00', motivo: 'mudanza' }], p_pregunta: ['Toby 10:00'] })
})

test('WA-11 ATK: a stranger gets no reply at all, whatever he writes', async () => {
  const c = chat({ paseos: DIA })
  const deps = { ...c.deps, rpc: async () => ({ estado: 'desconocido' }) }
  for (const m of [{ type: 'text', text: { body: 'salieron todos' } }, { type: 'text', text: { body: 'hola' } }, { type: 'audio', audio: { id: 'a' } }]) {
    assert.equal((await handle(post(sobre({ from: TEL, id: 'w', timestamp: marca('2026-12-25', '12:00'), ...m })), deps)).status, 200)
  }
  assert.equal(c.enviados.length, 0)
})

test('WA-12 a client naming weekdays is stored as a request, with his dogs also misspelt; the rest is ignored and nobody is answered', async () => {
  const c = chat({ paseos: [], perros: ['Ruffo'], equipo: false })
  await c.escribe('Hola! me sacas a Rufo el lunes en la mañana?')
  for (const t of ['gracias!!', 'hola', 'Ruffo salió hoy', 'rufi es Ruffo']) await c.escribe(t)
  const otras = c.llamadas.filter(([fn]) => fn !== 'whatsapp_contexto')
  assert.equal(otras.length, 1)
  assert.equal(otras[0][0], 'whatsapp_solicitud')
  assert.equal(otras[0][1].p_texto, 'hola me sacas a rufo el lunes en la manana ruffo')
  assert.deepEqual(otras[0][1].p_plan, { dias: [{ dia: 1, franjas: ['m'] }], hora: null })
  assert.equal(c.enviados.length, 0)
})

test('WA-13 the key phrase typed in the app to a client confirms; other talk with clients does not even reach the database', async () => {
  const c = chat({ paseos: DIA })
  for (const t of ['¿Te programo el lunes?', 'Hola Ana!', 'Nala salió feliz hoy', 'Toby no salió, estaba lloviendo']) await c.teclea(t)
  assert.equal(c.llamadas.length, 0)
  await c.teclea('De una, ya te programo a rufo esos días a las 8am')
  assert.deepEqual(c.llamadas.at(-1), ['whatsapp_confirmar', { p_numero: NUMERO, p_wamid: 'wamid.5', p_ts: Number(marca('2026-12-25', '12:00')), p_para: TEL,
    p_texto: 'de una ya te programo a rufo esos dias a las 8am ruffo', p_plan: { dias: [], hora: '08:00' } }])
  assert.equal(c.enviados.length, 0)
})

test('WA-14 a list with headings typed in the app is recorded as the business, and what is not clear goes to the bell', async () => {
  const c = chat({ paseos: DIA })
  await c.teclea('Grupo 2: Gaia, Tobi, Pepa\nNo salió: Mora (viaje)')
  const [fn, a] = c.llamadas.at(-1)
  assert.equal(fn, 'whatsapp_asistencia')
  assert.deepEqual([a.p_de, a.p_dudas], [null, ['Pepa']])
  assert.equal(c.estado(), 'Nala:- Ruffo:- Mora:no(viaje) Gaia:si Toby:si')
  assert.equal(c.enviados.length, 0)
})

test('WA-15 a database failure answers 500 so Meta retries; a photo without a caption, a sticker or a reaction is skipped', async () => {
  for (const falla of ['whatsapp_contexto', 'whatsapp_asistencia']) {
    const c = chat({ paseos: DIA }), rpc = async (fn, a) => { if (fn === falla) throw new Error('down'); return c.deps.rpc(fn, a) }
    const res = await handle(post(sobre({ from: TEL, id: 'w', timestamp: marca('2026-12-25', '12:00'), type: 'text', text: { body: 'salió Nala' } })), { ...c.deps, rpc })
    assert.deepEqual([res.status, c.enviados.length], [500, 0], falla)
  }
  const c = chat({ paseos: DIA })
  for (const type of ['image', 'sticker', 'reaction', 'location', 'unsupported']) assert.equal((await c.manda({ from: TEL, id: 'w', type, [type]: {} })).status, 200)
  assert.equal(c.llamadas.length, 0)
})

test('WA-16 a dog that is not clear is asked with buttons, and the tap records it; nothing is recorded before', async () => {
  const c = chat({ paseos: DIA })
  const r = await c.escribe('Nala y Ruffo salieron, Toby creo que no')
  assert.match(r.texto, /\n\n¿Toby salió hoy\?$/)
  assert.deepEqual(r.botones, [['Salió', '2026-12-25 toby salió'], ['No salió', '2026-12-25 toby no salió']])
  assert.equal(c.estado(), 'Nala:si Ruffo:si Mora:- Gaia:- Toby:-')
  assert.match((await c.toca(r.botones[1])).texto, /^❌ No salió hoy: Toby\./)
  assert.equal(c.estado(), 'Nala:si Ruffo:si Mora:- Gaia:- Toby:no')
})

test('WA-17 a reply Meta refuses (free tier used up, token expired) keeps the record and does not ask for a retry', async () => {
  const c = chat({ paseos: DIA })
  const res = await handle(post(sobre({ from: TEL, id: 'w', timestamp: marca('2026-12-25', '12:00'), type: 'text', text: { body: 'salió Nala' } })),
    { ...c.deps, sendText: async () => { throw new Error('refused') } })
  assert.equal(res.status, 200)
  assert.equal(c.estado(), 'Nala:si Ruffo:- Mora:- Gaia:- Toby:-')
})

test('WA-18 the question can be answered by writing: "sí", "no, estaba cojo" or who was missing; names alone are asked again, not guessed', async () => {
  const pregunta = 'Salió Nala; no sé si Gaia y Toby'
  for (const [respuesta, estado] of [['sí', 'Gaia:si Toby:si'], ['salieron', 'Gaia:si Toby:si'], ['no, ninguno', 'Gaia:no Toby:no'], ['solo faltó Toby', 'Gaia:si Toby:no'],
    ['faltó tobi', 'Gaia:si Toby:no'], ['Toby', 'Gaia:- Toby:-'], ['Gaia y Toby', 'Gaia:- Toby:-'], ['Toby no, estaba cojo', 'Gaia:si Toby:no(estaba cojo)'], ['Toby sí', 'Gaia:- Toby:si']]) {
    const c = chat({ paseos: DIA })
    const r = await c.escribe(pregunta)
    assert.match(r.texto, /¿Salieron hoy Gaia y Toby\? Si solo faltó alguno, escríbeme «faltó» y su nombre\.$/)
    assert.deepEqual(r.botones.map((b) => b[0]), ['Salieron todos', 'No salió ninguno'])
    await c.escribe(respuesta)
    assert.equal(c.estado(), 'Nala:si Ruffo:- Mora:- ' + estado, respuesta)
  }
  // With nothing asked, the same words record nothing.
  for (const t of ['sí', 'no, ninguno', 'Toby', 'salieron']) {
    const c = chat({ paseos: DIA })
    await c.escribe(t)
    assert.equal(c.estado(), 'Nala:- Ruffo:- Mora:- Gaia:- Toby:-', t)
  }
})

test('WA-19 "ya terminamos" and "todo listo" do not say who: it asks for the walks that are due, not for the later ones', async () => {
  const c = chat({ paseos: DIA })
  const r = await c.escribe('ya terminamos', '09:00')
  assert.match(r.texto, /^¿Salieron hoy Nala, Ruffo y Mora\?/)
  await c.toca(r.botones[0], '09:01')
  assert.equal(c.estado(), 'Nala:si Ruffo:si Mora:si Gaia:- Toby:-')
  assert.equal((await c.escribe('todos salieron', '09:05')).texto, 'No me falta nada por marcar hasta ahora.')
  assert.match((await c.escribe('todo listo jefe', '11:00')).texto, /^¿Salieron hoy Gaia y Toby\?/)
})

test('WA-20 it learns nicknames, asks for the dog it had not recognised, and uses them from then on', async () => {
  const c = chat({ paseos: DIA })
  assert.match((await c.escribe('Salieron Nala y el flaco')).texto, /No encontré entre los paseos de hoy: «flaco»\. Si es un apodo, escríbeme «flaco es» y el nombre del perro\./)
  const r = await c.escribe('el flaco es Toby')
  assert.equal(r.texto, 'Anotado: «flaco» es Toby.\n¿Toby salió hoy?')
  await c.escribe('sí')
  assert.equal(c.estado(), 'Nala:si Ruffo:- Mora:- Gaia:- Toby:si')
  await c.escribe('la gorda es Gaia\nmono = Ruffo')
  await c.escribe('la gorda no salió, mono sí')
  assert.equal(c.estado(), 'Nala:si Ruffo:si Mora:- Gaia:no Toby:si')
  // An everyday word is the nickname only where a name goes.
  const d = chat({ paseos: DIA, apodos: [{ apodo: 'gorda', perro: 'Gaia' }] })
  await d.escribe('Nala salió, está muy gorda')
  assert.equal(d.estado(), 'Nala:si Ruffo:- Mora:- Gaia:- Toby:-')
})

test('WA-21 a nickname is never a word of the attendance, a question or the name of another dog', async () => {
  const ctx = { perros: ['Toby', 'Nala'], paseos: [] }
  for (const t of ['la que no salió es Nala', 'el enfermo es Toby', 'hoy es Toby', '¿rufi es Toby?', 'quién es Toby', 'Nala es mi favorita', 'la mamá de Toby es Nala', 'ab es Toby']) {
    assert.equal(leerApodos(t, ctx), null, t)
  }
  assert.deepEqual(leerApodos('perdón, rufi es tobi', ctx), [{ apodo: 'rufi', perro: 'Toby' }])
  assert.match((await chat({ paseos: DIA }).escribe('nala es toby')).texto, /No puedo guardar «nala»/)
})

test('WA-22 what the bot recorded is corrected by writing again; what was marked in the app or is already charged is not touched', async () => {
  const c = chat({ paseos: [walk('Nala', 'Norte', '08:00'), walk('Ruffo', 'Norte', '08:00', { estado: 'finalizado', app: true }), walk('Mora', 'Norte', '08:00', { estado: 'finalizado', cobrado: true })] })
  await c.escribe('Nala salió')
  const r = await c.escribe('me equivoqué, Nala no salió porque llovía')
  assert.equal(r.texto, '❌ No salió hoy: Nala (llovía).')
  assert.match((await c.escribe('Ruffo y Mora no salieron')).texto, /^No cambié a Ruffo y Mora: ya tienen otra marca en la app\./)
  assert.equal(c.estado(), 'Nala:no(llovía) Ruffo:si Mora:si')
})

test('WA-23 a message about yesterday is recorded yesterday; older days are not', async () => {
  const c = chat({ paseos: [walk('Nala', 'Norte', '08:00', { fecha: '2026-12-24' }), { ...walk('Nala', 'Norte', '08:00'), id: 'hoy' }] })
  assert.match((await c.escribe('ayer Nala no salió, estaba de viaje')).texto, /^❌ No salió ayer: Nala \(estaba de viaje\)\./)
  assert.equal(c.estado(), 'Nala:no(estaba de viaje) Nala:-')
  assert.match((await c.escribe('el miércoles Nala no salió')).texto, /Solo registro lo de hoy y lo de ayer\./)
  assert.match((await c.escribe('Nala salió hoy, ayer no')).texto, /✅ Salió hoy: Nala\.\nLo de ayer no lo registré/)
})

test('WA-24 a button of yesterday answers for yesterday; an older one says that it is too late', async () => {
  const c = chat({ paseos: [walk('Nala', 'Norte', '08:00', { fecha: '2026-12-24' }), { ...walk('Nala', 'Norte', '08:00'), id: 'hoy' }] })
  assert.match((await c.toca(['No salió', '2026-12-24 nala no salió'], '07:00')).texto, /^❌ No salió ayer: Nala\./)
  assert.equal(c.estado(), 'Nala:no Nala:-')
  const vieja = await handle(post(sobre({ from: TEL, id: 'w', timestamp: marca('2026-12-25', '07:00'), type: 'interactive', interactive: { button_reply: { id: '2026-12-20 nala salió', title: 'Salió' } } })),
    { ...c.deps, rpc: async () => ({ estado: 'fuera_de_ventana' }) })
  assert.equal(vieja.status, 200)
  assert.match(c.enviados.at(-1).texto, /^Esa pregunta ya venció/)
})

test('WA-25 a dog with two walks: it asks which one, by its hour', async () => {
  const c = chat({ paseos: [walk('Nala', 'Norte', '08:00'), walk('Nala', 'Tarde', '16:00')] })
  const r = await c.escribe('Salió Nala', '17:00')
  assert.match(r.texto, /Nala tiene 2 paseos hoy: ¿el de las 08:00 o el de las 16:00\?/)
  await c.toca(r.botones[1], '17:01')
  assert.equal(c.estado(), 'Nala:- Nala:si')
  await c.escribe('Nala de las 8 no salió', '17:02')
  assert.equal(c.estado(), 'Nala:no Nala:si')
  // Two dogs with the same name at the same hour cannot be told apart in the chat.
  const d = chat({ paseos: [walk('Rocky', 'Norte', '08:00'), { ...walk('Rocky', 'Sur', '08:00'), id: 'otro' }] })
  const s = await d.escribe('Rocky salió')
  assert.match(s.texto, /Hay más de un paseo de Rocky a la misma hora: márcalo en la app/)
  assert.deepEqual([s.botones, d.estado()], [[], 'Rocky:- Rocky:-'])
})

test('WA-26 voice notes get an answer, captions are read, "hola" explains how to write', async () => {
  const c = chat({ paseos: DIA })
  assert.match((await c.manda({ from: TEL, id: 'a1', timestamp: marca('2026-12-25', '12:00'), type: 'audio', audio: { id: 'x' } })).texto, /no entiendo notas de voz/)
  await c.manda({ from: TEL, id: 'a2', timestamp: marca('2026-12-25', '12:00'), type: 'image', image: { id: 'x', caption: 'Nala y Ruffo salieron felices' } })
  assert.equal(c.estado(), 'Nala:si Ruffo:si Mora:- Gaia:- Toby:-')
  for (const t of ['Hola', 'Buenos días', 'ayuda']) assert.match((await c.escribe(t)).texto, /^Escríbeme quién salió y quién no/, t)
})

test('WA-27 a message Meta delivers twice is recorded and answered once', async () => {
  const c = chat({ paseos: DIA })
  const m = { from: TEL, id: 'w', timestamp: marca('2026-12-25', '12:00'), type: 'text', text: { body: 'salió Nala' } }
  assert.deepEqual([(await c.manda(m)).veces, (await c.manda(m)).veces], [1, 0])
})

test('WA-28 Meta\'s limits for buttons are kept; without buttons the text still says how to answer', async () => {
  const largos = Array.from({ length: 20 }, (_, i) => walk('Bartolomeo Francisco ' + 'abcdefghijklmnopqrst'[i].repeat(3), 'Norte', '08:00'))
  const c = chat({ paseos: largos })
  const r = await c.escribe('ya terminamos')
  assert.deepEqual(r.botones, [], 'a button id over 256 characters was sent')
  assert.match(r.texto, /Si solo faltó alguno, escríbeme «faltó» y su nombre/)
  for (const n of [1, 2, 3]) {
    const d = chat({ paseos: largos.slice(0, n) }), b = (await d.escribe('ya terminamos')).botones
    assert.equal(b.length, 2)
    for (const [titulo, id] of b) assert.ok(titulo.length <= 20 && id.length <= 256)
  }
  const t = chat({ paseos: ['07:00', '09:00', '11:00', '15:00'].map((h) => walk('Nala', 'Norte', h)) })
  assert.deepEqual((await t.escribe('Nala salió', '18:00')).botones, [], 'four options do not fit in three buttons')
})

test('WA-29 ATK: a button id made up by hand is only text: it reaches the sender\'s own walks and nothing else', async () => {
  const c = chat({ paseos: DIA, solo: true, perros: ['Duque'] })
  const r = await c.toca(['Salió', '2026-12-25 duque salió'])
  assert.match(r.texto, /^No encontré entre los paseos de hoy: «Duque»\. Si es un apodo/)
  // A walker is told the same of a dog of another walker and of one that does not exist.
  assert.equal(r.texto.replace(/Duque/g, 'X'), (await c.escribe('Pepon salió')).texto.replace(/Pepon/g, 'X'))
  await c.toca(['x', "2026-12-25 '; drop table perros; --"])
  assert.equal(c.estado(), 'Nala:- Ruffo:- Mora:- Gaia:- Toby:-')
})

test('WA-30 a long list of what is missing is cut, and a huge message does not hang the function', async () => {
  const letra = (n) => String.fromCharCode(97 + n)
  const c = chat({ paseos: Array.from({ length: 30 }, (_, i) => walk(`Can${letra(i % 26)}${letra(Math.floor(i / 26))}rro`, 'Norte', '08:00')).concat(walk('Nala', 'Norte', '08:00')) })
  const r = await c.escribe('Nala salió')
  assert.equal(r.texto.match(/Me faltan por marcar: ([^.]+)\./)[1].split(/, | y /).length, 13)
  assert.match(r.texto, /18 más/)
  const antes = Date.now()
  await c.escribe('Nala salió '.repeat(20000))
  await c.escribe(Array.from({ length: 900 }, (_, i) => 'xkqwvz'[i % 6] + (i * 7919).toString(36)).join(' '))      // every word unknown: the slowest case
  assert.ok(Date.now() - antes < 3000, `${Date.now() - antes} ms`)
})

test('WA-31 a misspelt "no" is never read as a yes: it asks', async () => {
  for (const t of ['Nala n salió', 'mo salió Nala', 'Nala bo salió', 'Nala np', 'o alcancé a sacar a Nala', 'o: Nala']) {
    const c = chat({ paseos: DIA })
    assert.match((await c.escribe(t)).texto, /¿Nala salió hoy\?$/, t)
    assert.equal(c.estado(), 'Nala:- Ruffo:- Mora:- Gaia:- Toby:-', t)
  }
})

test('WA-32 whole outings by name or number; with a name or a number that does not fit it asks instead of recording everybody', async () => {
  for (const [t, estado] of [['salieron todos los del 2', 'Nala:- Ruffo:- Mora:- Gaia:si Toby:si'], ['salieron los 2 del sur', 'Nala:- Ruffo:- Mora:- Gaia:si Toby:si'],
    ['el 1 completo, del 2 faltó Toby', 'Nala:si Ruffo:si Mora:si Gaia:- Toby:no'], ['la ruta sur no salió por la lluvia', 'Nala:- Ruffo:- Mora:- Gaia:no(la lluvia) Toby:no(la lluvia)'],
    ['salieron los 3 del sur', 'Nala:- Ruffo:- Mora:- Gaia:- Toby:-'], ['todos menos Nala y ola', 'Nala:no Ruffo:- Mora:- Gaia:- Toby:-'], ['todos menos Nala y Pepa', 'Nala:no Ruffo:- Mora:- Gaia:- Toby:-']]) {
    const c = chat({ paseos: DIA })
    await c.escribe(t)
    assert.equal(c.estado(), estado, t)
  }
})

test('WA-33 a dog that is only mentioned is asked once: not before its hour, nor when it is already marked', async () => {
  const c = chat({ paseos: DIA })
  assert.equal((await c.escribe('Toby está feliz', '09:00')).texto, null)
  assert.match((await c.escribe('Toby está feliz')).texto, /¿Toby salió hoy\?$/)
  await c.escribe('sí')
  for (const t of ['Toby está feliz', 'Toby']) assert.equal((await c.escribe(t)).texto, null, t)
})

test('WA-34 a correction inside the same message: the last thing said counts and the first is asked', async () => {
  const c = chat({ paseos: DIA })
  assert.match((await c.escribe('Salió Nala. No, mentira, salió Ruffo')).texto, /¿Nala salió hoy\?$/)
  assert.equal(c.estado(), 'Nala:- Ruffo:si Mora:- Gaia:- Toby:-')
})
