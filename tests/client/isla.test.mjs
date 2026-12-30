// Byte's island (src/lib/isla.js): which outing it speaks of and what it says at a given minute.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { islaVista, salidasPaseador, diaCorto } from '../../src/lib/isla.js'
import { enIdioma } from './_idioma.mjs'

process.env.TZ = 'Asia/Tokyo' // the times are Colombian whatever the device says
const en = (dia, hora) => Date.parse(`${dia}T${hora.length === 5 ? hora + ':00' : hora}-05:00`)
const HOY = '2026-12-26', AHORA = en(HOY, '09:00')
let n = 0
const fila = (o) => ({ fecha: HOY, hora: '15:00', tipo: 'paseo', estado: 'programado', perro: 'Max', perroId: `p${++n}`, mensual: false, ...o })
const plano = (s) => s.replaceAll('\u00a0', ' ') // the text joins a number to its word ("12 min") so a line never ends in between
const ingles = await enIdioma('en', 'src/lib/isla.js')
const vista = (filas, ahora, lang = 'es') => { const v = (lang === 'en' ? ingles.islaVista : islaVista)(filas, ahora); return { aviso: plano(v.aviso), dice: plano(v.aviso || v.reposo) } }
const dice = (filas, ahora = AHORA) => vista(filas, ahora).dice
const aviso = (filas, ahora) => vista(filas, ahora).aviso
const NADA = 'Todo tranquilo por ahora.'

test('rest: the next outing with its day, whatever the order of the rows', () => {
  assert.equal(dice([fila()]), 'El paseo de Max es hoy a las 15:00')
  assert.equal(dice([fila({ fecha: '2026-12-27', hora: '08:00' })]), 'El paseo de Max es mañana a las 08:00')
  assert.equal(dice([fila({ fecha: '2027-01-04', hora: '08:30' })]), 'El paseo de Max es el lunes 4 de enero a las 08:30')
  assert.equal(dice([fila({ fecha: '2026-12-28', perro: 'Luna' }), fila({ hora: '16:00' }), fila({ hora: '08:00', perro: 'Kira' })]), 'El paseo de Max es hoy a las 16:00')
})

test('notice: from exactly 15 minutes before until the start, then the next outing', () => {
  const filas = [fila(), fila({ hora: '18:00', perro: 'Luna' })]
  assert.equal(aviso(filas, en(HOY, '14:44:59')), '')
  assert.equal(aviso(filas, en(HOY, '14:45')), 'El paseo de Max es en 15 min')
  assert.equal(aviso(filas, en(HOY, '14:48')), 'El paseo de Max es en 12 min')
  assert.equal(aviso(filas, en(HOY, '14:59:59')), 'El paseo de Max es en 1 min')
  for (const hora of ['15:00', '15:01']) assert.equal(dice(filas, en(HOY, hora)), 'El paseo de Luna es hoy a las 18:00', hora)
  assert.equal(dice([fila()], en(HOY, '15:00')), NADA)
})

test('midnight: the day and the countdown are those of Colombia', () => {
  const filas = [fila({ fecha: '2026-12-27', hora: '00:05' })]
  assert.equal(dice(filas, en(HOY, '23:30')), 'El paseo de Max es mañana a las 00:05')
  assert.equal(dice(filas, en(HOY, '23:55')), 'El paseo de Max es en 10 min')
  assert.equal(dice([fila({ fecha: '2026-12-27', hora: '08:00' })], en('2026-12-27', '00:00')), 'El paseo de Max es hoy a las 08:00')
})

test('never an outing that is over, started or cancelled, without a time, a product or a monthly charge', () => {
  assert.equal(dice([]), NADA)
  for (const estado of ['cancelado', 'finalizado', 'no_asistio', 'en_curso', 'recibido']) assert.equal(dice([fila({ estado })]), NADA, estado)
  for (const hora of ['', undefined, 'a las 3']) assert.equal(dice([fila({ hora })]), NADA, `hora ${hora}`)
  for (const tipo of ['comida', 'accesorio', '', undefined]) assert.equal(dice([fila({ tipo })]), NADA, `tipo ${tipo}`)
  assert.equal(dice([fila({ mensual: true })]), NADA)
  assert.equal(dice([fila({ fecha: '2026-12-25' })]), NADA)
})

