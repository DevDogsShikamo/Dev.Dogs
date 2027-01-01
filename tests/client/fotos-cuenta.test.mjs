// TASK-059: FotosBridge.js against stubs: what it asks for, when it draws, and what a failure or a change does.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fotoDe } from '../../src/lib/fotos.js'

const src = readFileSync(new URL('../../src/components/FotosBridge.js', import.meta.url), 'utf8')
const settle = () => new Promise((r) => setTimeout(r, 5))
async function monta({ gente = [], logo = null, cosas = [], falla = {}, sesion = { uid: 'yo', negocioId: 'n1' } } = {}) {
  const t = { gente, logo, cosas, falla, pedidas: [], bajadas: [], emitidas: [], el: { style: {}, isConnected: true } }, oyentes = {}
  const consulta = (tabla) => { const q = { select: (s) => (t.pedidas.push([tabla, s]), q), eq: (c, v) => (t.pedidas.at(-1).push(`${c}=${v}`), q), not: () => q, order: () => q,
    then: (ok, no) => Promise.resolve(t.falla[tabla] ? { error: {}, data: null } : { data: tabla === 'profiles' ? t.gente : tabla === 'servicios' ? t.cosas : [{ id: 'n1', logo_at: t.logo }] }).then(ok, no) }; return q }
  const cache = {}
  const g = { __ddSesion: async () => sesion, __supa: { from: consulta }, __ddUtils: {
    pageAll: (f) => f(), perroFoto: (id, at) => (at && cache[`${id}|${at}`]) || '',
    perroFotos: async (filas, ruta) => { let n = false; for (const f of filas) if (f.foto_at && !cache[`${f.id}|${f.foto_at}`] && !t.falla[f.id]) { t.bajadas.push(`${ruta}/${f.id}`); cache[`${f.id}|${f.foto_at}`] = `blob:${f.id}-${f.foto_at}`; n = true } return n } } }
  new Function('globalThis', 'window', `${src}; return mount`)(g, { addEventListener: (e, f) => { oyentes[e] = f } })(t.el, {}, { fotos: (f) => t.emitidas.push(f) })
  t.refresca = async () => { oyentes['supa:refresh'](); await settle() }
  await settle()
  return t
}
const persona = (id, foto_at) => ({ id, perfil_fotos: { foto_at } })

test('F-2, N-2: it asks for the people of the business that have a photo, for its logo and for those of what it sells, each by its path', async () => {
  const t = await monta({ gente: [persona('yo', 1), persona('c1', 1)], logo: 7, cosas: [{ id: 's1', foto_at: 3 }] })
  assert.deepEqual(t.pedidas, [['profiles', 'id,perfil_fotos!inner(foto_at)', 'negocio_id=n1'], ['negocios', 'id,logo_at', 'id=n1'], ['servicios', 'id,foto_at', 'negocio_id=n1', 'activo=true']])
  assert.deepEqual(t.bajadas.sort(), ['n/n1', 's/s1', 'u/c1', 'u/yo'])
  assert.deepEqual(t.emitidas.at(-1), [{ id: 'yo', url: 'blob:yo-1' }, { id: 'c1', url: 'blob:c1-1' }, { id: 'n1', url: 'blob:n1-7' }, { id: 's1', url: 'blob:s1-3' }])
  assert.equal(fotoDe(t.emitidas.at(-1), 'c1'), 'blob:c1-1')
  assert.equal(fotoDe(t.emitidas.at(-1), 'otra'), '')
  assert.equal(fotoDe(t.emitidas.at(-1), ''), '')
})
test('F-2: a change downloads only what changed; one that is taken away goes back to its letter', async () => {
  const t = await monta({ gente: [persona('yo', 1), persona('c1', 1)] })
  t.bajadas.length = 0
  t.gente = [persona('yo', 2)]
  await t.refresca()
  assert.deepEqual(t.bajadas, ['u/yo'])
  assert.deepEqual(t.emitidas.at(-1), [{ id: 'yo', url: 'blob:yo-2' }])
})
test('F-2: a read that fails keeps what is drawn; a file that fails leaves its letter; the rest is drawn', async () => {
  const t = await monta({ gente: [persona('yo', 1), persona('c1', 1)], falla: { c1: true } })
  assert.deepEqual(t.emitidas.at(-1), [{ id: 'yo', url: 'blob:yo-1' }])
  for (const tabla of ['profiles', 'negocios', 'servicios']) { t.falla = { [tabla]: true }; const n = t.emitidas.length; await t.refresca(); assert.equal(t.emitidas.length, n, tabla) }
})
test('F-2: nothing is asked without a business, and a page that closed draws nothing in the next one', async () => {
  assert.deepEqual((await monta({ sesion: { uid: 'yo', negocioId: null } })).pedidas, [])
  const t = await monta({ gente: [persona('yo', 1)] }), n = t.emitidas.length
  t.el.isConnected = false
  await t.refresca()
  assert.equal(t.emitidas.length, n)
})
