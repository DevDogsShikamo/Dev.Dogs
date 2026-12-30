// The Android app (docs/sdd/TASK-032.md): `muten android --build` wraps dist/ with Capacitor, and scripts/android.mjs
// writes into the generated android/ folder what DevDogs needs there.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { manifiesto } from '../../scripts/android.mjs'
import { PAGINA } from './_idioma.mjs'

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8')
const PLANTILLA = '<manifest>\n    <application\n        android:allowBackup="true"\n        android:label="x">\n        <activity android:name=".MainActivity">\n        </activity>\n    </application>\n    <uses-permission android:name="android.permission.INTERNET" />\n</manifest>\n'

test('AP-1: the address of an Android app (https://localhost) is not taken for the local server', () => {
  const [, condicion] = read('src/lib/authActions.ts').match(/const isLocal = ([^\n]*);/)
  const es = (href) => new Function('location', `return ${condicion}`)(new URL(href))
  assert.equal(es('http://localhost:5173/login'), true)
  assert.equal(es('http://127.0.0.1:5173/login'), true)
  assert.equal(es('https://localhost/login'), false, 'Android')
  assert.equal(es('capacitor://localhost/login'), false, 'iPhone')
  for (const w of ['http', 'https']) assert.equal(es(w + '://tauri.localhost/login'), false, 'Windows')
  assert.equal(es('https://devdogs.example/login'), false)
})

test('AP-1: every .apk of today is a test app: its page is marked before Capacitor copies it', () => {
  const { scripts } = JSON.parse(read('package.json'))
  assert.equal(scripts['capacitor:copy:before'], 'node scripts/csp-inject.mjs --pruebas')
  assert.equal(scripts['capacitor:sync:after'], 'node scripts/android.mjs')
  assert.equal(scripts['android:pruebas'], 'npm run build:pruebas && muten android --build')
})

test('AP-1: the app carries its own files: it never loads the page from an address', () => {
  const cfg = JSON.parse(read('capacitor.config.json'))
  assert.equal(cfg.webDir, 'dist')
  assert.equal(cfg.server, undefined)
  assert.match(cfg.appId, /\.pruebas$/, 'the real app will have its own id, so both can be installed')
  assert.match(read('.gitignore'), /^\/android\/\r?$/m, 'android/ is generated')
})

test('AP-3: Android does not copy the session or the data to the Google account, and asks only for the location', () => {
  const xml = manifiesto(PLANTILLA)
  assert.match(xml, /android:allowBackup="false" android:dataExtractionRules="@xml\/dd_sin_copia"/)
  const reglas = read('nativo/android/res/xml/dd_sin_copia.xml')
  for (const copia of ['cloud-backup', 'device-transfer']) { // S10: neither the cloud nor a new phone
    const [, dentro] = reglas.match(new RegExp(`<${copia}>([\\s\\S]*?)</${copia}>`))
    assert.deepEqual(dentro.match(/domain="\w+"/g), ['root', 'file', 'database', 'sharedpref', 'external'].map((d) => `domain="${d}"`))
  }
  assert.deepEqual(xml.match(/android\.permission\.\w+/g).sort(), ['android.permission.ACCESS_COARSE_LOCATION', 'android.permission.ACCESS_FINE_LOCATION', 'android.permission.INTERNET'])
  assert.equal(manifiesto(xml), xml, 'a second sync changes nothing')
  assert.throws(() => manifiesto('<manifest></manifest>'), /allowBackup/, 'a template that changed is not passed over in silence')
  assert.throws(() => manifiesto('<manifest><application android:allowBackup="true"></application></manifest>'), /activity/)
})

test('Didit returns to the app through devdogs://, and nothing else opens it from outside', () => {
  const xml = manifiesto(PLANTILLA)
  assert.deepEqual(xml.match(/<data [^>]*>/g), ['<data android:scheme="devdogs" />'])
  assert.ok(xml.indexOf('devdogs') < xml.indexOf('</activity>'))
})

test('links that leave the app carry the public web address, never the phone (https://localhost)', () => {
  for (const f of ['src/lib/share.ts', 'src/components/SupaAuthForm.js']) assert.doesNotMatch(read(f), /location\.origin/, f)
  const src = read('src/lib/authActions.ts')
  assert.match(src, /export const web = enApp \? cfg\.web : /)
  assert.match(src, /ruutxrqocwphzufenzti[^\n]*web: "https:\/\/devdogs-pruebas\.devdogsco\.workers\.dev"/)
  // The production address is not known yet. The real app cannot be built without it: its id is refused above.
  assert.match(src, /agutaluxzruuthbbagkh[^\n]*web: ""/)
})

test('the web never loads the code of the phone app', () => {
  const src = read('src/lib/authActions.ts')
  assert.match(src, /export const telefono = enTelefono \? import\("\.\/telefono"\) : null/)
  for (const f of ['src/lib/export.ts', 'src/lib/isla.js', 'src/components/ByteIsla.js', 'src/lib/authActions.ts']) assert.doesNotMatch(read(f), /from "(@capacitor\/|\.\/telefono)/, f)
})

test('the app does not register the service worker: its files are already on the phone', () => {
  const registros = (ventana) => {
    let n = 0
    const w = { addEventListener: (t, f) => { if (t === 'load') f() }, location: { pathname: '/login' }, document: { documentElement: { style: {} } }, ...ventana }
    const navigator = { serviceWorker: { register: () => { n++; return Promise.resolve() } } }
    new Function('window', 'navigator', 'sessionStorage', 'localStorage', 'document', read('public/boot.js'))(w, navigator, { getItem: () => null }, {}, PAGINA)
    return n
  }
  assert.equal(registros({}), 1, 'the web does')
  assert.equal(registros({ Capacitor: {} }), 0)
  assert.equal(registros({ isTauri: true }), 0, 'Windows')
})
