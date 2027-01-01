// Unique document, PPT, mandatory verification with a grace period, correction through support
// (20261201100002_documento_unico.sql). Uniqueness is enforced when Didit APPROVES, not at sign-up: typing someone
// else's number creates nothing usable (only approved accounts reach the portals) and tells nothing about who is
// registered; a second approval of the same document lands on en_uso and goes to support.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomInt } from 'node:crypto'
import { admin, as, tempUser } from './_actors.mjs'
import { sql } from './_sql.mjs'
import { AUTORIZACION_DOC_VERSION, POLITICA_VERSION } from '../../src/lib/politica.js'

const db = () => admin()
const numero = () => String(randomInt(1e9, 1e10)) // a fresh 10-digit CC: approved numbers must not collide
const provision = (t, tipo, num) => t.client.rpc('provision_negocio', {
  p_rol: 'paseador', p_nombre: 'Ana Unico', p_politica: POLITICA_VERSION, p_doc_tipo: tipo, p_doc_numero: num, p_doc_autorizacion: AUTORIZACION_DOC_VERSION,
})
const verificacion = async (t) => (await t.client.rpc('mi_identidad')).data?.verificacion
// Opens a session and makes Didit approve it with what it "read": [document_number, personal_number] and the type the
// webhook mapped (PAS, CC, CE or null).
async function aprobar(t, leido, personal = null, tipo = null) {
  const s = `ses-${t.id}-${randomInt(1e6)}`
  assert.equal((await db().rpc('didit_sesion_guardar', { p_user: t.id, p_sesion: s })).error, null)
  const r = await db().rpc('didit_resultado', { p_sesion: s, p_status: 'Approved', p_docs: [leido, personal], p_vendor: t.id, p_tipo: tipo })
  assert.equal(r.error, null, r.error?.message)
  return r.data
}
async function users(n, fn) {
  const ts = []
  try {
    for (let i = 0; i < n; i++) ts.push(await tempUser({ verificado: false }))
    await fn(...ts)
  } finally { for (const t of ts) await t.drop() }
}

test('PPT is accepted with 1 to 8 digits (Res. MinSalud 572 de 2022); letters or 9 digits are refused', () => users(3, async (a, b, c) => {
  assert.equal((await provision(a, 'PPT', '6763636')).error, null)
  assert.deepEqual((await a.client.rpc('mi_identidad')).data.doc_tipo, 'PPT')
  assert.match((await provision(b, 'PPT', '12A45')).error?.message ?? '', /documento_invalido/)
  assert.match((await provision(c, 'PPT', '123456789')).error?.message ?? '', /documento_invalido/)
}))

test('sign-up never reveals that a number is taken: two accounts may declare the same document', () => users(2, async (a, b) => {
  const n = numero()
  assert.equal((await provision(a, 'CC', n)).error, null)
  assert.equal((await provision(b, 'CC', n)).error, null)
}))

test('a second approval of an approved number lands on en_uso, whatever type was declared (the fingerprint is the number)', () => users(3, async (a, b, c) => {
  const n = numero()
  await provision(a, 'CC', n)
  await provision(b, 'CC', n)
  await provision(c, 'PAS', n)
  assert.equal(await aprobar(a, n), 'aprobado')
  assert.equal(await aprobar(b, n), 'en_uso')
  assert.equal(await verificacion(b), 'en_uso')
  assert.equal(await aprobar(c, n), 'en_uso', 'declaring another type does not make the same number a new document')
}))

