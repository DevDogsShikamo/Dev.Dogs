// Security audit 2026-12-08 (ATK-13), real browser against STAGING: the implicit auth flow accepts a session put in the
// URL fragment, so a link with the ATTACKER's tokens signs the victim into the attacker's account (login CSRF: what the
// victim then registers lands in the attacker's account). Safe outcome: a fragment session is ignored (PKCE flow).
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { createClient } from '@supabase/supabase-js'
import { credentials, ids, seed } from '../security/_actors.mjs'
import { loadConfig } from '../security/_env.mjs'
import { startApp } from './_app.mjs'

let app
before(async () => { await seed(); app = await startApp() }, { timeout: 120_000 })
after(async () => { await app?.stop() })

test('ATK-13: a link carrying someone else\'s session in the URL fragment does not sign the visitor in', { todo: 'needs the PKCE flow, which changes login: waiting on the owner' }, async () => {
  const cfg = loadConfig()
  const attacker = createClient(cfg.url, cfg.publishableKey, { auth: { persistSession: false, autoRefreshToken: false }, realtime: { transport: class {} } })
  const { data, error } = await attacker.auth.signInWithPassword(credentials('CLIENT2'))
  assert.equal(error, null)
  const s = data.session
  const page = await app.newPage()
  try {
    await page.goto(`${app.url}/login#access_token=${s.access_token}&refresh_token=${s.refresh_token}&expires_in=3600&expires_at=${s.expires_at}&token_type=bearer&type=magiclink`)
    await page.waitForLoadState('networkidle')
    await page.waitForTimeout(3000)
    const stored = await page.evaluate(() => Object.keys(localStorage).filter((k) => /auth-token/.test(k)).map((k) => localStorage.getItem(k)).join(''))
    assert.ok(!stored.includes(ids.users.CLIENT2), `the visitor is now signed in as the attacker (at ${new URL(page.url()).pathname})`)
  } finally { await page.close() }
})
