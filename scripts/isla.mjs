// Byte's island (src-tauri/isla, docs/sdd/TASK-043.md) goes into dist/ only for the desktop program: tauri.conf.json runs
// this after the build. The web and the phone do not carry it.
import { cpSync, readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const raiz = (p) => fileURLToPath(new URL(`../${p}`, import.meta.url))
const hoja = readFileSync(raiz('dist/index.html'), 'utf8').match(/<link rel="stylesheet"[^>]*>/)[0]
cpSync(raiz('src-tauri/isla'), raiz('dist'), { recursive: true })
writeFileSync(raiz('dist/isla.html'), readFileSync(raiz('dist/isla.html'), 'utf8').replace('<!--estilos-->', () => hoja))
