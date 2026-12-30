// The languages of the app in a test (docs/sdd/TASK-050.md). src/lib/t.js chooses once, when it is read, as in the page.
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'

const raiz = (f) => fileURLToPath(new URL('../../' + f, import.meta.url))
export function textosDe(id) {
  if (id === 'es') return // what the app is written in
  return JSON.parse(readFileSync(raiz(`public/idiomas/${id}.json`), 'utf8'))
}
// The page that public/boot.js needs to run without a browser.
export const PAGINA = { documentElement: { dataset: {} }, querySelector: () => null, addEventListener() {} }
// A module of src/ as a page in that language reads it.
export async function enIdioma(id, modulo, textos = textosDe(id)) {
  const { outputFiles: [f] } = await build({ entryPoints: [raiz(modulo)], bundle: true, write: false, format: 'esm', logLevel: 'error' })
  globalThis.__ddIdioma = id
  globalThis.__ddTextos = textos
  try { return await import(`data:text/javascript;base64,${Buffer.from(`${f.text}\n// ${id}`).toString('base64')}`) } finally { delete globalThis.__ddIdioma; delete globalThis.__ddTextos }
}
