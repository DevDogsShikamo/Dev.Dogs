// State codes stored in the DB are shown to users through one Spanish label map, never raw.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { diasTexto, estadoLabel, motivoLabel, plural, rasgoLabel } from '../../src/lib/estados.js'

test('every prestaciones state has a Spanish label', () => {
  const sql = readFileSync(new URL('../../supabase/migrations/20260101000001_schema_v3.sql', import.meta.url), 'utf8')
  const codes = sql.match(/check \(estado in \('programado'[^)]*\)/)[0].match(/'([a-z_]+)'/g).map((c) => c.slice(1, -1))
  assert.deepEqual(codes, ['programado', 'recibido', 'en_curso', 'finalizado', 'no_asistio', 'cancelado'])
  for (const c of codes) assert.notEqual(estadoLabel(c), c, c)
  assert.equal(estadoLabel('en_curso'), 'En curso')
  assert.equal(estadoLabel('no_asistio'), 'No asistió')
})

test('review states, unknown codes and empty values', () => {
  assert.equal(estadoLabel('pendiente'), 'Pendiente')
  assert.equal(estadoLabel('rechazada'), 'Rechazada')
  assert.equal(estadoLabel('otro'), 'otro')
  assert.equal(estadoLabel(''), '')
  assert.equal(estadoLabel(undefined), '')
})

test('the size and temperament of a dog are shown with accents and capitals, never as stored', () => {
  const form = readFileSync(new URL('../../src/pages/cliente/cliente.muten', import.meta.url), 'utf8') // entity PerroDraft
  for (const campo of ['tamano', 'conducta']) {
    const codes = form.match(new RegExp(`^ +${campo} +(.+\\|.+)$`, 'm'))[1].trim().split(/ *\| */)
    assert.ok(codes.length >= 3, campo)
    for (const c of codes) assert.match(rasgoLabel(c), /^[A-Z]/, c)
  }
  assert.equal(rasgoLabel('pequeno'), 'Pequeño')
  assert.equal(rasgoLabel('energico'), 'Enérgico')
  assert.equal(rasgoLabel(''), '')
  // Why a dog stayed home: the app's codes in words, and what a walker wrote to the bot as it is.
  assert.deepEqual(['ausente', 'cancelo', 'enfermo', 'estaba con fiebre', ''].map(motivoLabel), ['no estaba', 'canceló', 'enfermo', 'estaba con fiebre', ''])
  for (const f of ['cliente/cliente', 'empresa/empresa', 'dashboard/dashboard']) {
    const src = readFileSync(new URL(`../../src/pages/${f}.muten`, import.meta.url), 'utf8')
    assert.doesNotMatch(src, /"[^"]*\{[a-zA-Z.]*\.(pf)?(tamano|conducta|Tamano|Conducta)\}/, f)
  }
})

test('a count of one takes the singular', () => {
  assert.equal(plural(1, 'perro', 'perros'), 'perro')
  for (const n of [0, 2, 57]) assert.equal(plural(n, 'perro', 'perros'), 'perros')
})

test('no .muten interpolates a raw estado as text', () => {
  for (const f of ['cliente/cliente', 'empresa/empresa', 'dashboard/dashboard']) {
    const src = readFileSync(new URL(`../../src/pages/${f}.muten`, import.meta.url), 'utf8')
    assert.doesNotMatch(src, /Span "\{[a-z]+\.estado\}"/, f)
  }
})

test('the days of a dog in an outing are said in words', () => {
  assert.equal(diasTexto(true, true, true, true, true, true, true), 'Todos los días')
  assert.equal(diasTexto(true, true, true, true, true, false, false), 'Lunes a viernes')
  assert.equal(diasTexto(true, true, true, true, false, true, false), 'Lun, Mar, Mié, Jue, Sáb')
  assert.equal(diasTexto(false, false, false, false, false, false, false), '')
})
