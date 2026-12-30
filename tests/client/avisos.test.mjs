// The notices the phone app sets for each outing (src/lib/avisos.js): 15 minutes before, one per hour, with no more
// than the dog's name and the hour, because they show on a locked screen.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { avisosDe } from '../../src/lib/avisos.js'
import { enIdioma } from './_idioma.mjs'

const en = (hora, fecha = '2026-12-28') => Date.parse(`${fecha}T${hora}:00-05:00`)
const fila = (o) => ({ fecha: '2026-12-28', hora: '08:00', tipo: 'paseo', estado: 'programado', perro: 'Rex', perroId: 'r', mensual: false, ...o })

test('one notice per hour, 15 minutes before, that is true even if Android delivers it late', () => {
  const a = avisosDe([fila(), fila({ perro: 'Luna', perroId: 'l' }), fila({ hora: '15:30', tipo: 'bano' })], en('06:00'))
  assert.deepEqual(a, [
    { id: en('08:00') / 60000, at: new Date(en('07:45')), body: 'El paseo de Rex y Luna es hoy a las 08:00' },
    { id: en('15:30') / 60000, at: new Date(en('15:15')), body: 'El baño de Rex es hoy a las 15:30' },
  ])
  assert.ok(a.every((x) => x.id < 2 ** 31), 'Android takes a 32-bit id')
})

test('two outings a few minutes apart keep their own notice', () => {
  const a = avisosDe([fila(), fila({ hora: '08:10', perro: 'Luna', perroId: 'l' })], en('06:00'))
  assert.deepEqual(a.map((x) => x.body), ['El paseo de Rex es hoy a las 08:00', 'El paseo de Luna es hoy a las 08:10'])
})

test('nothing for what is past, starts in less than 15 minutes, is cancelled, has no hour or is not an outing', () => {
  const nada = [fila({ hora: '05:00' }), fila({ hora: '06:10' }), fila({ estado: 'cancelado' }), fila({ hora: '' }), fila({ hora: '8am' }), fila({ mensual: true }), fila({ tipo: 'comida' })]
  assert.deepEqual(avisosDe(nada, en('06:00')), [])
})

test('the walker who uses the app in English reads it in English', async () => {
  const { avisosDe } = await enIdioma('en', 'src/lib/avisos.js')
  assert.equal(avisosDe([fila()], en('06:00'))[0].body, 'The walk with Rex is today at 08:00')
})

test('a year of bookings does not fill the phone with alarms', () => {
  const muchas = Array.from({ length: 300 }, (_, i) => fila({ fecha: new Date(en('08:00') + i * 864e5).toISOString().slice(0, 10) }))
  const a = avisosDe(muchas, en('06:00'))
  assert.equal(a.length, 60)
  assert.equal(+a[0].at, en('07:45'), 'the nearest ones')
})
