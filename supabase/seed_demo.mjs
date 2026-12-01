// Demo data for manual testing on STAGING (never production: loadConfig refuses it).
//   3 companies (owner + walkers + clients), 1 freelance walker with own clients, 20 dogs with one owner each,
//   one weekday group per walker, and the walks Mon–Fri from today to SEED_HASTA, created by the same
//   agenda_materializar the app and the daily cron use.
// Idempotent: fixed ids, re-running upserts the same rows. Every account shares DEMO_PASSWORD (env var, never stored).
//
//   DEMO_PASSWORD='…' node supabase/seed_demo.mjs
import { createClient } from '@supabase/supabase-js'
import { loadConfig } from '../tests/security/_env.mjs'
import { aprobar } from '../tests/security/_actors.mjs'
import { AVISO_ROL_VERSION, POLITICA_VERSION, TERMINOS_NEGOCIO_VERSION } from '../src/lib/politica.js'

const SEED_HASTA = '2026-12-31'
const PASSWORD = process.env.DEMO_PASSWORD
if (!PASSWORD || PASSWORD.length < 8) throw new Error('set DEMO_PASSWORD (8+ chars) to the password every demo account gets')

const cfg = loadConfig()
const db = createClient(cfg.url, cfg.serviceKey, { auth: { persistSession: false, autoRefreshToken: false }, realtime: { transport: class {} } })
const ok = ({ error, data }, what) => {
  if (error) throw new Error(`${what}: ${error.message}`)
  return data
}

// Fixed ids in their own namespace (the attack-suite fixtures use 0d0d0d…).
const uuid = (kind, n) => `dede00${kind}-0000-4000-8000-${String(n).padStart(12, '0')}`
const hoy = new Date(Date.now() - 5 * 36e5).toISOString().slice(0, 10) // Bogotá day, the clock every RPC uses

const NEGOCIOS = [
  { key: 'norte', nombre: 'Patitas del Norte', tipo: 'empresa', precio: 20000, razon: 'Patitas del Norte SAS', doc: ['NIT', '901100200-1'], dir: 'Calle 116 # 15-20, Bogotá' },
  { key: 'sur', nombre: 'Huellitas del Sur', tipo: 'empresa', precio: 22000, razon: 'Huellitas del Sur SAS', doc: ['NIT', '901100300-2'], dir: 'Carrera 51 # 2-15, Medellín' },
  { key: 'centro', nombre: 'Cola Feliz Centro', tipo: 'empresa', precio: 25000, razon: 'Cola Feliz SAS', doc: ['NIT', '901100400-3'], dir: 'Calle 19 # 4-30, Bogotá' },
  { key: 'free', nombre: 'Camilo Paseos', tipo: 'independiente', precio: 18000, razon: 'Camilo Rojas', doc: ['CC', '1032456789'], dir: 'Calle 45 # 22-10, Bogotá' },
]
// Owner of each company; the freelance walker owns his own business.
const DUENOS_NEGOCIO = { norte: 'Laura Gómez', sur: 'Andrés Pérez', centro: 'Mariana Ruiz', free: 'Camilo Rojas' }
// Walkers: 2 + 2 + 1 in the companies; the freelance one walks his own group.
const PASEADORES = [
  { nombre: 'Santiago Ríos', neg: 'norte', zona: 'Usaquén', hora: '08:00' },
  { nombre: 'Valentina Mora', neg: 'norte', zona: 'Chicó', hora: '10:00' },
  { nombre: 'Julián Castro', neg: 'sur', zona: 'El Poblado', hora: '07:30' },
  { nombre: 'Daniela Ospina', neg: 'sur', zona: 'Envigado', hora: '15:00' },
  { nombre: 'Felipe Herrera', neg: 'centro', zona: 'La Candelaria', hora: '09:00' },
  { nombre: 'Camilo Rojas', neg: 'free', zona: 'Teusaquillo', hora: '08:30', freelance: true },
]
const PERROS = [
  ['Rocky', 'Labrador', 'grande', 'energico'], ['Luna', 'Beagle', 'mediano', 'tranquilo'], ['Max', 'Golden retriever', 'grande', 'tranquilo'],
  ['Kira', 'Pastor alemán', 'grande', 'energico'], ['Toby', 'Poodle', 'pequeno', 'tranquilo'], ['Nala', 'Criollo', 'mediano', 'energico'],
  ['Bruno', 'Bulldog francés', 'pequeno', 'tranquilo'], ['Mía', 'Shih tzu', 'pequeno', 'tranquilo'], ['Zeus', 'Husky', 'grande', 'energico'],
  ['Lola', 'Cocker spaniel', 'mediano', 'tranquilo'], ['Thor', 'Rottweiler', 'grande', 'reactivo'], ['Canela', 'Dachshund', 'pequeno', 'energico'],
  ['Simón', 'Border collie', 'mediano', 'energico'], ['Maya', 'Schnauzer', 'pequeno', 'tranquilo'], ['Oreo', 'Pug', 'pequeno', 'tranquilo'],
  ['Coco', 'Criollo', 'mediano', 'tranquilo'], ['Bella', 'Boxer', 'grande', 'energico'], ['Pancho', 'Chihuahua', 'pequeno', 'reactivo'],
  ['Milo', 'Yorkshire', 'pequeno', 'tranquilo'], ['Sasha', 'Samoyedo', 'grande', 'tranquilo'],
]
const CLIENTES = [
  'Ana Torres', 'Carlos Medina', 'Lucía Vargas', 'Jorge Salazar', 'Paula Restrepo', 'Diego Navarro', 'Sofía Cárdenas', 'Mateo Giraldo',
  'Camila Duarte', 'Sebastián León', 'Isabela Muñoz', 'Nicolás Rincón', 'Gabriela Suárez', 'Tomás Arango', 'Valeria Quintero',
  'Emilio Patiño', 'Juliana Rivas', 'Martín Ochoa', 'Natalia Correa', 'Samuel Bernal',
]
// Dogs per business, in order: 6 norte, 6 sur, 4 centro, 4 freelance.
const REPARTO = [['norte', 6], ['sur', 6], ['centro', 4], ['free', 4]]