test('SDD-4: Didit approves another number -> the account takes it; the field is chosen by type; the change is logged', () => users(3, async (a, b, c) => {
  // Identity card (type unknown or CC): personal_number first.
  const declarado = numero(), leido = numero()
  await provision(a, 'CC', declarado)
  assert.equal(await aprobar(a, 'SERIAL1', leido, 'CC'), 'aprobado')
  assert.deepEqual((({ doc_tipo, doc_numero }) => ({ doc_tipo, doc_numero }))((await a.client.rpc('mi_identidad')).data), { doc_tipo: 'CC', doc_numero: leido })
  const [row] = sql(`select version, finalidad, doc_tipo, doc_numero from public.registro_legal_legible
                      where user_id = '${a.id}' and documento = 'correccion_documento'`)
  assert.deepEqual(row, { version: 'didit', finalidad: 'Número leído por Didit al verificar', doc_tipo: 'CC', doc_numero: leido })
  // Passport: document_number, and the type becomes PAS.
  await provision(b, 'PPT', '6763636')
  assert.equal(await aprobar(b, 'AB123456', '12345678901', 'PAS'), 'aprobado')
  assert.equal((await b.client.rpc('mi_identidad')).data.doc_tipo, 'PAS')
  assert.equal((await b.client.rpc('mi_identidad')).data.doc_numero, 'AB123456')
  // The adopted number is already approved on another account: en_uso, with the adopted number kept for support.
  await provision(c, 'CC', numero())
  assert.equal(await aprobar(c, 'SERIAL2', leido, 'CC'), 'en_uso')
  assert.equal((await c.client.rpc('mi_identidad')).data.doc_numero, leido)
}))

test('SDD-4: Approved without a usable number -> no_coincide (retry), never an error', () => users(1, async (a) => {
  await provision(a, 'CC', numero())
  assert.equal(await aprobar(a, null, null, null), 'no_coincide')
  assert.equal(await aprobar(a, '¿?', 'x', 'CC'), 'no_coincide', 'a number that fits no rule')
}))

test('didit_estado_de counts the Didit sessions opened in the last 24 hours (the paid-session cap)', () => users(1, async (a) => {
  await provision(a, 'CC', numero())
  for (const s of ['x1', 'x2']) assert.equal((await db().rpc('didit_sesion_guardar', { p_user: a.id, p_sesion: `${s}-${a.id}` })).error, null)
  assert.equal((await db().rpc('didit_estado_de', { p_user: a.id })).data.intentos, 2)
}))

test('identidad_registrar: an account without a document gives it once, for itself only; anon cannot call it', () => users(1, async (a) => {
  const n = numero()
  const args = { p_tipo: 'CC', p_numero: n, p_autorizacion: AUTORIZACION_DOC_VERSION }
  assert.equal((await a.client.rpc('identidad_registrar', args)).error, null)
  assert.equal((await a.client.rpc('mi_identidad')).data.doc_numero, n)
  assert.match((await a.client.rpc('identidad_registrar', args)).error?.message ?? '', /ya_registrado/)
  assert.ok((await (await as('ANON')).rpc('identidad_registrar', args)).error, 'anon is refused')
  const log = sql(`select documento from public.registro_legal where user_id = '${a.id}'`)
  assert.deepEqual(log.map((r) => r.documento), ['autorizacion_documento'])
}))

test('mi_verificacion: always answers; an account without a document is sin_documento; a new account has no grace', () => users(1, async (a) => {
  const v = (await a.client.rpc('mi_verificacion')).data
  assert.deepEqual(v, { estado: 'sin_documento', gracia_hasta: null })
  assert.ok((await (await as('ANON')).rpc('mi_verificacion')).error, 'anon is refused')
}))

test('grace period: an account created before the cut-off keeps using the app until the limit, unless approved', () => users(1, async (a) => {
  const [g] = sql('select corte, limite from public.verificacion_gracia')
  try {
    sql(`update public.verificacion_gracia set corte = now() + interval '1 day', limite = now() + interval '2 days'`) // the limit of staging passed on 2026-12-31
    const v = (await a.client.rpc('mi_verificacion')).data, [{ limite }] = sql('select limite from public.verificacion_gracia')
    assert.equal(v.estado, 'sin_documento')
    assert.equal(new Date(v.gracia_hasta).getTime(), new Date(limite).getTime())
    const n = numero()
    await provision(a, 'CC', n)
    await aprobar(a, n)
    assert.deepEqual((await a.client.rpc('mi_verificacion')).data, { estado: 'aprobado', gracia_hasta: null })
    sql(`update public.verificacion_gracia set corte = now() + interval '1 day', limite = now() - interval '1 minute'`)
    await users(1, async (b) => assert.equal((await b.client.rpc('mi_verificacion')).data.gracia_hasta, null, 'expired grace'))
  } finally {
    sql(`update public.verificacion_gracia set corte = '${g.corte}', limite = '${g.limite}'`)
  }
}))

