// Didit verification state in the database (20261201100001_didit.sql), SDD scenarios S1.3, S1.4, S2.3–S2.9, S3, S4.1.
// Only the service role (the Edge Functions) moves the state; the person reads it through mi_identidad().
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { admin, DOC, tempUser } from './_actors.mjs'
import { sql } from './_sql.mjs'
import { POLITICA_VERSION } from '../../src/lib/politica.js'

const db = () => admin()
const PROVISION = { p_rol: 'paseador', p_nombre: 'Ana Didit', p_politica: POLITICA_VERSION, ...DOC, p_doc_numero: '1.012.345.678' }
const guardar = (user, sesion) => db().rpc('didit_sesion_guardar', { p_user: user, p_sesion: sesion })
// The owner of the session is the vendor_data Didit echoes back; tests pass it explicitly.
let duenoDe = {}
const resultado = async (sesion, status, docs = [], vendor = duenoDe[sesion]) => {
  const r = await db().rpc('didit_resultado', { p_sesion: sesion, p_status: status, p_docs: docs, p_vendor: vendor })
  assert.equal(r.error, null, r.error?.message)
  return r.data
}
const estado = async (t) => (await t.client.rpc('mi_identidad')).data?.verificacion

async function conDocumento(fn) {
  const t = await tempUser({ verificado: false })
  try {
    assert.equal((await t.client.rpc('provision_negocio', PROVISION)).error, null)
    duenoDe[`ses-${t.id}`] = t.id
    await fn(t, `ses-${t.id}`)
  } finally { await t.drop() }
}

test('S3 a new account starts sin_verificar; S1.1 opening a session moves it to en_proceso', () => conDocumento(async (t, s) => {
  assert.equal(await estado(t), 'sin_verificar')
  assert.equal((await guardar(t.id, s)).error, null)
  assert.equal(await estado(t), 'en_proceso')
}))

// A different number read is adopted since SDD-4 (documento-unico.test.mjs); here the declared one matches.
test('S2.3 / S2.4 Approved compares the number Didit read with the declared one (dots and spaces ignored)', () => conDocumento(async (t, s) => {
  await guardar(t.id, s)
  assert.equal(await resultado(s, 'Approved', []), 'no_coincide')
  // document_number is the card serial, personal_number the NUIP: either one matching is enough.
  assert.equal(await resultado(s, 'Approved', ['A9X77', '1 012 345 678']), 'aprobado')
  assert.equal(await estado(t), 'aprobado')
}))

test('S2.5–S2.7 status mapping: Declined, expired/abandoned and in-progress states', () => conDocumento(async (t, s) => {
  await guardar(t.id, s)
  assert.equal(await resultado(s, 'In Review'), 'en_proceso')
  assert.equal(await resultado(s, 'Expired'), 'sin_verificar')
  assert.equal(await resultado(s, 'Kyc Expired'), 'sin_verificar')
  assert.equal(await resultado(s, 'Declined'), 'rechazado')
}))

test('S2.8 an approved person only goes down on Declined; S1.4 a new session is refused once approved', () => conDocumento(async (t, s) => {
  await guardar(t.id, s)
  await resultado(s, 'Approved', ['1012345678'])
  assert.equal(await resultado(s, 'Expired'), 'aprobado')
  assert.equal(await resultado(s, 'In Progress'), 'aprobado')
  assert.match((await guardar(t.id, `${s}-2`)).error?.message ?? '', /ya_verificado/)
  assert.equal(await resultado(s, 'Declined'), 'rechazado')
}))

test('S2.9 an unknown session changes nothing; S1.3 an account without document cannot open one', async () => {
  assert.equal(await resultado('no-existe', 'Approved', ['1012345678'], '00000000-0000-4000-8000-000000000000'), null)
  const t = await tempUser({ verificado: false })
  try { assert.match((await guardar(t.id, `ses-${t.id}`)).error?.message ?? '', /sin_documento/) } finally { await t.drop() }
})

test('S4.1 a signed-in person can neither open a session for itself nor write a result', () => conDocumento(async (t, s) => {
  assert.ok((await t.client.rpc('didit_sesion_guardar', { p_user: t.id, p_sesion: s })).error)
  assert.ok((await t.client.rpc('didit_resultado', { p_sesion: s, p_status: 'Approved', p_docs: ['1012345678'], p_vendor: t.id })).error)
  assert.ok((await t.client.rpc('didit_estado_de', { p_user: t.id })).error)
  assert.equal(await estado(t), 'sin_verificar')
}))

test('S2.12 a decision whose vendor_data is not the owner of the session changes nothing', () => conDocumento(async (t, s) => {
  await guardar(t.id, s)
  assert.equal(await resultado(s, 'Approved', ['1012345678'], '00000000-0000-4000-8000-000000000000'), null)
  assert.equal(await estado(t), 'en_proceso')
}))

test('S1.7 didit_estado_de: null without document; state and minutes since the session otherwise', () => conDocumento(async (t, s) => {
  assert.deepEqual((await db().rpc('didit_estado_de', { p_user: t.id })).data, { estado: 'sin_verificar', minutos: null, intentos: 0 })
  await guardar(t.id, s)
  assert.deepEqual((await db().rpc('didit_estado_de', { p_user: t.id })).data, { estado: 'en_proceso', minutos: 0, intentos: 1 })
}))

test('S1.8 opening a session records the Didit authorization in registro_legal, with the document', () => conDocumento(async (t, s) => {
  await guardar(t.id, s)
  const rows = sql(`select documento, version, doc_tipo, doc_numero from public.registro_legal_legible
                     where user_id = '${t.id}' and documento = 'autorizacion_didit'`)
  assert.deepEqual(rows, [{ documento: 'autorizacion_didit', version: '2026-12-01-borrador', doc_tipo: 'CC', doc_numero: '1012345678' }])
}))
