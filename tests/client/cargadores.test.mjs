// What the loaders ask for and draw (docs/sdd/TASK-056.md): each one runs against stubs of the page and of Supabase.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import * as local from '../../src/lib/localData.js'
import * as UTILES from '../../src/lib/t.js'

const espera = (ms = 25) => new Promise((r) => setTimeout(r, ms))
const pad = (n) => String(n).padStart(2, '0')
const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
const dia = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return iso(d) }

class Nodo {
  constructor() { Object.assign(this, { hijos: [], dataset: {}, style: {}, isConnected: true, className: '', textContent: '' }) }
  appendChild(n) { this.hijos.push(n); return n }
  setAttribute() {}
  addEventListener() {}
  set innerHTML(v) { this.html = v; this.hijos = [] }
  todos(clase) { return this.hijos.flatMap((h) => [...(h.className.split(' ').includes(clase) ? [h] : []), ...h.todos(clase)]) }
}

// tablas: what each table or function answers ({ data, error }); on: the events of the page. pedido = the reads, in order.
function montar(loader, { tablas = {}, inputs = {}, canal, on = {}, mas = {} } = {}) {
  const pedido = [], fotos = []
  const consulta = (t) => {
    pedido.push(t)
    const r = tablas[t] ?? { data: [], error: null }
    const q = new Proxy({}, { get: (_, k) => (k === 'then' ? (ok, mal) => Promise.resolve(r).then(ok, mal) : () => q) })
    return q
  }
  const g = {
    __supa: { from: consulta, rpc: consulta, channel: canal && (() => canal), auth: { getSession: async () => ({ data: { session: { access_token: 't' } } }), ...mas.auth } },
    __ddSesion: async () => ({ uid: 'u1', negocioId: 'A' }), __ddFotos: 'https://fotos.example', __ddUid: () => 'u1',
    __ddUtils: { ...UTILES, ...local, pad, iso, today: () => iso(new Date()), addDays: (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n, 12), miembros: () => [], estadoGrupo: () => 'programado', perrosDe: () => ({ perros: [], relaciones: [] }), perroFoto: () => '', perroFotos: async () => 0, toast() {} },
  }
  const vistos = {}, el = new Nodo()
  const paginaOn = new Proxy(on, { get: (o, k) => o[k] ?? ((...a) => { vistos[k] = a.length > 1 ? a : a[0] }), has: () => true })
  const mount = new Function('globalThis', 'window', 'document', 'fetch', 'URL', `${readFileSync(new URL(`../../src/components/${loader}.js`, import.meta.url), 'utf8')}; return mount`)(
    g, { addEventListener() {}, dispatchEvent() {} }, { createElement: () => new Nodo(), addEventListener() {} },
    async (url) => { fotos.push(url.split('/f/')[1]); return { ok: true, blob: async () => ({}) } }, { createObjectURL: () => 'blob:x', revokeObjectURL() {} })
  const cambiar = mount(el, inputs, paginaOn)
  return { el, pedido, fotos, vistos, cambiar }
}

test('F6: the organizer draws every outing, whatever its hour', async () => {
  const grupos = (...horas) => ({ grupos: { data: horas.map((hora, i) => ({ id: 'g' + i, nombre: 'G' + i, hora, grupo_membresias: [] })), error: null } })
  const horas = (el) => el.todos('dd-org-lane').map((l) => l.dataset.hora)
  const normal = montar('Organizador', { tablas: grupos('08:00', '15:30') })
  await espera()
  assert.deepEqual([horas(normal.el).at(0), horas(normal.el).at(-1), normal.el.todos('dd-org-gcard').length], ['06:00', '19:00', 2], 'as always')
  const borde = montar('Organizador', { tablas: grupos('05:00', '08:00', '21:00') })
  await espera()
  assert.deepEqual([horas(borde.el).at(0), horas(borde.el).at(-1), borde.el.todos('dd-org-gcard').length], ['05:00', '21:00', 3])
})