test('SDD-5: a face session logs the biometric authorization first; facial is stored only with the approval; a correction clears it', () => users(2, async (a, b) => {
  const n = numero()
  await provision(a, 'CC', n)
  const s = `ses-f-${a.id}`
  assert.equal((await db().rpc('didit_sesion_guardar', { p_user: a.id, p_sesion: s, p_facial: true })).error, null)
  const log = sql(`select documento from public.registro_legal where user_id = '${a.id}' and documento like 'autorizacion_%' order by id`)
  assert.deepEqual(log.map((r) => r.documento), ['autorizacion_documento', 'autorizacion_didit', 'autorizacion_biometrica'])
  const res = (status, facial) => db().rpc('didit_resultado', { p_sesion: s, p_status: status, p_docs: [null, n], p_vendor: a.id, p_tipo: 'CC', p_facial: facial })
  assert.equal((await res('In Review', true)).data, 'en_proceso')
  assert.equal((await a.client.rpc('mi_identidad')).data.facial, null, 'not approved yet: nothing stored')
  assert.equal((await res('Approved', true)).data, 'aprobado')
  assert.equal((await a.client.rpc('mi_identidad')).data.facial, true)
  sql(`select public.identidad_corregir('${a.id}', 'CC', '${numero()}', 'Prueba')`)
  assert.equal((await a.client.rpc('mi_identidad')).data.facial, null)
  // A document-only session stores false and logs no biometric authorization.
  await provision(b, 'CC', numero())
  assert.equal(await aprobar(b, null, null, null), 'no_coincide')
  const s2 = `ses-d-${b.id}`
  await db().rpc('didit_sesion_guardar', { p_user: b.id, p_sesion: s2 })
  const m = numero()
  sql(`select public.identidad_corregir('${b.id}', 'CC', '${m}', 'Prueba')`)
  await db().rpc('didit_sesion_guardar', { p_user: b.id, p_sesion: `${s2}-2` })
  assert.equal((await db().rpc('didit_resultado', { p_sesion: `${s2}-2`, p_status: 'Approved', p_docs: [null, m], p_vendor: b.id, p_tipo: 'CC', p_facial: false })).data, 'aprobado')
  assert.equal((await b.client.rpc('mi_identidad')).data.facial, false)
  assert.equal(sql(`select count(*)::int c from public.registro_legal where user_id = '${b.id}' and documento = 'autorizacion_biometrica'`)[0].c, 0)
}))

test('without the grace row (deleted by mistake) mi_verificacion still answers, with no grace: nobody is locked out of login', () => users(1, async (a) => {
  const [g] = sql('select corte, limite from public.verificacion_gracia')
  try {
    sql('delete from public.verificacion_gracia')
    assert.deepEqual((await a.client.rpc('mi_verificacion')).data, { estado: 'sin_documento', gracia_hasta: null })
  } finally {
    sql(`insert into public.verificacion_gracia (corte, limite) values ('${g.corte}', '${g.limite}')`)
  }
}))

test('identidad_corregir: only the platform owner (postgres) runs it; it resets the verification and logs the reason', () => users(1, async (a) => {
  const n = numero(), nuevo = numero()
  await provision(a, 'CC', n)
  await aprobar(a, n)
  const args = { p_user: a.id, p_tipo: 'CC', p_numero: nuevo, p_motivo: 'x' }
  assert.ok((await a.client.rpc('identidad_corregir', args)).error, 'authenticated is refused')
  assert.ok((await db().rpc('identidad_corregir', args)).error, 'service_role is refused')
  assert.throws(() => sql(`select public.identidad_corregir('${a.id}', 'CC', '${nuevo}', ' ')`), /motivo_requerido/)
  sql(`select public.identidad_corregir('${a.id}', 'CC', '${nuevo}', 'Solicitud de rectificación 123')`)
  assert.deepEqual((await a.client.rpc('mi_verificacion')).data, { estado: 'sin_verificar', gracia_hasta: null })
  assert.equal((await a.client.rpc('mi_identidad')).data.doc_numero, nuevo)
  const [row] = sql(`select version, finalidad, doc_numero from public.registro_legal_legible
                      where user_id = '${a.id}' and documento = 'correccion_documento'`)
  assert.deepEqual(row, { version: 'soporte', finalidad: 'Solicitud de rectificación 123', doc_numero: nuevo })
}))
