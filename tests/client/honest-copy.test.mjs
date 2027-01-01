// Honest copy: no "factura" (a regulated DIAN tax document) and no fabricated social proof in what users read.
// Scans user-facing string literals in src/ (.muten/.store/.ts/.js); comments and identifiers are fine.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { enClaro } from './_textos.mjs'
import { fileURLToPath } from 'node:url'
import { join, relative } from 'node:path'
import vm from 'node:vm'

const ROOT = fileURLToPath(new URL('../../', import.meta.url))
const SRC = join(ROOT, 'src')
const LEGEND = 'Este documento no es una factura electrónica.'

const walk = (dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? walk(join(dir, e.name)) : /\.(muten|store|ts|js)$/.test(e.name) ? [join(dir, e.name)] : [])

// String literals of a file, without comments and without {expr} / ${expr} interpolations (those are identifiers).
function literals(file) {
  let src = enClaro(readFileSync(file, 'utf8'))
  if (/\.(muten|store)$/.test(file)) {
    src = src.replace(/^\s*#.*$/gm, '')
    return [...src.matchAll(/"((?:[^"\\\n]|\\.)*)"/g)].map((m) => m[1].replace(/\{[^}]*(\}|$)/g, ' '))
  }
  return jsStrings(src).map((s) => s.replace(/\$\{[^}]*\}/g, ' '))
}

// Minimal JS/TS scanner: skips comments and regex literals, collects string/template bodies.
function jsStrings(src) {
  const out = []
  let i = 0
  let prev = '' // last significant char, to tell a regex "/" from a division
  while (i < src.length) {
    const c = src[i]
    if (c === '/' && src[i + 1] === '/') { i = src.indexOf('\n', i); if (i < 0) break; continue }
    if (c === '/' && src[i + 1] === '*') { i = src.indexOf('*/', i + 2) + 2; if (i < 2) break; continue }
    if (c === '"' || c === "'" || c === '`') {
      let j = i + 1
      while (j < src.length && src[j] !== c) j += src[j] === '\\' ? 2 : 1
      out.push(src.slice(i + 1, j)); i = j + 1; prev = c; continue
    }
    const kw = /(^|[^\w$])(return|typeof|case|else|in|of|void|yield|await)$/.test(src.slice(Math.max(0, i - 12), i).trimEnd())
    if (c === '/' && (prev === '' || kw || '(,=:[!&|?{};+-*%<>~^'.includes(prev))) {
      let j = i + 1, cls = false
      while (j < src.length && (cls || src[j] !== '/') && src[j] !== '\n') {
        if (src[j] === '\\') j++
        else if (src[j] === '[') cls = true
        else if (src[j] === ']') cls = false
        j++
      }
      i = j + 1; prev = '/'; continue
    }
    if (!/\s/.test(c)) prev = c
    i++
  }
  return out
}

const files = walk(SRC)
const all = files.flatMap((f) => literals(f).map((s) => ({ file: relative(ROOT, f), s })))

const BANNED = [
  ['"factura"', (s) => /factura/i.test(s.replace(/no es una factura electr[oó]nica/gi, ''))],
  // Fabricated social proof and claims nothing backs (Ley 1480): counts, ratings, testimonials, a fake phone.
  ...['+1.200', '4.9★', '500+', 'Reseñas reales', 'Datos protegidos', 'te respondemos en minutos', '+57 300 123 4567']
    .map((p) => [p, (s) => s.includes(p)]),
  ...['Valentina', 'Ríos', 'Aguirre', 'Duarte', 'Ortega'].map((n) => [n, (s) => s.includes(n)]),
]

test('scan sanity: finds the pages and the export module', () => {
  const names = files.map((f) => relative(SRC, f).replace(/\\/g, '/'))
  for (const f of ['pages/landing/landing.muten', 'pages/signup/signup.muten', 'pages/cliente/cliente.muten', 'lib/export.ts'])
    assert.ok(names.includes(f), f)
  assert.ok(all.length > 100, 'literals extracted')
})

