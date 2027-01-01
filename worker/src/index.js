// Walk-photo Worker. Holds no secret: the R2 bucket is a native binding and every decision is delegated to
// Supabase by forwarding the caller's own bearer token (Supabase verifies the JWT, RLS and the foto_* RPCs decide).
//   PUT /f/{foto_id}   foto_subida_autorizar -> validate -> BUCKET.put -> foto_confirmar
//   GET /f/{foto_id}   paseo_fotos row visible to the caller? -> BUCKET.get (key derived from the row; the r/ copy
//                      once the lifecycle rule expired f/)
//   POST /retener/{incidente_id}   foto_retencion_autorizar -> copy each f/ key to r/ (the rule only expires f/)
//   PUT /p/{perro_id}  dog profile photo: perro_foto_autorizar -> validate -> BUCKET.put (replaces) -> perro_foto_confirmar
//   GET /p/{perro_id}  perros row with foto_at visible to the caller? -> BUCKET.get p/{negocio}/{perro}.jpg
//   DELETE /p/{perro_id}  perro_foto_autorizar -> BUCKET.delete -> perro_foto_quitar (no photo is a success)
//   PUT|GET|DELETE /u/{person_id}, /n/{negocio_id} and /s/{servicio_id}  photo of a person, logo of a business and photo of
//                      a service or product, the same way with foto_cuenta_autorizar / foto_cuenta_marcar; GET reads
//                      perfil_fotos, negocios or servicios with the caller's token
//   GET /publico/{n|s}/{id}  a logo or a product of a published page (TASK-060), without a session: foto_publica decides
//   GET|HEAD /m/{name}.pmtiles  offline basemap for the walker's map: any active member (my_negocio not null) reads
//                      the archive m/{name}.pmtiles with single byte ranges (206), as the pmtiles client asks for them
// Vars: SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY (public), ALLOWED_ORIGINS (comma list), ALLOW_LOCALHOST ("1" in staging).
const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}'
const MAX_BYTES = 2 * 1024 * 1024
const LOCALHOST = /^http:\/\/(localhost|127\.0\.0\.1):\d+$/

// The row that says whether the caller may see the photo and since when there is one.
const FILA = {
  f: (id) => `paseo_fotos?id=eq.${id}&select=id,negocio_id`,
  p: (id) => `perros?id=eq.${id}&select=id,negocio_id,foto_at`,
  u: (id) => `perfil_fotos?user_id=eq.${id}&select=id:user_id,foto_at`,
  n: (id) => `negocios?id=eq.${id}&select=id,foto_at:logo_at`,
  s: (id) => `servicios?id=eq.${id}&select=id,foto_at`,
}

// 'ok' | 'exif' | 'invalid'. Walks the segments up to SOS (start of scan) and refuses any APP1 (Exif/XMP, where
// GPS lives). ponytail: only the first scan is inspected; metadata between scans of a progressive JPEG is missed.
export function inspectJpeg(b) {
  if (b.length < 4 || b[0] !== 0xff || b[1] !== 0xd8 || b[2] !== 0xff) return 'invalid'
  let i = 2
  while (i + 3 < b.length) {
    if (b[i] !== 0xff) return 'invalid'
    const m = b[i + 1]
    if (m === 0xff) { i++; continue } // fill byte
    if (m === 0xda) return 'ok'
    if (m === 0xe1) return 'exif'
    if (m === 0x00 || m === 0xd9) return 'invalid'
    if (m === 0x01 || (m >= 0xd0 && m <= 0xd8)) { i += 2; continue } // markers without a length
    const len = (b[i + 2] << 8) | b[i + 3]
    if (len < 2) return 'invalid'
    i += 2 + len
  }
  return 'invalid'
}

// The request body, or null as soon as it exceeds `max` (the declared length may be absent or a lie).
async function readCapped(stream, max) {
  if (!stream) return new Uint8Array()
  const reader = stream.getReader()
  const chunks = []
  let total = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    total += value.length
    if (total > max) { await reader.cancel(); return null }
    chunks.push(value)
  }
  const out = new Uint8Array(total)
  let at = 0
  for (const c of chunks) { out.set(c, at); at += c.length }
  return out
}