test('F9: the client downloads the last six photos and those of the walk on screen, once each', async () => {
  // Twelve walks, one a day, with two photos each.
  const paseos = Array.from({ length: 12 }, (_, i) => ({ id: 'p' + i, fecha: dia(-i), estado: 'finalizado', tipo: 'paseo', perro_id: 'd1', detalle: {}, perros: { nombre: 'Rex' } }))
  const tablas = {
    perro_duenos: { data: [{ perro_id: 'd1', rol: 'principal', perros: { id: 'd1', nombre: 'Rex', activo: true } }], error: null },
    prestaciones: { data: paseos, error: null },
    paseo_foto_perros: { data: paseos.flatMap((p, i) => [{ foto_id: `${i}a`, prestacion_id: p.id }, { foto_id: `${i}b`, prestacion_id: p.id }]), error: null },
  }
  const c = montar('ClienteBridge', { tablas, inputs: { paseo: 'p0' } })
  await espera()
  assert.deepEqual(c.fotos.sort(), ['0a', '0b', '1a', '1b', '2a', '2b'])
  c.cambiar({ paseo: 'p9' })
  await espera()
  assert.deepEqual(c.fotos.slice(6).sort(), ['9a', '9b'])
  assert.deepEqual(c.vistos.misFotos.filter((f) => f.paseoId === 'p9').map((f) => f.id), ['9a', '9b'])
  assert.deepEqual(c.vistos.misFotos.slice(0, 6).map((f) => f.fecha), [0, 0, -1, -1, -2, -2].map(dia), 'the newest first')
  c.cambiar({ paseo: 'p0' }); c.cambiar({ paseo: 'p9' })
  await espera()
  assert.equal(c.fotos.length, 8, 'nothing twice')
})

test('F10: the dogs of an outing that change together are read once', async () => {
  const oyen = [], canal = { on: (_, f, leer) => { oyen.push({ ...f, leer }); return canal }, subscribe() {} }
  const w = montar('DataBootstrap', { canal })
  await espera()
  const cuantas = () => w.pedido.filter((t) => t === 'prestaciones').length, antes = cuantas()
  const paseos = oyen.find((o) => o.table === 'prestaciones')
  for (let i = 0; i < 8; i++) paseos.leer()
  await espera(400)
  assert.equal(cuantas() - antes, 1)
})

test('F11: nobody reads the text of an error that was not written for them', async () => {
  const dice = async (mode, tablas, auth, inputs = {}) => {
    const oye = []
    const c = montar('SupaAuthForm', { tablas, mas: { auth }, inputs: { mode, nonce: 0 }, on: { failed: (m) => oye.push(m), session() {}, enviando() {} } })
    c.cambiar({ mode, nonce: 1, email: 'a@b.co', pw: 'x', nombre: 'Ana', rol: 'EMPRESA', codigo: 'X', politica: '1', docAutorizacion: '1', tipo: 'aviso_rol', version: 1, ...inputs })
    await espera()
    return oye.at(-1)
  }
  const sesion = { getSession: async () => ({ data: { session: { user: { id: 'u1', email: 'a@b.co' } } } }), updateUser: async () => ({ error: null }) }
  const red = { data: null, error: { message: 'TypeError: Failed to fetch', code: '' }, status: 0 }, raro = { data: null, error: { message: 'canceling statement', code: '57014' }, status: 500 }
  const conocido = { data: null, error: { message: 'documento_invalido', code: 'P0001' }, status: 400 }
  for (const [mode, rpc, propio] of [['signup', 'provision_negocio', 'No pudimos crear tu cuenta.'], ['join', 'redeem_invite', 'No pudimos validar la invitación.'],
    ['completar', 'provision_negocio', 'No pudimos crear tu cuenta.'], ['aceptar', 'consentimiento_aceptar', 'No pudimos registrar tu aceptación. Intenta de nuevo.'],
    ['condiciones', 'aceptacion_registrar', 'No pudimos registrar tu aceptación. Intenta de nuevo.']]) {
    // signup and join look for a session when they open, and find it when the button is pressed.
    const auth = () => { let n = mode === 'signup' || mode === 'join' ? 0 : 1; return { ...sesion, getSession: async () => (n++ ? sesion.getSession() : { data: { session: null } }) } }
    assert.equal(await dice(mode, { [rpc]: red }, auth()), 'No pudimos conectar. Revisa tu conexión e intenta de nuevo.', mode)
    assert.equal(await dice(mode, { [rpc]: raro }, auth()), propio, mode)
  }
  assert.match(await dice('completar', { provision_negocio: conocido }, sesion), /^Revisa tu documento/)
  const nadie = { getSession: async () => ({ data: { session: null } }) }
  assert.equal(await dice('signup', {}, { ...nadie, signUp: async () => ({ data: {}, error: { code: 'user_already_exists', message: 'User already registered', status: 422 } }) }), 'Ese correo ya está en uso por otra cuenta.')
  assert.equal(await dice('signup', {}, { ...nadie, signUp: async () => ({ data: {}, error: { code: 'x', message: 'Database error saving new user', status: 500 } }) }), 'No pudimos crear tu cuenta.')
})