test('several dogs at the same time, and other services', () => {
  const [max, luna, kira] = ['Max', 'Luna', 'Kira'].map((perro) => fila({ perro }))
  assert.equal(dice([max, luna], en(HOY, '14:50')), 'El paseo de Max y Luna es en 10 min')
  assert.equal(dice([max, luna, kira]), 'El paseo de Max y 2 más es hoy a las 15:00')
  assert.equal(dice([max, { ...max }]), 'El paseo de Max es hoy a las 15:00', 'the same dog twice')
  assert.equal(dice([max, fila()]), 'El paseo de Max y Max es hoy a las 15:00', 'two dogs with the same name')
  assert.equal(dice([fila({ tipo: 'bano' })]), 'El baño de Max es hoy a las 15:00')
  assert.equal(dice([max, { ...luna, tipo: 'guarderia' }]), 'La salida de Max y Luna es hoy a las 15:00')
})

test('a name is text, and a very long one is cut so the countdown is still read', () => {
  const xss = '<img src=x onerror=alert(1)>'
  assert.equal(dice([fila({ perro: xss })], en(HOY, '14:50')), 'El paseo de <img src=x onerror=aler… es en 10 min')
  const largo = dice([fila({ perro: '🐕'.repeat(200) }), fila({ perro: 'x'.repeat(200) })], en(HOY, '14:50'))
  assert.equal(largo, `El paseo de ${'🐕'.repeat(23)}… y ${'x'.repeat(23)}… es en 10 min`)
})

test('BP-1: the pill says when and never whom; the card also has the three outings after it', () => {
  const filas = [fila({ perro: 'Rex' }), fila({ hora: '16:00', perro: 'Luna' }), fila({ hora: '16:00', perro: 'Toby' }), fila({ hora: '17:00', perro: '<b>x</b>', tipo: 'bano' }),
    fila({ fecha: '2026-12-27', hora: '08:00', perro: 'Kira' }), fila({ fecha: '2027-01-04', hora: '08:00', perro: 'Noha' })]
  const titulos = []
  const v = (dia, hora, lang = 'es') => { const { corto, cuenta, luego, titulo } = (lang === 'en' ? ingles.islaVista : islaVista)(filas, en(dia, hora)); titulos.push(titulo); return [plano(corto + cuenta), luego.map(plano)] }
  assert.deepEqual(v(HOY, '09:00'), ['Hoy 15:00', ['Hoy 16:00 Luna y Toby', 'Hoy 17:00 <b>x</b>', 'Mañana 08:00 Kira']])
  assert.deepEqual(v(HOY, '14:48'), ['Hoy 15:00En 12 min', ['Hoy 16:00 Luna y Toby', 'Hoy 17:00 <b>x</b>', 'Mañana 08:00 Kira']])
  assert.deepEqual(v(HOY, '17:00'), ['Mañana 08:00', ['Lun 4 ene 08:00 Noha']])
  assert.deepEqual(v('2026-12-27', '08:00'), ['Lun 4 ene 08:00', []])
  assert.deepEqual(v('2027-01-04', '08:00'), ['', []])
  assert.deepEqual(v(HOY, '17:00', 'en'), ['Tomorrow 08:00', ['Mon Jan 4 08:00 Noha']])
  assert.deepEqual(titulos, ['El paseo de Rex', 'El paseo de Rex', 'El paseo de Kira', 'El paseo de Noha', '', 'The walk with Kira'])
})

test('in English the day is the real one too: the phone knows the walks of the whole week', () => {
  const el = (fecha) => vista([fila({ fecha })], AHORA, 'en').dice
  assert.deepEqual([el(HOY), el('2026-12-27'), el('2027-01-04')], ['The walk with Max is today at 15:00', 'The walk with Max is tomorrow at 15:00', 'The walk with Max is on Monday January 4 at 15:00'])
})

