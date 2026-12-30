// Runs after each `cap sync` ("capacitor:sync:after" in package.json). android/ is generated and never edited by
// hand, so what DevDogs needs in it is written here: permissions, no backup, our icon instead of Capacitor's, and Byte's
// widget (nativo/android, whose package is the appId of capacitor.config.json).
import { cpSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'

// Location: the walker saves the pickup point and sees himself on the map. The camera needs none (the phone's own app takes the photo).
const PERMISOS = ['ACCESS_COARSE_LOCATION', 'ACCESS_FINE_LOCATION']

// Didit's page opens in the phone's browser and comes back with devdogs://… (didit-sesion/handler.js). It only brings the
// app to the front: nothing reads that address, so a link made by someone else does the same and no more.
const VUELTA = `    <intent-filter>
                <action android:name="android.intent.action.VIEW" />
                <category android:name="android.intent.category.DEFAULT" />
                <category android:name="android.intent.category.BROWSABLE" />
                <data android:scheme="devdogs" />
            </intent-filter>
        `

const WIDGET = `    <receiver android:name=".ByteWidget" android:label="@string/byte_nombre" android:exported="false">
            <intent-filter>
                <action android:name="android.appwidget.action.APPWIDGET_UPDATE" />
            </intent-filter>
            <meta-data android:name="android.appwidget.provider" android:resource="@xml/byte_widget" />
        </receiver>
    `

// Idempotent. allowBackup=false: the session and the people's data stay out of the Google account's backup. Android 12 and
// newer look at the second attribute for the copy to a new phone (nativo/android/res/xml/dd_sin_copia.xml).
export function manifiesto(xml) {
  for (const parte of ['android:allowBackup="', '</activity>', '</application>']) if (!xml.includes(parte)) throw new Error(`android.mjs: ${parte} not found in AndroidManifest.xml; the template changed`)
  const faltan = PERMISOS.filter((p) => !xml.includes(`android.permission.${p}"`))
  return xml.replace(/android:allowBackup="[^"]*"(\s+android:dataExtractionRules="[^"]*")?/, 'android:allowBackup="false" android:dataExtractionRules="@xml/dd_sin_copia"')
    .replace('</activity>', () => (xml.includes('android:scheme="devdogs"') ? '' : VUELTA) + '</activity>')
    .replace('</application>', () => (xml.includes('.ByteWidget"') ? '' : WIDGET) + '</application>')
    .replace('</manifest>', () => faltan.map((p) => `    <uses-permission android:name="android.permission.${p}" />\n`).join('') + '</manifest>')
}

// The colours of theme.muten for what Android draws itself (Byte's widget): @color/dd_<name>.
export function colores(tema) {
  const bloque = tema.replace(/#[^"\n]*$/gm, '').match(/colors\s*\{([\s\S]*?)\}/)[1]
  const lineas = [...bloque.matchAll(/"?([\w-]+)"?\s+"(#[0-9a-f]{6})"/gi)].map(([, nombre, hex]) => `    <color name="dd_${nombre.replaceAll('-', '_')}">${hex}</color>`)
  return `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n${lineas.join('\n')}\n</resources>\n`
}

// Every launcher icon and splash of the template, at its own size (scripts/iconos.mjs): the disc, on white in the splash. Android 8
// and newer cut the shape themselves, from the mark alone (ic_launcher_foreground) on ic_launcher_background (nativo/android).
async function dibujos(res) {
  const { default: sharp } = await import('sharp')
  const { icono } = await import('./iconos.mjs')
  for (const dir of readdirSync(res)) for (const f of readdirSync(join(res, dir))) {
    if (!/^(ic_launcher.*|splash)\.png$/.test(f)) continue
    const png = join(res, dir, f)
    const { width, height } = await sharp(readFileSync(png)).metadata()
    writeFileSync(png, f === 'splash.png'
      ? await sharp({ create: { width, height, channels: 3, background: '#ffffff' } }).composite([{ input: await icono(Math.round(Math.min(width, height) * 0.4)) }]).png().toBuffer()
      : await icono(width, f === 'ic_launcher_foreground.png' ? { fondo: '', marca: 0.53 } : {}))
  }
}

// The small icon of the notices (capacitor.config.json): Android paints only its shape.
async function iconoAviso(res) {
  const { default: sharp } = await import('sharp')
  mkdirSync(join(res, 'drawable-xxxhdpi'), { recursive: true })
  await sharp(fileURLToPath(new URL('../public/devdogs-mark.png', import.meta.url)))
    .resize(96, 96, { fit: 'contain', background: '#0000' }).png().toFile(join(res, 'drawable-xxxhdpi', 'ic_stat_devdogs.png'))
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const main = fileURLToPath(new URL('../android/app/src/main/', import.meta.url))
  const xml = join(main, 'AndroidManifest.xml')
  writeFileSync(xml, manifiesto(readFileSync(xml, 'utf8')))
  cpSync(fileURLToPath(new URL('../nativo/android/', import.meta.url)), main, { recursive: true })
  writeFileSync(join(main, 'res/values/dd_colores.xml'), colores(readFileSync(new URL('../theme.muten', import.meta.url), 'utf8')))
  await dibujos(join(main, 'res'))
  await iconoAviso(join(main, 'res'))
  const assets = join(main, 'assets/public/assets') // source maps: 11 MB nobody reads on a phone
  for (const f of readdirSync(assets)) if (f.endsWith('.map')) rmSync(join(assets, f))
  console.log('android.mjs: permissions, no backup, icon and widget written')
}