for (const [label, hit] of BANNED) {
  test(`no user-facing string contains ${label}`, () => {
    const found = all.filter(({ s }) => hit(s)).map(({ file, s }) => `${file}: "${s.trim().slice(0, 80)}"`)
    assert.deepEqual(found, [])
  })
}

test('the per-dog statement says it is not an electronic invoice (sheet + exported files)', () => {
  for (const f of ['src/pages/cliente/cliente.muten', 'src/lib/export.ts'])
    assert.ok(readFileSync(join(ROOT, f), 'utf8').includes(LEGEND), f)
})

// Reviews come only from resenas_publicas(): the landing may interpolate the server's numbers but never carry
// a rating, average or review count of its own (Ley 1480). A regression guard for the d52655b removal.
test('the landing reviews section is fed by ResenasBridge and holds no hardcoded rating or count', () => {
  const landing = all.filter(({ file }) => file.replace(/\\/g, '/').endsWith('pages/landing/landing.muten')).map(({ s }) => s)
  assert.ok(landing.length > 20, 'landing literals extracted')
  const numeric = landing.filter((s) => /\d\s*(de 5|\/5|★|reseñas?|opiniones)/i.test(s) || /(^|[^\d.])[1-5][.,]\d(?!\d)/.test(s))
  assert.deepEqual(numeric, [])
  assert.match(readFileSync(join(SRC, 'pages/landing/landing.muten'), 'utf8'), /Custom ResenasBridge on\(total: \w+, promedio: \w+, items: \w+\)/)
})

// The landing describes the software a business uses, not a care service DevDogs provides (DevDogs walks
// no dog, has no boarding, no live tracking and no marketplace search), and it speaks in the neutral
// tú/usted of the Colombian audience, without voseo.
test('the landing promises no service or feature the app does not have, and uses no voseo', () => {
  const landing = all.filter(({ file }) => file.replace(/\\/g, '/').endsWith('pages/landing/landing.muten')).map(({ s }) => s)
  const claims = landing.filter((s) => /hospedaje|dormir con nosotros|en vivo|buscador|busc[aá] y reserv|agendar servicio|nuestros servicios|cerca tuyo/i.test(s))
  assert.deepEqual(claims, [])
  const voseo = landing.filter((s) => /\b(llevá|cerrá|elegí|abrís|necesitás|buscá|encontrá|escribí|tocá|creá|probá|tenés|podés|querés|sos|vos)\b/i.test(s))
  assert.deepEqual(voseo, [])
})

// The whole app speaks neutral tú/usted, never voseo. Voseo verbs carry a stress mark that tú does not
// (tenés/tienes, necesitás/necesitas, creá/crea, elegí/elige), so any word ending in a stressed á/é/í(s) is
// suspect unless it is a future (podrá, quedará), a common non-verb (más, después, aquí) or a tú form
// (estás, esté). Pronouns, "sos" and the enclitic or -rar imperatives without a telltale accent are listed.
const VOSEO_WORDS = /(?<!\p{L})(vos|sos|unite|pedile|compartilo|compartila|fijate|contanos|avisanos|escribinos|decinos|acordate|mirá|esperá|prepará|compará|separá|operá|aclará|generá|considerá)(?!\p{L})/iu
const STRESSED = /(?<!\p{L})\p{L}{2,}(?:ás|és|ís|á|é|í)(?!\p{L})/giu
const FUTURE = /(?:[aei]r|[bd]r)ás?$/i
const NOT_VOSEO = new Set(['qué', 'mié', 'está', 'esté', 'estás', 'estés', 'acá', 'allá', 'así', 'aquí', 'ahí', 'allí', 'demás',
  'además', 'atrás', 'detrás', 'jamás', 'quizás', 'después', 'través', 'interés', 'inglés', 'carné', 'carnés', 'país', 'bogotá'])
const voseo = (s) => VOSEO_WORDS.test(s) || (s.match(STRESSED) ?? []).some((w) => !NOT_VOSEO.has(w.toLowerCase()) && !FUTURE.test(w))