test('walker: only the dogs that go out in a group not started, in both languages', () => {
  const grupos = [{ gkey: 'a', estado: 'programado' }, { gkey: 'b', estado: 'en_curso' }]
  const perro = (o) => ({ ...fila(), gkey: 'a', celo: false, contagio: false, nombre: 'Toby', perro: undefined, ...o })
  const filas = salidasPaseador(grupos, [
    perro({ gkey: 'b', hora: '10:00', nombre: 'Iniciado sin señal' }), perro({ hora: '11:00', nombre: 'En celo', celo: true }),
    perro({ hora: '11:00', nombre: 'Contagioso', contagio: true }), perro({ hora: '12:00', nombre: 'No salió', estado: 'no_asistio' }),
    perro(), perro({ nombre: 'Rocky' }), perro({ nombre: 'Max' }),
  ])
  const dice = (ahora, lang = 'es') => vista(filas, ahora, lang).dice
  assert.equal(dice(AHORA), 'El paseo de Toby y 2 más es hoy a las 15:00')
  assert.equal(dice(AHORA, 'en'), 'The walk with Toby and 2 more is today at 15:00')
  assert.equal(dice(en(HOY, '14:48'), 'en'), 'The walk with Toby and 2 more is in 12 min')
  assert.equal(dice(en(HOY, '15:00')), NADA)
  assert.equal(dice(en(HOY, '15:00'), 'en'), 'All quiet for now.')
})

// ---- On screen, with a fake page and clock. p.lee = what the server answers to a re-read (null = no answer). The device
// is in English, which the client's portal does not have: his island speaks Spanish all the same. ----
const MIN = 60000
async function pantalla(t, hora, lee, tienda = true) {
  let ahora = en(HOY, hora)
  const reales = Object.getOwnPropertyDescriptors(globalThis), dateNow = Date.now, cola = []
  t.after(() => {
    Date.now = dateNow
    for (const k of ['window', 'document', 'navigator', 'customElements', '__ddIsla', '__lang', 'setTimeout', 'setInterval']) reales[k] ? Object.defineProperty(globalThis, k, reales[k]) : delete globalThis[k]
  })
  const pon = (k, value) => Object.defineProperty(globalThis, k, { value, configurable: true, writable: true })
  Date.now = () => ahora
  pon('setTimeout', (fn, ms = 0) => { cola.push({ fn, a: ahora + ms }) })
  pon('setInterval', (fn, cada) => cola.push({ fn, a: ahora + cada, cada }))
  pon('__lang', 'en')
  pon('window', new EventTarget())
  pon('navigator', { onLine: true })
  pon('document', Object.assign(new EventTarget(), { hidden: false }))
  pon('customElements', { get: () => true })
  const isla = await import(`../../src/lib/isla.js?${t.name}`) // its own state in each test
  const clases = new Set()
  const el = { isConnected: true, children: [{}, { textContent: '' }, { textContent: '' }], closest: () => null, classList: { add: (c) => clases.add(c), toggle: (c, si) => (si ? clases.add(c) : clases.delete(c)) }, set innerHTML(_) { this.children = [{}, { textContent: '' }, { textContent: '' }] }, querySelector(c) { return this.children[c === '.dd-isla-texto' ? 1 : 2] } }
  const p = { isla, lee, lecturas: 0, dichas: [], linea: () => plano(el.children[1].textContent), voz: () => el.children[2].textContent, aviso: () => clases.has('dd-isla-aviso'), duerme: (hasta) => { ahora = hasta } }
  p.pasan = (ms) => {
    for (const fin = ahora + ms; ;) {
      const x = cola.filter((c) => c.a <= fin).sort((a, b) => a.a - b.a)[0]
      if (!x) { ahora = fin; return }
      ahora = Math.max(ahora, x.a)
      if (x.cada) x.a = ahora + x.cada; else cola.splice(cola.indexOf(x), 1)
      const antes = el.children[2].textContent
      x.fn()
      if (el.children[2].textContent && el.children[2].textContent !== antes) p.dichas.push(plano(el.children[2].textContent))
    }
  }
  window.addEventListener('isla:refresh', () => { p.lecturas++; if (p.lee) setTimeout(() => isla.islaCliente(p.lee()), 1000) })
  if (tienda) isla.islaCliente([]) // the empty store when the page loads
  globalThis.__ddIsla(el)
  return p
}

