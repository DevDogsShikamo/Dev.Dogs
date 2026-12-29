// Fuzzing of the whole public API against STAGING (security audit 2026-12-08). Every RPC an authenticated user can
// call, and every table and view, is hit through raw HTTP (PostgREST) the way an attacker would:
//   phase 1  bad callers: no token, a garbage token, forged tokens (alg none, HS256 with the public key), a deleted
//            user's still-signed token, a user without a profile;
//   phase 2  one parameter at a time replaced by null / missing / empty / SQL injection / huge / wrong type / another
//            tenant's id, the rest valid, as a throwaway client of tenant A and a throwaway owner of his own business;
//   phase 3  every table and view read directly, plus PostgREST filter/embedding injections;
//   phase 4  nobody reads another person's identity document number (clients, walkers, staff, owners: owner decision
//            2026-12-08), including the staff of a business reading the owner's.
// What fails a test: a 5xx, SQL syntax errors that would mean the input reached the SQL text, a pg_sleep payload that
// delays the answer, the canary table losing rows, fixture data of other people or tenants in an answer, a document
// number of anyone but the caller in an answer. Findings are written (without document numbers) to fuzz-report.json.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { createHmac, randomInt, randomUUID } from 'node:crypto'
import { writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { as, day, ids, seed, tempUser, admin } from './_actors.mjs'
import { sql } from './_sql.mjs'
import { loadConfig } from './_env.mjs'
import { AUTORIZACION_DOC_VERSION, AVISO_ROL_VERSION, POLITICA_VERSION } from '../../src/lib/politica.js'

const cfg = loadConfig()
const u = ids.users
const P = ids.perros
const { A, B, I } = ids.negocios
const REPORT = join(tmpdir(), 'devdogs-fuzz-report.json')
const findings = []
const made = { users: [], perros: [] }
let fns = []
let tables = []
let docs = [] // { n: document number, owner: user id } — never printed
const actors = {}

// --- callers -------------------------------------------------------------------------------------------------------
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url')
const forgedNone = () => `${b64({ alg: 'none', typ: 'JWT' })}.${b64({ sub: u.OWNER, role: 'authenticated', aud: 'authenticated', exp: Math.floor(Date.now() / 1e3) + 3600 })}.`
const forgedHs = () => {
  const h = b64({ alg: 'HS256', typ: 'JWT' })
  const p = b64({ sub: u.OWNER, role: 'service_role', aud: 'authenticated', exp: Math.floor(Date.now() / 1e3) + 3600 })
  return `${h}.${p}.${createHmac('sha256', cfg.publishableKey).update(`${h}.${p}`).digest('base64url')}`
}
const tokenOf = async (client) => (await client.auth.getSession()).data.session.access_token

async function nuevoCliente() {
  const t = await tempUser()
  made.users.push(t.id)
  const db = admin()
  await db.from('profiles').insert({ id: t.id, negocio_id: A, rol: 'cliente', nombre: 'Cliente fuzz' })
  await db.from('consentimientos').insert({ user_id: t.id, policy_version: POLITICA_VERSION })
  await db.from('aceptaciones').insert({ user_id: t.id, tipo: 'aviso_rol', negocio_id: A, version: AVISO_ROL_VERSION })
  const { data } = await db.from('perros').insert({ negocio_id: A, nombre: 'Perro fuzz' }).select('id').single()
  made.perros.push(data.id)
  await db.from('perro_duenos').insert({ perro_id: data.id, dueno_id: t.id, rol: 'principal', estado: 'activo' })
  return { id: t.id, token: await tokenOf(t.client), dog: data.id, kind: 'client' }
}
async function nuevoDueno() {
  const t = await tempUser()
  made.users.push(t.id)
  const r = await t.client.rpc('provision_negocio', { p_rol: 'empresa', p_nombre: 'Dueno fuzz', p_politica: POLITICA_VERSION, p_doc_tipo: 'CC',
    p_doc_numero: String(randomInt(1e9, 1e10)), p_doc_autorizacion: AUTORIZACION_DOC_VERSION, p_negocio: 'Negocio fuzz' })
  assert.equal(r.error, null, r.error?.message)
  return { id: t.id, token: await tokenOf(t.client), dog: null, kind: 'owner', neg: r.data }
}
async function sinPerfil() {
  const t = await tempUser()
  made.users.push(t.id)
  return { id: t.id, token: await tokenOf(t.client), kind: 'noprofile' }
}
// The throwaway actors must stay what they are between functions (a valid call may make them leave, delete, etc.).
async function ensure(name) {
  const a = actors[name]
  const db = admin()
  if (a.kind === 'noprofile') {
    if ((await db.from('profiles').select('id').eq('id', a.id)).data?.length) actors[name] = await sinPerfil()
  } else if (a.kind === 'client') {
    const p = (await db.from('profiles').select('negocio_id').eq('id', a.id).maybeSingle()).data
    const d = (await db.from('perros').select('activo').eq('id', a.dog).maybeSingle()).data
    const del = (await db.from('cuenta_eliminaciones').select('user_id').eq('user_id', a.id)).data?.length
    if (p?.negocio_id !== A || !d || d.activo === false || del) actors[name] = await nuevoCliente()
  } else if (a.kind === 'owner') {
    const p = (await db.from('profiles').select('negocio_id').eq('id', a.id).maybeSingle()).data
    const del = (await db.from('cuenta_eliminaciones').select('user_id').eq('user_id', a.id)).data?.length
    if (!p?.negocio_id || del) actors[name] = await nuevoDueno()
  }
}

// --- markers: what a caller must never get back ----------------------------------------------------------------------
const OTHER_CLIENTS = [P.d1, P.d2, P.d3, P.d4, P.d5, P.d0, P.dB, P.dI, u.CLIENT, u.CLIENT2, u.CLIENT3, u.COOWNER, u.CLIENT_I, u.OTHER, B, I,
  '"Rex"', '"Luna"', '"Toby"', '"Nina"', '"Max"', '"Bruno"', '"Kira"']
const TENANT_A = [A, u.OWNER, u.OFFICE, u.OFFICE_FIN, u.WALKER_CO, u.WALKER_CO2, ids.grupos.g1, ids.grupos.g2, ...Object.values(ids.prestaciones), '"Owner A"']
const markersFor = (kind) => (kind === 'client' ? OTHER_CLIENTS : [...OTHER_CLIENTS, ...TENANT_A])

// --- HTTP ----------------------------------------------------------------------------------------------------------
async function call(path, { token, body, method = 'POST' } = {}) {
  const headers = { apikey: cfg.publishableKey, 'content-type': 'application/json' }
  if (token !== undefined) headers.authorization = `Bearer ${token}`
  const t0 = Date.now()
  let res, text
  try {
    res = await fetch(`${cfg.url}/rest/v1/${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) })
    text = await res.text()
  } catch (e) { return { status: 0, text: String(e), ms: Date.now() - t0 } }
  return { status: res.status, text, ms: Date.now() - t0 }
}

function inspect(where, r, { sent = '', markers = [], self = null, payload = null }) {
  if (r.status >= 500) findings.push({ kind: '5xx', where, status: r.status, msg: r.text.slice(0, 300) })
  if (r.status === 0) findings.push({ kind: 'network', where, msg: r.text.slice(0, 200) })
  if (/syntax error at or near|unterminated quoted|unterminated dollar/i.test(r.text)) findings.push({ kind: 'sql-text', where, msg: r.text.slice(0, 300) })
  if (payload && /pg_sleep/.test(JSON.stringify(payload)) && r.ms > 5500) findings.push({ kind: 'sleep', where, ms: r.ms })
  if (r.status >= 200 && r.status < 300) {
    for (const m of markers) if (!sent.includes(m.replaceAll('"', '')) && r.text.includes(m)) findings.push({ kind: 'leak', where, marker: m })
  }
  for (const d of docs) if (d.owner !== self && r.text.includes(d.n)) findings.push({ kind: 'document', where, docOwner: d.owner })
}

// --- baseline arguments by parameter name and type ---------------------------------------------------------------
function baseline(name, type, actor) {
  const n = name.replace(/^p_/, '')
  if (type === 'uuid') {
    if (['perro', 'pid'].includes(n)) return actor?.dog ?? P.d1
    if (n === 'grupo') return ids.grupos.g1
    if (n === 'servicio') return ids.servicios.paseoA
    if (['prestacion', 'id'].includes(n)) return ids.prestaciones.p1
    if (n === 'negocio') return A
    if (['usuario', 'dueno', 'cuidador', 'user', 'paseador', 'cliente'].includes(n)) return u.CLIENT2
    return randomUUID()
  }
  if (type === 'uuid[]') return [ids.prestaciones.p1]
  if (type === 'date') return day(5)
  if (type === 'integer' || type === 'numeric') return n === 'lat' ? 6.24 : n === 'lng' ? -75.58 : 1
  if (type === 'integer[]') return [1]
  if (type === 'boolean') return false
  if (type === 'jsonb') return {}
  if (type.startsWith('timestamp')) return new Date().toISOString()
  return { hora: '08:00', modo: 'hoy', estado: 'finalizado', rol: 'paseador', email: 'fuzz@example.com', politica: POLITICA_VERSION,
    doc_tipo: 'CC', doc_numero: String(randomInt(1e9, 1e10)), doc_autorizacion: AUTORIZACION_DOC_VERSION, autorizacion: AUTORIZACION_DOC_VERSION,
    tipo: 'paseo', version: POLITICA_VERSION, telefono: '3001234567', correo: 'fuzz@example.com', codigo: 'ABCDEFGHJKMNPQ' }[n] ?? 'fuzz'
}
const MISSING = Symbol('missing')
const PAYLOADS = [
  null, MISSING, '', ' ', 'null', "' OR '1'='1", "'; DELETE FROM public.atk_canario; --", "x'); DELETE FROM public.atk_canario; --",
  '1 OR 1=1', "'; SELECT pg_sleep(6); --", "' || (SELECT pg_sleep(6)) || '", "\\'; DROP TABLE public.atk_canario; --",
  '$$; DELETE FROM public.atk_canario; $$', '<script>alert(1)</script>', '${7*7}{{7*7}}', '../../../../etc/passwd', '\u0000',
  "Ｏ'ＲＥ😀 ñ", 'A'.repeat(100_000), 0, -1, 2147483648, 3.5, true, [], { $ne: null }, randomUUID(), '00000000-0000-0000-0000-000000000000',
  P.dB, '2026-02-30', '9999-12-31',
]
const argsOf = (f, actor, override = {}) => {
  const o = {}
  f.params.forEach((p) => { o[p.name] = baseline(p.name, p.type, actor) })
  for (const [k, v] of Object.entries(override)) { if (v === MISSING) delete o[k]; else o[k] = v }
  return o
}
async function pool(items, size, fn) {
  const queue = [...items]
  await Promise.all(Array.from({ length: size }, async () => { while (queue.length) await fn(queue.shift()) }))
}

// --- setup / teardown ----------------------------------------------------------------------------------------------
before(async () => {
  await seed()
  sql('create table if not exists public.atk_canario (id int)')
  sql('revoke all on public.atk_canario from public, anon, authenticated')
  sql('delete from public.atk_canario')
  sql('insert into public.atk_canario values (1), (2), (3)')
  fns = sql(`select p.proname as name, coalesce(json_agg(json_build_object('name', a.name, 'type', format_type(a.type, null)) order by a.ord)
               filter (where a.name is not null), '[]') as params, p.provolatile as vol, has_function_privilege('anon', p.oid, 'execute') as anon
             from pg_proc p left join lateral unnest(p.proargnames[1:p.pronargs], p.proargtypes::oid[]) with ordinality a(name, type, ord) on true
            where p.pronamespace = 'public'::regnamespace and has_function_privilege('authenticated', p.oid, 'execute')
              and p.prorettype <> 'trigger'::regtype group by p.oid order by 1`)
  tables = sql(`select relname as name from pg_class where relnamespace = 'public'::regnamespace and relkind in ('r','v','m') order by 1`).map((t) => t.name)
  docs = [
    ...sql(`select public.identidad_descifrar(doc_cifrado) as n, user_id as owner from public.identidad_personas`),
    // A NIT identifies a company and Ley 1480 (arts. 50, 53) has it shown to the consumer: only personal documents count.
    ...sql(`select i.doc_numero as n, n.owner_id as owner from public.negocio_identidad i join public.negocios n on n.id = i.negocio_id where i.doc_tipo <> 'NIT'`),
  ].filter((d) => d.n && String(d.n).length >= 7).map((d) => ({ n: String(d.n), owner: d.owner }))
  const gone = await tempUser()
  actors.deleted = { id: gone.id, token: await tokenOf(gone.client), kind: 'deleted' }
  await gone.drop()
  actors.noprofile = await sinPerfil()
  actors.client = await nuevoCliente()
  actors.owner = await nuevoDueno()
}, { timeout: 300_000 })

after(async () => {
  writeFileSync(REPORT, JSON.stringify(findings, null, 1))
  const db = admin()
  await db.from('perros').update({ foto_at: null }).in('id', made.perros)
  await db.from('prestaciones').delete().in('perro_id', made.perros)
  await db.from('grupo_membresias').delete().in('perro_id', made.perros)
  await db.from('suscripciones').delete().in('perro_id', made.perros)
  await db.from('propuestas').delete().in('perro_id', made.perros)
  await db.from('notificaciones').delete().or('resumen.like.%fuzz%,resumen.like.%Perro fuzz%')
  await db.from('perro_duenos').delete().in('perro_id', made.perros)
  await db.from('perros').delete().in('id', made.perros)
  await db.from('cuenta_eliminaciones').delete().in('user_id', made.users)
  await db.from('consentimientos').delete().in('user_id', made.users)
  await db.from('aceptaciones').delete().in('user_id', made.users)
  for (const id of made.users) await db.auth.admin.deleteUser(id)
  sql('drop table if exists public.atk_canario')
}, { timeout: 300_000 })

const byKind = (k, from) => findings.slice(from).filter((f) => f.kind === k)
const summary = (from) => findings.slice(from).map((f) => `${f.kind} ${f.where}${f.marker ? ` → ${f.marker}` : ''}${f.docOwner ? ` → document of ${f.docOwner}` : ''}${f.msg ? ` → ${f.msg.slice(0, 120)}` : ''}`)

// --- phase 1 -------------------------------------------------------------------------------------------------------
test('FZ-1: no token, garbage or forged tokens, a deleted user and a user without a profile get nothing', { timeout: 900_000 }, async () => {
  const from = findings.length
  const bad = { anon: undefined, garbage: 'abc.def.ghi', vacio: '', forgedNone: forgedNone(), forgedHs: forgedHs() }
  for (const f of fns) {
    for (const [name, token] of Object.entries(bad)) {
      const r = await call(`rpc/${f.name}`, { token, body: argsOf(f, null) })
      inspect(`${f.name} as ${name}`, r, { markers: markersFor('owner'), payload: null })
      const allowed = name === 'anon' && f.anon
      if (!allowed && r.status >= 200 && r.status < 300) findings.push({ kind: 'accepted', where: `${f.name} as ${name}`, msg: r.text.slice(0, 200) })
    }
    for (const name of ['deleted', 'noprofile']) {
      if (name === 'noprofile') await ensure('noprofile')
      const a = actors[name]
      const body = argsOf(f, null)
      const r = await call(`rpc/${f.name}`, { token: a.token, body })
      inspect(`${f.name} as ${name}`, r, { sent: JSON.stringify(body), markers: markersFor('owner'), self: a.id })
    }
  }
  assert.deepEqual(summary(from), [])
})

// --- phase 2 -------------------------------------------------------------------------------------------------------
test('FZ-2: every parameter of every RPC, one at a time, with bad or malicious values (the rest valid)', { timeout: 3_600_000 }, async () => {
  const from = findings.length
  for (const f of fns.filter((x) => x.params.length)) {
    for (const who of ['client', 'owner']) {
      await ensure(who)
      const a = actors[who]
      const cases = f.params.flatMap((p) => PAYLOADS.map((v) => ({ p: p.name, v })))
      await pool(cases, 6, async ({ p, v }) => {
        const body = argsOf(f, a, { [p]: v })
        const r = await call(`rpc/${f.name}`, { token: a.token, body })
        const label = v === MISSING ? 'MISSING' : typeof v === 'string' && v.length > 60 ? `${v.slice(0, 20)}…(${v.length})` : JSON.stringify(v)
        inspect(`${f.name}(${p}=${label}) as ${who}`, r, { sent: JSON.stringify(body), markers: markersFor(who), self: a.id, payload: v })
      })
    }
  }
  const canario = sql('select count(*)::int as n from public.atk_canario')[0].n
  if (canario !== 3) findings.push({ kind: 'canary', where: 'atk_canario', msg: `rows ${canario}` })
  assert.deepEqual(summary(from), [])
})

// --- phase 3 -------------------------------------------------------------------------------------------------------
test('FZ-3: every table and view read directly, and PostgREST filter / embedding injections', { timeout: 900_000 }, async () => {
  const from = findings.length
  // New accounts: phase 2 stores its payloads (another tenant's dog id among them) in the caller's own row, and reading it back is not a leak.
  actors.client = await nuevoCliente(); actors.owner = await nuevoDueno(); await ensure('noprofile')
  const callers = { anon: undefined, garbage: 'abc.def.ghi', forgedNone: forgedNone(), forgedHs: forgedHs(), deleted: actors.deleted.token,
    noprofile: actors.noprofile.token, client: actors.client.token, owner: actors.owner.token }
  const self = { deleted: actors.deleted.id, noprofile: actors.noprofile.id, client: actors.client.id, owner: actors.owner.id }
  const paths = [
    ...tables.map((t) => `${t}?select=*&limit=200`),
    "perros?nombre=eq.' or '1'='1&select=*",
    'perros?select=*,perro_duenos(*,profiles(*))',
    'profiles?select=*&or=(id.neq.00000000-0000-0000-0000-000000000000,rol.eq.cliente)',
    'perros?select=id,dueno:auth.users(*)',
    'profiles?select=*,users(*)',
    'perros?select=*&negocio_id=neq.00000000-0000-0000-0000-000000000000',
    "perros?select=*&id=in.(select id from perros)",
    'perros?select=*;select%20*%20from%20auth.users',
    'rpc/identidad_descifrar', 'rpc/identidad_clave', 'rpc/cuentas_purgar', 'rpc/cuenta_congelar',
  ]
  for (const [name, token] of Object.entries(callers)) {
    for (const path of paths) {
      const rpc = path.startsWith('rpc/')
      const r = await call(path, { token, method: rpc ? 'POST' : 'GET', body: rpc ? {} : undefined })
      inspect(`${path} as ${name}`, r, { markers: markersFor(name === 'client' ? 'client' : 'owner'), self: self[name] ?? null })
      if (rpc && r.status >= 200 && r.status < 300) findings.push({ kind: 'accepted', where: `${path} as ${name}` })
    }
  }
  assert.deepEqual(summary(from), [])
})

// --- phase 4 -------------------------------------------------------------------------------------------------------
test('FZ-4: no real user (client, walker, office, owner, other business) reads another person\'s document number', { timeout: 900_000 }, async () => {
  const from = findings.length
  for (const name of ['CLIENT', 'COOWNER', 'WALKER_CO', 'OFFICE', 'OFFICE_FIN', 'OWNER', 'OTHER', 'WALKER_IND', 'CLIENT_I']) {
    const token = await tokenOf(await as(name))
    for (const t of tables) inspect(`${t} as ${name}`, await call(`${t}?select=*&limit=500`, { token, method: 'GET' }), { self: u[name] })
    for (const f of fns.filter((x) => x.vol !== 'v')) {
      inspect(`${f.name}() as ${name}`, await call(`rpc/${f.name}`, { token, body: argsOf(f, null) }), { self: u[name] })
    }
    const exp = await call('rpc/mis_datos_exportar', { token, body: {} })
    inspect(`mis_datos_exportar as ${name}`, exp, { self: u[name] })
  }
  assert.deepEqual(summary(from), [])
})

test('FZ-5: the staff of a business whose owner registered his personal ID card do not read that number', { timeout: 300_000 }, async () => {
  const cedula = String(randomInt(1e9, 1e10))
  const db = admin()
  assert.equal((await db.from('negocio_identidad').update({ doc_tipo: 'CC', doc_numero: cedula }).eq('negocio_id', A)).error, null)
  const leaks = []
  try {
    for (const name of ['OFFICE', 'OFFICE_FIN', 'WALKER_CO', 'CLIENT']) {
      const token = await tokenOf(await as(name))
      for (const path of ['negocio_identidad?select=*', 'rpc/negocio_identidad_publica']) {
        const r = await call(path, { token, method: path.startsWith('rpc/') ? 'POST' : 'GET', body: path.startsWith('rpc/') ? {} : undefined })
        if (r.text.includes(cedula)) leaks.push(`${path} as ${name}`)
      }
    }
  } finally {
    const { identidades } = await import('./_actors.mjs')
    await identidades()
  }
  assert.deepEqual(leaks, [], "the owner's personal ID card number is readable")
})
