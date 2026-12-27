// The Edge Functions read the project's current API keys and fall back to the legacy ones (removed by Supabase in 2027).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { clavePublica, claveSecreta } from '../../supabase/functions/_shared/clave.js'

const env = (vars) => (k) => vars[k] ?? ''
const VIEJAS = { SUPABASE_SERVICE_ROLE_KEY: 'vieja-secreta', SUPABASE_ANON_KEY: 'vieja-publica' }

test('the new keys win over the legacy ones, and a project without them keeps working', () => {
  const nuevas = env({ ...VIEJAS, SUPABASE_SECRET_KEYS: '{"default":"sb_secret_x"}', SUPABASE_PUBLISHABLE_KEYS: '{"default":"sb_publishable_x"}' })
  assert.deepEqual([claveSecreta(nuevas), clavePublica(nuevas)], ['sb_secret_x', 'sb_publishable_x'])
  for (const vacias of [{}, { SUPABASE_SECRET_KEYS: '{}', SUPABASE_PUBLISHABLE_KEYS: '{}' }])
    assert.deepEqual([claveSecreta(env({ ...VIEJAS, ...vacias })), clavePublica(env({ ...VIEJAS, ...vacias }))], ['vieja-secreta', 'vieja-publica'])
})

test('no function reads a legacy key by itself', () => {
  const dir = fileURLToPath(new URL('../../supabase/functions/', import.meta.url))
  for (const f of readdirSync(dir).filter((f) => f !== '_shared'))
    assert.doesNotMatch(readFileSync(`${dir}${f}/index.ts`, 'utf8'), /env\(["']SUPABASE_(SERVICE_ROLE|ANON)_KEY/, f)
})