test('the outings are read again just before the notice, not every minute, and the notice is said once', async (t) => {
  const p = await pantalla(t, '09:00', () => [fila()])
  p.pasan(1000)
  assert.equal(p.linea(), '', 'nothing is known before the first read')
  p.isla.islaCliente([fila()])
  assert.equal(p.linea(), 'El paseo de Max es hoy a las 15:00')
  p.pasan((5 * 60 + 43) * MIN) // 14:43
  assert.equal(p.lecturas, 11, 'one read every half hour')
  assert.equal(p.aviso(), false)
  p.pasan(2 * MIN + 10000) // 14:45:11
  assert.equal(p.lecturas, 12, 'and one just before the notice')
  assert.equal(p.linea(), 'El paseo de Max es en 15 min')
  assert.equal(p.aviso(), true)
  p.pasan(10 * MIN)
  assert.equal(p.linea(), 'El paseo de Max es en 5 min')
  assert.deepEqual(p.dichas, ['El paseo de Max es en 15 min'])
  assert.equal(p.voz(), '', 'the old countdown is not left for a screen reader to find')
  p.pasan(5 * MIN)
  assert.equal(p.linea(), NADA)
  assert.equal(p.aviso(), false)
  assert.ok(p.lecturas <= 15, `${p.lecturas} reads`)
})

test('a computer that wakes up minutes before a cancelled walk does not announce it; without an answer it announces the walk it knows', async (t) => {
  const p = await pantalla(t, '09:00', () => [fila({ estado: 'cancelado' })])
  p.isla.islaCliente([fila()])
  p.duerme(en(HOY, '14:50'))
  p.pasan(MIN)
  assert.equal(p.linea(), NADA)
  p.lee = null
  p.isla.islaCliente([fila({ hora: '20:00' })])
  p.duerme(en(HOY, '19:50'))
  p.pasan(5000)
  assert.equal(p.linea(), 'El paseo de Max es hoy a las 20:00', 'it waits a moment for the answer')
  p.pasan(10000)
  assert.equal(p.linea(), 'El paseo de Max es en 10 min')
  assert.deepEqual(p.dichas, ['El paseo de Max es en 10 min'])
})

test('business: it has no store, so its first list is already a read, and a quiet day says so', async (t) => {
  const p = await pantalla(t, '09:00', null, false)
  p.pasan(1000)
  assert.equal(p.linea(), '')
  p.isla.islaEmpresa([])
  assert.equal(p.linea(), NADA)
  p.isla.islaEmpresa([fila()])
  assert.equal(p.linea(), 'El paseo de Max es hoy a las 15:00')
})

test('nothing is read while nobody looks, and the outings of yesterday say nothing about today', async (t) => {
  const p = await pantalla(t, '09:00', null)
  p.isla.islaCliente([fila({ hora: '10:00' })])
  document.hidden = true
  p.pasan(6 * 60 * MIN)
  assert.equal(p.lecturas, 0)
  p.duerme(en('2026-12-27', '07:00'))
  document.hidden = false
  document.dispatchEvent(new Event('visibilitychange'))
  assert.equal(p.lecturas, 1, 'it reads as soon as it is looked at')
  assert.equal(p.linea(), '')
})

test('diaCorto: today, tomorrow and the short date of any other day, by the clock of Bogotá', () => {
  const ahora = Date.parse('2026-12-31T23:30:00-05:00') // already January in UTC
  assert.equal(diaCorto('2026-12-31', ahora), 'Hoy')
  assert.equal(diaCorto('2027-01-01', ahora), 'Mañana')
  assert.equal(diaCorto('2027-01-04', ahora), 'Lun 4 ene')
  assert.equal(diaCorto('2026-12-30', ahora), 'Mié 30 dic')
  assert.equal(diaCorto('2025-12-30', ahora), 'Mar 30 dic 2025', 'a past year is said')
  assert.equal(diaCorto('', ahora), '', 'a plan without a date')
})
