// whatsapp-webhook (docs/sdd/TASK-031.md). Meta calls it for every message the business's number receives (field
// "messages") and, with coexistence, for every message the business types in the WhatsApp Business app (field
// "smb_message_echoes"). Accepted only with Meta's signature: X-Hub-Signature-256 = "sha256=" + HMAC-SHA256 hex of the
// raw body with the App Secret. GET answers Meta's subscription check (hub.verify_token). Pure for node:test.
//   inbound  from the team (owner, office, walker)  -> who went out and who did not, or a nickname; one reply
//   inbound  from a client who names weekdays       -> rpc.solicitud (the client's request), no reply
//   echo     a list with headings ("Grupo 1: …")    -> rpc.asistencia as the owner
//   echo     the key phrase ("te programo")         -> rpc.confirmar (request + confirmation = schedule)
import { ABIERTO, leerApodos, leerAsistencia, perrosEn } from './asistencia.js'
import { esConfirmacion, norm, parsePlan } from './parser.js'

const enc = new TextEncoder()

async function hmacHex(secret, text) {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(text)))
  return [...sig].map((b) => b.toString(16).padStart(2, '0')).join('')
}

function same(a, b) {
  if (a.length !== b.length) return false
  let d = 0
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return d === 0
}

const bogota = (ms) => new Date(ms - 5 * 36e5).toISOString()                   // Colombia has no daylight saving time
const ayerDe = (dia) => new Date(Date.parse(dia) - 864e5).toISOString().slice(0, 10)
const lista = (xs) => (xs.length > 1 ? `${xs.slice(0, -1).join(', ')} y ${xs.at(-1)}` : xs.join())
const cita = (t) => `«${t.trim().slice(0, 60)}»`

const AYUDA = `Escríbeme quién salió y quién no, como te quede fácil. Por ejemplo:
Salieron Nala, Ruffo y Toby. Mora no, estaba enferma.
También sirve por grupos, o «todos menos Mora». Si me equivoco, escríbelo bien y lo corrijo.
Para enseñarme un apodo: «la gorda es Nala».`
const PIDE_AYUDA = /^(hola|buenas|buenos dias|buenas (tardes|noches)|ayuda|menu|como funciona(s)?|que (haces|puedes hacer))$/
// An answer with no name is about the dogs the bot has just asked for.
const CONTESTA = /^(si+|sip|claro|correcto|exacto|no+|nop|tod[oa]s|ningun[oa]|amb[oa]s|ni un[oa]|salio|salieron)\b/

// The walks that are due and nobody has marked, apart from those in the message.
const sinMarcar = (r, ctx, hora) => {
  const dichos = [...r.si, ...r.no, ...r.dudas].map((x) => x.paseo.id).concat(r.varios.flatMap((v) => v.paseos.map((p) => p.id)))
  return ctx.paseos.filter((p) => ABIERTO.has(p.estado) && p.hora <= hora && !dichos.includes(p.id))
}

