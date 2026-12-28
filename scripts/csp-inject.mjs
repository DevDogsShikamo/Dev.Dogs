// Post-build step of `npm run build`: puts the CSP meta (csp.config.mjs) into dist/index.html.
// With --pruebas (`npm run build:pruebas`) the page is the TEST site: staging hosts in the CSP, the mark
// src/lib/authActions.ts reads to talk to staging, no search engines and a label nobody can miss.
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { csp } from '../csp.config.mjs'

const ANCHOR = '<meta charset="utf-8">'
const HAS_CSP = /<meta\s+http-equiv="Content-Security-Policy"/i
const MARCA = '\n  <meta name="dd-entorno" content="pruebas">\n  <meta name="robots" content="noindex">'
// A strip with its own room: floating, it covered the numbers at the top of the app. --aviso is its height, for what sticks to the top.
const AVISO = '\n  <style>:root{--aviso:1.25rem}</style>\n  <div style="position:sticky;top:0;z-index:9998;box-sizing:border-box;height:1.25rem;pointer-events:none;overflow:hidden;white-space:nowrap;text-align:center;background:#14161d;color:#fff;font:600 .7rem/1.25rem system-ui,sans-serif">Sitio de prueba: no uses datos reales</div>'

// Idempotent: a page that already has the meta is returned as is. Throws when the anchor is missing, or when the page
// was built for the other environment.
export function injectCsp(html, pruebas = false) {
  if (HAS_CSP.test(html)) {
    if (html.includes(MARCA) !== pruebas) throw new Error('csp-inject: this page was built for the other environment; build it again')
    return html
  }
  if (pruebas && !html.includes('<body>')) throw new Error('csp-inject: <body> not found; the test label was NOT added')
  if (!html.includes(ANCHOR)) throw new Error(`csp-inject: anchor ${ANCHOR} not found in <head>; the CSP was NOT added`)
  const page = html.replace(ANCHOR, () => `${ANCHOR}\n  <meta http-equiv="Content-Security-Policy" content="${csp(pruebas ? 'pruebas' : 'produccion')}">${pruebas ? MARCA : ''}`)
  return pruebas ? page.replace('<body>', () => `<body>${AVISO}`) : page
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const pruebas = process.argv.includes('--pruebas')
  const file = process.argv.slice(2).find((a) => !a.startsWith('--')) || fileURLToPath(new URL('../dist/index.html', import.meta.url))
  writeFileSync(file, injectCsp(readFileSync(file, 'utf8'), pruebas))
  console.log(`csp-inject: CSP meta (${pruebas ? 'pruebas' : 'produccion'}) present in ${file}`)
}
