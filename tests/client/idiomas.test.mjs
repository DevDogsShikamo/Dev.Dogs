// The whole app in the language of the person (docs/sdd/TASK-050.md): what can be said without a browser.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { textos } from './_textos.mjs'
import { enIdioma, textosDe } from './_idioma.mjs'

const leer = (f) => readFileSync(new URL('../../' + f, import.meta.url), 'utf8')
const IDS = readdirSync(new URL('../../public/idiomas', import.meta.url)).map((f) => f.replace('.js', ''))
const { claves, sueltos } = textos()
const datos = (s) => (s.match(/%\d/g) || []).sort().join()

test('L-1: every text a person reads goes through tx()', () => {
  // The names of the languages are written in their own; the rest are not texts: an order to the program, a shader, a selector, words of the database, what a form writes before campos.ts translates it.
  const NO = /^(src\/lib\/barra\.js  DevDogs: byte |src\/ajustes\.store:\d+  (Español|English|Português|Français)|src\/components\/Aurora\.js  .*|public\/boot\.js  (ResizeObserver loop|Cmd|Ctrl)|src\/lib\/teclado\.js  button, a|src\/lib\/campos\.ts  (Elige|Guardar perro|Guardar servicio)|src\/lib\/avisoServidor\.js  (mañana|sin hora))$/
  assert.deepEqual(sueltos.filter((s) => !NO.test(s)), [])
  assert.ok(claves.size > 1400, 'the texts are read')
})

