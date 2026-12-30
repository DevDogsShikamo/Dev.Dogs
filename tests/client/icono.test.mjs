// The icon of the app (docs/sdd/TASK-044.md, DC-1): the files that scripts/iconos.mjs draws, as they are committed.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import sharp from 'sharp'
import { icono } from '../../scripts/iconos.mjs'

const file = (p) => readFileSync(new URL(`../../${p}`, import.meta.url))
const turquesa = file('theme.muten').toString().match(/\bprimary "#(\w{6})"/)[1].match(/../g).map((h) => parseInt(h, 16))
const mirar = async (png) => {
  const { data, info } = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  const punto = (x, y) => [...data.subarray((y * info.width + x) * 4, (y * info.width + x) * 4 + 4)]
  const L = info.width
  let lejos = 0, blancos = 0 // how far from the middle the mark goes, as a part of the half side
  for (let y = 0; y < L; y++) for (let x = 0; x < L; x++) {
    const [r, , , a] = punto(x, y)
    if (a > 128 && r > 128) { blancos++; lejos = Math.max(lejos, Math.hypot(x + 0.5 - L / 2, y + 0.5 - L / 2) / (L / 2)) }
  }
  return { L, alto: info.height, punto, lejos, blancos: blancos / (L * L) }
}
const esquinas = (i) => [[0, 0], [i.L - 1, 0], [0, i.L - 1], [i.L - 1, i.L - 1]].map(([x, y]) => i.punto(x, y))
const ico = (b) => Array.from({ length: b.readUInt16LE(4) }, (_, n) => { const e = 6 + 16 * n; return { lado: b[e] || 256, png: b.subarray(b.readUInt32LE(e + 12), b.readUInt32LE(e + 12) + b.readUInt32LE(e + 8)) } })

test('DC-1: a turquoise disc with nothing at its corners and the white mark whole inside', async () => {
  for (const [nombre, png, L] of [['192', file('public/icon-192.png'), 192], ['512', file('public/icon-512.png'), 512]]) {
    const i = await mirar(png)
    assert.deepEqual([i.L, i.alto], [L, L], nombre)
    for (const e of esquinas(i)) assert.equal(e[3], 0, `${nombre}: transparent corner`)
    for (const [x, y] of [[L / 2, 2], [L / 2, L - 3], [2, L / 2], [L - 3, L / 2]]) assert.deepEqual(i.punto(x, y), [...turquesa, 255], `${nombre}: ${x},${y}`)
    assert.ok(i.lejos > 0.7 && i.lejos < 0.92, `${nombre}: the mark ends at ${i.lejos} of the disc`)
    assert.ok(i.blancos > 0.05, `${nombre}: ${i.blancos}`)
  }
})

test('DC-1: where the system cuts the shape the turquoise fills it all, and the mark is inside what every shape keeps', async () => {
  const i = await mirar(file('public/icon-lleno-512.png'))
  for (const e of esquinas(i)) assert.deepEqual(e, [...turquesa, 255])
  assert.ok(i.lejos < 0.8, `maskable keeps a circle of 80 %: ${i.lejos}`)
  const { icons } = JSON.parse(file('public/manifest.webmanifest'))
  assert.deepEqual(icons.map((x) => [x.src, x.purpose]), [['/icon-192.png', 'any'], ['/icon-512.png', 'any'], ['/icon-lleno-512.png', 'maskable']])
  assert.match(file('index.html').toString(), /rel="apple-touch-icon" href="\/icon-lleno-512\.png"/)
  // Android's launcher: only the mark, on the colour of the theme; it keeps 66 of its 108 points.
  const capa = await mirar(await icono(432, { fondo: '', marca: 0.53 }))
  assert.equal(capa.punto(216, 4)[3], 0)
  assert.ok(capa.lejos < 66 / 108, `${capa.lejos}`)
  assert.match(file('nativo/android/res/values/ic_launcher_background.xml').toString(), /name="ic_launcher_background">@color\/dd_primary</)
})

test('DC-1: the icon of Windows has every size, first the one the program shows, and thicker strokes in the small ones', async () => {
  assert.deepEqual(JSON.parse(file('src-tauri/tauri.conf.json')).bundle.icon, ['icon.ico'])
  const capas = ico(file('src-tauri/icon.ico'))
  assert.deepEqual(capas.map((c) => c.lado), [32, 16, 20, 24, 30, 36, 40, 48, 64, 256])
  const blancos = {}
  for (const { lado, png } of capas) {
    const i = await mirar(png)
    assert.equal(i.L, lado)
    for (const e of esquinas(i)) assert.ok(e[3] < 16, `${lado}`)
    blancos[lado] = i.blancos
  }
  assert.ok(blancos[48] > blancos[64] * 1.3, JSON.stringify(blancos))
})

test('DC-1: the committed files are the ones the script draws', async () => {
  for (const [p, png] of [['public/icon-192.png', await icono(192)], ['public/icon-512.png', await icono(512)], ['public/icon-lleno-512.png', await icono(512, { fondo: 'lleno', marca: 0.64 })]]) {
    const [a, b] = await Promise.all([file(p), png].map((x) => sharp(x).ensureAlpha().raw().toBuffer()))
    assert.equal(a.length, b.length, p)
    let max = 0
    for (let n = 0; n < a.length; n++) max = Math.max(max, Math.abs(a[n] - b[n]))
    assert.ok(max < 24, `${p} differs by ${max}: run node scripts/iconos.mjs`) // another machine rounds the edges otherwise
  }
})