// Single range "bytes=a-b" | "bytes=a-" | "bytes=-n" against an object of `size` bytes: { offset, length },
// 'unsatisfiable', or null to serve the whole object (no Range, or one this Worker does not honour, e.g. multi-range).
export function parseRange(header, size) {
  const m = /^bytes=(\d*)-(\d*)$/.exec(header ?? '')
  if (!m || (m[1] === '' && m[2] === '')) return null
  if (m[1] === '') {
    const n = Math.min(Number(m[2]), size)
    return n > 0 ? { offset: size - n, length: n } : 'unsatisfiable'
  }
  const start = Number(m[1])
  const end = m[2] === '' ? size - 1 : Math.min(Number(m[2]), size - 1)
  if (start >= size) return 'unsatisfiable'
  return end < start ? null : { offset: start, length: end - start + 1 }
}

// ponytail: one my_negocio round trip per request (each tile range); cache the verdict per token if it shows in latency.
async function serveMap(request, env, fetchImpl, key, reply, fail) {
  if (request.method !== 'GET' && request.method !== 'HEAD') return fail(405, 'metodo_no_permitido')
  const token = /^Bearer (\S+)$/i.exec(request.headers.get('authorization') ?? '')?.[1]
  if (!token) return fail(401, 'no_autenticado')
  const up = await fetchImpl(`${env.SUPABASE_URL}/rest/v1/rpc/my_negocio`, {
    method: 'POST', body: '{}', headers: { apikey: env.SUPABASE_PUBLISHABLE_KEY, authorization: `Bearer ${token}`, 'content-type': 'application/json' },
  })
  if (up.status === 401 || up.status === 403) return fail(up.status, up.status === 401 ? 'no_autenticado' : 'no_autorizado')
  if (!up.ok) return fail(502, 'proveedor_no_disponible')
  if (!(await up.json())) return fail(403, 'no_autorizado') // removed walker or no profile: not a member
  const head = await env.BUCKET.head(key)
  if (!head) return fail(404, 'no_encontrado')
  const meta = { 'accept-ranges': 'bytes', etag: head.httpEtag, 'content-type': head.httpMetadata?.contentType || 'application/octet-stream' }
  const range = parseRange(request.headers.get('range'), head.size)
  if (range === 'unsatisfiable') return reply(416, null, { ...meta, 'content-range': `bytes */${head.size}` })
  if (request.method === 'HEAD') return reply(200, null, { ...meta, 'content-length': String(head.size) })
  const object = await env.BUCKET.get(key, range ? { range } : {})
  if (!object) return fail(404, 'no_encontrado')
  if (!range) return reply(200, object.body, { ...meta, 'content-length': String(head.size) })
  const last = range.offset + range.length - 1
  return reply(206, object.body, { ...meta, 'content-length': String(range.length), 'content-range': `bytes ${range.offset}-${last}/${head.size}` })
}

// The pages of the businesses are public, so their pictures are too, for as long as the page is. An <img> sends no token.
// shortcut: a page that is taken down may leave its pictures ten minutes in a browser that already saw them.
async function servePublic(request, env, fetchImpl, ruta, id, reply, fail) {
  if (request.method !== 'GET') return fail(405, 'metodo_no_permitido')
  const up = await fetchImpl(`${env.SUPABASE_URL}/rest/v1/rpc/foto_publica`, {
    method: 'POST', body: JSON.stringify({ p_ruta: ruta, p_id: id }), headers: { apikey: env.SUPABASE_PUBLISHABLE_KEY, 'content-type': 'application/json' },
  })
  if (!up.ok) return fail(502, 'proveedor_no_disponible')
  const key = `${ruta}/${id}.jpg`
  const object = (await up.json()) === key ? await env.BUCKET.get(key) : null
  if (!object) return fail(404, 'no_encontrado')
  return reply(200, object.body, { 'content-type': 'image/jpeg', 'content-length': String(object.size), 'cache-control': 'public, max-age=600' })
}

