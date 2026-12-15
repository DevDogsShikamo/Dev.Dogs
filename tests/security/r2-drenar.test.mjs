// R2D: the drain of r2_por_borrar (20261215100001). The two functions are open to anon (the photo Worker holds only
// the publishable key) but answer only to the Vault secret; without it nobody lists the queue or empties it, which
// would leave a purged dog's photo in R2 for ever.
import { after, test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { createClient } from '@supabase/supabase-js'
import { as, seed } from './_actors.mjs'
import { loadConfig } from './_env.mjs'
import { sql } from './_sql.mjs'

const cfg = loadConfig()
const anon = createClient(cfg.url, cfg.publishableKey, { auth: { persistSession: false }, realtime: { transport: class {} } })
const clave = `p/${randomUUID()}/${randomUUID()}.jpg`
after(() => { sql(`delete from public.r2_por_borrar where clave = '${clave}'`) })

test('R2D-1: without the secret nobody lists or empties the queue; signed-in users cannot call it at all', async () => {
  await seed()
  sql(`insert into public.r2_por_borrar (clave, motivo) values ('${clave}', 'prueba R2D')`)
  for (const s of [null, '', 'x'.repeat(64)]) {
    assert.match((await anon.rpc('r2_por_borrar_tomar', { p_secreto: s })).error?.message ?? 'no error', /no_autorizado/)
    assert.match((await anon.rpc('r2_por_borrar_hecho', { p_secreto: s, p_claves: [clave] })).error?.message ?? 'no error', /no_autorizado/)
  }
  const client = await as('CLIENT')
  assert.ok((await client.rpc('r2_por_borrar_tomar', { p_secreto: 'x' })).error, 'a signed-in user reached the queue')
  assert.ok((await anon.rpc('r2_drenar_autorizado', { p_secreto: 'x' })).error, 'anon can probe the secret')
  assert.equal(sql(`select count(*)::int n from public.r2_por_borrar where clave = '${clave}'`)[0].n, 1, 'a refused call emptied the queue')
})

test('R2D-2: with the secret the Worker gets the pending keys and removes the ones it deleted', async () => {
  // Read straight from Vault and never printed.
  const [{ s }] = sql(`select decrypted_secret s from vault.decrypted_secrets where name = 'dd_r2_drenar'`)
  const tomar = await anon.rpc('r2_por_borrar_tomar', { p_secreto: s })
  assert.equal(tomar.error, null, tomar.error?.message)
  assert.ok(tomar.data.includes(clave), 'the pending key is missing')
  const hecho = await anon.rpc('r2_por_borrar_hecho', { p_secreto: s, p_claves: [clave] })
  assert.equal(hecho.data, 1, hecho.error?.message)
  assert.equal(sql(`select count(*)::int n from public.r2_por_borrar where clave = '${clave}'`)[0].n, 0)
})
