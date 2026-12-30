// Post-build step of `npm run build`: puts the CSP meta (csp.config.mjs) into dist/index.html.
// With --pruebas (`npm run build:pruebas`) the page is the TEST site: staging hosts in the CSP, the mark
// src/lib/authActions.ts reads to talk to staging, no search engines and a label nobody can miss.
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { csp } from '../csp.config.mjs'

const ANCHOR = '<meta charset="utf-8">'
const HAS_CSP = /<meta\s+http-equiv="Content-Security-Policy"/i
const MARCA = '\n  <meta name="dd-entorno" content="pruebas">\n  <meta name="robots" content="noindex">'
const AVISO = '<div style="position:fixed;top:0;left:50%;transform:translateX(-50%);z-index:9998;pointer-events:none;white-space:nowrap;padding:.15rem .75rem;border-radius:0 0 .5rem .5rem;background:#14161d;color:#fff;font:600 .7rem system-ui,sans-serif">Sitio de prueba: no uses datos reales</div>\n'

// Idempotent: a page that already has the meta is returned as is. Throws when the anchor is missing, or when the page
// was built for the other environment.
export function injectCsp(html, pruebas = false) {
  if (HAS_CSP.test(html)) {
    if (html.includes(MARCA) !== pruebas) throw new Error('csp-inject: this page was built for the other environment; build it again')
    return html
  }
  if (!html.includes(ANCHOR)) throw new Error(`csp-inject: anchor ${ANCHOR} not found in <head>; the CSP was NOT added`)
  const page = html.replace(ANCHOR, () => `${ANCHOR}\n  <meta http-equiv="Content-Security-Policy" content="${csp(pruebas ? 'pruebas' : 'produccion')}">${pruebas ? MARCA : ''}`)
  return pruebas ? page.replace('</body>', () => `${AVISO}</body>`) : page
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const pruebas = process.argv.includes('--pruebas')
  const file = process.argv.slice(2).find((a) => !a.startsWith('--')) || fileURLToPath(new URL('../dist/index.html', import.meta.url))
  writeFileSync(file, injectCsp(readFileSync(file, 'utf8'), pruebas))
  console.log(`csp-inject: CSP meta (${pruebas ? 'pruebas' : 'produccion'}) present in ${file}`)
}
