// The base of every UI: same look on the web and in the apps, one defined style (docs/sdd/TASK-034.md).
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { APROBADAS, DIFERENCIAS, TAMANOS, abrir, difieren } from './_fotos.mjs'
import { colores } from '../../scripts/android.mjs'

const raiz = (p) => fileURLToPath(new URL(`../../${p}`, import.meta.url))
const leer = (p) => readFileSync(raiz(p), 'utf8')

let ui
const vistas = {}
before(async () => {
  rmSync(DIFERENCIAS, { recursive: true, force: true })
  ui = await abrir()
  const [telefono, escritorio, app] = await Promise.all([ui.fotos('telefono'), ui.fotos('escritorio'), ui.fotos('telefono', { app: true })])
  Object.assign(vistas, { telefono, escritorio, app })
}, { timeout: 180_000 })
after(() => ui?.cerrar())

test('U1: the catalogue looks the same in the browser and inside the app', async () => {
  const mal = []
  for (const [nombre, png] of Object.entries(vistas.telefono.fotos)) {
    const d = await difieren(png, vistas.app.fotos[nombre])
    if (d) mal.push(`${nombre}: ${d}`)
  }
  assert.deepEqual(mal, [])
})

test('U2: nothing changed without being approved (npm run ui:aceptar)', async () => {
  const mal = []
  for (const tamano of Object.keys(TAMANOS)) {
    const { fotos } = vistas[tamano]
    const aprobadas = existsSync(join(APROBADAS, tamano)) ? readdirSync(join(APROBADAS, tamano)).map((f) => f.replace('.png', '')) : []
    for (const nombre of new Set([...Object.keys(fotos), ...aprobadas])) {
      const falta = !fotos[nombre] ? 'gone from the catalogue' : !aprobadas.includes(nombre) ? 'new' : await difieren(readFileSync(join(APROBADAS, tamano, `${nombre}.png`)), fotos[nombre])
      if (!falta) continue
      mal.push(`${tamano}/${nombre}: ${falta}`)
      if (fotos[nombre]) { mkdirSync(DIFERENCIAS, { recursive: true }); writeFileSync(join(DIFERENCIAS, `${tamano}-${nombre}.png`), fotos[nombre]) }
    }
  }
  assert.deepEqual(mal, [], 'see tests/ui/_diferencias/')
})

// Shared and not a piece: with the reason.
const FUERA = {
  'dd-screen': 'frame of the page', 'dd-content': 'frame of the page', 'dd-ver-mas': 'only where it is shown (docs/sdd/TASK-058.md)',
  'dd-cuerpo': 'frame of the page', 'dd-inicio': 'frame of the home', 'dd-inicio-main': 'frame of the home', 'dd-inicio-lado': 'frame of the home', 'dd-bloque': 'a title and what goes under it',
  'dd-abre': 'draws nothing: what opens a detail, for the Back of the phone (src/lib/teclado.js)',
  'dd-suelto': 'draws nothing: it only joins its rows', 'dd-hojas': 'draws nothing: it joins the blocks that Paginas counts (docs/sdd/TASK-058.md)', abierta: 'only which detail covers the list on the phone (tests/ui/zonas.test.mjs)',
  'dd-oculto': 'only for a screen reader (docs/sdd/TASK-051.md)',
  'gback-wm': 'decoration', 'gconsent-ok': 'needs the document read to the end (tests/e2e/consent.test.mjs)',
  cnt: 'two different pieces with one name',
  pv: 'legal text', 'pv-h1': 'legal text', 'pv-meta': 'legal text', 'pv-pre': 'legal text', 'pv-sec': 'legal text', 'pv-wrap': 'legal text',
}

test('U3: every piece shared by two pages is in the catalogue', () => {
  const paginas = {}
  for (const p of readdirSync(raiz('src/pages'))) {
    if (p === 'landing' || p === 'catalogo') continue
    for (const m of leer(`src/pages/${p}/${p}.muten`).replace(/^\s*#.*$/gm, '').matchAll(/class\("([^"{}]+)"/g)) for (const c of m[1].split(/\s+/)) if (c) (paginas[c] ??= new Set()).add(p)
  }
  const vistas3 = new Set([...vistas.telefono.clases, ...vistas.escritorio.clases])
  const faltan = Object.keys(paginas).filter((c) => paginas[c].size > 1 && !vistas3.has(c) && !(c in FUERA)).sort()
  assert.deepEqual(faltan, [])
})

// Today's debt. When a count goes down, lower the number here; it never goes up.
test('U4: no new loose colour or px in the styles', () => {
  const css = leer('src/styles.css').replace(/\/\*[\s\S]*?\*\//g, '')
  const sueltos = (css.match(/#[0-9a-f]{3,8}\b/gi) || []).length
  const px = (css.match(/(?<![\w.-])[\d.]+px\b/g) || []).length
  assert.ok(sueltos <= COLORES_SUELTOS, `${sueltos} loose colours, the limit is ${COLORES_SUELTOS}: name it in theme.muten and use var(--color-…)`)
  assert.ok(px <= PX, `${px} px, the limit is ${PX}: use rem, vh or vw`)
  assert.deepEqual(css.match(/font(-size)?:[^;}]*[\d.]px/g) ?? [], [], 'letters in px do not grow with the size the person chose (docs/sdd/TASK-052.md)')
})
const COLORES_SUELTOS = 281
const PX = 802

test('U5: the Android widget takes its colours from theme.muten', () => {
  const xml = colores(leer('theme.muten'))
  assert.match(xml, /<color name="dd_ink">#12101c<\/color>/)
  assert.match(xml, /<color name="dd_lilac">#8f83ef<\/color>/)
  assert.match(xml, /<color name="dd_cherry_tomato">#eb3c27<\/color>/)
  const usados = new Set()
  for (const dir of ['res/layout', 'res/drawable', 'res/xml', 'java/com/devdogsco/pruebas']) for (const f of readdirSync(raiz(`nativo/android/${dir}`))) {
    const texto = leer(`nativo/android/${dir}/${f}`)
    assert.doesNotMatch(texto, /"#[0-9a-f]{3,8}"|Color\.(rgb|argb|parseColor)|0x[0-9a-f]{8}\b/i, `${f} has a colour written by hand`)
    for (const m of texto.matchAll(/@color\/(\w+)/g)) usados.add(m[1])
  }
  assert.ok(usados.size > 0)
  for (const c of usados) assert.ok(xml.includes(`name="${c}"`), `${c} is not in theme.muten`)
})

test('U6: the catalogue opens only in test builds', () => {
  assert.match(leer('src/app.muten'), /"\/catalogo"\s*->\s*catalogo\s+guard auth\.enPruebas else "\/"/)
  assert.match(leer('src/auth.store'), /get enPruebas = esPruebas\(\)/)
  assert.match(leer('src/lib/authActions.ts'), /export const esPruebas = \(\) => pruebas/)
})
