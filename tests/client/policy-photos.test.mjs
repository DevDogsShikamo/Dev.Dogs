// S5b policy text: the privacy draft must describe the photo flow as it now works (PC-3a, PC-3b) and the
// version must change with the text (the consent drift test in tests/security/consent.test.mjs checks the
// database side against POLITICA_VERSION).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { enClaro } from './_textos.mjs'
import { fileURLToPath } from 'node:url'
import { POLITICA_VERSION, versionVisible } from '../../src/lib/politica.js'

const page = readFileSync(fileURLToPath(new URL('../../src/parts/politicatexto.muten', import.meta.url)), 'utf8')
const section = (n) => page.match(new RegExp(String.raw`Title "${n}\. [^"]*" h2([\s\S]*?)(?=\n    Section class|\n  }\n}\s*$)`))?.[1] ?? ''

test('the version was bumped with the photo text and the reader sees no draft marker', () => {
  assert.match(POLITICA_VERSION, /^\d{4}-\d\d-\d\d[a-z]?-borrador$/) // a letter marks a second version the same day
  assert.notEqual(POLITICA_VERSION, '2026-10-14-borrador')
  assert.doesNotMatch(page, /pendiente de revisión legal|"[^"\n]*borrador[^"\n]*"/i, 'no visible string says draft')
  assert.equal(versionVisible('2026-11-03b-borrador'), '2026-11-03b', 'the shown version drops the internal suffix')
  assert.equal(versionVisible('2026-11-03b'), '2026-11-03b')
})

test('sections 4, 6, 8 and 9 describe tags per dog, R2 storage, the 30-day lifecycle and in-memory images', () => {
  assert.match(section(4), /fotos[^"]*etiquet[^"]*perro/i, 'photos are tagged with the dogs that appear')
  assert.match(section(4), /EXIF|ubicación/i, 'location metadata is removed before upload')
  assert.match(section(6), /30 días/)
  assert.match(section(6), /elimina|vence|caduca/i, 'the deletion is described')
  assert.match(section(6), /copia cifrada[^"]*treinta \(30\) días[^"]*cuenta eliminada/, 'a deleted account stays in the daily backups until they expire (scripts/respaldo.mjs)')
  assert.match(section(8), /Cloudflare R2/)
  assert.doesNotMatch(section(8), /almacenamiento de Supabase|previsto trasladar/i, 'the old storage location is gone')
  assert.match(section(9), /memoria/i, 'photos are shown from memory, not stored')
  assert.match(section(5), /fotos?/i, 'who can see photos is stated')
})

// TASK-059: what the code does with the photo of a person (20270101100001_fotos_de_cuentas.sql).
test('F-6: the photo of a person is optional, seen by the person and the owner, without facial recognition, and goes with the account', () => {
  assert.match(section(4), /Foto de perfil de una persona \(opcional\)[^"]*Nadie está obligado[^"]*no se le aplica reconocimiento facial/)
  assert.match(section(5), /Foto de perfil de una persona: solo ella y el jefe del negocio[^"]*personal de gestión, los paseadores y los demás clientes no la ven/)
  assert.match(section(5), /Logo del negocio: las personas de ese negocio, incluidos sus clientes/)
  assert.match(section(6), /Foto de perfil de una persona y logo[^"]*deja el negocio o se elimina su cuenta/)
  assert.match(section(8), /fotos de perfil de los perros y de las personas/)
  assert.match(section(9), /de las personas y los logos no se guardan en el dispositivo/)
})

// TASK-060: what anybody may see of a business that published its page (20270101100003_paginas_de_negocio.sql).
test('N-10: the policy says what is public in the page of a business, that it is optional and when it stops', () => {
  assert.match(section(4), /Página pública del negocio \(opcional\)/)
  assert.match(section(5), /Página pública del negocio: mientras esté publicada, la ve cualquier persona[^"]*nunca el número del documento de una persona/)
  assert.match(section(6), /Página pública del negocio: deja de verse en cuanto/)
  assert.match(section(8), /se entregan a cualquiera mientras siga publicada/)
})

test('PC-3b: the text keeps its placeholders, makes no compliance claim and uses no voseo', () => {
  assert.ok((page.match(/\[COMPLETAR/g) ?? []).length >= 12, 'placeholders kept')
  // "certificado de salud" is the term the Ley 2480 uses for the dog record; any other "certificad..." is a claim.
  assert.doesNotMatch(page.replace(/certificados? de salud/gi, ''), /cumple con|cumplimos|certificad|garantiza|plenamente|totalmente conforme/i)
  assert.doesNotMatch(page, /\b(tenés|querés|podés|sos|vos|hacé|mirá)\b/i)
})

test('Mis datos: section 7 (anchor "derechos") offers the in-app channel, keeps the email placeholder and the version moved on', () => {
  assert.notEqual(POLITICA_VERSION, '2026-10-15-borrador')
  assert.match(page, /Section class\("pv-sec"\) id\("derechos"\) \{\s*Title "7\./)
  assert.match(section(7), /“Mis datos”/)
  assert.match(section(7), /\[COMPLETAR: correo de contacto\]/)
  const landing = enClaro(readFileSync(fileURLToPath(new URL('../../src/pages/landing/landing.muten', import.meta.url)), 'utf8'))
  assert.match(landing, /Link "Contacto" -> "\/privacidad#derechos"/)
})
