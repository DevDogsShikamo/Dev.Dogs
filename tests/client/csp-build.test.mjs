// Build-only CSP: the policy lives in csp.config.mjs and scripts/csp-inject.mjs puts it in dist/index.html.
// The source index.html (served by `muten dev`) must carry none, or the dev HMR/overlay scripts are blocked.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { CSP } from '../../csp.config.mjs'
import { injectCsp } from '../../scripts/csp-inject.mjs'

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
