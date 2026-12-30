// Build-only CSP: the policy lives in csp.config.mjs and scripts/csp-inject.mjs puts it in dist/index.html.
// The source index.html (served by `muten dev`) must carry none, or the dev HMR/overlay scripts are blocked.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { CSP } from '../../csp.config.mjs'
import { injectCsp } from '../../scripts/csp-inject.mjs'
import { aligera } from '../../scripts/ligero.mjs'

const read = (p) => readFileSync(fileURLToPath(new URL(`../../${p}`, import.meta.url)), 'utf8')
const META = /<meta\s+http-equiv="Content-Security-Policy"/gi
const sample = '<!doctype html>\n<html>\n<head>\n  <meta charset="utf-8">\n  <title>x</title>\n</head>\n<body></body>\n</html>\n'

test('S9: the source index.html has no CSP meta (dev must work as before S6)', () => {
  assert.equal(read('index.html').match(META), null)
})

test('S9: the inject step adds exactly the configured CSP once, and is idempotent', () => {
  const once = injectCsp(sample)
  assert.equal(once.match(META).length, 1)
  assert.ok(once.includes(`content="${CSP}"`), 'the configured string, verbatim')
  assert.equal(injectCsp(once), once, 'second run changes nothing')
  assert.ok(once.indexOf('charset') < once.indexOf('Content-Security-Policy'), 'charset stays first')
})

test('S9: the inject step fails loudly when the head anchor is missing', () => {
  assert.throws(() => injectCsp('<html><body></body></html>'), /anchor/i)
})

test('a page built for one environment is never passed off as the other', () => {
  assert.throws(() => injectCsp(injectCsp(sample), true), /other environment/)
  assert.throws(() => injectCsp(injectCsp(sample, true)), /other environment/)
})

test('S9: the real source index.html accepts the inject step; npm run build wires it', () => {
  assert.equal(injectCsp(read('index.html')).match(META).length, 1)
  assert.match(JSON.parse(read('package.json')).scripts.build, /^muten bundle && node scripts\/csp-inject\.mjs$/)
})

// The test site (`npm run build:pruebas`): the same app against STAGING. Its page is marked, and the app (authActions.ts)
// reads that mark, so what decides the project is the build and never the address the site is published at.
const PROD = /agutaluxzruuthbbagkh|devdogs-fotos\.devdogsco/
const STAGING = /ruutxrqocwphzufenzti|devdogs-fotos-staging\.devdogsco/

test('the test build allows only staging, says it is a test and stays out of search engines', () => {
  const page = injectCsp(read('index.html'), true)
  assert.equal(page.match(META).length, 1)
  assert.match(page, STAGING)
  assert.doesNotMatch(page, PROD)
  assert.match(page, /<meta name="dd-entorno" content="pruebas">/)
  assert.match(page, /<meta name="robots" content="noindex">/)
  assert.match(page, /Sitio de prueba: no uses datos reales/)
  assert.equal(injectCsp(page, true), page, 'idempotent')
  assert.match(JSON.parse(read('package.json')).scripts['build:pruebas'], /^muten bundle && node scripts\/csp-inject\.mjs --pruebas$/)
})

test('the production build allows only production and carries no test mark', () => {
  const page = injectCsp(read('index.html'))
  assert.match(page, PROD)
  assert.doesNotMatch(page, STAGING)
  assert.doesNotMatch(page, /dd-entorno|noindex|Sitio de prueba/)
})

// docs/sdd/TASK-054.md
test('N-1: boot.js starts the app of a built page: its entry is left as a link, before anything runs', () => {
  const page = injectCsp(sample.replace('</body>', '<script type="module" src="/assets/boot-AB12_x-.js"></script></body>'))
  assert.match(page, /<link rel="modulepreload" href="\/assets\/boot-AB12_x-\.js" id="dd-app">/)
  assert.doesNotMatch(page, /<script/)
  assert.match(injectCsp(sample), /<meta name="dd-textos" content="[0-9a-f]{10}">/, 'production has no address yet: the files go inside')
  assert.ok(injectCsp(read('index.html')).indexOf('dd-textos') < injectCsp(read('index.html')).indexOf('/boot.js'))
})

test('N-7: the packages read the files from the site, which lets them, and do not carry them nor the source maps', () => {
  const sitio = 'https://devdogs-pruebas.devdogsco.workers.dev', page = injectCsp(read('index.html'), true)
  assert.ok(page.includes(`data-web="${sitio}"`))
  assert.match(page.match(/connect-src [^;]*/)[0], new RegExp(sitio + '(?= |$)'))
  assert.ok(read('src/lib/authActions.ts').includes(`web: "${sitio}"`), 'the same address as the links that leave the app')
  assert.match(read('public/_headers').replaceAll('\r', ''), /\n\/idiomas\/\*\n {2}Access-Control-Allow-Origin: \*\n/)
  for (const [html, queda] of [[page, false], [injectCsp(read('index.html')), true]]) {
    const dir = mkdtempSync(join(tmpdir(), 'dd-'))
    for (const d of ['assets', 'idiomas']) mkdirSync(join(dir, d))
    for (const [f, t] of [['index.html', html], ['assets/a.js', ''], ['assets/a.js.map', ''], ['idiomas/de.json', '{}']]) writeFileSync(join(dir, f), t)
    aligera(dir)
    aligera(dir) // a second time finds nothing to do
    assert.deepEqual(['assets/a.js', 'assets/a.js.map', 'idiomas'].map((f) => existsSync(join(dir, f))), [true, false, queda])
    rmSync(dir, { recursive: true })
  }
  assert.match(read('scripts/android.mjs'), /aligera\(join\(main, 'assets\/public'\)\)/)
  assert.match(read('scripts/isla.mjs'), /aligera\(raiz\('dist'\)\)/)
})

test('the app takes staging from localhost, the dev server or the mark of the test build, and production otherwise', () => {
  const src = read('src/lib/authActions.ts')
  assert.match(src, /const enDesarrollo = typeof __MUTEN_DEV__ !== "undefined" && __MUTEN_DEV__;/)
  assert.match(src, /const pruebas = isLocal \|\| enDesarrollo \|\| .*meta\[name="dd-entorno"\]\[content="pruebas"\]/)
  const [, si, no] = src.match(/const base: Cfg = pruebas\s*\?([^\n]*)\n\s*:([^\n]*)/)
  assert.match(si, STAGING)
  assert.doesNotMatch(si, PROD)
  assert.match(no, PROD)
  assert.doesNotMatch(no, STAGING)
})

test('the test site is published from its own build, never from a production one', () => {
  assert.match(JSON.parse(read('package.json')).scripts['publicar:pruebas'], /^npm run build:pruebas && npx wrangler@4 deploy --config sitio\/wrangler\.toml --env pruebas$/)
  const site = read('sitio/wrangler.toml')
  assert.match(site, /\[env\.pruebas\]/)
  assert.doesNotMatch(site, /\[env\.prod/i, 'the production site is configured at release')
})