export async function handle(request, env, fetchImpl = fetch) {
  const origin = request.headers.get('origin')
  const allowed = !origin || env.ALLOWED_ORIGINS?.split(',').map((o) => o.trim()).includes(origin) || (env.ALLOW_LOCALHOST === '1' && LOCALHOST.test(origin))
  const base = { 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff', vary: 'Origin' }
  if (origin && allowed) {
    Object.assign(base, {
      'access-control-allow-origin': origin, 'access-control-allow-methods': 'GET, HEAD, PUT, POST, DELETE, OPTIONS',
      'access-control-allow-headers': 'authorization, content-type, range', 'access-control-max-age': '600',
      'access-control-expose-headers': 'content-range, content-length, accept-ranges, etag',
    })
  }
  const reply = (status, body = null, extra = {}) => new Response(body, { status, headers: { ...base, ...extra } })
  const fail = (status, error) => reply(status, JSON.stringify({ error }), { 'content-type': 'application/json' })

  if (!env.BUCKET || !env.SUPABASE_URL) return fail(500, 'mal_configurado')
  if (!allowed) return fail(403, 'origen_no_permitido')
  if (request.method === 'OPTIONS') return reply(204)
  const mapa = /^\/m\/([a-z0-9][a-z0-9-]{0,63}\.pmtiles)$/.exec(new URL(request.url).pathname)?.[1]
  if (mapa) return serveMap(request, env, fetchImpl, `m/${mapa}`, reply, fail)
  const dia = /^\/respaldo\/(\d{4}-\d{2}-\d{2})$/.exec(new URL(request.url).pathname)?.[1]
  if (dia) return guardarRespaldo(request, env, dia, reply, fail)
  const [, publica, deQuien] = new RegExp(`^/publico/([ns])/(${UUID})$`).exec(new URL(request.url).pathname) ?? []
  if (publica) return servePublic(request, env, fetchImpl, publica, deQuien, reply, fail)
  const [, tipo, raw] = new RegExp(`^/(f|p|u|n|s|retener)/(${UUID})$`, 'i').exec(new URL(request.url).pathname) ?? []
  const ruta = tipo?.toLowerCase(), id = raw?.toLowerCase()
  if (!id) return fail(404, 'no_encontrado')
  if (!({ retener: ['POST'], f: ['GET', 'PUT'] }[ruta] ?? ['GET', 'PUT', 'DELETE']).includes(request.method)) return fail(405, 'metodo_no_permitido')
  const cuenta = ['u', 'n', 's'].includes(ruta)
  const token = /^Bearer (\S+)$/i.exec(request.headers.get('authorization') ?? '')?.[1]
  if (!token) return fail(401, 'no_autenticado')

  const supabase = (path, init = {}) =>
    fetchImpl(`${env.SUPABASE_URL}/rest/v1/${path}`, {
      ...init, headers: { apikey: env.SUPABASE_PUBLISHABLE_KEY, authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    })
  const rpc = (name, args) => supabase(`rpc/${name}`, { method: 'POST', body: JSON.stringify(args) })
  // Supabase's verdict, relayed: 401 bad token, 403 not allowed; anything else is an upstream fault.
  const refused = (up) => (up.status === 401 || up.status === 403 ? fail(up.status, up.status === 401 ? 'no_autenticado' : 'no_autorizado') : fail(502, 'proveedor_no_disponible'))

  if (ruta === 'retener') {
    const auth = await rpc('foto_retencion_autorizar', { p_incidente: id })
    if (!auth.ok) return refused(auth)
    const keys = await auth.json()
    const shape = new RegExp(`^f/${UUID}/${UUID}\\.jpg$`)
    if (!Array.isArray(keys) || !keys.every((k) => typeof k === 'string' && shape.test(k))) return fail(502, 'proveedor_no_disponible')
    let copiadas = 0
    for (const key of keys) {
      const object = await env.BUCKET.get(key)
      if (!object) continue // already expired: nothing left to keep
      await env.BUCKET.put(`r/${key.slice(2)}`, await object.arrayBuffer(), { httpMetadata: { contentType: 'image/jpeg' } })
      copiadas++
    }
    return reply(200, JSON.stringify({ copiadas }), { 'content-type': 'application/json' })
  }

  if (request.method === 'GET') {
    const up = await supabase(FILA[ruta](id))
    if (!up.ok) return refused(up)
    const [row] = await up.json()
    // A hidden row and a missing row are the same 404: no existence leak.
    if (!row || row.id !== id || (!cuenta && !new RegExp(`^${UUID}$`, 'i').test(row.negocio_id)) || (ruta !== 'f' && !row.foto_at)) return fail(404, 'no_encontrado')
    const object = ruta !== 'f' ? await env.BUCKET.get(cuenta ? `${ruta}/${id}.jpg` : `p/${row.negocio_id}/${id}.jpg`)
      : (await env.BUCKET.get(`f/${row.negocio_id}/${id}.jpg`)) ?? (await env.BUCKET.get(`r/${row.negocio_id}/${id}.jpg`))
    if (!object) return fail(404, 'no_encontrado')
    return reply(200, object.body, { 'content-type': 'image/jpeg', 'content-length': String(object.size) })
  }

  const perro = ruta === 'p'
  const auth = await (cuenta ? rpc('foto_cuenta_autorizar', { p_ruta: ruta, p_id: id }) : rpc(perro ? 'perro_foto_autorizar' : 'foto_subida_autorizar', perro ? { p_perro: id } : { p_id: id }))
  if (!auth.ok) return refused(auth)
  const key = await auth.json()
  if (typeof key !== 'string' || !new RegExp(`^${ruta}/${cuenta ? '' : `${UUID}/`}${id}\\.jpg$`).test(key)) return fail(502, 'proveedor_no_disponible')
  if (request.method === 'DELETE') {
    // Object first: a failed clear leaves a mark without object (GET 404, the caller retries), never the reverse.
    await env.BUCKET.delete(key)
    const cleared = await (cuenta ? rpc('foto_cuenta_marcar', { p_ruta: ruta, p_id: id, p_puesta: false }) : rpc('perro_foto_quitar', { p_perro: id }))
    return cleared.ok ? reply(204) : refused(cleared)
  }
  if (request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'image/jpeg') return fail(415, 'tipo_no_permitido')
  if (Number(request.headers.get('content-length')) > MAX_BYTES) return fail(413, 'demasiado_grande')
  const bytes = await readCapped(request.body, MAX_BYTES)
  if (!bytes) return fail(413, 'demasiado_grande')
  const verdict = inspectJpeg(bytes)
  if (verdict !== 'ok') return fail(422, verdict === 'exif' ? 'exif_no_permitido' : 'jpeg_invalido')

  await env.BUCKET.put(key, bytes, { httpMetadata: { contentType: 'image/jpeg' } })
  const done = await (cuenta ? rpc('foto_cuenta_marcar', { p_ruta: ruta, p_id: id, p_puesta: true })
    : rpc(perro ? 'perro_foto_confirmar' : 'foto_confirmar', perro ? { p_perro: id, p_bytes: bytes.length } : { p_id: id, p_bytes: bytes.length }))
  if (!done.ok) {
    // Never leave a walk photo the database does not know about. The others already replaced the previous object of
    // their key, so an upstream fault keeps it (served only while its mark is set); a 403 means the dog was removed or
    // the person left during the upload, and nothing would ever delete the object.
    if (ruta === 'f' || done.status === 403) await env.BUCKET.delete(key)
    return refused(done)
  }
  return reply(201, JSON.stringify({ id, bytes: bytes.length }), { 'content-type': 'application/json' })
}

// Daily copy of the audit seal (20261208180001) to sellos/<dia>.json, which an R2 bucket lock keeps from being
// deleted or overwritten. An existing day is never replaced, so a rewritten seal cannot erase the first copy.
export async function sellar(env, fetchImpl = fetch) {
  const res = await fetchImpl(`${env.SUPABASE_URL}/rest/v1/rpc/auditoria_sello_publico`, {
    method: 'POST', body: '{}', headers: { apikey: env.SUPABASE_PUBLISHABLE_KEY, 'content-type': 'application/json' },
  })
  if (!res.ok) throw new Error(`sello: supabase ${res.status}`)
  const [sello] = await res.json()
  if (!sello || !/^\d{4}-\d{2}-\d{2}$/.test(sello.dia) || !/^[0-9a-f]{64}$/.test(sello.hash)) throw new Error('sello: respuesta invalida')
  const body = JSON.stringify({ dia: sello.dia, hash: sello.hash, copiado_at: new Date().toISOString() })
  const put = await env.BUCKET.put(`sellos/${sello.dia}.json`, body, { onlyIf: { etagDoesNotMatch: '*' }, httpMetadata: { contentType: 'application/json' } })
  return { dia: sello.dia, nuevo: put !== null }
}

// Daily database backup (scripts/respaldo.mjs, run on the owner's PC): the script sends the dump already encrypted with a passphrase
// the Worker never sees; it lands in respaldos/<dia>.gpg and a day already stored is never replaced. Only the holder
// of RESPALDO_SECRETO may write; nothing here reads a backup back.
// shortcut: the body must fit one request (95 MB, under the 100 MB Workers limit); switch to multipart past that.
const MAX_RESPALDO = 95_000_000
const mismo = (a, b) => {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false
  let d = 0
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return d === 0
}
async function guardarRespaldo(request, env, dia, reply, fail) {
  if (!env.RESPALDO_SECRETO || !mismo(request.headers.get('x-respaldo-secreto') ?? '', env.RESPALDO_SECRETO)) return fail(401, 'no_autenticado')
  if (request.method !== 'PUT') return fail(405, 'metodo_no_permitido')
  const largo = Number(request.headers.get('content-length'))
  if (!largo || largo > MAX_RESPALDO) return fail(413, 'tamano_invalido')
  const put = await env.BUCKET.put(`respaldos/${dia}.gpg`, request.body, { onlyIf: { etagDoesNotMatch: '*' }, httpMetadata: { contentType: 'application/octet-stream' } })
  return put === null ? fail(409, 'ya_existe') : reply(201)
}

// Daily drain of r2_por_borrar (20261215100001, 20270101100001, 20270101100003): photos of dogs, people, businesses and
// products that are gone. Only keys shaped p/<negocio>/<perro>.jpg, u/<person>.jpg, n/<negocio>.jpg or s/<servicio>.jpg are
// deleted, so a forged queue row cannot touch r/ evidence or sellos/.
const CLAVE_BORRABLE = /^(p\/[0-9a-f-]{36}|u|n|s)\/[0-9a-f-]{36}\.jpg$/
export async function drenar(env, fetchImpl = fetch) {
  if (!env.R2_DRENAR_SECRETO) return { omitido: true }
  const rpc = async (fn, body) => {
    const res = await fetchImpl(`${env.SUPABASE_URL}/rest/v1/rpc/${fn}`, {
      method: 'POST', body: JSON.stringify(body), headers: { apikey: env.SUPABASE_PUBLISHABLE_KEY, 'content-type': 'application/json' },
    })
    if (!res.ok) throw new Error(`drenar: supabase ${res.status}`)
    return res.json()
  }
  let borradas = 0, rechazadas = 0
  // A hundred keys each time. A business that closes queues those of all its people, and the data policy says that they go
  // in the next daily run. shortcut: a thousand a day, which keeps the run under the 50 requests of the free plan.
  for (let i = 0; i < 10; i++) {
    const claves = await rpc('r2_por_borrar_tomar', { p_secreto: env.R2_DRENAR_SECRETO })
    const validas = claves.filter((c) => CLAVE_BORRABLE.test(c))
    rechazadas = claves.length - validas.length
    if (!validas.length) break
    await env.BUCKET.delete(validas)
    await rpc('r2_por_borrar_hecho', { p_secreto: env.R2_DRENAR_SECRETO, p_claves: validas })
    borradas += validas.length
    if (claves.length < 100) break
  }
  return { borradas, rechazadas }
}

// Both jobs run even if one fails; a failure still fails the cron run so it shows in the Worker logs.
export async function diario(env, fetchImpl = fetch) {
  const r = await Promise.allSettled([sellar(env, fetchImpl), drenar(env, fetchImpl)])
  const fallo = r.find((x) => x.status === 'rejected')
  if (fallo) throw fallo.reason
  return r.map((x) => x.value)
}

export default {
  fetch: (request, env) => handle(request, env),
  scheduled: (event, env, ctx) => ctx.waitUntil(diario(env)),
}
