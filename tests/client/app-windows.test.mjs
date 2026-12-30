// The Windows app (docs/sdd/TASK-037.md), read in the code. tests/windows/ opens the built program.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { purgeKeys } from '../../src/lib/localData.js'

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8')
const cfg = JSON.parse(read('src-tauri/tauri.conf.json'))

test('WN-1: the installer always carries the test page, under the id of a test app', () => {
  assert.equal(cfg.build.beforeBuildCommand, 'npm run build:pruebas && node scripts/isla.mjs', 'the mark of the test site is written before Tauri reads dist/')
  assert.equal(cfg.build.frontendDist, '../dist')
  assert.match(cfg.identifier, /\.pruebas$/, 'the real app will have its own id, so both can be installed')
  assert.equal(cfg.app.windows[0].useHttpsScheme, true, 'the address the photo Worker and the functions of staging let in')
})

test('WN-2: a page can ask nothing of Windows: no commands, no permissions, no global API', () => {
  assert.deepEqual(cfg.app.security.capabilities, [])
  assert.equal(cfg.app.withGlobalTauri, undefined)
  const rust = read('src-tauri/src/main.rs')
  assert.doesNotMatch(rust, /invoke_handler|tauri::command/)
  assert.deepEqual(rust.match(/\.plugin\([\w:]+/g), ['.plugin(tauri_plugin_single_instance::init'], 'it gives the page nothing to call')
})

test('IS-4: Byte\'s island is told by its title, only its own window is listened to, and it can neither leave its page nor call anybody', () => {
  const rust = read('src-tauri/src/main.rs').replaceAll('\r', '')
  const oye = (f) => [...rust.match(new RegExp(`fn ${f}\\([\\s\\S]*?match titulo \\{([\\s\\S]*?)\\n    \\}\\n`))[1].matchAll(/^ {8}(\S.*?) =>/gm)].map((m) => m[1])
  assert.deepEqual(oye('obedecer'), ['"Byte"', '"Byte abierta"', '"Byte app"', '"Byte menu"', '_'])
  // BA-6, BY-3: and the window of the app, by the three buttons of its bar and the choice of Byte, never while it shows the page of another (Didit).
  assert.deepEqual(oye('ordenar'), ['"DevDogs: minimizar"', '"DevDogs: agrandar" if principal.is_maximized()?', '"DevDogs: agrandar"', '"DevDogs: cerrar"', '_'])
  assert.deepEqual(rust.match(/strip_prefix\("[^"]*"\)/g), ['strip_prefix("DevDogs: byte ")'])
  // L-3: the page gives the words of the menu in the order the program has them.
  assert.match(rust, /Menu::with_items\(app, &\[&abrir, &vista, &no, &salir\]\)/)
  assert.match(read('src/lib/barra.js'), /tx\("Abrir DevDogs"\), tx\("Byte a la vista"\), tx\("No mostrar a Byte"\), tx\("Salir"\)\]\.join\("\|"\)/)
  assert.match(rust, /fn ordenar\([^{]*\{\s*if !es_nuestra\(&principal\.url\(\)\?\) \{\s*return Ok\(\(\)\);/)
  assert.equal(rust.match(/on_document_title_changed/g).length, 2)
  assert.match(rust, /on_navigation\(\|url\| es_nuestra\(url\) && url\.path\(\) == "\/isla\.html"\)/)
  assert.match(read('src-tauri/isla/isla.html'), /content="default-src 'none'; (?!.*connect-src)/)
  const css = read('src-tauri/isla/isla.css')
  // The pill is 210/270 of the component, and the card 330 high; around them, the air of isla.css.
  for (const [rem, px] of [['[mode=isla]{width:10.6rem}', '164.0, 64.0'], ['[mode=isla-abierta]{width:47.5rem}', '824.0, 366.0']]) assert.ok(css.includes(rem) && rust.includes(`LogicalSize::new(${px})`), 'the page and the program disagree on the size')
})

test('BY-1: the program does not open the island by itself, and the choice is not deleted on sign-out', () => {
  const rust = read('src-tauri/src/main.rs')
  assert.equal(rust.match(/crear_isla\(/g).length, 2, 'made in one place, when the choice arrives')
  assert.match(rust, /Some\("vista"\) if isla\.is_none\(\) => crear_isla\(app\)/)
  const barra = read('src/lib/barra.js'), clave = barra.match(/setItem\("(\w+)", como\)/)[1]
  assert.ok(barra.includes(`getItem("${clave}") === "vista" ? "vista" : "no"`), 'anything else kept there, like the "minimizado" of the first day, is not to show him')
  const quedan = new Map([[clave, 'vista'], ['muten:x', '1'], ['dd:y', '1']])
  purgeKeys({ get length() { return quedan.size }, key: (i) => [...quedan.keys()][i], removeItem: (k) => quedan.delete(k) })
  assert.deepEqual([...quedan.keys()], [clave])
})

test('the island is the component of Byte and nothing of ours is drawn around it', () => {
  const pagina = read('src-tauri/isla/isla.html'), css = read('src-tauri/isla/isla.css')
  assert.match(pagina, /<body>\s*<byte-buddy mode="isla"[^>]* titulo="">/, 'and with titulo from the start, or it would draw its example route')
  assert.doesNotMatch(css, /background:(?!none)|border:|box-shadow/)
})

test('IS-3: closing the window of the app hides it, and tells the page', () => {
  assert.match(read('src-tauri/src/main.rs'), /prevent_close\(\);[\s\S]*\.hide\(\);[\s\S]*__ddCerrada/)
  assert.match(read('src/lib/authActions.ts'), /g\.__ddCerrada = \(\) => \{ if \(temporal\(\) && currentUid\(\)\) signOut\(\); \};/)
})

test('IS-5: only the program carries the island, and no page opens a window by itself', () => {
  for (const f of ['public/isla.html', 'public/isla.js', 'public/isla.css']) assert.equal(existsSync(new URL(`../../${f}`, import.meta.url)), false, f)
  for (const s of ['build', 'build:pruebas', 'android:pruebas', 'publicar:pruebas']) assert.doesNotMatch(JSON.parse(read('package.json')).scripts[s], /isla/)
  for (const f of ['src/lib/isla.js', 'src/lib/authActions.ts', 'src-tauri/isla/isla.js']) assert.doesNotMatch(read(f), /documentPictureInPicture|window\.open/, f)
})

test('WN-3: what opens outside the window is https and nothing else', () => {
  const rust = read('src-tauri/src/main.rs')
  assert.equal(rust.match(/open_url/g).length, 1)
  assert.match(rust, /if url\.scheme\(\) == "https" \{\s*let _ = tauri_plugin_opener::open_url/)
})

for (const f of ['windows', 'mac']) test(`WN-5: the build on GitHub (${f}) has no secret, only reads, and every action is pinned to a commit`, () => {
  const yml = read(`.github/workflows/${f}.yml`)
  assert.match(yml, /^permissions:\r?\n {2}contents: read\r?$/m)
  assert.equal(yml.match(/permissions:/g).length, 1)
  assert.doesNotMatch(yml, /secrets\.|pull_request|github\.event|GITHUB_TOKEN/)
  const usos = yml.match(/uses: .*/g)
  assert.ok(usos.length >= 3)
  for (const u of usos) assert.match(u, /^uses: actions\/[\w-]+@[0-9a-f]{40} # v/)
})
