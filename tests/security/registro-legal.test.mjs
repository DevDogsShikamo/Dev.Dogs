// Legal acceptance log (20261125100001_registro_legal.sql): every acceptance is copied with who and when,
// no API user can read it, nothing can change or delete it, and it outlives the source record.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { admin, as, DOC, ids, seed, tempUser } from './_actors.mjs'
import { sql } from './_sql.mjs'
import { AVISO_ROL_VERSION, POLITICA_VERSION } from '../../src/lib/politica.js'

const u = ids.users
const { A } = ids.negocios
const db = () => admin()
const notice = { user_id: u.CLIENT3, tipo: 'aviso_rol', negocio_id: A, version: AVISO_ROL_VERSION }
const restore = () => db().from('aceptaciones').upsert(notice, { onConflict: 'user_id,tipo,negocio_id,version', ignoreDuplicates: true })

before(seed)
after(restore)

test('an acceptance is logged with email, role and business, and survives its source row', async () => {
  assert.equal((await db().from('aceptaciones').delete().eq('user_id', u.CLIENT3).eq('tipo', 'aviso_rol')).error, null)
  // The log's own sequence, not a client timestamp: the local clock may differ from the server's.
  const ultimo = (await db().from('registro_legal').select('id').order('id', { ascending: false }).limit(1)).data?.[0]?.id ?? 0
  const client3 = await as('CLIENT3')
  const res = await client3.rpc('aceptacion_registrar', { p_tipo: 'aviso_rol', p_version: AVISO_ROL_VERSION })
  assert.equal(res.error, null, res.error?.message)

  // Delete the source row: the log row must stay.
  assert.equal((await db().from('aceptaciones').delete().eq('user_id', u.CLIENT3).eq('tipo', 'aviso_rol')).error, null)
  const { data, error } = await db().from('registro_legal').select('*').eq('user_id', u.CLIENT3).eq('documento', 'aviso_rol').gt('id', ultimo)
  assert.equal(error, null, error?.message)
  assert.equal(data.length, 1)
  const [row] = data
  assert.equal(row.version, AVISO_ROL_VERSION)
  assert.equal(row.negocio_id, A)
  assert.equal(row.rol, 'cliente')
  assert.match(row.email ?? '', /@/)
  assert.ok(row.negocio_nombre)
  await restore()
})

test('no API user can read the log', async () => {
  for (const actor of ['CLIENT', 'CLIENT3', 'OWNER', 'OFFICE']) {
    const res = await (await as(actor)).from('registro_legal').select('id').limit(1)
    assert.ok(res.error, `${actor} read the log`)
  }
})

test('the log cannot be updated, deleted or truncated, even by the database owner', () => {
  for (const q of ['update public.registro_legal set email = null', 'delete from public.registro_legal', 'truncate public.registro_legal']) {
    assert.throws(() => sql(q), /registro_legal_inmutable/, q)
  }
})

// ---- identity document (20261125100002_identidad_persona.sql) ---------------------------------------------
const PROVISION = { p_rol: 'paseador', p_nombre: 'Ana Documento', p_politica: POLITICA_VERSION }

test('an account cannot be created without a valid document and the current authorization', async () => {
  const t = await tempUser({ verificado: false }) // a brand-new signup declares its document
  try {
    for (const [label, extra, msg] of [
      ['no document', { p_doc_tipo: '', p_doc_numero: '', p_doc_autorizacion: DOC.p_doc_autorizacion }, /documento_invalido/],
      ['letters in a CC', { ...DOC, p_doc_numero: '12AB45' }, /documento_invalido/],
      ['old authorization', { ...DOC, p_doc_autorizacion: 'vieja' }, /autorizacion_doc_invalida/],
    ]) {
      const res = await t.client.rpc('provision_negocio', { ...PROVISION, ...extra })
      assert.match(res.error?.message ?? '', msg, label)
    }
    assert.equal((await db().from('profiles').select('id').eq('id', t.id)).data.length, 0, 'a refused call left a profile')
  } finally { await t.drop() }
})

test('the document is stored encrypted, the person reads it back, and the log names who accepted', async () => {
  const t = await tempUser({ verificado: false }) // a brand-new signup declares its document
  try {
    const res = await t.client.rpc('provision_negocio', { ...PROVISION, ...DOC, p_doc_numero: '1.012.345-678' })
    assert.equal(res.error, null, res.error?.message)

    const [row] = sql(`select doc_tipo, position('1012345678' in encode(doc_cifrado, 'escape')) as plano
                         from public.identidad_personas where user_id = '${t.id}'`)
    assert.deepEqual({ tipo: row.doc_tipo, plano: Number(row.plano) }, { tipo: 'CC', plano: 0 })

    const mine = await t.client.rpc('mi_identidad')
    assert.equal(mine.error, null, mine.error?.message)
    assert.equal(mine.data.doc_numero, '1012345678')
    assert.ok((await t.client.from('identidad_personas').select('user_id')).error, 'the table is readable through the API')

    const log = sql(`select documento, doc_tipo, doc_numero, email from public.registro_legal_legible
                      where user_id = '${t.id}' order by id`)
    assert.deepEqual(log.map((r) => r.documento).sort(), ['autorizacion_documento', 'politica_privacidad'])
    for (const r of log) assert.deepEqual({ tipo: r.doc_tipo, num: r.doc_numero, email: r.email }, { tipo: 'CC', num: '1012345678', email: t.email })
  } finally { await t.drop() }
})