// The one reply to a report: what was recorded, what was not and why, what is missing, and what is not clear, with buttons if it
// is a single question. The id of a button is the answer written out with its day ("2026-12-25 luna no salió"), read like any
// other message. Meta's limits: 3 buttons, titles of 20 characters, ids of 256, 1,024 of text with buttons.
export function respuesta(r, db, ctx, { fecha, cuando = 'hoy', hora = '23:59' }) {
  const varias = (p) => ctx.paseos.filter((q) => q.perro === p.perro).length > 1
  const nombre = (p) => p.perro + (varias(p) ? ` de las ${p.hora}` : '')
  const visto = (x) => nombre(x.paseo) + (x.parecido ? ` (${cita(x.parecido)})` : '')
  const boton = (titulo, ps, fin) => [titulo.slice(0, 20), `${fecha} ${lista(ps.map((p) => norm(p.perro) + (varias(p) ? ` de las ${p.hora}` : '')))} ${fin}`]
  const si = r.si.filter((x) => db.si.includes(x.paseo.id)), no = r.no.filter((x) => db.no.includes(x.paseo.id))
  const igual = [...r.si, ...r.no].filter((x) => db.igual.includes(x.paseo.id)), faltan = sinMarcar(r, ctx, hora).map(nombre)
  const l = [], preguntas = []

  if (si.length) l.push(`✅ ${si.length > 1 ? 'Salieron' : 'Salió'} ${cuando}: ${lista(si.map(visto))}.`)
  if (no.length) l.push(`❌ No ${no.length > 1 ? 'salieron' : 'salió'} ${cuando}: ${lista(no.map((x) => visto(x) + (x.motivo ? ` (${x.motivo})` : '')))}.`)
  if (igual.length) l.push(`No cambié a ${lista(igual.map((x) => nombre(x.paseo)))}: ya tiene${igual.length > 1 ? 'n' : ''} otra marca en la app. Si está mal, corrígelo allá.`)
  // The same words for a dog with no walk and for one that does not exist: a walker is not told which dogs he does not walk.
  const ajenos = [...r.sinPaseo, ...r.raros], apodo = (ctx.solo ? ajenos : r.raros).find((t) => /^\D{3,40}$/.test(t) && !/^grupo/i.test(t))
  if (ajenos.length) l.push(`No encontré entre los paseos de ${cuando}: ${lista(ajenos.map(cita))}.${apodo ? ` Si es un apodo, escríbeme «${apodo.trim()} es» y el nombre del perro.` : ''}`)
  if (r.fuera.includes('otro')) l.push('Solo registro lo de hoy y lo de ayer.')
  else if (cuando === 'hoy' && r.fuera.includes('ayer')) l.push('Lo de ayer no lo registré: escríbemelo en otro mensaje.')

  const dudas = r.dudas.map((x) => x.paseo)
  if (dudas.length === 1) preguntas.push({ t: `¿${visto(r.dudas[0])} salió ${cuando}?`, b: [boton('Salió', dudas, 'salió'), boton('No salió', dudas, 'no salió')] })
  if (dudas.length > 1) {
    preguntas.push({ t: `¿Salieron ${cuando} ${lista(r.dudas.map(visto))}? Si solo faltó alguno, escríbeme «faltó» y su nombre.`,
      b: [boton('Salieron todos', dudas, 'salieron'), boton('No salió ninguno', dudas, 'no salieron')] })
  }
  for (const v of r.varios) {
    const perros = [...new Set(v.paseos.map((p) => p.perro))], opciones = v.paseos.map((p) => (perros.length > 1 ? nombre(p) : p.hora))
    if (new Set(opciones).size < opciones.length) l.push(`Hay más de un paseo de ${lista(perros)} a la misma hora: márcalo en la app.`)
    else {
      const claro = v.pol === 'si' || v.pol === 'no'
      preguntas.push({
        t: `${perros.length > 1 ? `¿${v.texto ? `Quién es ${cita(v.texto)}` : 'De quién hablas'}: ${opciones.join(' o ')}?` : `${perros[0]} tiene ${opciones.length} paseos ${cuando}: ¿el de las ${opciones.join(' o el de las ')}?`}${claro ? '' : ' Escríbeme cuál y si salió.'}`,
        b: claro ? v.paseos.map((p, i) => boton(opciones[i], [p], v.pol === 'si' ? 'salió' : 'no salió')) : [],
      })
    }
  }
  if (faltan.length) l.push(`Me falta${faltan.length > 1 ? 'n' : ''} por marcar: ${lista(faltan.length > 12 ? [...faltan.slice(0, 12), `${faltan.length - 12} más`] : faltan)}.`)
  if (!l.length && !preguntas.length) l.push(`No me falta nada por marcar ${cuando === 'hoy' ? 'hasta ahora' : 'de ayer'}.`)

  const texto = [l.join('\n'), ...preguntas.map((p) => p.t)].filter(Boolean).join('\n\n')
  const b = preguntas.length === 1 ? preguntas[0].b : []
  const caben = b.length < 4 && texto.length <= 1024 && b.every((x) => x[1].length <= 256) && new Set(b.map((x) => x[0])).size === b.length
  return { texto: texto.slice(0, 4096), botones: caben ? b : [] }
}