const slug = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z]+/g, '.').replace(/^\.|\.$/g, '')
const email = (nombre, rol) => `demo.${rol}.${slug(nombre)}@example.com`
const negId = Object.fromEntries(NEGOCIOS.map((n, i) => [n.key, uuid('02', i + 1)]))

// ---- people ---------------------------------------------------------------------------------------------
const people = [] // { id, nombre, email, rol, neg, telefono }
let u = 0
const person = (nombre, rol, neg, tag) => {
  const p = { id: uuid('01', ++u), nombre, rol, neg, email: email(nombre, tag), telefono: `+57 3${String(100000000 + u * 7919).slice(0, 9)}` }
  people.push(p)
  return p
}
const owners = {}
for (const n of NEGOCIOS) if (n.tipo === 'empresa') owners[n.key] = person(DUENOS_NEGOCIO[n.key], 'empresa', n.key, 'empresa')
const walkers = PASEADORES.map((w) => ({ ...w, p: person(w.nombre, 'paseador', w.neg, w.freelance ? 'freelance' : 'paseador') }))
owners.free = walkers.find((w) => w.freelance).p
const clients = CLIENTES.map((nombre, i) => person(nombre, 'cliente', null, 'cliente'))
let c = 0
for (const [neg, n] of REPARTO) for (let i = 0; i < n; i++) clients[c++].neg = neg

async function createUsers() {
  for (const p of people) {
    const { error } = await db.auth.admin.createUser({ id: p.id, email: p.email, password: PASSWORD, email_confirm: true, user_metadata: { nombre: p.nombre } })
    if (error && !/already|exists|registered/i.test(error.message)) throw new Error(`create ${p.email}: ${error.message}`)
    // A re-run keeps the accounts but resets the password to the current DEMO_PASSWORD.
    if (error) ok(await db.auth.admin.updateUserById(p.id, { password: PASSWORD }), `password ${p.email}`)
  }
}

