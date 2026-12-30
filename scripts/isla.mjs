// Byte's island (src-tauri/isla, docs/sdd/TASK-043.md) goes into dist/ only for the desktop program: tauri.conf.json runs
// this after the build. The web and the phone do not carry it.
import { cpSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const raiz = (p) => fileURLToPath(new URL(`../${p}`, import.meta.url))
cpSync(raiz('src-tauri/isla'), raiz('dist'), { recursive: true })
