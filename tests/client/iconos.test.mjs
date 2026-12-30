// One family of icons (docs/sdd/TASK-053.md).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'

const leer = (f) => readFileSync(new URL('../../' + f, import.meta.url), 'utf8')
const FUERA = /^(src\/app\.muten|src\/pages\/catalogo\/catalogo\.muten) (mdi:(arrow-left|arrow-right|inbox|help-circle)|lucide:(minus|square|copy|x) en la barra)$|^src\/pages\/dashboard\/dashboard\.muten fluent-emoji-flat:(office-building|warning|hot-beverage)$/
const usados = readdirSync(new URL('../../src', import.meta.url), { recursive: true }).map((f) => 'src/' + String(f).replaceAll('\\', '/')).filter((f) => f.endsWith('.muten'))
  .flatMap((f) => leer(f).split('\n').flatMap((l) => [...l.matchAll(/\bIcon "([\w-]+):([\w-]+)"/g)].map(([, familia, icono]) => ({ f, familia, icono, barra: l.includes('dd-barra-v') }))))

test('IC-1: every icon is of Material Symbols, but the ones of the bar and the three drawings of the home', () => {
  assert.ok(usados.length > 400, 'the icons are read')
  const otros = usados.filter((u) => u.familia !== 'material-symbols').map((u) => `${u.f} ${u.familia}:${u.icono}${u.barra ? ' en la barra' : ''}`)
  assert.deepEqual(otros.filter((o) => !FUERA.test(o)), [])
})

test('IC-2: every icon exists in its package', () => {
  const paquete = {}
  for (const { familia } of usados) paquete[familia] ??= JSON.parse(leer(`node_modules/@iconify-json/${familia}/icons.json`))
  assert.deepEqual([...new Set(usados.filter(({ familia, icono }) => !paquete[familia].icons[icono] && !paquete[familia].aliases?.[icono]).map((u) => `${u.familia}:${u.icono}`))], [])
})

test('IC-3: no style draws a line around an icon', () => {
  const css = leer('src/styles.css').replace(/\/\*[\s\S]*?\*\//g, '')
  const reglas = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(([, sel, cuerpo]) => /\bsvg\b/.test(sel) && /\bstroke(-width)?\s*:(?!\s*none)/.test(cuerpo)).map(([, sel]) => sel.trim())
  assert.deepEqual(reglas, ['.dd-barra .dd-barra-v svg'], 'only the buttons of the window, which are of lines')
})