test('L-2: every language has every text, with its data, and nothing else', () => {
  assert.deepEqual(IDS.sort(), ['en', 'fr', 'pt'])
  for (const id of IDS) {
    const t = textosDe(id)
    assert.deepEqual([...claves.keys()].filter((k) => !t[k]), [], `${id}: missing`)
    assert.deepEqual(Object.keys(t).filter((k) => !claves.has(k)), [], `${id}: not used`)
    assert.deepEqual(Object.entries(t).filter(([k, v]) => datos(k) !== datos(v)), [], `${id}: other data`)
    assert.deepEqual(Object.entries(t).filter(([, v]) => /[<>"\\]/.test(v)), [], `${id}: a tag or a quote, which some pieces put in HTML`)
  }
})

test('the languages of the window, of the files and of boot.js are the same', () => {
  const lista = JSON.parse(leer('public/boot.js').match(/idiomas = (\[.*?\])/)[1])
  assert.deepEqual([...leer('src/ajustes.store').matchAll(/id: "(\w+)"/g)].map((m) => m[1]), lista)
  assert.deepEqual(lista, ['es', 'en', 'pt', 'fr'])
  assert.deepEqual([...IDS, 'es'].sort(), [...lista].sort())
})

test('L-4: what people write is shown as they wrote it, in every language', async () => {
  for (const id of ['es', ...IDS]) {
    const { tx } = await enIdioma(id, 'src/lib/t.js')
    for (const nombre of ['Guardar', 'Hoy', '%1', '$&', '<b>x</b>']) assert.ok(tx('Editar a %1', nombre).includes(nombre), `${id} ${nombre}`)
    assert.ok(tx('%1 y %2', '%2', 'Luna').includes('%2'), 'a datum is not filled again')
    assert.equal(tx('constructor'), 'constructor')
  }
})

// boot.js with what is stored and the languages of the device: which one it takes and which file it asks for.
function arranca(guardado, languages) {
  const pedido = [], window = { addEventListener() {} }, raiz = { dataset: {} }
  const almacen = { getItem: (k) => guardado[k] ?? null }
  new Function('window', 'navigator', 'localStorage', 'sessionStorage', 'document', leer('public/boot.js'))(window, { languages }, almacen, { getItem: () => null }, { documentElement: raiz, write: (s) => pedido.push(s) })
  return { idioma: window.__ddIdioma, pedido, letra: raiz.dataset.letra }
}

test('L-5: the first time, the language of the device; one that the app does not have gives Spanish', () => {
  assert.equal(arranca({}, ['pt-BR', 'en']).idioma, 'pt')
  assert.equal(arranca({}, ['de-DE', 'fr-CA', 'en']).idioma, 'fr', 'the first one it has')
  for (const l of [['de-DE'], [], undefined]) assert.deepEqual(arranca({}, l), { idioma: 'es', pedido: [], letra: undefined })
  assert.equal(arranca({ dd_idioma: 'es' }, ['en-US']).idioma, 'es', 'what the person chose')
  assert.deepEqual(arranca({ dd_idioma: 'en' }, ['es-CO']).pedido, ['<script src="/idiomas/en.js"></script>'])
})

test('L-7, M-6: something stored that is not in the lists makes no address and no style', () => {
  for (const malo of ['../sw', 'en.js"></script><script>alert(1)//', '//malo.example/x', 'EN', '0', 'toString', '__proto__']) {
    assert.deepEqual(arranca({ dd_idioma: malo, dd_letra: malo }, ['es']), { idioma: 'es', pedido: [], letra: undefined }, malo)
  }
  assert.equal(arranca({ dd_letra: 'muy-grande' }, ['es']).letra, 'muy-grande')
})

test('the notices of the server are said in the language of the page, with the names as they are', async () => {
  const { avisoServidor: es } = await enIdioma('es', 'src/lib/avisoServidor.js'), { avisoServidor: en } = await enIdioma('en', 'src/lib/avisoServidor.js')
  const casos = [
    ['Calificación 4 de 5', 'Calificación: 4 de 5', 'Rating: 4 out of 5'],
    ['Nala · Paseo grupal · 12/09/2026 08:00', 'Nala · Paseo grupal · 12 sep 2026 08:00', 'Nala · Paseo grupal · Sep 12 2026 08:00'],
    ['Nala · Baño · 12/09/2026 · antes 09/09/2026', 'Nala · Baño · 12 sep 2026 · antes: 9 sep 2026', 'Nala · Baño · Sep 12 2026 · before: Sep 9 2026'],
    ['Nala, Coco · Aparece una persona', 'Nala, Coco · Aparece una persona', 'Nala, Coco · A person appears'],
    ['El cliente canceló el plan mensual de Nala; sigue hasta el 30/09/2026.', 'El cliente canceló el plan mensual de Nala; sigue hasta el 30 sep 2026.', 'The client cancelled Nala\'s monthly plan; it runs until Sep 30 2026.'],
    ['El cliente retiró a <b>x</b> de una salida fija.', 'El cliente retiró a <b>x</b> de una salida fija.', 'The client took <b>x</b> out of a regular outing.'],
    ['Programado por WhatsApp: Nala en Mañanas (lun, mie); sin salida para: jue tarde, vie 08:00', 'Programado por WhatsApp: Nala en Mañanas (Lun, Mié); sin salida para: Jue en la tarde, Vie 08:00', 'Booked by WhatsApp: Nala in Mañanas (Mon, Wed); no outing for: Thu in the afternoon, Fri 08:00'],
    ['Programado por WhatsApp: nada; errores: Nala en Mañanas: plan_requerido', 'Programado por WhatsApp: nada; errores: Nala en Mañanas: plan_requerido', 'Booked by WhatsApp: nothing; errors: Nala en Mañanas: plan_requerido'],
    ['Asistencia por WhatsApp (de ayer): 3 salieron, 2 no salieron; sin reconocer: Pepa', 'Asistencia por WhatsApp (de ayer): 3 salieron, 2 no salieron; sin reconocer: Pepa', 'Attendance by WhatsApp (yesterday): 3 went out, 2 did not; not recognized: Pepa'],
    ['Guardar · Labrador', 'Guardar · Labrador', 'Guardar · Labrador'],
    ['algo que esta versión no conoce', 'algo que esta versión no conoce', 'algo que esta versión no conoce'],
  ]
  for (const [llega, dicho, said] of casos) { assert.equal(es(llega), dicho); assert.equal(en(llega), said) }
})
