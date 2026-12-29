// Byte's widget (docs/sdd/TASK-033.md): the frames the page leaves for the days the app stays closed, and its buttons.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { cuadrosDe } from '../../src/lib/widget.js'
import { waEnlace } from '../../src/lib/whatsapp.js'
import { manifiesto } from '../../scripts/android.mjs'

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8')
const en = (hora, fecha = '2026-12-28') => Date.parse(`${fecha}T${hora}:00-05:00`)
const fila = (o) => ({ fecha: '2026-12-28', hora: '15:00', tipo: 'paseo', estado: 'programado', perro: 'Rex', perroId: 'r', mensual: false, ...o })
// What ByteWidget.java does: the last frame already started.
const a = (cuadros, t) => cuadros.filter((c) => c.desde <= t).at(-1)
const cara = (c) => ({ desde: c.desde, texto: c.texto, cara: c.cara })
const NUEVO = 'Abre DevDogs y te cuento qué hay de nuevo.'

test('it says the next outing, changes face 15 minutes before, and goes on to the next one when it starts', () => {
  const c = cuadrosDe([fila(), fila({ fecha: '2026-12-29', hora: '08:00', perro: 'Luna', perroId: 'l' })], en('07:10'), 'es', 7)
  assert.deepEqual(cara(a(c, en('07:10'))), { desde: en('07:10'), texto: 'El paseo de Rex es hoy a las 15:00', cara: 'tranquilo' })
  assert.equal(a(c, en('14:44')).cara, 'tranquilo')
  assert.equal(a(c, en('14:45')).corto, 'Hoy\u00a015:00', 'nobody repaints it every minute: it says the hour, not how long is left')
  assert.deepEqual(cara(a(c, en('14:45'))), { desde: en('14:45'), texto: 'El paseo de Rex es hoy a las 15:00', cara: 'aviso' })
  assert.deepEqual(cara(a(c, en('15:00'))), { desde: en('15:00'), texto: 'El paseo de Luna es mañana a las 08:00', cara: 'tranquilo' })
  assert.equal(a(c, en('22:30')).cara, 'dormido')
  assert.deepEqual(cara(a(c, en('00:00', '2026-12-29'))), { desde: en('00:00', '2026-12-29'), texto: 'El paseo de Luna es hoy a las 08:00', cara: 'dormido' })
  assert.equal(a(c, en('06:00', '2026-12-29')).cara, 'tranquilo')
})

test('an outing at night wakes Byte up', () => {
  const c = cuadrosDe([fila({ hora: '22:30' })], en('20:00'), 'es', 7)
  assert.equal(a(c, en('22:15')).cara, 'aviso')
  assert.equal(a(c, en('22:30')).cara, 'dormido')
})

test('"all quiet" is said only for the day it was read; after that he asks to open the app', () => {
  const c = cuadrosDe([], en('09:00'), 'es', 7)
  assert.equal(a(c, en('23:59')).texto, 'Todo tranquilo por ahora.')
  assert.equal(a(c, en('00:00', '2026-12-29')).texto, NUEVO)
  assert.equal(a(cuadrosDe([fila({ hora: '' })], en('09:00'), 'es', 7), en('10:00')).texto, 'Todo tranquilo por ahora.')
})

test('it never speaks of days it did not read', () => {
  const lejos = [fila({ fecha: '2027-01-04' })]
  assert.match(a(cuadrosDe(lejos, en('09:00'), 'es', 7), en('09:00')).texto, /^El paseo de Rex es el lunes 4 de enero a las 15:00$/)
  assert.equal(a(cuadrosDe(lejos, en('09:00'), 'es', 7), en('00:00', '2027-01-04')).texto, NUEVO)
  assert.equal(a(cuadrosDe([fila({ fecha: '2026-12-29' })], en('09:00'), 'es', 1), en('00:00', '2026-12-29')).texto, NUEVO, 'a business reads until tomorrow')
})

test('the frames are in order, begin now and do not repeat: each one is an alarm for the phone', () => {
  const muchas = Array.from({ length: 70 }, (_, i) => fila({ fecha: new Date(en('08:00') + (i % 7) * 864e5).toISOString().slice(0, 10), hora: String(8 + Math.floor(i / 7)).padStart(2, '0') + ':00' }))
  const c = cuadrosDe(muchas, en('05:00'), 'es', 7)
  assert.equal(c[0].desde, en('05:00'))
  assert.ok(c.every((x, i) => !i || (x.desde > c[i - 1].desde && (['texto', 'cara', 'corto'].some((k) => x[k] !== c[i - 1][k]) || x.luego.join() !== c[i - 1].luego.join()))))
  assert.ok(c.length < 200)
})

