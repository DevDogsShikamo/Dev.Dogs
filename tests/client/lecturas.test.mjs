// TASK-039: what could not be read is said, never drawn as empty. Every loader runs against stubs with the events its
// page really gives it (read from the `Custom X on(...)` line), and each read fails on its own.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { transformSync } from 'esbuild'
import * as local from '../../src/lib/localData.js'
import { perrosDe } from '../../src/lib/relaciones.js'
import * as UTILES from '../../src/lib/t.js'
import { avisoServidor } from '../../src/lib/avisoServidor.js'

const text = (p) => readFileSync(new URL('../../src/' + p, import.meta.url), 'utf8')
const settle = () => new Promise((r) => setTimeout(r, 25))
const pad = (n) => String(n).padStart(2, '0')
const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
const HOY = iso(new Date())
const FALLA = { data: null, error: { message: 'x' } }

// One row that every query understands.
const perro = { id: 'd1', nombre: 'Rex', activo: true }
const fila = {
  id: 'x1', nombre: 'Ana', perro_id: 'd1', dueno_id: 'c1', rol: 'principal', tipo: 'paseo', estado: 'programado', fecha: HOY, hora: '08:00',
  detalle: { hora: '08:00' }, cuidador_id: 'w1', perros: perro, servicios: { nombre: 'Paseo', tipo: 'paseo' }, profiles: { nombre: 'Ana' },
  zonas: ['Norte'], cierres: [], horario: { dias: ['lun'], franjas: [['07:00', '12:00']] }, created_at: HOY + 'T10:00:00Z', expires_at: '2099-01-01',
  secciones: [{ clave: 'a', titulo: 'A', texto: 'a' }], version: 1, publicada_at: HOY, rating: 5, texto: 'x',
}
const RPC = {
  is_owner: true, has_finanzas: true, notificaciones_sin_leer: 1, cuenta_pendientes: { congelada: false },
  mis_datos_exportar: { perfil: { nombre: 'Ana' }, solicitudes: [] }, mi_identidad: { doc_tipo: 'CC', doc_numero: '1', verificacion: 'aprobado' },
}

// The events of a loader in a page, as the page wires them.
function eventos(pagina, loader) {
  const m = new RegExp(`Custom ${loader}\\b[^\\n]*? on\\(([^)]*)\\)`).exec(text(`pages/${pagina}/${pagina}.muten`))
  assert.ok(m, `${pagina} mounts ${loader}`)
  return m[1].split(',').map((e) => e.split(':')[0].trim())
}

// A query is named by its table, plus the role it asks for or ":sin" for the bookings without a walker.
function montar(pagina, loader, { inputs = {}, filas = {} } = {}) {
  const falla = new Set(), visto = {}, estados = {}, retardo = []
  const consulta = (tabla, rpc) => {
    let nombre = tabla, uno = false
    const q = new Proxy({}, { get: (_, k) => {
      if (k === 'then') {
        const mal = falla.has(nombre), espera = retardo.shift()
        const datos = rpc ? (RPC[tabla] ?? [fila]) : filas[nombre] ?? [fila]
        const p = Promise.resolve(espera).then(() => mal ? FALLA : { data: uno ? datos[0] : datos, error: null })
        return p.then.bind(p)
      }
      return (...a) => {
        if (k === 'eq' && a[0] === 'rol') nombre = tabla + ':' + a[1]
        if (k === 'is' && a[0] === 'cuidador_id') nombre = tabla + ':sin'
        if (k === 'single' || k === 'maybeSingle') uno = true
        return q
      }
    } })
    return q
  }
  const oyentes = {}
  const win = { addEventListener: (n, f) => { (oyentes[n] ??= []).push(f) }, removeEventListener() {}, dispatchEvent() {} }
  const g = {
    __supa: { from: (t) => consulta(t, false), rpc: (n) => consulta(n, true), auth: { getUser: async () => ({ data: { user: { id: 'u1' } } }), getSession: async () => ({ data: { session: null } }) } },
    __ddSesion: async () => ({ uid: 'u1', negocioId: 'A' }), __ddUid: () => 'u1',
    __ddUtils: {
      ...UTILES, avisoServidor, ...local, pad, iso, today: () => HOY, addDays: (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n, 12), colorFor: () => 'purple',
      miembros: () => [], mesLabel: (m) => m, perroFoto: () => '', perroFotos: async () => 0, estadoGrupo: () => 'programado', perrosDe: (f) => perrosDe(f, () => ''), toast() {},
    },
  }
  const nodo = () => ({ style: {}, dataset: {}, isConnected: true, appendChild() {}, setAttribute() {}, addEventListener() {}, set innerHTML(_) {} })
  const doc = { visibilityState: 'visible', hidden: false, addEventListener() {}, createElement: nodo }
  const on = {}
  for (const e of eventos(pagina, loader)) on[e] = (...a) => { visto[e] = a.length > 1 ? a : a[0] }
  assert.ok(on.lectura, `${pagina}: ${loader} without "lectura: lecturas.anotar"`)
  on.lectura = (lista, e) => { (estados[lista] ??= []).push(e) }
  const mount = new Function('globalThis', 'window', 'document', 'localStorage', 'setInterval', `${text(`components/${loader}.js`)}; return mount`)(
    g, win, doc, { getItem: () => null }, () => 0)
  const el = nodo()
  let cambiar
  return {
    falla, visto, estados, retardo, el, ultimo: (lista) => (estados[lista] || []).at(-1),
    abrir: async () => { cambiar = mount(el, inputs, on); await settle() },
    cambiar: async (i) => { cambiar(i); await settle() }, cambiarYa: (i) => cambiar(i),
    emitir: async (n, detail) => { (oyentes[n] || []).forEach((f) => f({ detail })); await settle() },
  }
}

