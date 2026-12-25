// Daily database backup from the owner's PC (owner decision 2026-12-16: the database password never leaves this
// machine). Run by a Windows scheduled task (scripts/respaldo-tarea.ps1), which catches up when the PC was off.
// Dumps the database and the Vault secrets (without them the encrypted documents are unreadable after a restore),
// encrypts both with RESPALDO_CLAVE and sends the file to the photo Worker, which stores it in R2 as
// respaldos/<dia>.gpg and never replaces a day. Nothing readable is left on disk: the temp folder is removed.
// Usage: node scripts/respaldo.mjs [env file, default .env.test]. Variables: RESPALDO_DB_URL, RESPALDO_CLAVE,
// RESPALDO_SECRETO, RESPALDO_URL. Each run appends one line to respaldos.log next to the env file.
// How to restore: docs/soporte.md.
import { spawnSync } from 'node:child_process'
import { appendFileSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'

const envFile = resolve(process.argv[2] ?? '.env.test')
const env = Object.fromEntries(readFileSync(envFile, 'utf8').split(/\r?\n/)
  .map((l) => /^([A-Z0-9_]+)=(.*)$/.exec(l.trim())).filter(Boolean).map(([, k, v]) => [k, v.replace(/^["']|["']$/g, '')]))
const log = join(dirname(envFile), 'respaldos.log')
const dia = new Date().toISOString().slice(0, 10)
const PG = 'C:/Program Files/PostgreSQL/17/bin'
const GPG = 'C:/Program Files/Git/usr/bin/gpg.exe'

function run(cmd, args, opts = {}) {
  const r = spawnSync(cmd, args, { encoding: 'utf8', maxBuffer: 1 << 30, ...opts })
  if (r.status !== 0) throw new Error(`${cmd.split('/').pop()}: ${(r.stderr || r.error || '').toString().slice(-300)}`)
  return r.stdout
}

// A run that was killed (console closed, PC off) never reaches the finally below: its folder may hold a readable dump.
for (const f of readdirSync(tmpdir()).filter((x) => x.startsWith('dd-respaldo-'))) {
  appendFileSync(log, `${new Date().toISOString()} CORTADO la copia que empezo ${statSync(join(tmpdir(), f)).birthtime.toISOString()}\n`)
  rmSync(join(tmpdir(), f), { recursive: true, force: true })
}

const d = mkdtempSync(join(tmpdir(), 'dd-respaldo-'))
try {
  for (const k of ['RESPALDO_DB_URL', 'RESPALDO_CLAVE', 'RESPALDO_SECRETO', 'RESPALDO_URL']) if (!env[k]) throw new Error(`falta ${k} en ${envFile}`)
  run(`${PG}/pg_dump.exe`, [env.RESPALDO_DB_URL, '-Fc', '-f', join(d, 'base.dump')])
  const vault = run(`${PG}/psql.exe`, [env.RESPALDO_DB_URL, '-At', '-v', 'ON_ERROR_STOP=1', '-c',
    "select coalesce(json_agg(json_build_object('name', name, 'secret', decrypted_secret)), '[]') from vault.decrypted_secrets"])
  appendFileSync(join(d, 'vault.json'), vault)
  run('C:/Windows/System32/tar.exe', ['-C', d, '-cf', join(d, 'respaldo.tar'), 'base.dump', 'vault.json'])
  // The passphrase goes through stdin, never the command line.
  run(GPG, ['--batch', '--yes', '--pinentry-mode', 'loopback', '--passphrase-fd', '0', '--symmetric', '--cipher-algo', 'AES256',
    '-o', join(d, 'respaldo.gpg'), join(d, 'respaldo.tar')], { input: env.RESPALDO_CLAVE })
  const cifrado = readFileSync(join(d, 'respaldo.gpg'))
  const res = await fetch(`${env.RESPALDO_URL}/respaldo/${dia}`, { method: 'PUT', body: cifrado, headers: { 'x-respaldo-secreto': env.RESPALDO_SECRETO } })
  // 409: today's copy is already stored (a second run the same day).
  if (!res.ok && res.status !== 409) throw new Error(`worker ${res.status} ${await res.text()}`)
  appendFileSync(log, `${new Date().toISOString()} ok ${dia} ${statSync(join(d, 'respaldo.gpg')).size} bytes${res.status === 409 ? ' (ya existia)' : ''}\n`)
  console.log('respaldo enviado', dia)
} catch (e) {
  // Never write the connection string (it carries the password) to the log.
  const msg = String(e.message).split(env.RESPALDO_DB_URL ?? '\0').join('***')
  appendFileSync(log, `${new Date().toISOString()} ERROR ${dia} ${msg.replace(/\s+/g, ' ')}\n`)
  console.error('respaldo fallido:', msg)
  process.exitCode = 1
} finally {
  rmSync(d, { recursive: true, force: true })
}
