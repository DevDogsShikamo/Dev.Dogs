// TASK-060: what the public page and the directory draw from the answer of the server (src/lib/paginas.js, whatsapp.js), and the
// calls and words of the editor (src/lib/data.ts).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { build } from 'esbuild'

const raiz = new URL('../../', import.meta.url).pathname.replace(/^\/(\w:)/, '$1')
const sale = await build({ entryPoints: [join(raiz, 'src/lib/paginas.js')], bundle: true, format: 'esm', write: false, loader: { '.ts': 'ts' }, alias: { '~': join(raiz, 'src') } })
const f = join(mkdtempSync(join(tmpdir(), 'pag-')), 'paginas.mjs')
writeFileSync(f, sale.outputFiles[0].text)
globalThis.__ddFotos = 'https://fotos.test'
const { paginaDe, renglones, tarjetaDe } = await import(pathToFileURL(f))

const sv = (id, tipo, nombre, mas) => ({ id, tipo, nombre, descripcion: '', precio: 1000, minutos: 0, mensual: false, foto_at: null, ...mas })
const datos = (mas) => ({ id: 'n1', slug: 'x', nombre: 'Patitas', logo_at: null, titular: '', frase: '', presentacion: '', ciudad: '', direccion: '', whatsapp: '', instagram: '', zonas: [], servicios: [], resenas: { total: 0, promedio: null, items: [] }, politicas: [], legal: { razon_social: 'Patitas SAS', nit: null }, ...mas })

test('N-7: without a headline of its own the page says what the business offers, in two lines', () => {
  assert.deepEqual(renglones('', ['bano', 'comida'], 'Patitas'), ['Spa y tienda', 'para tu perro.'])
  assert.deepEqual(renglones('', ['paseo'], 'Patitas'), ['Paseos', 'para tu perro.'])
  assert.deepEqual(renglones('', ['paseo', 'guarderia', 'veterinaria', 'accesorio'], 'Patitas'), ['Veterinaria y tienda', 'para tu perro.'], 'the first thing it is, and that it sells')
  assert.deepEqual(renglones('', ['veterinaria', 'bano', 'paseo'], 'Patitas'), ['Veterinaria y spa', 'para tu perro.'])
  assert.deepEqual(renglones('', [], 'Patitas del Norte'), ['Patitas', 'del Norte'], 'nothing in its catalogue: its name')
})
test('N-7: a headline of its own is cut in two lines as equal as they can be, never inside a word', () => {
  assert.deepEqual(renglones("Your Pet's Spa & Store.", [], ''), ["Your Pet's", 'Spa & Store.'])
  assert.deepEqual(renglones('  Mimos  ', [], ''), ['Mimos', ''])
  assert.deepEqual(renglones('Supercalifragilístico espialidoso', [], ''), ['Supercalifragilístico', 'espialidoso'])
})
test('N-6: the products go apart from the services; the photo of each is asked by the public path, with its date', () => {
  const p = paginaDe(datos({ logo_at: '2027-01-01T00:00:00Z', servicios: [sv('a', 'comida', 'Galletas', { foto_at: '2027-01-02T00:00:00Z' }), sv('b', 'paseo', 'Paseo'), sv('c', 'accesorio', 'Collar'), sv('d', 'bano', 'Baño')] }))
  assert.deepEqual([p.servicios.map((s) => s.id), p.productos.map((s) => s.id)], [['b', 'd'], ['a', 'c']])
  assert.equal(p.productos[0].foto, 'https://fotos.test/publico/s/a?v=' + Date.parse('2027-01-02T00:00:00Z'))
  assert.equal(p.productos[1].foto, '')
  assert.equal(p.negocio[0].logo, 'https://fotos.test/publico/n/n1?v=' + Date.parse('2027-01-01T00:00:00Z'))
  assert.equal(p.palabras.length, 3)
})
test('N-7: in the oval go the areas that fit in a line, and how many more there are', () => {
  const caben = (zonas) => { const { zonas: z, caben, nZonas } = paginaDe(datos({ zonas })).negocio[0]; return [z, caben, nZonas] }
  assert.deepEqual(caben(['Laureles', 'Belén', 'Estadio', 'Robledo']), ['Laureles - Belén - Estadio', 3, 4])
  assert.deepEqual(caben(['Ciudad Jardín Alto', 'San Fernando Viejo']), ['Ciudad Jardín Alto', 1, 2])
  assert.deepEqual(caben([]), ['', 1, 0])
  assert.deepEqual(caben([{ raro: 1 }, 'Belén']), ['Belén', 1, 1], 'an area that is not a text is left out')
})
test('N-9: "Preguntar" opens WhatsApp with the message written; without a number there is no such link', () => {
  const con = paginaDe(datos({ whatsapp: '573001234567', servicios: [sv('a', 'comida', 'Pollo & arroz #1')] }))
  const url = new URL(con.productos[0].enlace)
  assert.equal(url.origin + url.pathname, 'https://wa.me/573001234567')
  assert.match(url.searchParams.get('text'), /Pollo & arroz #1$/)
  const sin = paginaDe(datos({ servicios: [sv('a', 'comida', 'x')] }))
  assert.deepEqual([sin.productos[0].enlace, sin.negocio[0].whatsapp], ['', ''])
})
test('N-6: the average is written with a comma; the card of the directory says what it offers', () => {
  const t = tarjetaDe({ id: 'n1', slug: 'x', nombre: 'P', logo_at: null, ciudad: '', frase: '', tipos: ['paseo', 'comida'], resenas: { total: 3, promedio: '4.666' } })
  assert.deepEqual([t.promedio, t.total, t.ofrece, t.logo], ['4,7', 3, 'Paseo y Comida', ''])
  assert.equal(paginaDe(datos()).negocio[0].total, 0)
})
test('N-4: every refusal of the database has its words in the app', () => {
  const sql = readFileSync(join(raiz, 'supabase/migrations/20270101100003_paginas_de_negocio.sql'), 'utf8'), data = readFileSync(join(raiz, 'src/lib/data.ts'), 'utf8')
  const fn = sql.slice(sql.indexOf('function public.negocio_pagina_guardar'), sql.indexOf('function public.pagina_visible'))
  for (const [, e] of fn.matchAll(/raise exception '(negocio_sin_identidad|\w+_invalido)'/g)) assert.match(data, new RegExp('\\b' + e + ': tx\\('), e)
  assert.match(fn, /negocio_sin_identidad/)
})
