// "¿Qué puedo hacer aquí?" (docs/sdd/TASK-052.md, M-4): the words of the help of each section.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { enIdioma, textosDe } from './_idioma.mjs'

const nombres = (t) => [...t.matchAll(/[«„“「]\s*([^»”“」]+?)\s*[»”“」]/g)].map((m) => m[1])

test('M-4: a button named in the help is called there as the button is, in every language', () => {
  const ayudas = [...readFileSync(new URL('../../src/lib/ayuda.js', import.meta.url), 'utf8').matchAll(/tx\("([^"]+)"\)/g)].map((m) => m[1])
  assert.ok(ayudas.filter((t) => nombres(t).length).length > 40)
  for (const id of ['en', 'pt', 'fr', 'de', 'ja', 'ko']) {
    const dic = textosDe(id)
    for (const es of ayudas) assert.deepEqual(nombres(dic[es]), nombres(es).map((n) => dic[n] ?? n), `${id}: ${es}`)
  }
})
test('M-4: only whoever owns the business is told of the buttons that only they have; a page without sections has no help', async () => {
  const { ayudaDe } = await enIdioma('es', 'src/lib/ayuda.js')
  const [suya, ajena] = [true, false].map((d) => ayudaDe('perros', d, '/app'))
  assert.deepEqual(suya.filter((f) => !ajena.includes(f)), ['Toca «Agregar» para registrar un perro nuevo.'])
  assert.deepEqual(ayudaDe('perros', true, '/login'), [])
})
