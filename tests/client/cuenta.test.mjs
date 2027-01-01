// The account of a client without a browser (docs/sdd/TASK-058.md): what is worked out of the lists already read, what
// CuentaBridge reads and says, and the file.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { transformSync } from 'esbuild'
import * as UTILES from '../../src/lib/t.js'
import { pageAll } from '../../src/lib/localData.js'
import { debe, deudores, duenosPorPerro, nombresPerros, perrosAbiertos, perrosDeCuenta, perrosPorDueno } from '../../src/lib/cuenta.js'

const texto = (f) => readFileSync(new URL('../../src/' + f, import.meta.url), 'utf8')
const settle = () => new Promise((r) => setTimeout(r, 5))
const FALLA = { data: null, error: { message: 'x' } }
// Two clients with the same name; Rocky has two owners, Sol none.
const DUENOS = [
  { id: 'ana', nombre: 'Ana', rol: 'principal', perroId: 'rocky', perro: 'Rocky' }, { id: 'marta', nombre: 'Marta', rol: 'co', perroId: 'rocky', perro: 'Rocky' },
  { id: 'ana', nombre: 'Ana', rol: 'principal', perroId: 'luna', perro: 'Luna' }, { id: 'ana2', nombre: 'Ana', rol: 'principal', perroId: 'max', perro: 'Max' },
]
const cobro = (id, perroId, perro, duenoId, dueno, monto) => ({ id, perroId, perro, duenoId, dueno, monto })
const COBROS = [cobro('1', 'rocky', 'Rocky', 'ana', 'Ana', 10), cobro('2', 'max', 'Max', 'ana2', 'Ana', 50), cobro('3', 'luna', 'Luna', 'ana', 'Ana', 15), cobro('4', 'sol', 'Sol', '', '', 40), cobro('5', 'rocky', 'Rocky', 'ana', 'Ana', 5)]

test('C-3: one row for each client, the largest first; two with the same name are two, and a dog without an owner has its own', () => {
  assert.deepEqual(deudores(COBROS), [
    { id: 'ana2', nombre: 'Ana', perros: 'Max', n: 1, monto: 50 }, { id: 'sol', nombre: 'Sol', perros: '', n: 1, monto: 40 }, { id: 'ana', nombre: 'Ana', perros: 'Rocky, Luna', n: 3, monto: 30 },
  ])
  assert.deepEqual(deudores([]), [])
})
test('C-4: a charge is in the account of the principal owner and in the one of the dog, not in the co-owner’s', () => {
  assert.deepEqual(['ana', 'ana2', 'marta', 'rocky', 'sol'].map((id) => debe(COBROS, id)), [30, 50, 0, 15, 40])
  assert.deepEqual(['ana', 'rocky', 'marta'].map((id) => perrosDeCuenta(DUENOS, id)), ['rocky luna', 'rocky', 'marta'], 'the id of a co-owner is no dog: nothing is read')
  assert.equal(nombresPerros(DUENOS, 'marta'), 'Rocky')
  // What is read as a record opens: nothing for nobody, for who has no account, nor in another section.
  assert.deepEqual([['clientes', 'ana'], ['clientes', ''], ['clientes', 'marta'], ['clientes', undefined], ['perros', 'ana', 'luna'], ['perros', '', undefined], ['inicio', 'ana', 'luna']].map((a) => perrosAbiertos(DUENOS, ...a)), ['rocky luna', '', '', '', 'luna', '', ''])
})
test('C-2: the search by the other name; an empty one finds nobody that way', () => {
  assert.deepEqual([duenosPorPerro(DUENOS, 'ROCK'), duenosPorPerro(DUENOS, ''), duenosPorPerro(DUENOS, '<img')], ['ana marta', '', ''])
  assert.deepEqual([perrosPorDueno(DUENOS, 'mar'), perrosPorDueno(DUENOS, '')], ['rocky', ''])
})

