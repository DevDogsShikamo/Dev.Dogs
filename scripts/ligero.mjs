// What the packages of the phone and of Windows do not carry: the source maps (10 MB that nobody reads there) and the translations, which
// they read from the site and keep on the device (docs/sdd/TASK-054.md) — if the page knows the address of its site.
import { readdirSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'

export function aligera(dir) {
  for (const f of readdirSync(join(dir, 'assets'))) if (f.endsWith('.map')) rmSync(join(dir, 'assets', f))
  if (/<meta name="dd-textos"[^>]* data-web="/.test(readFileSync(join(dir, 'index.html'), 'utf8'))) rmSync(join(dir, 'idiomas'), { recursive: true, force: true })
}