test('voseo detector: flags voseo and lets tú, usted, futures and common words through', () => {
  for (const s of ['Tenés 3 grupos', 'Creá tu negocio', '¿No tenés código?', 'Unite con tu código', 'pedile al negocio',
    'Compartilo ahora', 'si lo perdés, revocá la invitación', 'si cerrás sesión', 'Elegí un perro', 'Mirá tus paseos', 'Sos el jefe'])
    assert.ok(voseo(s), s)
  for (const s of ['Tienes 3 grupos', 'Crea tu negocio', 'Únete con tu código', 'Elige un perro', 'Puede consultar sus datos',
    'El negocio te avisará', 'Aquí está tu agenda', 'Después de pagar, quedará registrado', 'No estés lejos', 'Bogotá'])
    assert.ok(!voseo(s), s)
})

test('no user-facing string in src uses voseo', () => {
  const found = all.filter(({ s }) => voseo(s)).map(({ file, s }) => `${file}: "${s.trim().slice(0, 80)}"`)
  assert.deepEqual(found, [])
})

// The user manual (public/manual/) speaks for the app: it names real buttons, promises nothing the app does not do (a
// page with the "Próximamente" badge may announce it) and leaves the legal text to the official pages.
const M = {}
vm.runInNewContext(readFileSync(join(ROOT, 'public/manual/devdogs-manual-contenido.js'), 'utf8'), { window: M, document: {} })
const paginas = JSON.parse(JSON.stringify(M.DevDogsManualContenido.paginas)) // plain arrays of this realm, so deepEqual compares them
const textos = (v) => (typeof v === 'string' ? [v] : v && typeof v === 'object' ? Object.values(v).flatMap(textos) : [])

// A page for one role may only name what that role finds in its portal; the company office reads the whole book.
const AJENO = { dueno: /pages\/(dashboard|empresa)\//, paseador: /pages\/(cliente|empresa)\// }
test('every «label» the manual quotes is on a screen of the reader of that page', () => {
  let citas = 0
  const falta = paginas.flatMap((p) => {
    const labels = new Set(all.filter(({ file }) => !AJENO[p.rol]?.test(file.replace(/\\/g, '/'))).map(({ s }) => s.trim()))
    const quoted = textos(p).flatMap((s) => [...s.matchAll(/«([^»]+)»/g)].map((m) => m[1]))
    citas += quoted.length
    return quoted.filter((q) => !labels.has(q)).map((q) => `${p.titulo} (${p.rol}): «${q}»`)
  })
  assert.ok(citas > 10, `the manual quotes the buttons it talks about (${citas})`)
  assert.deepEqual(falta, [])
})

test('the manual promises nothing the app does not have', () => {
  const hoy = paginas.filter((p) => p.badge !== 'Próximamente').flatMap(textos)
  // The data policy says the walker's phone location is never sent; there is no app to download, no payment data in a
  // profile, no Notion export, no booking request to confirm and no "?" help in each section.
  const claims = hoy.filter((s) => /tiempo real|en vivo|comparte tu ubicaci[oó]n|descargar la app|app instalada|\bQR\b|la llave|notion|env[ií]a la solicitud|signo \?|medicaci[oó]n/i.test(s))
  assert.deepEqual(claims, [])
  assert.deepEqual(textos(paginas).filter(voseo), [])
})

test('the legal pages of the manual summarize and link to the official texts', () => {
  const app = readFileSync(join(SRC, 'app.muten'), 'utf8')
  for (const [seccion, ruta] of [['terminos', '/politicas'], ['privacidad', '/privacidad']]) {
    const bloques = paginas.filter((p) => p.seccion === seccion).flatMap((p) => p.bloques)
    assert.ok(bloques.some((b) => b.tipo === 'enlace' && b.a === ruta), `${seccion} links to ${ruta}`)
    assert.ok(!bloques.some((b) => b.tipo === 'clausulas'), `${seccion} has no clauses of its own`)
    assert.ok(app.includes(`"${ruta}" ->`), `${ruta} is a route`)
  }
})