// [page, loader, what fails, the list, the event that carries its rows, inputs]
const CASOS = [
  ['dashboard', 'DataBootstrap', 'prestaciones', 'hoy', 'groups'],
  ['dashboard', 'DataBootstrap', 'recogida_mis_paseos', 'paradas', 'paradas'],
  ['dashboard', 'DataBootstrap', 'perros', 'perros', 'perros'],
  ['dashboard', 'DataBootstrap', 'servicios', 'servicios', 'servicios'],
  ['dashboard', 'DataBootstrap', 'negocios', 'zonas', 'zonas'],
  ['dashboard', 'DataBootstrap', 'grupos', 'salidas', 'todos'],
  ['dashboard', 'DataBootstrap', 'invitaciones', 'invitaciones', 'invitaciones'],
  ['dashboard', 'DataBootstrap', 'profiles:cliente', 'clientes', 'clientes'],
  ['dashboard', 'DataBootstrap', 'perro_duenos', 'duenos', 'duenos'],
  ['dashboard', 'DataBootstrap', 'negocio_identidad', 'identidad', 'identidad'],
  ['dashboard', 'DataBootstrap', 'negocio_identidad_publica', 'contacto', 'contacto'],
  ['dashboard', 'AgendaCalendario', 'prestaciones', 'calendario', 'detalle'],
  ['dashboard', 'AgendaCalendario', 'profiles', 'calendario', 'noDisp'],
  ['dashboard', 'AgendaCalendario', 'negocios', 'calendario', 'vacas'],
  ['dashboard', 'HorarioBridge', 'profiles', 'horario', 'dias'],
  ['dashboard', 'Organizador', 'grupos', 'organizador', null],
  ['dashboard', 'Organizador', 'perros', 'organizador', null],
  ['dashboard', 'EmpresaBridge', 'resenas', 'resenas', 'resenas'],
  ['empresa', 'EmpresaBridge', 'prestaciones', 'hoy', 'stats'],
  ['empresa', 'EmpresaBridge', 'prestaciones', 'paseadores', 'paseadores'],
  ['empresa', 'EmpresaBridge', 'profiles:paseador', 'paseadores', 'paseadores'],
  ['empresa', 'EmpresaBridge', 'profiles:cliente', 'clientes', 'clientes'],
  ['empresa', 'EmpresaBridge', 'profiles:empresa', 'gestion', 'gestion'],
  ['empresa', 'EmpresaBridge', 'perros', 'perros', 'perros'],
  ['empresa', 'EmpresaBridge', 'perro_duenos', 'duenos', 'duenos'],
  ['empresa', 'EmpresaBridge', 'negocio_identidad', 'identidad', 'identidad'],
  ['empresa', 'EmpresaBridge', 'negocios', 'zonas', 'zonas'],
  ['empresa', 'EmpresaBridge', 'servicios', 'servicios', 'servicios'],
  ['empresa', 'EmpresaBridge', 'invitaciones', 'invitaciones', 'invitaciones'],
  ['empresa', 'EmpresaBridge', 'resenas', 'resenas', 'resenas'],
  ['empresa', 'SalidasBridge', 'grupos', 'salidas', 'salidas'],
  ['empresa', 'AgendaEmpresaBridge', 'prestaciones', 'agenda', 'agenda', { semana: 0 }],
  ['empresa', 'PlanesBridge', 'suscripciones', 'planes', 'planes'],
  ['dashboard', 'PlanesBridge', 'is_owner', 'planes', 'planes'],
  ['empresa', 'PlanesBridge', 'has_finanzas', 'planes', 'planes'],
  ['empresa', 'NotificacionesBridge', 'notificaciones_mias', 'avisos', 'items'],
  ['cliente', 'ClienteBridge', 'perro_duenos', 'perros', 'misPerros'],
  ['cliente', 'ClienteBridge', 'perro_duenos', 'paseos', 'misPaseos'],
  ['cliente', 'ClienteBridge', 'prestaciones', 'paseos', 'misPaseos'],
  ['cliente', 'ClienteBridge', 'grupos', 'salidas', 'salidas'],
  ['cliente', 'ClienteBridge', 'servicios', 'servicios', 'servicios'],
  ['cliente', 'ClienteBridge', 'resenas', 'resena', 'miResena'],
  ['cliente', 'ClienteBridge', 'negocio_identidad_publica', 'identidad', 'identidad'],
  ['cliente', 'PoliticaBridge', 'negocio_politicas', 'politica', 'secciones'],
  ['condiciones', 'PoliticaBridge', 'negocio_politicas', 'politica', 'secciones'],
  ['cliente', 'IncidentesBridge', 'incidentes', 'incidentes', 'items'],
  ['cliente', 'RecogidaBridge', 'recogida_de', 'recogida', null, { perro: 'd1' }],
  ['misdatos', 'MisDatosBridge', 'mis_datos_exportar', 'misdatos', 'perfil'],
  ['misdatos', 'MisDatosBridge', 'cuenta_pendientes', 'pendientes', 'pendientes'],
]
for (const [pagina, loader, lectura, lista, evento, inputs] of CASOS) {
  test(`L1 ${pagina}/${loader}: "${lista}" says it failed when ${lectura} fails, and is read on the next try`, async () => {
    const r = montar(pagina, loader, { inputs })
    r.falla.add(lectura)
    await r.abrir()
    assert.equal(r.ultimo(lista), 'fallo')
    if (evento) assert.ok(!(evento in r.visto) || (Array.isArray(r.visto[evento]) && !r.visto[evento].length), `${evento} was sent from a failed read`)
    r.falla.clear()
    await r.emitir('supa:refresh', 'falta')
    assert.equal(r.ultimo(lista), 'listo')
    if (evento) assert.ok(evento in r.visto, `${evento} not sent`)
  })
}

