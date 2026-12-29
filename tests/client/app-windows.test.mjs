// The Windows app (docs/sdd/TASK-037.md), read in the code. tests/windows/ opens the built program.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8')
const cfg = JSON.parse(read('src-tauri/tauri.conf.json'))

test('WN-1: the installer always carries the test page, under the id of a test app', () => {
  assert.equal(cfg.build.beforeBuildCommand, 'npm run build:pruebas', 'the mark of the test site is written before Tauri reads dist/')
  assert.equal(cfg.build.frontendDist, '../dist')
  assert.match(cfg.identifier, /\.pruebas$/, 'the real app will have its own id, so both can be installed')
  assert.equal(cfg.app.windows[0].useHttpsScheme, true, 'the address the photo Worker and the functions of staging let in')
})

test('WN-2: a page can ask nothing of Windows: no commands, no permissions, no global API', () => {
  assert.deepEqual(cfg.app.security.capabilities, [])
  assert.equal(cfg.app.withGlobalTauri, undefined)
  const rust = read('src-tauri/src/main.rs')
  assert.doesNotMatch(rust, /invoke_handler|tauri::command|\.plugin\(/)
})

test('BP-5: Byte\'s window understands five titles, and only its own window is listened to', () => {
  const rust = read('src-tauri/src/main.rs').replaceAll('\r', '')
  assert.deepEqual([...rust.match(/match titulo \{([\s\S]*?)\n    \}\n/)[1].matchAll(/^ {8}(\S.*?) =>/gm)].map((m) => m[1]), ['"Byte"', '"Byte abierta"', '"Byte mover"', '"Byte fuera"', '"Byte app"', '_'])
  assert.equal(rust.match(/on_document_title_changed/g).length, 1)
  const isla = read('src/lib/isla.js')
  for (const [rem, px] of [['16, 4.5', '256.0, 72.0'], ['23, 12', '368.0, 192.0']]) assert.ok(isla.includes(`[${rem}]`) && rust.includes(`LogicalSize::new(${px})`), 'the page and the program disagree on the size')
})

test('WN-3: what opens outside the window is https and nothing else', () => {
  const rust = read('src-tauri/src/main.rs')
  assert.equal(rust.match(/open_url/g).length, 1)
  assert.match(rust, /if url\.scheme\(\) == "https" \{\s*let _ = tauri_plugin_opener::open_url/)
})

test('WN-5: the build on GitHub has no secret, only reads, and every action is pinned to a commit', () => {
  const yml = read('.github/workflows/windows.yml')
  assert.match(yml, /^permissions:\r?\n {2}contents: read\r?$/m)
  assert.equal(yml.match(/permissions:/g).length, 1)
  assert.doesNotMatch(yml, /secrets\.|pull_request|github\.event|GITHUB_TOKEN/)
  const usos = yml.match(/uses: .*/g)
  assert.ok(usos.length >= 3)
  for (const u of usos) assert.match(u, /^uses: actions\/[\w-]+@[0-9a-f]{40} # v/)
})
