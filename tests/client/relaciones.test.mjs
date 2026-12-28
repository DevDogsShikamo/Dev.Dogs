// perrosDe: the relations of the dogs as both portals show them.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { perrosDe } from '../../src/lib/relaciones.js'

const foto = (id, at) => (at ? `${id}@${at}` : '')

test('a relation stored in one dog counts for both, with the worst level', () => {
  const { perros, relaciones } = perrosDe([
    { id: 'a', nombre: 'Ana', incompatibles: [{ id: 'b', nivel: 'cuidado', nota: 'x' }, { id: 'c', nivel: 'no_tolera', motivo: 'celos' }] },
    { id: 'b', nombre: 'Bo', foto_at: '1' },
    { id: 'c', nombre: 'Coco', raza: 'Criollo', incompatibles: null },
  ], foto)
  assert.deepEqual(perros.map((p) => [p.id, p.relN, p.relWorst]), [['a', 2, 'no_tolera'], ['b', 1, 'cuidado'], ['c', 1, 'no_tolera']])
  assert.deepEqual(relaciones.map((r) => r.id).sort(), ['a|b', 'a|c', 'b|a', 'c|a'])
  assert.deepEqual(relaciones.find((r) => r.id === 'a|b'), { id: 'a|b', deId: 'a', aId: 'b', aNombre: 'Bo', aFoto: 'b@1', aRaza: '', nivel: 'cuidado', nota: 'x', motivo: '' })
})

test('bad rows: itself, a deleted dog, a repeated relation, an old bare id and an empty entry', () => {
  const { perros, relaciones } = perrosDe([
    { id: 'a', incompatibles: ['b', { id: 'a', nivel: 'tolera' }, { id: 'gone', nivel: 'tolera' }, null] },
    { id: 'b', incompatibles: [{ id: 'a', nivel: 'cuidado' }] },
  ], foto)
  assert.deepEqual(perros.map((p) => [p.relN, p.relWorst]), [[1, 'no_tolera'], [1, 'no_tolera']]) // the first one read wins
  assert.equal(relaciones.length, 2)
})