test('a client without dogs has read their walks: there are none', async () => {
  const r = montar('cliente', 'ClienteBridge', { filas: { perro_duenos: [] } })
  await r.abrir()
  assert.equal(r.ultimo('paseos'), 'listo')
  assert.deepEqual(r.visto.misPaseos, [])
})

test('in the walker page EmpresaBridge does not answer for the lists of the walker', async () => {
  const r = montar('dashboard', 'EmpresaBridge')
  await r.abrir()
  assert.deepEqual(Object.keys(r.estados), ['resenas'])
})

test('a walker whose name could not be read is not "Sin asignar"', async () => {
  const r = montar('empresa', 'SalidasBridge')
  r.falla.add('profiles:paseador')
  await r.abrir()
  assert.equal(r.visto.salidas[0].cuidadorNombre, 'Paseador')
})

test('L5: another week of the agenda is not known until it answers, and a late answer is dropped', async () => {
  const r = montar('empresa', 'AgendaEmpresaBridge', { inputs: { semana: 0 } })
  await r.abrir()
  assert.deepEqual(r.estados.agenda, ['', 'listo'])
  r.falla.add('prestaciones')
  await r.cambiar({ semana: 1 })
  assert.deepEqual(r.estados.agenda, ['', 'listo', '', 'fallo'])
  r.falla.clear()
  const antes = r.estados.agenda.length
  let soltar
  r.retardo.push(null, null, new Promise((ok) => { soltar = ok }))  // the walkers' names and what nobody has at once, the outings of week 2 later
  r.cambiarYa({ semana: 2 })
  await settle()
  r.falla.add('prestaciones')
  await r.cambiar({ semana: 3 })
  soltar(); await settle()
  assert.deepEqual(r.estados.agenda.slice(antes), ['', '', 'fallo'])
})

