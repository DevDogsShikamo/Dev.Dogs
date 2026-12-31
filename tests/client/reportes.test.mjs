// ReportesBridge.js against stubs: a report that could not be read says so; it never looks like a month without income.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { leida, pageAll } from '../../src/lib/localData.js'
import * as UTILES from '../../src/lib/t.js'

const src = readFileSync(new URL('../../src/components/ReportesBridge.js', import.meta.url), 'utf8')
const settle = () => new Promise((r) => setTimeout(r, 25))
const pad = (n) => String(n).padStart(2, '0')
const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
const HOY = '2026-12-28', FALLA = { data: null, error: { message: 'x' } }
const cobro = { prestacion_id: 'c1', precio_aplicado: 20000, cobrable: true, cobrado: false, prestaciones: { fecha: HOY, cuidador_id: 'w1', perro_id: 'd1', servicios: { nombre: 'Paseo' }, perros: { nombre: 'Rex' } } }

// `falla` names the reads that answer with an error: rpc names, "profiles", or a cobros read (mes, pendientes, dias30).
function montar() {
  const falla = new Set(), estados = [], visto = {}
  // A query answers whatever was chained on it; `nombre` gives its name from the selected columns.
  const consulta = (nombre, data) => {
    let columnas = ''
    const q = new Proxy({}, { get: (_, k) => {
      if (k === 'then') { const p = Promise.resolve().then(() => falla.has(nombre(columnas)) ? FALLA : { data, error: null }); return p.then.bind(p) }
      return (...a) => { if (k === 'select') columnas = a[0]; return q }
    } })
    return q
  }
  const supa = {
    rpc: (n) => consulta(() => n, n === 'perro_duenos_nombres' ? [{ perro_id: 'd1', nombre: 'Ana', dueno_id: 'a1', perro: 'Rex' }] : true),
    from: (t) => t === 'profiles' ? consulta(() => t, [{ id: 'w1', nombre: 'Walker' }])
      : consulta((c) => c.startsWith('prestacion_id') ? 'pendientes' : c.includes('cuidador_id') ? 'dias30' : 'mes', [cobro]),
  }
  const g = { __supa: supa, __ddSesion: async () => ({ negocioId: 'A' }), __ddUtils: { ...UTILES, pad, iso, addDays: (d, n) => new Date(d.getTime() + n * 864e5), today: () => HOY, pageAll, leida, mesLabel: (m) => m } }
  const win = { addEventListener: (_, f) => { win.refrescar = f } }
  const on = { estado: (e) => estados.push(e), lectura: (_, como) => { visto.lectura = como } }
  for (const k of ['meses', 'mesServicios', 'ingresosDia', 'topServicios', 'porPaseador', 'pendientes']) on[k] = (v) => { visto[k] = v }
  const mount = new Function('globalThis', 'window', `${src}; return mount`)(g, win)
  let mes
  return { falla, estados, visto, abrir: () => { mes = mount({ style: {} }, { mes: '' }, on) }, elegir: (m) => mes({ mes: m }), refrescar: () => win.refrescar() }
}

test('every figure read: "listo", with the names and amounts', async () => {
  const r = montar(); r.abrir(); await settle()
  assert.deepEqual(r.estados, ['listo'])
  assert.deepEqual(r.visto.porPaseador, [{ id: 'w1', nombre: 'Walker', monto: 20000, paseos: 1 }])
  const { perroId, perro, duenoId, dueno, monto } = r.visto.pendientes[0]
  assert.deepEqual([perroId, perro, duenoId, dueno, monto], ['d1', 'Rex', 'a1', 'Ana', 20000]) // TASK-058
  assert.deepEqual(r.visto.topServicios, [{ servicio: 'Paseo', monto: 20000 }])
})

for (const parte of ['has_finanzas', 'is_owner', 'mes', 'pendientes', 'dias30', 'profiles', 'perro_duenos_nombres']) {
  test(`"fallo" when ${parte} cannot be read, and "listo" on the next try`, async () => {
    const r = montar(); r.falla.add(parte); r.abrir(); await settle()
    assert.deepEqual(r.estados, ['fallo'])
    if (parte === 'pendientes') assert.equal(r.visto.lectura, 'fallo', 'the records of the clients say it too')
    r.falla.clear(); r.refrescar(); await settle()
    assert.deepEqual(r.estados, ['fallo', 'listo'])
  })
}

test('a refresh that fails keeps the month on screen; another month that fails does not show the old figures', async () => {
  const r = montar(); r.abrir(); await settle()
  r.falla.add('mes'); r.refrescar(); await settle()
  assert.deepEqual(r.estados, ['listo'])
  r.elegir('2026-11'); await settle()
  assert.deepEqual(r.estados, ['listo', '', 'fallo'])
  r.falla.clear(); r.elegir('2026-12'); await settle()
  assert.deepEqual(r.estados.slice(3), ['', 'listo'])
})