// CuentaBridge: each read waits for its answer.
function montar() {
  const pedidos = [], dicho = []
  const from = (tabla) => {
    const p = { tabla, hecho: [] }
    p.promesa = new Promise((r) => { p.responde = r })
    const q = new Proxy({}, { get: (_, k) => (k === 'then' ? p.promesa.then.bind(p.promesa) : (...a) => { p.hecho.push([k, ...a]); return q }) })
    pedidos.push(p)
    return q
  }
  const oye = {}, win = { addEventListener: (que, f) => { oye[que] = f } }
  const U = { ...UTILES, mesLabel: (m) => m, today: () => '2026-12-30', iso: (d) => d.toISOString().slice(0, 10) }
  const on = { llegar: (de, n, filas) => dicho.push([de, n, filas]), fallar: (de) => dicho.push([de, 'fallo']) }
  const el = { style: {}, isConnected: true }, puesto = { pide: '', perros: '', finanzas: true }
  const cambia = new Function('globalThis', 'window', `${texto('components/CuentaBridge.js')}; return mount`)({ __supa: { from }, __ddUtils: U }, win)(el, puesto, on)
  const pon = (x) => cambia({ ...Object.assign(puesto, x) })
  return { pedidos, dicho, el, pon, pide: (pide) => pon({ pide }), refresca: () => oye['supa:refresh'](), cobrado: () => oye['cuenta:refresh'](), que: () => pedidos.splice(0).map((p) => [p.tabla, p.hecho.find(([k]) => k === 'in')[2].join(' '), p.hecho.find(([k]) => k === 'range')[1]].join('|')) }
}
const filas = (n, desde = 0) => ({ data: Array.from({ length: n }, (_, i) => ({ id: 'f' + (desde + i), fecha: '2026-12-01', cobros: null })), error: null })
const ids = (d) => d[2].map((f) => +f.id.slice(1))
test('nothing is read until a part of the account is asked for, and the same twice is read once', async () => {
  const r = montar()
  r.pide(''); r.refresca()
  assert.equal(r.pedidos.length, 0)
  r.pide('historial|rocky luna|2'); r.pide('historial|rocky luna|2')
  assert.equal(r.pedidos.length, 1)
  assert.deepEqual([r.pedidos[0].tabla, ...r.pedidos[0].hecho.filter(([k]) => ['in', 'lte', 'range'].includes(k))], ['prestaciones', ['in', 'perro_id', ['rocky', 'luna']], ['lte', 'fecha', '2026-12-30'], ['range', 0, 23]])
  r.pide('pagos|rocky|0')
  assert.deepEqual([r.pedidos[1].tabla, ...r.pedidos[1].hecho.filter(([k]) => ['eq', 'in', 'range'].includes(k))], ['cobros', ['eq', 'cobrado', true], ['in', 'prestaciones.perro_id', ['rocky']], ['range', 0, 23]])
})
test('E-1 and E-2: a record that opens is read whole before it is touched, and then each part is drawn without asking', async () => {
  const r = montar()
  r.pon({ perros: 'rocky luna' })
  const [h, p] = r.pedidos
  assert.deepEqual(r.que(), ['prestaciones|rocky luna|0', 'cobros|rocky luna|0'])
  h.responde({ ...filas(20), count: 20 }); p.responde({ data: [], count: 0, error: null }); await settle()
  assert.deepEqual(r.dicho, [], 'nobody is looking at them yet')
  r.pide('historial|rocky luna|0'); r.pide('pagos|rocky luna|0'); r.pide(''); r.pide('historial|rocky luna|2')
  assert.deepEqual([r.dicho.map((d) => [d[0], d[1], d[2].length]), r.que()], [[['historial|rocky luna|0', 20, 8], ['pagos|rocky luna|0', 0, 0], ['historial|rocky luna|2', 20, 4]], []])
  assert.deepEqual(ids(r.dicho[2]), [16, 17, 18, 19])
  // Another record and back: only the other one is read.
  r.pon({ perros: 'max', pide: '' }); r.pon({ perros: 'rocky luna' })
  assert.deepEqual(r.que(), ['prestaciones|max|0', 'cobros|max|0'])
  // The office without finances does not even ask for the payments.
  const o = montar(); o.pon({ finanzas: false }); o.pon({ perros: 'rocky' })
  assert.deepEqual(o.que(), ['prestaciones|rocky|0'])
})
test('E-2: what is older than ten seconds is drawn at once and read again behind it', async (t) => {
  let ahora = 1e12
  t.mock.method(Date, 'now', () => ahora)
  const r = montar()
  r.pon({ perros: 'rocky' })
  r.pedidos[0].responde({ ...filas(1), count: 1 }); await settle()
  r.que(); ahora += 9000; r.pide('historial|rocky|0'); r.pide('')
  assert.deepEqual([r.que(), r.dicho.length], [[], 1])
  ahora += 2000; r.pide('historial|rocky|0')
  const [otra] = r.pedidos
  assert.deepEqual([r.que(), r.dicho.length], [['prestaciones|rocky|0'], 2], 'drawn before the answer')
  otra.responde({ ...filas(2), count: 2 }); await settle()
  assert.deepEqual([r.dicho.at(-1)[1], r.que()], [2, []])
})
test('E-3: three pages with each read, and the next three when the last one is looked at', async () => {
  const r = montar()
  r.pide('historial|rocky|0')
  r.pedidos[0].responde({ ...filas(24), count: 50 }); await settle()
  r.que(); r.pide('historial|rocky|1')
  assert.deepEqual(r.que(), [])
  r.pide('historial|rocky|2')
  const [sigue] = r.pedidos
  assert.deepEqual(r.que(), ['prestaciones|rocky|24'])
  sigue.responde({ ...filas(24, 24), count: 50 }); await settle()
  r.pide('historial|rocky|3')
  assert.deepEqual([ids(r.dicho.at(-1))[0], r.dicho.length, r.que()], [24, 4, []])
})
test('E-4: a change reads it again with the rows of before on screen; the answer from before the change is not drawn', async () => {
  const r = montar()
  r.pon({ perros: 'rocky', pide: 'historial|rocky|0' })
  const [viejo] = r.pedidos
  r.que(); r.refresca()
  const [nuevo] = r.pedidos
  assert.deepEqual(r.que(), ['prestaciones|rocky|0', 'cobros|rocky|0'])
  nuevo.responde({ ...filas(2), count: 2 }); await settle()
  viejo.responde({ ...filas(1), count: 1 }); await settle()
  assert.deepEqual(r.dicho.map((d) => d[1]), [2])
  r.cobrado()
  assert.deepEqual([r.dicho.length, r.dicho.at(-1)[1], r.que().length], [2, 2, 2], 'the rows are there while it comes')
  assert.match(texto('lib/data.ts'), /"cobro_marcar"[^\n]*cuenta:refresh/, 'marking a charge says it')
  // It fails: it is said, and the rows are still there for the next time.
  r.refresca(); r.pedidos[0].responde(FALLA); await settle()
  assert.equal(r.dicho.at(-1)[1], 'fallo')
})
test('E-5: without the permission, or signed out, nothing stays in memory; what failed ahead is asked for when it is touched', async () => {
  const r = montar()
  r.pon({ perros: 'rocky' })
  r.pedidos[0].responde({ ...filas(1), count: 1 }); r.pedidos[1].responde(FALLA); await settle()
  assert.deepEqual(r.dicho, [])
  r.que(); r.pide('pagos|rocky|0')
  assert.deepEqual(r.que(), ['cobros|rocky|0'])
  r.pon({ finanzas: false, pide: '' })
  assert.deepEqual(r.que(), ['prestaciones|rocky|0'], 'the prices that were read are not used again')
  r.el.isConnected = false; r.refresca()
  assert.deepEqual(r.que(), [])
  r.pide('historial|rocky|0')
  assert.deepEqual(r.que(), ['prestaciones|rocky|0'])
})
test('each answer says what it was asked, and one of the record that was left is not said, nor that it failed', async () => {
  const r = montar()
  r.pide('historial|rocky|0'); r.pide('historial|max|0')
  r.pedidos[1].responde({ data: [{ id: 'b', fecha: '2026-12-02', tipo: 'paseo', estado: 'finalizado', perros: { nombre: 'Max' }, servicios: { nombre: 'Paseo' }, profiles: null, cobros: null }], count: 1, error: null }); await settle()
  r.pedidos[0].responde(FALLA); await settle()
  assert.deepEqual(r.dicho, [
    ['historial|max|0', 1, [{ id: 'b', fecha: '2026-12-02', servicio: 'Paseo', perro: 'Max', quien: '', estado: 'finalizado', monto: 0, pago: '' }]],
  ])
  r.pide('historial|rocky|0'); r.pedidos[2].responde(FALLA); await settle()
  assert.deepEqual(r.dicho[1], ['historial|rocky|0', 'fallo'])
  assert.match(texto('cuenta.store'), /action llegar\([^)]*\)[^{]*\{ if de == pide \{/, 'and the store draws only what is on screen')
  assert.match(texto('cuenta.store'), /action fallar\([^)]*\)[^{]*\{ if de == pide \{/)
})
test('a payment says when it was paid; what is not charged has no price', async () => {
  const r = montar()
  r.pide('pagos|rocky|0')
  const p = { id: 'a', fecha: '2026-11-30', tipo: 'paseo', estado: 'finalizado', detalle: { mensualidad: '2026-11' }, perros: { nombre: 'Rocky' }, servicios: { nombre: 'Plan' } }
  r.pedidos[0].responde({ data: [{ precio_aplicado: 90, cobrable: true, confirmado_at: '2026-12-01T15:00:00Z', prestaciones: p }, { precio_aplicado: 90, cobrable: false, confirmado_at: null, prestaciones: p }], count: 2, error: null }); await settle()
  assert.deepEqual(r.dicho[0][2].map((f) => [f.servicio, f.monto, f.pago]), [['Mensualidad Plan · 2026-11', 90, '2026-12-01'], ['Mensualidad Plan · 2026-11', 0, '']])
})

test('C-5: the file has the dog of each line, what is still to charge, and a name that is a formula is text', async () => {
  let archivo, perros
  const fila = (perro, precio, cobrado, estado = 'finalizado') => ({ fecha: '2026-12-01', estado, tipo: 'paseo', detalle: null, perros: { nombre: perro }, servicios: { nombre: 'Paseo' }, cobros: { precio_aplicado: precio, cobrable: true, cobrado } })
  const q = new Proxy({}, { get: (_, k) => {
    if (k === 'then') { const p = Promise.resolve({ data: [fila('=1+1', 100, true), fila('Luna', 40, false), fila('Luna', 70, false, 'programado')], error: null }); return p.then.bind(p) }
    return (...a) => { if (k === 'in') perros = a; return q }
  } })
  const mods = { './authActions': { supa: { from: () => q }, toast() {}, mesLabel: (m) => m }, './localData.js': { pageAll }, './estados.js': { estadoLabel: (e) => e }, './t.js': UTILES }
  const js = transformSync(texto('lib/export.ts'), { loader: 'ts', format: 'cjs' }).code
  const module = { exports: {} }
  const enlace = { click() {}, remove() {}, style: {} }
  new Function('module', 'exports', 'require', 'Blob', 'URL', 'document', 'window', js)(module, module.exports, (n) => mods[n] ?? {}, class { constructor([t]) { archivo = t } }, { createObjectURL: () => 'x', revokeObjectURL() {} }, { createElement: () => enlace, body: { appendChild() {} } }, {})
  module.exports.descargarEstadoCuentaCSV('rocky luna', 'Ana'); await settle()
  assert.deepEqual(perros, ['perro_id', ['rocky', 'luna']])
  const lineas = archivo.replace('\ufeff', '').split('\r\n')
  assert.equal(lineas[0], 'Fecha;Perro;Servicio;Estado;Precio;Cobrado')
  assert.match(lineas[1], /^2026-12-01;'=1\+1;Paseo;/)
  assert.deepEqual(lineas.filter((l) => /^(TOTAL|Pendiente de pago)/.test(l)), ['TOTAL;;;;140;', 'Pendiente de pago;;;;40;'])
  archivo = undefined; module.exports.descargarEstadoCuentaCSV('', 'Ana'); await settle()
  assert.equal(archivo, undefined)
})