test('L5: another range of the calendar is not known until it answers; a refresh that fails keeps the blocks', async () => {
  const r = montar('dashboard', 'AgendaCalendario')
  await r.abrir()
  assert.deepEqual(r.estados.calendario, ['', 'listo'])
  assert.equal(r.visto.eventos.length, 1)
  r.falla.add('prestaciones')
  await r.emitir('supa:refresh')
  assert.equal(r.visto.eventos.length, 1, 'a failed refresh emptied the calendar')
  await r.emitir('cal:nav', { anchor: '2020-01-06', view: 'semana', sel: '2020-01-06' })
  assert.deepEqual(r.estados.calendario.slice(-2), ['', 'fallo'])
  assert.equal(r.visto.eventos.length, 0, 'the week before stayed under the new dates')
})

test('L9: "Reintentar" leaves alone a schedule and legal data already read; a save reads them again', async () => {
  for (const [pagina, loader, evento] of [['dashboard', 'HorarioBridge', 'dias'], ['dashboard', 'DataBootstrap', 'identidad'], ['empresa', 'EmpresaBridge', 'identidad']]) {
    const r = montar(pagina, loader)
    await r.abrir()
    delete r.visto[evento]
    await r.emitir('supa:refresh', 'falta')
    assert.ok(!(evento in r.visto), `${loader}: ${evento} was sent again over what is being edited`)
    await r.emitir('supa:refresh')
    assert.ok(evento in r.visto, `${loader}: ${evento} not read after a save`)
  }
})

test('the lists of an open dog and of the state of a page start again as not known', async () => {
  const r = montar('cliente', 'RecogidaBridge', { inputs: { perro: 'd1' } })
  await r.abrir()
  await r.cambiar({ perro: 'd2' })
  assert.deepEqual(r.estados.recogida, ['', 'listo', '', 'listo'])
  for (const [pagina, loader, listas] of [['dashboard', 'HorarioBridge', ['horario']], ['dashboard', 'DataBootstrap', ['identidad', 'contacto']], ['empresa', 'EmpresaBridge', ['identidad']], ['cliente', 'PoliticaBridge', ['politica']], ['misdatos', 'MisDatosBridge', ['misdatos', 'pendientes']], ['dashboard', 'Organizador', ['organizador']]]) {
    const m = montar(pagina, loader)
    await m.abrir()
    for (const l of listas) assert.deepEqual(m.estados[l], ['', 'listo'], `${loader}: ${l}`)
  }
})