test('AW-2, AW-4: only the dog, the service and the hour, whatever the dog is called', () => {
  const c = cuadrosDe([fila({ perro: '"}<img src=x onerror=alert(1)>'.repeat(9), telefono: '3001234567', direccion: 'Calle 1' })], en('09:00'), 'es', 7)
  assert.deepEqual(Object.keys(c[0]), ['desde', 'cara', 'texto', 'corto', 'luego'])
  assert.ok(c[0].texto.length < 80)
  assert.equal(c[0].corto, 'Hoy\u00a015:00', 'the closed pill names nobody')
  assert.deepEqual(JSON.parse(JSON.stringify(c)), c)
  assert.doesNotMatch(JSON.stringify(c), /3001234567|Calle/)
})

test('the walker who uses the app in English reads it in English', () => {
  assert.equal(cuadrosDe([fila()], en('09:00'), 'en', 7)[0].texto, 'The walk with Rex is today at 15:00')
})

test('BP-1: out of what it knows, the pill is only Byte: no hour and no list', () => {
  const c = cuadrosDe([fila(), fila({ hora: '16:00', perro: 'Luna', perroId: 'l' })], en('09:00'), 'es', 7)
  assert.deepEqual(a(c, en('09:00')).luego, ['Hoy\u00a016:00 Luna'])
  const { texto, corto, luego } = a(c, en('00:00', '2026-12-29'))
  assert.deepEqual([texto, corto, luego], [NUEVO, '', []])
})

test('A5: nothing of the old buttons is left: no section travels from the widget into a portal', () => {
  const todo = ['src/lib/widget.js', 'src/lib/telefono.ts', 'src/pages/cliente/cliente.muten', 'src/pages/dashboard/dashboard.muten', 'src/pages/empresa/empresa.muten',
    ...['BytePlugin', 'ByteWidget', 'MainActivity'].map((f) => `nativo/android/java/com/devdogsco/pruebas/${f}.java`)].map(read).join('')
  assert.deepEqual(todo.match(/IrBridge|botonesDe|dd:ir|dd-contacto|handleOnNewIntent|putExtra|getStringExtra/g) ?? [], [])
})

test('the native widget is registered closed to other apps, and is written once', () => {
  const xml = manifiesto('<manifest>\n    <application android:allowBackup="true">\n        <activity android:name=".MainActivity">\n        </activity>\n    </application>\n</manifest>\n')
  const receptor = xml.match(/<receiver[\s\S]*?<\/receiver>/)[0]
  assert.match(receptor, /android:name="\.ByteWidget"/)
  assert.match(receptor, /android:exported="false"/)
  assert.ok(xml.indexOf('</receiver>') < xml.indexOf('</application>'))
  assert.equal(manifiesto(xml), xml)
})

test('every face of the frames is drawn in the native part', () => {
  const java = read('nativo/android/java/com/devdogsco/pruebas/ByteWidget.java')
  for (const cara of ['tranquilo', 'aviso', 'dormido']) {
    assert.ok(java.includes(`R.drawable.byte_${cara}`), cara)
    assert.ok(readFileSync(new URL(`../../nativo/android/res/drawable-xxhdpi/byte_${cara}.webp`, import.meta.url)).length > 1000)
  }
})

test('BP-4: a touch reaches only our own widget and is not taken for the alarm; the app reads nothing of what opens it', () => {
  const java = read('nativo/android/java/com/devdogsco/pruebas/ByteWidget.java')
  assert.match(java, /new Intent\(c, ByteWidget\.class\)\.setAction\(TOCAR\)/)
  assert.equal(java.match(/PendingIntent\.get(Broadcast|Activity)\(/g).length, java.match(/FLAG_IMMUTABLE/g).length)
  assert.doesNotMatch(java + read('nativo/android/java/com/devdogsco/pruebas/BytePlugin.java'), /Extra|getData\(/)
  const layout = read('nativo/android/res/layout/byte_widget.xml')
  for (const [, id] of java.matchAll(/R\.id\.(\w+)/g)) assert.ok(layout.includes(`"@+id/${id}"`), id)
  assert.match(java, /poner\(v, R\.id\.byte_corto, corto, letra\)/, 'BP-1: the closed pill gets the hour and no name')
  assert.match(java, /datos\.isEmpty\(\)\) e\.remove\("abierta"\)/, 'BP-3: signing out folds it')
})

test('WhatsApp opens with the country code, however the person typed the number', () => {
  assert.equal(waEnlace('300 123 4567'), 'https://wa.me/573001234567')
  assert.equal(waEnlace('+57 (300) 123-4567'), 'https://wa.me/573001234567')
  assert.equal(waEnlace('+1 555 653 5078'), 'https://wa.me/15556535078')
  assert.equal(waEnlace('javascript:alert(1)//300'), 'https://wa.me/1300')
})
