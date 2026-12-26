// The bot's webhook with a chat in memory: signed messages go in, the three RPCs of the team answer as
// 20261225100001_whatsapp_texto_libre.sql does (whatsapp-db.test.mjs checks the real ones against staging), and what the bot sends
// is returned. No network.
import { createHmac } from 'node:crypto'
import { handle } from '../../supabase/functions/whatsapp-webhook/handler.js'

export const SECRET = 'app-secret'
export const firmar = (raw, s = SECRET) => 'sha256=' + createHmac('sha256', s).update(raw).digest('hex')
export const post = (obj, sig) => {
  const raw = JSON.stringify(obj)
  return new Request('https://fn/whatsapp-webhook', { method: 'POST', body: raw, headers: { 'x-hub-signature-256': sig ?? firmar(raw) } })
}
export const NUMERO = 'PN1', TEL = '573001112233'
// 'HH:MM' in Bogotá of the chat's day, as Meta's timestamp.
export const marca = (dia, hora) => String(Date.parse(`${dia}T${hora}:00-05:00`) / 1000)
export const sobre = (mensaje, campo = 'messages') => ({ entry: [{ changes: [{ field: campo, value: {
  metadata: { phone_number_id: NUMERO }, [campo === 'messages' ? 'messages' : 'message_echoes']: [mensaje] } }] }] })

// paseos: [{ id, perro, grupo, hora, estado?, fecha?, app? (marked in the app), cobrado? }]
export function chat({ paseos, perros = [], apodos = [], solo = false, equipo = true, hoy = '2026-12-25' }) {
  const db = paseos.map((p) => ({ estado: 'programado', fecha: hoy, motivo: '', ...p })), saben = [...apodos], vistos = new Set(), llamadas = [], enviados = []
  let pregunta = [], n = 0
  const rpc = async (fn, a) => {
    llamadas.push([fn, a])
    if (fn === 'whatsapp_contexto') {
      if (!equipo) return { estado: 'ok', equipo: false, perros }
      return { estado: 'ok', equipo: true, solo, pregunta, apodos: saben.map((x) => ({ ...x })), perros: [...new Set([...db.map((p) => p.perro), ...perros])],
        paseos: db.filter((p) => p.fecha === a.p_fecha).map(({ id, perro, grupo, hora, estado }) => ({ id, perro, grupo, hora, estado })) }
    }
    if (fn === 'whatsapp_apodo') {
      if ([...db.map((p) => p.perro), ...perros].some((x) => x.toLowerCase() === a.p_apodo)) return { estado: 'apodo_invalido' }
      saben.unshift({ apodo: a.p_apodo, perro: a.p_perro })
      return { estado: 'ok' }
    }
    if (fn !== 'whatsapp_asistencia') return { estado: 'ok' }
    if (vistos.has(a.p_wamid)) return { estado: 'repetido' }
    vistos.add(a.p_wamid)
    const r = { estado: 'ok', si: [], no: [], igual: [] }
    for (const [id, estado, motivo = ''] of [...a.p_si.map((id) => [id, 'finalizado']), ...a.p_no.map((x) => [x.id, 'no_asistio', x.motivo])]) {
      const p = db.find((x) => x.id === id && x.fecha === a.p_fecha)
      if (!p) continue
      if (['programado', 'recibido', 'en_curso'].includes(p.estado) || (!p.app && !p.cobrado)) Object.assign(p, { estado, motivo: motivo || (p.estado === estado ? p.motivo : '') })
      else if (p.estado !== estado) { r.igual.push(id); continue }
      r[estado === 'finalizado' ? 'si' : 'no'].push(id)
    }
    pregunta = a.p_pregunta ?? []
    return r
  }
  const deps = { secret: SECRET, verifyToken: 'tok', rpc, sendText: async (numero, a, texto, botones = []) => { enviados.push({ numero, a, texto, botones }) } }
  const manda = async (mensaje, campo) => {
    const antes = enviados.length, res = await handle(post(sobre(mensaje, campo)), deps)
    return { status: res.status, ...(enviados[antes] ?? { texto: null, botones: [] }), veces: enviados.length - antes }
  }
  return {
    db, llamadas, enviados, deps, manda,
    escribe: (texto, hora = '12:00', dia = hoy) => manda({ from: TEL, id: 'wamid.' + ++n, timestamp: marca(dia, hora), type: 'text', text: { body: texto } }),
    toca: (boton, hora = '12:05', dia = hoy) => manda({ from: TEL, id: 'wamid.' + ++n, timestamp: marca(dia, hora), type: 'interactive',
      interactive: { type: 'button_reply', button_reply: { id: boton[1], title: boton[0] } } }),
    teclea: (texto, a = TEL, hora = '12:00') => manda({ from: '5730000', to: a, id: 'wamid.' + ++n, timestamp: marca(hoy, hora), type: 'text', text: { body: texto } }, 'smb_message_echoes'),
    // "Nala:si Toby:no(enfermo) Kira:-"
    estado: () => db.map((p) => `${p.perro}:${{ finalizado: 'si', no_asistio: 'no' + (p.motivo ? `(${p.motivo})` : '') }[p.estado] ?? '-'}`).join(' '),
  }
}
