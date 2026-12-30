// public/sw.js: what the service worker keeps for working offline, and what it must not touch.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'

const oyentes = {}
const self = { addEventListener: (t, f) => { oyentes[t] = f }, location: { origin: 'https://app.test' } }
runInNewContext(readFileSync(new URL('../../public/sw.js', import.meta.url), 'utf8'), { self, URL, Request, caches: { open: async () => ({ put() {} }) }, fetch: async () => new Response('x') })
const toma = (url, { method = 'GET', accept = '*/*' } = {}) => {
  let si = false
  oyentes.fetch({ request: { url, method, mode: 'cors', headers: new Headers({ accept }) }, respondWith: () => { si = true } })
  return si
}

test('the pages and files of the app are kept; writes, Supabase and the photos are not touched', () => {
  assert.equal(toma('https://app.test/app'), true)
  assert.deepEqual([toma('https://app.test/x', { method: 'POST' }), toma('https://a.supabase.co/rest/v1/perros'), toma('https://devdogs-fotos-staging.x.workers.dev/1')], [false, false, false])
})

// Its copy never ends, so the connection stayed open after each reload: at the sixth one the browser had none left and localhost stayed blank.
test('a connection that stays open (muten dev, /_reload) is not touched', () => {
  assert.equal(toma('https://app.test/_reload', { accept: 'text/event-stream' }), false)
})
