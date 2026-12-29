// The site's Worker: the cookie of the session (docs/sdd/TASK-040.md). The token that opens an account for ever goes in a
// cookie no script can read; the page only holds `clave`, which alone opens nothing, and forgets it when it signs out: `id`, its
// beginning, names the cookie and can only remove it. No secrets and nothing written down.
//   PUT {clave, refresh_token} keeps it · POST {clave} renews the session with it · DELETE {id} forgets it
// Vars: SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY (public).
const COOKIE = '__Host-Http-dd'
const CLAVE = /^[kt]_[\w-]{36}$/
const ID = /^[kt]_[\w-]{8}$/, idDe = (clave) => clave.slice(0, 10)
const esToken = (t) => typeof t === 'string' && /^[\w.~+/=-]{8,2048}$/.test(t) // nothing that ends a cookie's value
const DURA = { k: 90 * 86400, t: 12 * 3600 } // seconds: kept by the person, or not

// One cookie per sign-in: two tabs, of the same person or not, never end each other's session.
const galleta = (id, valor) => `${COOKIE}-${id}=${valor}; Path=/; Max-Age=${valor ? DURA[id[0]] : 0}; Secure; HttpOnly; SameSite=Strict`
const puesta = (clave, token) => galleta(idDe(clave), `${clave}.${token}`)
// x-dd-sesion tells this answer from any other page or error of the network.
const responde = (status, cuerpo, cookie) => new Response(cuerpo ? JSON.stringify(cuerpo) : null, {
  status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', 'x-dd-sesion': '1', ...(cookie && { 'set-cookie': cookie }) },
})

export default {
  async fetch(req, env) {
    const { origin, pathname } = new URL(req.url)
    if (pathname !== '/sesion') return env.ASSETS.fetch(req)
    if (!['PUT', 'POST', 'DELETE'].includes(req.method)) return responde(405)
    // Only our own page: a form of another site can send neither this origin nor JSON.
    if (req.headers.get('origin') !== origin || req.headers.get('content-type') !== 'application/json') return responde(403)
    const { clave, id, refresh_token: nuevo } = (await req.json().catch(() => null)) || {}
    const trae = (principio) => (req.headers.get('cookie') || '').split('; ').find((c) => c.startsWith(principio))?.slice(principio.length)
    if (req.method === 'DELETE') return typeof id === 'string' && ID.test(id) ? responde(204, null, trae(`${COOKIE}-${id}=`) && galleta(id, '')) : responde(400)
    if (typeof clave !== 'string' || !CLAVE.test(clave)) return responde(400)
    if (req.method === 'PUT') return esToken(nuevo) ? responde(204, null, puesta(clave, nuevo)) : responde(400)
    const token = trae(`${COOKIE}-${idDe(clave)}=${clave}.`)
    if (!token) return responde(401, { error_code: 'session_not_found' })

    if (env.LIMITE && !(await env.LIMITE.limit({ key: req.headers.get('cf-connecting-ip') || '' })).success) return responde(503)
    const r = await fetch(env.SUPABASE_URL + '/auth/v1/token?grant_type=refresh_token', {
      method: 'POST', headers: { apikey: env.SUPABASE_PUBLISHABLE_KEY, 'content-type': 'application/json' }, body: JSON.stringify({ refresh_token: token }),
    }).catch(() => null)
    const s = r && (await r.json().catch(() => null))
    if (s && s.error_code && [400, 403].includes(r.status)) return responde(401, { error_code: 'session_not_found' }, galleta(idDe(clave), ''))
    // Anything else (too many, down, a wrong key, a blocked page) is not an answer about this person: the page keeps the session and tries again.
    // Without expires_at supabase-js counts expires_in from the clock of the device, which may not be right.
    return s && r.ok && esToken(s.refresh_token) ? responde(200, { ...s, expires_at: undefined, refresh_token: clave }, puesta(clave, s.refresh_token)) : responde(503)
  },
}