export async function handle(req, { secret, verifyToken, rpc, sendText }) {
  const url = new URL(req.url)
  if (req.method === 'GET') {
    const ok = verifyToken && url.searchParams.get('hub.mode') === 'subscribe'
      && same(url.searchParams.get('hub.verify_token') ?? '', verifyToken)
    return ok ? new Response(url.searchParams.get('hub.challenge') ?? '', { status: 200 }) : new Response('', { status: 403 })
  }
  if (req.method !== 'POST') return new Response('', { status: 405 })
  const raw = await req.text()
  const firma = (req.headers.get('x-hub-signature-256') ?? '').toLowerCase()
  if (!secret || !firma.startsWith('sha256=') || !same(firma.slice(7), await hmacHex(secret, raw))) {
    return new Response('', { status: 401 })
  }
  let body
  try { body = JSON.parse(raw) } catch { return new Response('', { status: 400 }) }

  // A failed call answers 500 so Meta retries; what was recorded is not repeated (one record per message id).
  let fallo = false
  const llamar = (fn, args) => rpc(fn, args).catch(() => { fallo = true; return null })
  const cuandoFue = (m) => (Number(m.timestamp) || Date.now() / 1000) * 1000
  // "todos" reaches the walks that start up to 15 minutes after the message.
  const limite = (ms, fecha) => { const f = bogota(ms + 9e5); return f.slice(0, 10) === fecha ? f.slice(11, 16) : '23:59' }
  // The names as written plus the dogs recognised in them, also misspelt.
  const nombres = (texto, ctx) => [norm(texto), ...perrosEn(texto, ctx).map(norm)].join(' ')

  async function entrante(numero, m) {
    const texto = m.text?.body ?? m.interactive?.button_reply?.id ?? m.image?.caption ?? m.video?.caption
    if (typeof texto !== 'string' && m.type !== 'audio') return
    const ms = cuandoFue(m), hoy = bogota(ms).slice(0, 10)
    let [, dia = hoy, dicho = texto ?? ''] = texto?.match(/^(\d{4}-\d\d-\d\d)\s+(.*)$/s) ?? []
    dicho = dicho.slice(0, 4000)
    const quien = { p_numero: numero, p_de: m.from }
    const di = (t, botones = []) => sendText(numero, m.from, t, botones).catch(() => {})
    let ctx = await llamar('whatsapp_contexto', { ...quien, p_fecha: dia })
    if (ctx?.estado === 'fuera_de_ventana' && m.interactive) return di('Esa pregunta ya venció: solo registro lo de hoy y lo de ayer. Corrígelo en la app.')
    if (ctx?.estado !== 'ok') return
    if (!ctx.equipo) {
      const plan = parsePlan(dicho)
      if (plan.dias.length) await llamar('whatsapp_solicitud', { ...quien, p_wamid: m.id, p_ts: Math.floor(ms / 1000), p_texto: nombres(dicho, ctx), p_plan: plan })
      return
    }
    if (!dicho) return di('Todavía no entiendo notas de voz. Escríbeme quién salió y quién no.')
    if (PIDE_AYUDA.test(norm(dicho))) return di(AYUDA)

    let fecha = dia, r
    const saludo = []
    const apodos = leerApodos(dicho, ctx)
    if (apodos) {
      // The dog just named had probably been reported by its nickname: asks for it if its walk is due and open.
      r = { si: [], no: [], dudas: [], raros: [], varios: [], sinPaseo: [], fuera: [] }
      const abiertos = sinMarcar(r, ctx, limite(ms, fecha))
      for (const a of apodos) {
        const e = (await llamar('whatsapp_apodo', { ...quien, p_apodo: a.apodo, p_perro: a.perro }))?.estado
        if (!e) return
        if (e === 'ok') r.dudas.push(...abiertos.filter((p) => p.perro === a.perro).map((paseo) => ({ paseo })))
        saludo.push(e === 'ok' ? `Anotado: ${cita(a.apodo)} es ${a.perro}.`
          : e === 'varios_perros' ? `Hay más de un ${a.perro}: no puedo guardar ese apodo.`
          : e === 'sin_perro' ? `No encontré a ${cita(a.perro)} entre tus perros.` : `No puedo guardar ${cita(a.apodo)}: elige otro apodo.`)
      }
      if (!r.dudas.length) return di(saludo.join('\n'))
    } else {
      const pedidos = ctx.paseos.filter((p) => ctx.pregunta?.includes(p.id) && ABIERTO.has(p.estado))
      if (pedidos.length && CONTESTA.test(norm(dicho)) && !perrosEn(dicho, ctx).length) dicho = `${lista(pedidos.map((p) => norm(p.perro)))}: ${dicho}`
      r = leerAsistencia(dicho, { ...ctx, hoy: dia }, limite(ms, fecha))
      if (!r) return
      // Asked for Toby and Ruffo ("si solo faltó alguno, escríbeme…"), "faltó Toby" says that Ruffo went out.
      if (pedidos.length > 1 && r.no.length && ![r.si, r.dudas, r.varios, r.raros, r.sinPaseo, r.fuera].some((x) => x.length) && r.no.every((x) => pedidos.includes(x.paseo))) {
        r.si = pedidos.filter((p) => !r.no.some((x) => x.paseo === p)).map((paseo) => ({ paseo }))
      }
      const vacio = () => ![r.si, r.no, r.dudas, r.varios].some((x) => x.length)
      if (r.fuera.includes('ayer') && vacio()) {                                 // the whole message is about yesterday
        const ayer = await llamar('whatsapp_contexto', { ...quien, p_fecha: ayerDe(dia) })
        if (!ayer) return
        if (ayer.estado === 'ok') { ctx = ayer; fecha = ayerDe(dia); r = leerAsistencia(dicho, { ...ctx, hoy: dia, dia: 'ayer' }) ?? r } else r.fuera.push('otro')
      }
      // "ya terminé": it says that they went out, but not who.
      if (vacio() && ![r.raros, r.sinPaseo, r.fuera.filter((f) => f !== 'hoy')].some((x) => x.length)) r.dudas = sinMarcar(r, ctx, limite(ms, fecha)).map((paseo) => ({ paseo }))
    }
    const db = await llamar('whatsapp_asistencia', { ...quien, p_wamid: m.id, p_fecha: fecha, p_si: r.si.map((x) => x.paseo.id),
      p_no: r.no.map((x) => ({ id: x.paseo.id, motivo: x.motivo })), p_pregunta: r.dudas.map((x) => x.paseo.id) })
    if (db?.estado !== 'ok') return
    const { texto: t, botones } = respuesta(r, db, apodos ? { ...ctx, paseos: ctx.paseos.filter((p) => r.dudas.some((x) => x.paseo === p)) } : ctx,
      { fecha, cuando: fecha === hoy ? 'hoy' : fecha === ayerDe(hoy) ? 'ayer' : `el ${fecha.slice(8)}/${fecha.slice(5, 7)}`, hora: limite(ms, fecha) })
    await di([...saludo, t].join('\n'), botones)
  }

  // What the business types in its own app is mostly talk with its clients: only lists with headings and the key phrase count, and
  // nobody is answered; what is not clear goes to the bell.
  async function eco(numero, e) {
    const texto = e.text.body.slice(0, 4000), confirma = e.to && esConfirmacion(texto)
    if (!confirma && !texto.includes(':')) return
    const ms = cuandoFue(e), dia = bogota(ms).slice(0, 10)
    const ctx = await llamar('whatsapp_contexto', { p_numero: numero, p_de: null, p_fecha: dia })
    if (ctx?.estado !== 'ok') return
    const r = confirma ? null : leerAsistencia(texto, { ...ctx, hoy: dia }, limite(ms, dia))
    if (confirma) {
      await llamar('whatsapp_confirmar', { p_numero: numero, p_wamid: e.id, p_ts: Math.floor(ms / 1000), p_para: e.to, p_texto: nombres(texto, ctx), p_plan: parsePlan(texto) })
    } else if (r?.titulo && [r.si, r.no, r.varios, r.sinPaseo].some((x) => x.length)) {
      await llamar('whatsapp_asistencia', { p_numero: numero, p_wamid: e.id, p_de: null, p_fecha: dia, p_si: r.si.map((x) => x.paseo.id),
        p_no: r.no.map((x) => ({ id: x.paseo.id, motivo: x.motivo })),
        p_dudas: [...r.dudas.map((x) => x.paseo.perro), ...r.varios.flatMap((v) => v.perros), ...r.sinPaseo, ...r.raros] })
    }
  }

  for (const entry of body?.entry ?? []) {
    for (const ch of entry?.changes ?? []) {
      const v = ch?.value ?? {}
      const numero = v.metadata?.phone_number_id
      if (!numero) continue
      if (ch.field === 'messages') for (const m of v.messages ?? []) { if (m?.id && m.from) await entrante(numero, m) }
      if (ch.field === 'smb_message_echoes') for (const e of v.message_echoes ?? []) { if (e?.id && typeof e.text?.body === 'string') await eco(numero, e) }
    }
  }
  return new Response('', { status: fallo ? 500 : 200 })
}
