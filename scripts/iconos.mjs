// The icon of the app (docs/sdd/TASK-044.md): DevDogs' mark in white on the turquoise of theme.muten. Run by hand when the
// mark changes; what it writes is committed. The Mac's comes from icon-512.png in each build and Android's from here (android.mjs).
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'

const RAIZ = new URL('../', import.meta.url)
const TURQUESA = readFileSync(new URL('theme.muten', RAIZ), 'utf8').match(/\bprimary "(#\w{6})"/)[1]
const FONDOS = { disco: `<circle cx="512" cy="512" r="512" fill="${TURQUESA}"/>`, lleno: `<rect width="1024" height="1024" fill="${TURQUESA}"/>`, '': '' }

// fondo: "disco", "lleno" where the system cuts the shape, "" for the mark alone. marca: its width, as a part of the side.
// grosor: added to its strokes on each side, in points of devdogs-mark.png (they are 47 wide).
export async function icono(lado, { fondo = 'disco', marca = 0.8, grosor = 0 } = {}) {
  let m = await sharp(fileURLToPath(new URL('public/devdogs-mark.png', RAIZ))).ensureAlpha().linear([0, 0, 0, 1], [255, 255, 255, 0]).png().toBuffer()
  if (grosor) {
    const { width, height } = await sharp(m).metadata()
    const copias = Array.from({ length: 16 }, (_, n) => ({ input: m, left: Math.round(grosor * (1 + Math.cos(n * Math.PI / 8))), top: Math.round(grosor * (1 + Math.sin(n * Math.PI / 8))) }))
    m = await sharp({ create: { width: width + 2 * grosor, height: height + 2 * grosor, channels: 4, background: '#fff0' } }).composite(copias).png().toBuffer()
  }
  const grande = await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024">${FONDOS[fondo]}</svg>`))
    .composite([{ input: await sharp(m).resize(Math.round(1024 * marca)).png().toBuffer() }]).png().toBuffer()
  return sharp(grande).resize(lado).png().toBuffer()
}

// Windows shows 16 to 48 px in the taskbar and by the clock, where the strokes of the mark are under a pixel. The first one is the one the program loads.
async function ico() {
  const capas = await Promise.all([32, 16, 20, 24, 30, 36, 40, 48, 64, 256].map(async (lado) => ({ lado, png: await icono(lado, lado <= 48 ? { grosor: 24 } : {}) })))
  const cabeza = Buffer.alloc(6 + 16 * capas.length)
  cabeza.writeUInt16LE(1, 2)
  cabeza.writeUInt16LE(capas.length, 4)
  let desde = cabeza.length
  capas.forEach(({ lado, png }, n) => {
    const e = 6 + 16 * n
    cabeza[e] = cabeza[e + 1] = lado % 256
    cabeza.writeUInt16LE(1, e + 4)
    cabeza.writeUInt16LE(32, e + 6)
    cabeza.writeUInt32LE(png.length, e + 8)
    cabeza.writeUInt32LE(desde, e + 12)
    desde += png.length
  })
  return Buffer.concat([cabeza, ...capas.map((c) => c.png)])
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  for (const lado of [192, 512]) writeFileSync(new URL(`public/icon-${lado}.png`, RAIZ), await icono(lado))
  writeFileSync(new URL('public/icon-lleno-512.png', RAIZ), await icono(512, { fondo: 'lleno', marca: 0.64 }))
  writeFileSync(new URL('src-tauri/icon.ico', RAIZ), await ico())
}