// L3. How many reads each loader has and the lists it reports. A new read changes the count: report it, or say here why it
// may stay silent.
const LECTURAS = {
  'AgendaCalendario.js': [3, ['calendario']],
  'AgendaEmpresaBridge.js': [3, ['agenda', 'sinAsignar', 'tablero']], // names fall back to "Paseador"
  'ClienteBridge.js': [10, ['identidad', 'paseos', 'perros', 'resena', 'salidas', 'servicios']], // photos (WP-7a), plan, name, proposals
  'DataBootstrap.js': [12, ['clientes', 'contacto', 'duenos', 'hoy', 'identidad', 'invitaciones', 'paradas', 'perros', 'salidas', 'servicios', 'zonas']], // bookings without a walker
  'DirectorioBridge.js': [1, []], // its own state: the page says it and offers to try again
  'EmpresaBridge.js': [13, ['clientes', 'duenos', 'gestion', 'hoy', 'identidad', 'invitaciones', 'paseadores', 'perros', 'resenas', 'servicios', 'zonas']], // proposals
  'HorarioBridge.js': [1, ['horario']],
  'IncidentesBridge.js': [1, ['incidentes']],
  'IslaEmpresaBridge.js': [1, []], // the bubble says nothing until a read of today
  'MisDatosBridge.js': [3, ['misdatos', 'pendientes']], // mi_identidad: "" never closes the portals
  'NegocioPublico.js': [1, []], // its own state, like the directory
  'NotificacionesBridge.js': [3, ['avisos']], // the count of the bell; "Ver más" stays to be pressed again
  'Organizador.js': [2, ['organizador']],
  'PaginaBridge.js': [1, ['pagina']],
  'PlanesBridge.js': [3, ['planes']],
  'PoliticaBridge.js': [1, ['politica']],
  'RecogidaBridge.js': [1, ['recogida']],
  'CuentaBridge.js': [2, []], // its own state, cuenta.estado
  'ReportesBridge.js': [7, ['pendientes']], // the rest, its own state, reportes.estado
  'ResenasBridge.js': [1, []], // the landing hides its reviews
  'RutaBridge.js': [2, []], // says it itself
  'SalidasBridge.js': [2, ['salidas']], // names fall back to "Paseador"
  'FotoUpload.js': [1, []], // a write
  'FotosBridge.js': [3, []], // the letters are on screen: a photo that cannot be read hides nothing
  'SupaAuthForm.js': [12, []], // the session, with its own errors
}
test('L3: every read of a loader is reported or has its reason here', () => {
  const dir = new URL('../../src/components/', import.meta.url)
  for (const f of readdirSync(dir)) {
    const src = text('components/' + f), n = (src.match(/\.(from|rpc)\("/g) || []).length
    if (!n) { assert.ok(!(f in LECTURAS), f); continue }
    const listas = [...new Set([...src.matchAll(/leida\((?:w\.)?on, "(\w+)"/g)].map((m) => m[1]))].sort()
    assert.deepEqual([f, n, listas], [f, LECTURAS[f]?.[0], LECTURAS[f]?.[1]])
  }
})

test('L3: every list a page names is reported by a loader', () => {
  const dichas = new Set(Object.values(LECTURAS).flatMap(([, l]) => l))
  const archivos = ['cliente', 'empresa', 'dashboard', 'misdatos', 'condiciones'].map((p) => `pages/${p}/${p}.muten`)
    .concat(readdirSync(new URL('../../src/parts/', import.meta.url)).map((p) => 'parts/' + p))
  const nombradas = new Set()
  for (const a of archivos) for (const m of text(a).matchAll(/(?:leidas contains|fallidas contains|Lectura\(lista:) "(\w+)"/g)) { nombradas.add(m[1]); assert.ok(dichas.has(m[1]), `${a}: ${m[1]}`) }
  assert.deepEqual([...dichas].filter((l) => !nombradas.has(l)), [], 'reported but shown nowhere')
})

// ---- Writes and files that start from a read (src/lib) ----
function cargar(archivo, supa, extra = {}) {
  const avisos = [], g = { window: { dispatchEvent() {} }, CustomEvent: class {} }
  const js = transformSync(text(archivo).replace(/^import type .*$/gm, ''), { loader: 'ts', format: 'cjs' }).code
  const mods = {
    './authActions': { supa, toast: (m) => avisos.push(m), resolveSesion: async () => ({ uid: 'u1', negocioId: 'A' }), signOut() {}, mesLabel: (m) => m },
    './localData.js': local, './t.js': UTILES, './outbox': { onSynced() {}, rpcOrQueue() {} }, './estados.js': { estadoLabel: (e) => e }, ...extra,
  }
  const module = { exports: {} }
  new Function('module', 'exports', 'require', 'window', 'CustomEvent', 'document', 'URL', js)(module, module.exports, (n) => mods[n] ?? {}, g.window, g.CustomEvent, extra.document, extra.URL)
  return { ...module.exports, avisos }
}
// `lecturas`: what each read answers, in order. Every write is kept.
function base(lecturas) {
  const escrito = []
  const q = (tabla) => {
    const paso = new Proxy({}, { get: (_, k) => {
      if (k === 'then') { const p = Promise.resolve(lecturas.length > 1 ? lecturas.shift() : lecturas[0]); return p.then.bind(p) }
      if (k === 'update') return (v) => { escrito.push(v); const p = Promise.resolve({ error: null }); return { eq: () => p } }
      return () => paso
    } })
    return paso
  }
  return { escrito, supa: { from: q, rpc: q } }
}

test('L4: zones that could not be read are not written', async () => {
  for (const [f, esperado] of [['zonaAgregar', ['Norte', 'Sur']], ['zonaQuitar', ['Norte']]]) {
    const mal = base([FALLA]), d = cargar('lib/data.ts', mal.supa)
    d[f]('Sur'); await settle()
    assert.deepEqual(mal.escrito, [], f)
    assert.equal(d.avisos.length, 1, f + ' said nothing')
    const bien = base([{ data: { zonas: f === 'zonaAgregar' ? ['Norte'] : ['Norte', 'Sur'] }, error: null }])
    cargar('lib/data.ts', bien.supa)[f]('Sur'); await settle()
    assert.deepEqual(bien.escrito, [{ zonas: esperado }])
  }
})

test('TASK-056 F12: the schedule is written without asking who is signed in again, and a failure is said', async () => {
  const escrito = [], supa = { from: () => ({ update: (v) => (escrito.push(v), { eq: async () => FALLA }) }), auth: { getUser: async () => ({ data: { user: null } }) } }
  const d = cargar('lib/data.ts', supa)
  d.horarioGuardar(['lun'], 7, 12, false, 0, 0); await settle()
  assert.deepEqual([escrito, d.avisos.length], [[{ horario: { dias: ['lun'], franjas: [['07:00', '12:00']] } }], 1])
})

test('TASK-057 A3: an invitation that asks for the code opens the dialog, and is sent again after it', async () => {
  const pedidos = [], supa = { rpc: async (fn, d) => (pedidos.push([fn, d.p_rol]), pedidos.length === 1 ? { data: null, error: { message: 'confirmacion_requerida' } } : { data: 'ABCDEFG-HJKMNPQ', error: null }) }
  let seguir
  const d = cargar('lib/data.ts', supa, { './confirmar': { exigeConfirmacion: (e) => /confirmacion_requerida/.test(e.message), pedirConfirmacion: (fn) => { seguir = fn } }, './share': { copiarCodigo() {} } })
  d.invitarCrear('empresa', 'a@example.com'); await settle()
  assert.deepEqual([pedidos.length, d.avisos], [1, []])
  seguir(); await settle()
  assert.deepEqual(pedidos, [['invitacion_crear', 'empresa'], ['invitacion_crear', 'empresa']])
})

test('L4: relations of a dog that could not be read are not written', async () => {
  for (const f of ['relacionSet', 'relacionQuitar']) {
    const mal = base([FALLA]), d = cargar('lib/data.ts', mal.supa)
    d[f]('a', 'b', 'cuidado', '', ''); await settle()
    assert.deepEqual(mal.escrito, [], f)
    assert.equal(d.avisos.length, 1, f + ' said nothing')
  }
  const bien = base([{ data: { incompatibles: [{ id: 'z', nivel: 'tolera', nota: '' }] }, error: null }])
  cargar('lib/data.ts', bien.supa).relacionSet('a', 'b', 'cuidado', '', ''); await settle()
  assert.deepEqual(bien.escrito.map((e) => e.incompatibles.map((x) => x.id)), [['z', 'b'], ['z', 'a']])
})

test('the file of a dog keeps the letters of its name', async () => {
  const nombres = [], a = { click() { nombres.push(this.download) }, remove() {} }
  const x = cargar('lib/export.ts', base([{ data: [], error: null }]).supa, { document: { createElement: () => a, body: { appendChild() {} } }, URL: { createObjectURL: () => 'blob:x', revokeObjectURL() {} } })
  x.descargarEstadoCuentaCSV('d1', 'Lucía Ñoña'); await settle()
  assert.deepEqual(nombres, ['estado-de-cuenta-lucia-nona.csv'])
})

test('L4: a statement or a month that could not be read is not downloaded', async () => {
  const bajados = []
  const document = { createElement: () => ({ click() { bajados.push(1) }, remove() {} }), body: { appendChild() {} } }
  const URL = { createObjectURL: () => 'blob:x', revokeObjectURL() {} }
  for (const [f, ...a] of [['descargarEstadoCuentaCSV', 'd1', 'Rex'], ['descargarEstadoCuentaExcel', 'd1', 'Rex'], ['exportarMesCSV', '2026-12'], ['exportarMesExcel', '2026-12']]) {
    const x = cargar('lib/export.ts', base([FALLA]).supa, { document, URL })
    x[f](...a); await settle()
    assert.equal(bajados.length, 0, f)
    assert.deepEqual(x.avisos.length, 1, f + ' said nothing')
  }
  cargar('lib/export.ts', base([{ data: [], error: null }]).supa, { document, URL }).descargarEstadoCuentaCSV('d1', 'Rex'); await settle()
  assert.equal(bajados.length, 1, 'a real answer is downloaded')
})
