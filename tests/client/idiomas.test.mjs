// The whole app in the language of the person (docs/sdd/TASK-050.md): what can be said without a browser.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { textos } from './_textos.mjs'
import { enIdioma, textosDe } from './_idioma.mjs'

const leer = (f) => readFileSync(new URL('../../' + f, import.meta.url), 'utf8')
const IDS = readdirSync(new URL('../../public/idiomas', import.meta.url)).map((f) => f.replace('.json', ''))
const { claves, sueltos } = textos()
const datos = (s) => (s.match(/%\d/g) || []).sort().join()

test('L-1: every text a person reads goes through tx()', () => {
  // The names of the languages are written in their own; the rest are not texts: an order to the program, a shader, a selector, a font, an address, the names of a theme, a network and a tax number, words of the database, what a form writes before campos.ts translates it.
  const NO = /^(src\/lib\/barra\.js  DevDogs: byte |src\/ajustes\.store:\d+  (Español|English|Português|Français|Deutsch|日本語|한국어)|src\/components\/Aurora\.js  .*|public\/boot\.js  (ResizeObserver loop|Cmd|Ctrl)|src\/lib\/teclado\.js  button, a|src\/lib\/campos\.ts  (Elige|Guardar perro|Guardar servicio|Guardar producto)|src\/lib\/paginas\.js  (Afacad Flux|, Poppins.*)|src\/(parts\/paginanegocio|pages\/negocio\/negocio)\.muten:\d+  (\/negocio\/§|Margarita|Instagram|Instagram: @| · NIT )|src\/lib\/avisoServidor\.js  (mañana|sin hora))$/
  assert.deepEqual(sueltos.filter((s) => !NO.test(s)), [])
  assert.ok(claves.size > 1400, 'the texts are read')
  const src = new URL('../../src/', import.meta.url)
  for (const f of readdirSync(src, { recursive: true }).filter((x) => /\.(muten|store|js|ts)$/.test(x))) assert.doesNotMatch(readFileSync(new URL(f.replaceAll('\\', '/'), src), 'utf8'), /plural\([^"\n]*[^(]"/, `${f}: one or many, without tx()`)
})

test('L-2: every language has every text, with its data, and nothing else', () => {
  assert.deepEqual(IDS.sort(), ['de', 'en', 'fr', 'ja', 'ko', 'pt'])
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
  assert.deepEqual(lista, ['es', 'en', 'pt', 'fr', 'de', 'ja', 'ko'])
  assert.deepEqual([...IDS, 'es'].sort(), [...lista].sort())
  const widget = readdirSync(new URL('../../nativo/android/res', import.meta.url)).filter((d) => d.startsWith('values-')).map((d) => d.slice(7))
  assert.deepEqual(widget.sort(), IDS.sort(), "Byte's widget on the phone")
})

test('L-4: what people write is shown as they wrote it, in every language', async () => {
  for (const id of ['es', ...IDS]) {
    const { tx } = await enIdioma(id, 'src/lib/t.js')
    for (const nombre of ['Guardar', 'Hoy', '%1', '$&', '<b>x</b>']) assert.ok(tx('Editar a %1', nombre).includes(nombre), `${id} ${nombre}`)
    assert.ok(tx('%1 y %2', '%2', 'Luna').includes('%2'), 'a datum is not filled again')
    assert.equal(tx('constructor'), 'constructor')
  }
})

// boot.js on a device: `guardado` is its storage, `red` the site (undefined: no connection), `paquete` what the page and the app say.
const DE = { Guardar: 'Speichern', 'Editar a %1': '%1 bearbeiten', Hoy: 'Heute' }
const archivo = (cuerpo, status = 200) => async () => new Response(typeof cuerpo === 'string' ? cuerpo : JSON.stringify(cuerpo), { status })
const HOY = new Date().toDateString()
const copia = (mas) => JSON.stringify({ id: 'de', version: 'v1', dia: HOY, textos: DE, ...mas })
async function arranca(guardado, languages, { red, web, desarrollo, lleno, espera } = {}) {
  const pedido = [], puestos = [], alli = {}, relojes = [], raiz = { dataset: {} }
  const window = { addEventListener: (cual, f) => { alli[cual] = f }, ...(web && { Capacitor: {}, location: { pathname: '/app' } }) }
  const almacen = { getItem: (k) => guardado[k] ?? null, setItem: (k, v) => { if (lleno) throw new Error('QuotaExceededError'); guardado[k] = v } }
  const document = {
    documentElement: raiz,
    querySelector: () => (desarrollo ? null : { content: 'v1', dataset: { web } }),
    getElementById: (id) => (id === 'dd-app' && !desarrollo ? { href: '/assets/boot-x.js' } : null),
    createElement: () => ({}),
    body: { append: (s) => puestos.push([s.type, s.src]) },
    addEventListener: (cual, f) => { alli[cual] = f },
  }
  const pide = (url, como) => { pedido.push(url); assert.equal(como.credentials, 'omit'); return red ? red(url, como) : Promise.reject(new TypeError('Failed to fetch')) }
  let recargas = 0
  new Function('window', 'navigator', 'localStorage', 'sessionStorage', 'document', 'fetch', 'setTimeout', 'location', leer('public/boot.js'))(
    window, { languages }, almacen, { getItem: () => null }, document, pide, (f, ms) => { relojes.push({ f, ms }) }, { reload: () => { recargas++ } })
  alli.DOMContentLoaded()
  await new Promise((r) => setTimeout(r, 5))
  const antes = puestos.length
  if (espera) { relojes.find((r) => r.ms === 5000).f(); await new Promise((r) => setTimeout(r, 5)) }
  return { window, idioma: window.__ddIdioma, textos: window.__ddTextos, pedido, puestos, antes, recargas, alli, letra: raiz.dataset.letra }
}
const APP = [['module', '/assets/boot-x.js']]

test('L-5: the first time, the language of the device; one that the app does not have gives Spanish', async () => {
  assert.equal((await arranca({}, ['pt-BR', 'en'])).idioma, 'pt')
  assert.equal((await arranca({}, ['it-IT', 'ja-JP', 'en'])).idioma, 'ja', 'the first one it has')
  for (const l of [['it-IT'], [], undefined]) { const r = await arranca({}, l); assert.deepEqual([r.idioma, r.pedido, r.puestos], ['es', [], APP]) }
  assert.equal((await arranca({ dd_idioma: 'es' }, ['en-US'])).idioma, 'es', 'what the person chose')
  assert.deepEqual((await arranca({ dd_idioma: 'en' }, ['es-CO'])).pedido, ['/idiomas/en.json'])
})

test('L-7, M-6: something stored that is not in the lists makes no address and no style', async () => {
  for (const malo of ['../sw', 'en.js"></script><script>alert(1)//', '//malo.example/x', 'EN', '0', 'toString', '__proto__']) {
    const r = await arranca({ dd_idioma: malo, dd_letra: malo }, ['es'])
    assert.deepEqual([r.idioma, r.pedido, r.letra], ['es', [], undefined], malo)
    await assert.rejects(r.window.__ddTraer(malo))
    assert.deepEqual(r.pedido, [], malo)
  }
  assert.equal((await arranca({ dd_letra: 'muy-grande' }, ['es'])).letra, 'muy-grande')
})

test('N-1, N-2: the first time the texts are asked for and kept; the next one the app starts with what is on the device', async () => {
  const guardado = {}, una = await arranca(guardado, ['de-DE'], { red: archivo(DE) })
  assert.deepEqual([una.textos, una.pedido, una.puestos], [DE, ['/idiomas/de.json'], APP])
  assert.deepEqual(JSON.parse(guardado.dd_textos), JSON.parse(copia()))
  const otra = await arranca(guardado, ['de-DE'])
  assert.deepEqual([otra.textos, otra.pedido, otra.puestos, otra.alli.load], [DE, [], APP, undefined])
})

test('N-3: the window asks only for what is not here, and says when it could not', async () => {
  const guardado = { dd_idioma: 'es', dd_textos: copia() }, r = await arranca(guardado, ['es'], { red: archivo({ Guardar: '保存' }) })
  await r.window.__ddTraer('de')
  assert.deepEqual(r.pedido, [])
  await r.window.__ddTraer('ja')
  assert.deepEqual([r.pedido, JSON.parse(guardado.dd_textos).id], [['/idiomas/ja.json'], 'ja'])
  const sin = await arranca({ dd_textos: copia() }, ['es'])
  await assert.rejects(sin.window.__ddTraer('ko'))
})

test('N-4: after an update the texts are asked for before the app starts; without a connection, those of before', async () => {
  const vieja = () => ({ dd_idioma: 'de', dd_textos: copia({ version: 'v0', textos: { Guardar: 'Alt', Viejo: 'Alt' } }) })
  const con = await arranca(vieja(), ['es'], { red: archivo(DE) })
  assert.deepEqual([con.textos, con.puestos], [DE, APP])
  const sin = await arranca(vieja(), ['es'])
  assert.deepEqual([sin.textos.Guardar, sin.pedido.length, sin.puestos], ['Alt', 1, APP])
})

test('N-5: once a day, with the page up; a corrected text is seen in the next start and the ones that are gone stay', async () => {
  const guardado = { dd_idioma: 'de', dd_textos: copia({ dia: 'ayer', textos: { ...DE, Viejo: 'Alt' } }) }
  const r = await arranca(guardado, ['es'], { red: archivo({ ...DE, Hoy: 'Heute!' }) })
  assert.deepEqual([r.pedido, r.puestos, r.textos.Hoy], [[], APP, 'Heute'], 'the app does not wait')
  r.alli.load()
  await new Promise((s) => setTimeout(s, 5))
  assert.equal(r.textos.Hoy, 'Heute', 'nothing changes under the person')
  const { dia, textos } = JSON.parse(guardado.dd_textos)
  assert.deepEqual([dia, textos], [HOY, { ...DE, Hoy: 'Heute!', Viejo: 'Alt' }])
})

test('N-6: what cannot be trusted stays in Spanish, and the app always starts, once', async () => {
  const malo = { Guardar: 'Speichern', Hoy: '<img src=x onerror=alert(1)>', Salir: 'a "b', 'Editar a %1': 'bearbeiten', '%1 y %2': '%1 %1', Cerrar: 5, Ver: { a: 1 }, __proto__x: 'x' }
  const r = await arranca({}, ['de'], { red: archivo(malo) })
  assert.deepEqual(Object.keys(r.textos), ['Guardar', '__proto__x'])
  for (const [que, red] of Object.entries({
    'the page of the site instead of the file': archivo('<!doctype html><html></html>'), 'an error in JSON': archivo({ error: 'not found' }, 404), empty: archivo({}), nothing: archivo('null'), 'no connection': undefined,
  })) {
    const guardado = {}, sin = await arranca(guardado, ['de'], { red })
    assert.deepEqual([sin.textos, sin.puestos, guardado.dd_textos], [undefined, APP, undefined], que)
  }
  for (const dd_textos of ['{', 'null', '5', '{"id":"de","version":"v1","textos":7}', '{"id":"ja","version":"v1","textos":{"Guardar":"保存"}}']) {
    const sin = await arranca({ dd_textos }, ['de'])
    assert.deepEqual([sin.textos, sin.pedido.length, sin.puestos], [undefined, 1, APP], dd_textos)
  }
  assert.deepEqual((await arranca({}, ['de'], { red: archivo(DE), lleno: true })).textos, DE, 'a full storage')
})

test('N-6: a file that never comes does not stop the app; what comes late is for the next start', async () => {
  let llega
  const guardado = {}, r = await arranca(guardado, ['de'], { red: () => new Promise((s) => { llega = s }), espera: true })
  assert.deepEqual([r.antes, r.puestos, r.textos], [0, APP, undefined])
  llega(new Response(JSON.stringify(DE)))
  await new Promise((s) => setTimeout(s, 5))
  assert.equal(r.window.__ddTextos, undefined, 'the page is already in Spanish')
  assert.deepEqual(JSON.parse(guardado.dd_textos).textos, DE)
})

test('N-7: an app asks its site for the files; muten dev, which starts by itself, loads once more and only if it could keep them', async () => {
  assert.deepEqual((await arranca({}, ['de'], { red: archivo(DE), web: 'https://sitio.example' })).pedido, ['https://sitio.example/idiomas/de.json'])
  assert.equal((await arranca({}, ['de'], { red: archivo(DE), desarrollo: true })).recargas, 1)
  for (const mal of [{}, { red: archivo(DE), lleno: true }]) assert.equal((await arranca({}, ['de'], { ...mal, desarrollo: true })).recargas, 0)
  assert.equal((await arranca({ dd_textos: copia({ version: '' }) }, ['de'], { desarrollo: true })).recargas, 0)
})

test('N-8: the dates of each language, as it writes them', async () => {
  const dia = new Date(2026, 8, 15)
  for (const [id, corta, larga, semana, mes] of [
    ['de', '15. Sept. 2026', 'Dienstag 15. Sept.', '14.–20. Sept. 2026', 'September 2026'], ['ja', '2026年9月15日', '9月15日火曜日', '2026/09/14～2026/09/20', '2026年9月'], ['ko', '2026년 9월 15일', '9월 15일 화요일', '2026년 9월 14일~20일', '2026년 9월'],
    ['es', '15 sep 2026', 'Martes 15 sep', '14–20 sep 2026', 'Septiembre 2026'], ['en', 'Sep 15 2026', 'Tuesday Sep 15', 'Sep 14 – 20 2026', 'September 2026'],
  ]) {
    const t = await enIdioma(id, 'src/lib/t.js')
    const espacios = (s) => s.replace(/\s/g, ' ') // English joins two days with thin ones
    assert.deepEqual([t.fechaDe('2026-09-15T17:00:00Z'), t.corta(dia, { weekday: 'long', day: 'numeric', month: 'short' }), espacios(t.rango(new Date(2026, 8, 14), new Date(2026, 8, 20))), t.mesDe(dia)], [corta, larga, semana, mes], id)
    assert.ok(t.DIASC.every((d) => d.length && !/[.,]/.test(d)), id)
  }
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
