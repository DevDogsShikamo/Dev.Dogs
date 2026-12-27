// A database built from zero (the production reset, supabase/README.md) reads these files from the working copy. Some
// migrations patch a function by searching its text (E'\nbegin\n'), so a file checked out with Windows line endings
// stops the whole build half way: .gitattributes keeps them LF.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'

const dir = new URL('../../supabase/migrations/', import.meta.url)

test('every migration file has LF line endings', () => {
  const files = readdirSync(dir).filter((f) => f.endsWith('.sql'))
  assert.ok(files.length > 100)
  assert.deepEqual(files.filter((f) => readFileSync(new URL(f, dir)).includes(13)), [],
    'checked out before .gitattributes: delete supabase/migrations/*.sql and run git checkout -- supabase/migrations')
})
