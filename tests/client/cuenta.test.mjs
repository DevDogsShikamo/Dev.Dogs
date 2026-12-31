// The account of a client without a browser (docs/sdd/TASK-058.md): what is worked out of the lists already read, what
// CuentaBridge reads and says, and the file.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { transformSync } from 'esbuild'
import * as UTILES from '../../src/lib/t.js'
import { pageAll } from '../../src/lib/localData.js'
import { debe, deudores, duenosPorPerro, nombresPerros, perrosDeCuenta, perrosPorDueno } from '../../src/lib/cuenta.js'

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
  const win = { addEventListener: (_, f) => { win.refresca = f } }
  const U = { ...UTILES, mesLabel: (m) => m, today: () => '2026-12-30', iso: (d) => d.toISOString().slice(0, 10) }
  const on = { llegar: (de, n, filas) => dicho.push([de, n, filas]), fallar: (de) => dicho.push([de, 'fallo']) }
  const pide = new Function('globalThis', 'window', `${texto('components/CuentaBridge.js')}; return mount`)({ __supa: { from }, __ddUtils: U }, win)({ style: {} }, { pide: '' }, on)
  return { pedidos, dicho, pide: (x) => pide({ pide: x }), refresca: () => win.refresca() }
}
test('nothing is read until a part of the account is asked for, and the same twice is read once', async () => {
  const r = montar()
  r.pide(''); r.refresca()
  assert.equal(r.pedidos.length, 0)
  r.pide('historial|rocky luna|2'); r.pide('historial|rocky luna|2')
  assert.equal(r.pedidos.length, 1)
  assert.deepEqual([r.pedidos[0].tabla, ...r.pedidos[0].hecho.filter(([k]) => ['in', 'lte', 'range'].includes(k))], ['prestaciones', ['in', 'perro_id', ['rocky', 'luna']], ['lte', 'fecha', '2026-12-30'], ['range', 16, 23]])
  r.pide('pagos|rocky|0')
  assert.deepEqual([r.pedidos[1].tabla, ...r.pedidos[1].hecho.filter(([k]) => ['eq', 'in', 'range'].includes(k))], ['cobros', ['eq', 'cobrado', true], ['in', 'prestaciones.perro_id', ['rocky']], ['range', 0, 7]])
})
test('each answer says what it was asked: a late one carries the name of the record that was left, and a failed one too', async () => {
  const r = montar()
  r.pide('historial|rocky|0'); r.pide('historial|max|0')
  r.pedidos[1].responde({ data: [{ id: 'b', fecha: '2026-12-02', tipo: 'paseo', estado: 'finalizado', perros: { nombre: 'Max' }, servicios: { nombre: 'Paseo' }, profiles: null, cobros: null }], count: 1, error: null }); await settle()
  r.pedidos[0].responde(FALLA); await settle()
  assert.deepEqual(r.dicho, [
    ['historial|max|0', 1, [{ id: 'b', fecha: '2026-12-02', servicio: 'Paseo', perro: 'Max', quien: '', estado: 'finalizado', monto: 0, pago: '' }]],
    ['historial|rocky|0', 'fallo'],
  ])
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