async function data() {
  ok(await db.from('negocios').upsert(NEGOCIOS.map((n) => ({ id: negId[n.key], owner_id: owners[n.key].id, nombre: n.nombre, tipo: n.tipo, slug: `demo-${n.key}` }))), 'negocios')
  // Walkers start without phone: they fill in their own details from the app (that is part of the manual test).
  ok(await db.from('profiles').upsert(people.map((p) => ({ id: p.id, negocio_id: negId[p.neg], rol: p.rol, nombre: p.nombre, verificado: false }))), 'profiles')
  // The phone lives in contactos (20261013170001_s4b_switch.sql moved it out of profiles).
  ok(await db.from('contactos').upsert(people.map((p) => ({ user_id: p.id, negocio_id: negId[p.neg], rol: p.rol, telefono: p.rol === 'paseador' ? null : p.telefono })), { onConflict: 'user_id' }), 'contactos')
  // Everyone accepted the current policy, owners the business terms and clients the role notice: otherwise the
  // app stops them at /aceptar-politica or /aceptar-condiciones instead of their portal.
  ok(await db.from('consentimientos').upsert(people.map((p) => ({ user_id: p.id, policy_version: POLITICA_VERSION })), { onConflict: 'user_id,policy_version', ignoreDuplicates: true }), 'consentimientos')
  ok(await db.from('aceptaciones').upsert([
    ...NEGOCIOS.map((n) => ({ user_id: owners[n.key].id, tipo: 'terminos_negocio', negocio_id: negId[n.key], version: TERMINOS_NEGOCIO_VERSION })),
    ...clients.map((p) => ({ user_id: p.id, tipo: 'aviso_rol', negocio_id: negId[p.neg], version: AVISO_ROL_VERSION })),
  ], { onConflict: 'user_id,tipo,negocio_id,version', ignoreDuplicates: true }), 'aceptaciones')
  // Legal identity (Ley 1480): without it the clients cannot book.
  ok(await db.from('negocio_identidad').upsert(NEGOCIOS.map((n) => ({
    negocio_id: negId[n.key], razon_social: n.razon, doc_tipo: n.doc[0], doc_numero: n.doc[1], direccion: n.dir,
    telefono: owners[n.key].telefono, correo: owners[n.key].email,
  }))), 'negocio_identidad')

  const servId = Object.fromEntries(NEGOCIOS.map((n, i) => [n.key, uuid('05', i + 1)]))
  ok(await db.from('servicios').upsert(NEGOCIOS.map((n) => ({ id: servId[n.key], negocio_id: negId[n.key], tipo: 'paseo', nombre: 'Paseo grupal' }))), 'servicios')
  ok(await db.from('tarifas').upsert(NEGOCIOS.map((n) => ({ servicio_id: servId[n.key], negocio_id: negId[n.key], precio: n.precio, precio_mensual: 0 }))), 'tarifas')

  const perros = PERROS.map(([nombre, raza, tamano, conducta], i) => ({
    id: uuid('03', i + 1), negocio_id: negId[clients[i].neg], nombre, raza, tamano, conducta, activo: true, compatible: conducta !== 'reactivo', incompatibles: [],
  }))
  ok(await db.from('perros').upsert(perros), 'perros')
  ok(await db.from('perro_duenos').delete().in('perro_id', perros.map((p) => p.id)), 'clean perro_duenos')
  ok(await db.from('perro_duenos').insert(perros.map((p, i) => ({ perro_id: p.id, dueno_id: clients[i].id, rol: 'principal', estado: 'activo' }))), 'perro_duenos')

  const grupos = walkers.map((w, i) => ({
    id: uuid('04', i + 1), negocio_id: negId[w.neg], nombre: `Salida ${w.zona}`, zona: w.zona, servicio_id: servId[w.neg],
    cuidador_id: w.p.id, hora: w.hora, duracion_min: 60, color: ['purple', 'blue', 'green', 'yellow', 'teal', 'orange'][i], activo: true,
  }))
  ok(await db.from('grupos').upsert(grupos), 'grupos')

  // Each dog joins a group of its business, round-robin over that business's walkers; Mon–Fri until SEED_HASTA.
  const porNeg = {}
  for (const g of grupos) (porNeg[g.negocio_id] ??= []).push(g)
  const vistos = {}
  const membresias = perros.map((p, i) => {
    const gs = porNeg[p.negocio_id]
    const k = (vistos[p.negocio_id] = (vistos[p.negocio_id] ?? -1) + 1)
    return {
      id: uuid('07', i + 1), grupo_id: gs[k % gs.length].id, perro_id: p.id, activo: true, fecha_desde: hoy, fecha_hasta: SEED_HASTA,
      recurrencia: { tipo: 'semanal', dias: ['lun', 'mar', 'mie', 'jue', 'vie'] },
    }
  })
  ok(await db.from('grupo_membresias').upsert(membresias), 'grupo_membresias')
  let creados = 0
  for (const m of membresias) creados += ok(await db.rpc('agenda_materializar', { p_membresia: m.id }), `materializar ${m.id}`)?.creados ?? 0 // out params: one object, not a list
  return { perros: perros.length, grupos: grupos.length, paseosNuevos: creados }
}

await createUsers()
const res = await data()
// Verification is required to open the portals (20261201100002_documento_unico.sql): the demo accounts come approved.
aprobar(...people.map((p) => p.id))
const line = (p) => `${p.rol.padEnd(9)} ${(NEGOCIOS.find((n) => n.key === p.neg)?.nombre ?? '').padEnd(18)} ${p.nombre.padEnd(18)} ${p.email}`
console.log(people.map(line).join('\n'))
console.log(`\n${people.length} cuentas, ${res.perros} perros, ${res.grupos} salidas, ${res.paseosNuevos} paseos nuevos (lun–vie, ${hoy} a ${SEED_HASTA}).`)
