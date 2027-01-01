// public/sw.js: what the service worker keeps for working offline, and what it must not touch.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'

const fuente = readFileSync(new URL('../../public/sw.js', import.meta.url), 'utf8')
const clave = (r) => new URL(r.url ?? r, 'https://app.test').href
const pagina = (texto) => new Response(texto, { headers: { 'content-type': 'text/html; charset=utf-8' } })
// copias = what the browser keeps ({ address: text }, a page when it starts with "<"); red = what the network does with a request.
function trabajador(copias = {}, red = async () => new Response('nuevo')) {
  const oyentes = {}, relojes = [], pedido = [], guarda = new Map(Object.entries(copias).map(([k, v]) => [clave(k), v]))
  const da = async (r) => { const t = guarda.get(clave(r)); return t === undefined ? t : t[0] === '<' ? pagina(t) : new Response(t) }
  const cache = {
    match: da, put: async (r, res) => { guarda.set(clave(r), await res.text()) }, delete: async (r) => guarda.delete(clave(r)),
    keys: async () => [...guarda.keys()].map((url) => ({ url })),
  }
  const caches = { open: async () => cache, keys: async () => ['devdogs-v2'], delete: async () => true, match: da }
  runInNewContext(fuente, {
    self: { addEventListener: (t, f) => { oyentes[t] = f }, location: { origin: 'https://app.test' }, clients: { claim() {} }, skipWaiting() {} },
    URL, Request, caches, setTimeout: (f, ms, ...a) => relojes.push({ f: () => f(...a), ms }), fetch: (r) => { pedido.push(clave(r)); return red(r) },
  })
  const evento = (extra) => { const espera = []; return { espera, waitUntil: (p) => espera.push(p), ...extra } }
  return {
    guarda, relojes, pedido,
    pide: (url, { method = 'GET', accept = '*/*', mode = 'cors' } = {}) => {
      let r
      const e = evento({ request: { url: clave(url), method, mode, headers: new Headers({ accept }) }, respondWith: (p) => { r = p } })
      oyentes.fetch(e)
      return r && { texto: r.then((x) => x.text()), listo: async () => { await r; await Promise.all(e.espera) } }
    },
    activa: async () => { const e = evento(); oyentes.activate(e); await Promise.all(e.espera) },
  }
}
const toma = (...a) => !!trabajador().pide(...a)
const paso = () => new Promise((r) => setTimeout(r, 5))

test('the pages and files of the app are kept; writes, Supabase and the photos are not touched', () => {
  assert.equal(toma('https://app.test/app'), true)
  assert.deepEqual([toma('https://app.test/x', { method: 'POST' }), toma('https://a.supabase.co/rest/v1/perros'), toma('https://devdogs-fotos-staging.x.workers.dev/1')], [false, false, false])
})

// Its copy never ends, so the connection stayed open after each reload: at the sixth one the browser had none left and localhost stayed blank.
test('a connection that stays open (muten dev, /_reload) is not touched', () => {
  assert.equal(toma('https://app.test/_reload', { accept: 'text/event-stream' }), false)
})

test('F7: the page is kept once, without its address, and the addresses kept before go away', async () => {
  const sw = trabajador({ '/unirse?codigo=ABCD': 'x', '/app': 'x', '/boot.js': 'x' })
  await sw.pide('/unirse?codigo=EFGH', { mode: 'navigate' }).listo()
  assert.deepEqual([...sw.guarda].filter(([k]) => /EFGH|index/.test(k)), [['https://app.test/index.html', 'nuevo']])
  await sw.activa()
  assert.deepEqual([...sw.guarda.keys()].filter((k) => k.includes('?')), [])
  assert.ok(sw.guarda.has('https://app.test/boot.js'), 'what works offline stays')
})

test('without signal, any page opens with the copy and a file with its own', async () => {
  const sw = trabajador({ '/index.html': 'copia', '/boot.js': 'arranque' }, async () => { throw new TypeError('Failed to fetch') })
  assert.deepEqual([await sw.pide('/cliente?x=1', { mode: 'navigate' }).texto, await sw.pide('/boot.js').texto], ['copia', 'arranque'])
  await assert.rejects(sw.pide('/otra.js').texto)
})

test('F8: with a signal that does not answer, the copy after 4 seconds; what arrives late is kept for the next time', async () => {
  let llega
  const sw = trabajador({ '/index.html': 'copia' }, () => new Promise((r) => { llega = r }))
  let dado = ''
  const p = sw.pide('/app', { mode: 'navigate' })
  p.texto.then((t) => { dado = t })
  await paso()
  assert.deepEqual([dado, sw.relojes.map((r) => r.ms)], ['', [4000]])
  sw.relojes[0].f(); await paso()
  assert.equal(dado, 'copia')
  llega(new Response('nuevo')); await p.listo()
  assert.equal(sw.guarda.get('https://app.test/index.html'), 'nuevo')
  // Nothing kept: it waits for the network.
  const vacio = trabajador({}, () => new Promise((r) => { llega = r })), q = vacio.pide('/app', { mode: 'navigate' })
  await paso()
  assert.equal(vacio.relojes.length, 0)
  llega(new Response('primera'))
  assert.equal(await q.texto, 'primera')
})

test('R6: a file whose name changes with its content is asked for once; the page always comes from the network when there is one', async () => {
  const sw = trabajador({ '/assets/boot-2T7LXH3Y.js': 'copia', '/index.html': 'copia', '/boot.js': 'copia' })
  assert.deepEqual([await sw.pide('/assets/boot-2T7LXH3Y.js').texto, await sw.pide('/app', { mode: 'navigate' }).texto, await sw.pide('/boot.js').texto], ['copia', 'nuevo', 'nuevo'])
  assert.deepEqual(sw.pedido, ['https://app.test/app', 'https://app.test/boot.js'])
})

test('a file answered with the page (a version being published) is not kept, and one kept before goes away', async () => {
  const sw = trabajador({ '/assets/boot-85A84FC0.css': '<!doctype html>', '/assets/boot-2T7LXH3Y.js': 'bien', '/index.html': '<!doctype html>' }, async () => pagina('<!doctype html>'))
  await sw.activa()
  assert.deepEqual([...sw.guarda.keys()], ['https://app.test/assets/boot-2T7LXH3Y.js', 'https://app.test/index.html'])
  await sw.pide('/assets/boot-85A84FC0.css').listo()
  assert.equal(sw.guarda.has('https://app.test/assets/boot-85A84FC0.css'), false)
  await sw.pide('/negocios', { mode: 'navigate' }).listo()
  assert.equal(sw.guarda.get('https://app.test/index.html'), '<!doctype html>')
})

test('an error page is never kept', async () => {
  const sw = trabajador({ '/index.html': 'copia' }, async () => new Response('caido', { status: 503 }))
  await sw.pide('/app', { mode: 'navigate' }).listo()
  assert.equal(sw.guarda.get('https://app.test/index.html'), 'copia')
})
