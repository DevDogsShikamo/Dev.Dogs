// TASK-060: the public page of a business, its products with photo and description, and the directory
// (20270101100003_paginas_de_negocio.sql). Only the owner writes; a visitor reads published pages and nothing about a person.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { admin, as, identidades, IDENTIDADES, ids, seed, tempUser } from './_actors.mjs'
import { loadConfig } from './_env.mjs'
import { sql } from './_sql.mjs'
import { APP0, COMMENT, jpeg } from '../../worker/test/_jpeg.mjs'

const u = ids.users, A = ids.negocios.A, B = ids.negocios.B, I = ids.negocios.I
const NO_DUENOS = ['OFFICE', 'OFFICE_FIN', 'WALKER_CO', 'CLIENT', 'COOWNER', 'NOPROFILE', 'ANON']
const ok = (res, what) => assert.equal(res.error, null, `${what}: ${res.error?.message}`)
const denied = (res, what = '') => assert.equal(res.error?.code, '42501', `${what} expected 42501, got ${res.error?.code ?? 'no error'} ${res.error?.message ?? ''}`)
const PAGINA = { p_publicada: true, p_titular: 'Spa y tienda', p_frase: 'Patas limpias.', p_presentacion: 'Abrimos en 2015.', p_ciudad: 'Medellín', p_direccion: 'Calle 1 # 2-3', p_whatsapp: '300 123 45 67', p_instagram: '@tenant.a' }
const guardar = async (actor, a = {}) => (await as(actor)).rpc('negocio_pagina_guardar', { ...PAGINA, ...a })
const publicar = async (actor, a) => { const r = await guardar(actor, a); ok(r, `${actor} publishes`); return r.data }
const ver = async (slug, actor = 'ANON') => { const r = await (await as(actor)).rpc('negocio_publico', { p_slug: slug }); ok(r, 'negocio_publico'); return r.data }
const lista = async (a = {}, actor = 'ANON') => { const r = await (await as(actor)).rpc('negocios_publicos', a); ok(r, 'negocios_publicos'); return r.data }
const publica = async (ruta, id) => { const r = await (await as('ANON')).rpc('foto_publica', { p_ruta: ruta, p_id: id }); ok(r, 'foto_publica'); return r.data }
const servicio = async (actor, a = {}) => (await as(actor)).rpc('servicio_guardar', { p_id: null, p_nombre: 'PN cosa', p_tipo: 'accesorio', p_duracion: 0, p_precio: 25000, p_modelo: 'por_uso', p_descripcion: 'De algodón.', ...a })
const marcar = async (actor, id, puesta = true) => (await as(actor)).rpc('foto_cuenta_marcar', { p_ruta: 's', p_id: id, p_puesta: puesta })
const cola = (id) => sql(`select count(*)::int n from public.r2_por_borrar where clave = 's/${id}.jpg'`)[0].n
const limpiar = () => sql(`do $$ begin delete from public.negocio_paginas where negocio_id::text like '0d0d0d%'; update public.negocios set slug = null, logo_at = null where id::text like '0d0d0d%';
  delete from public.servicios where nombre like 'PN %' and negocio_id::text like '0d0d0d%'; delete from public.r2_por_borrar where clave like 's/%' and motivo in ('foto_de_servicio', 'foto_de_cuenta'); end $$`)

before(async () => { await seed(); limpiar() })
after(limpiar)

test('PN-1: only the owner writes the page; nobody through the table', async () => {
  for (const actor of NO_DUENOS) denied(await guardar(actor), actor)
  const slug = await publicar('OWNER', { p_publicada: false })
  assert.equal(slug, null, 'a page that was never published has no link')
  for (const actor of ['OWNER', 'OFFICE', 'CLIENT', 'OTHER']) {
    const t = async () => (await as(actor)).from('negocio_paginas')
    denied(await (await t()).insert({ negocio_id: B }), `${actor} insert`)
    denied(await (await t()).update({ publicada: true }).eq('negocio_id', A), `${actor} update`)
    denied(await (await t()).delete().eq('negocio_id', A), `${actor} delete`)
  }
  denied(await (await as('OWNER')).from('negocios').update({ slug: 'otro' }).eq('id', A), 'slug')
  const fila = async (actor) => { const r = await (await as(actor)).from('negocio_paginas').select('titular').eq('negocio_id', A); ok(r, actor); return r.data.length }
  assert.deepEqual([await fila('OWNER'), await fila('OFFICE'), await fila('CLIENT'), await fila('OTHER')], [1, 0, 0, 0], 'a draft is only the owner\'s')
  await publicar('OWNER')
  assert.deepEqual([await fila('OWNER'), await fila('OFFICE'), await fila('CLIENT'), await fila('OTHER')], [1, 1, 1, 0])
  denied(await (await as('ANON')).from('negocio_paginas').select('titular'), 'anon reads no table')
})

test('PN-2: a visitor gets exactly the public fields of a published page', async () => {
  const slug = await publicar('OWNER')
  const id = (await servicio('OWNER')).data
  for (const actor of ['ANON', 'OTHER', 'CLIENT_I', 'NOPROFILE', 'CLIENT']) {
    const n = await ver(slug, actor)
    assert.deepEqual(Object.keys(n).sort(), ['ciudad', 'direccion', 'frase', 'id', 'instagram', 'legal', 'logo_at', 'nombre', 'politicas', 'presentacion', 'resenas', 'servicios', 'slug', 'tema', 'titular', 'whatsapp', 'zonas'], actor)
    assert.deepEqual([n.whatsapp, n.instagram, n.direccion, n.ciudad, n.tema], ['573001234567', 'tenant.a', 'Calle 1 # 2-3', 'Medellín', 'margarita'])
    assert.deepEqual(n.legal, { razon_social: IDENTIDADES.A.razon_social, nit: IDENTIDADES.A.doc_numero })
    const s = n.servicios.find((x) => x.id === id)
    assert.deepEqual(s, { id, tipo: 'accesorio', nombre: 'PN cosa', descripcion: 'De algodón.', minutos: 0, mensual: false, precio: 25000, foto_at: null })
    const texto = JSON.stringify(n)
    for (const [que, v] of Object.entries({ correo: IDENTIDADES.A.correo, telefono: IDENTIDADES.A.telefono, direccion: IDENTIDADES.A.direccion })) assert.ok(!texto.includes(v), `the ${que} of the legal data is public`)
    for (const [quien, uid] of Object.entries(u)) assert.ok(!texto.includes(uid), `the id of ${quien} is public`)
  }
  assert.deepEqual(Object.keys((await lista()).items[0]).sort(), ['ciudad', 'frase', 'id', 'logo_at', 'nombre', 'resenas', 'slug', 'tipos'])
})

test('PN-3: the document of a person is never public, not even in part', async () => {
  const slug = await publicar('WALKER_IND', { p_whatsapp: '', p_instagram: '' })
  const n = await ver(slug)
  assert.deepEqual(n.legal, { razon_social: 'Walker Ind', nit: null })
  const texto = JSON.stringify([n, await lista({ p_busca: 'Tenant' })]) // the demo businesses fill the first eight
  assert.ok(!texto.includes(IDENTIDADES.I.doc_numero) && !texto.includes(IDENTIDADES.I.doc_numero.slice(-4)), 'the document of a person is public')
  // The NIT of a person is the number of their ID card with a check digit: only the one of a company is shown.
  try {
    for (const [numero, publico] of [['1020304050-3', false], ['10203040503', false], ['80.123.456-7', false], ['801234567', false], ['900123456', false], ['900.123.456-1', true], ['8901234561', true]]) {
      sql(`update public.negocio_identidad set doc_tipo = 'NIT', doc_numero = '${numero}' where negocio_id = '${I}'`)
      assert.equal((await ver(slug)).legal.nit, publico ? numero : null, numero)
    }
  } finally { await identidades() }
})

test('PN-4: a page that is not published, or whose account is frozen, unverified or being deleted, or without legal data, does not exist', async () => {
  const slug = await publicar('OWNER')
  ok(await servicio('OWNER'), 'servicio')
  const id = sql(`select id from public.servicios where negocio_id = '${A}' and nombre = 'PN cosa' limit 1`)[0].id
  ok(await marcar('OWNER', id), 'photo')
  sql(`update public.negocios set logo_at = now() where id = '${A}'`)
  const visible = async () => [await ver(slug) !== null, (await lista({ p_busca: 'Tenant' })).items.some((x) => x.id === A), await publica('n', A) !== null, await publica('s', id) !== null]
  assert.deepEqual(await visible(), [true, true, true, true])
  const nada = [false, false, false, false]
  await publicar('OWNER', { p_publicada: false })
  assert.deepEqual(await visible(), nada, 'unpublished')
  assert.equal(await publicar('OWNER'), slug, 'the link is the same after taking it down')
  try {
    sql(`insert into public.cuenta_eliminaciones (user_id, eliminar_at) values ('${u.OWNER}', now() + interval '30 days')`)
    assert.deepEqual(await visible(), nada, 'the account is being deleted')
  } finally { sql(`delete from public.cuenta_eliminaciones where user_id = '${u.OWNER}'`) }
  try {
    sql(`update public.identidad_personas set didit_estado = 'rechazado' where user_id = '${u.OWNER}'`)
    assert.deepEqual(await visible(), nada, 'the owner is not verified')
  } finally { sql(`update public.identidad_personas set didit_estado = 'aprobado' where user_id = '${u.OWNER}'`) }
  try {
    sql(`delete from public.negocio_identidad where negocio_id = '${A}'`)
    assert.deepEqual(await visible(), nada, 'without legal data')
    assert.match((await guardar('OWNER')).error.message, /negocio_sin_identidad/)
    ok(await guardar('OWNER', { p_publicada: false }), 'a draft needs none')
  } finally { ok(await identidades(), 'identidades') }
  for (const s of [null, '', 'no-hay', "' or 1=1 --", '%', A]) assert.equal(await ver(s), null, String(s))
})

test('PN-5: the limits of each text, and how WhatsApp and Instagram are written', async () => {
  const falla = async (a, re) => assert.match((await guardar('OWNER', a)).error?.message ?? 'no error', re, JSON.stringify(a).slice(0, 60))
  await falla({ p_publicada: null }, /pagina_invalida/)
  for (const [k, n] of [['p_titular', 40], ['p_frase', 60], ['p_presentacion', 600], ['p_ciudad', 40], ['p_direccion', 120]]) {
    await falla({ [k]: 'x'.repeat(n + 1) }, /texto_invalido/)
    ok(await guardar('OWNER', { [k]: 'ñ'.repeat(n) }), `${k} at its limit`)
  }
  for (const t of ['123', '0300123456789', '1'.repeat(16)]) await falla({ p_whatsapp: t }, /whatsapp_invalido/)
  for (const t of ['a b', 'x'.repeat(31), 'https://evil.example/x', '<script>', 'javascript:alert(1)']) await falla({ p_instagram: t }, /instagram_invalido/)
  for (const [dado, queda] of [['+57 300 123 4567', '573001234567'], ['3001234567', '573001234567'], ['+34 612 345 678', '34612345678'], ['', '']]) {
    assert.equal((await ver(await publicar('OWNER', { p_whatsapp: dado }))).whatsapp, queda)
  }
  for (const [dado, queda] of [['https://www.instagram.com/tenant.a/?hl=es', 'tenant.a'], ['@tenant_a', 'tenant_a'], ['tenant.a', 'tenant.a'], [null, '']]) {
    assert.equal((await ver(await publicar('OWNER', { p_instagram: dado }))).instagram, queda)
  }
  const malo = '<img src=x onerror=alert(1)>'
  assert.equal((await ver(await publicar('OWNER', { p_titular: malo }))).titular, malo, 'it is text: the page draws it as text')
})

test('PN-6: the link comes from the name, two equal names get two links, and a new name does not change it', async () => {
  const nombre = sql(`select nombre from public.negocios where id = '${A}'`)[0].nombre
  try {
    limpiar()
    sql(`update public.negocios set nombre = '  Baño & Peluquería  Ñandú!! ' where id in ('${A}', '${B}')`)
    const [a, b] = [await publicar('OWNER'), await publicar('OTHER')]
    assert.deepEqual([a, b], ['bano-peluqueria-nandu', 'bano-peluqueria-nandu-2'])
    sql(`update public.negocios set nombre = '日本' where id = '${A}'`)
    assert.equal(await publicar('OWNER'), a, 'a link that was shared stopped working')
    sql(`update public.negocios set slug = null where id = '${A}'`)
    assert.match(await publicar('OWNER'), /^negocio(-\d+)?$/)
  } finally {
    sql(`update public.negocios set nombre = '${nombre}' where id = '${A}'`)
    sql(`update public.negocios set nombre = 'Tenant B' where id = '${B}'`)
  }
})

test('PN-7: the directory searches without accents, filters by what is offered, goes in pages and takes any text as text', async () => {
  limpiar()
  await publicar('OWNER', { p_ciudad: 'Bogotá' })
  await publicar('WALKER_IND', { p_ciudad: 'Cali' })
  ok(await servicio('OWNER', { p_nombre: 'PN Champú de avena', p_tipo: 'accesorio' }), 'servicio')
  const de = async (a) => (await lista(a)).items.map((x) => x.id).filter((x) => [A, B, I].includes(x)).sort()
  assert.deepEqual(await de({ p_busca: 'BOGOTA' }), [A])
  assert.deepEqual(await de({ p_busca: 'champu de AVENA' }), [A])
  assert.deepEqual(await de({ p_busca: 'champu', p_tipo: 'accesorio' }), [A])
  assert.deepEqual(await de({ p_busca: 'champu', p_tipo: 'veterinaria' }), [])
  for (const q of ["'; drop table negocios; --", '%', '_', "' or '1'='1", '\\', '(', 'x'.repeat(5000)]) assert.deepEqual(await de({ p_busca: q }), [], q.slice(0, 20))
  const todo = await lista({ p_busca: null, p_tipo: null, p_desde: null })
  assert.ok(todo.items.length <= 8 && todo.total >= 2)
  const nombres = todo.items.map((x) => x.nombre.toLowerCase())
  assert.equal((await lista({ p_desde: 100000 })).items.length, 0)
  assert.equal((await lista({ p_desde: -5 })).items[0].id, todo.items[0].id)
  assert.deepEqual(sql(`select array_agg(n order by n) a from unnest(array[${nombres.map((n) => `'${n.replaceAll("'", "''")}'`).join(',')}]) n`)[0].a, nombres, 'the order is the alphabet')
})

test('PN-8: the photo and the description of a product: the owner puts them, the business sees them, and they go with the product', async () => {
  limpiar()
  const { data: id } = await servicio('OWNER')
  const s = () => sql(`select descripcion, foto_at, activo from public.servicios where id = '${id}'`)[0]
  for (const actor of [...NO_DUENOS, 'OTHER', 'WALKER_IND']) {
    denied(await marcar(actor, id), `${actor} photo`)
    denied(await servicio(actor, { p_id: id, p_descripcion: 'otra' }), `${actor} description`)
  }
  denied(await (await as('OWNER')).from('servicios').update({ foto_at: new Date().toISOString() }).eq('id', id), 'foto_at through the table')
  assert.match((await servicio('OWNER', { p_id: id, p_descripcion: 'x'.repeat(301) })).error.message, /descripcion_invalida/)
  assert.ok((await (await as('OWNER')).from('servicios').update({ descripcion: 'x'.repeat(301) }).eq('id', id)).error, 'a long description through the table')
  // An app from before this change does not send it.
  const { p_descripcion, ...viejo } = { p_id: id, p_nombre: 'PN otra', p_tipo: 'accesorio', p_duracion: 0, p_precio: 1, p_modelo: 'por_uso', p_descripcion: 0 }
  ok(await (await as('OWNER')).rpc('servicio_guardar', viejo), 'the old call')
  assert.equal(s().descripcion, 'De algodón.')
  ok(await servicio('OWNER', { p_id: id, p_descripcion: '' }), 'emptied')
  assert.equal(s().descripcion, '')
  ok(await marcar('OWNER', id), 'photo')
  assert.ok(s().foto_at)
  for (const actor of ['CLIENT', 'WALKER_CO', 'OFFICE']) assert.ok((await (await as(actor)).from('servicios').select('foto_at').eq('id', id).single()).data.foto_at, actor)
  assert.equal(await publica('s', id), null, 'the page is not published')
  await publicar('OWNER')
  assert.equal(await publica('s', id), `s/${id}.jpg`)
  for (const r of ['u', 'p', 'f', null, '']) assert.equal(await publica(r, id), null, String(r))
  ok(await (await as('OWNER')).from('servicios').update({ activo: false }).eq('id', id), 'removed')
  assert.deepEqual([s().foto_at, cola(id), await publica('s', id)], [null, 1, null])
  denied(await marcar('OWNER', id), 'a product that was removed')
  const { data: otro } = await servicio('OWNER')
  ok(await marcar('OWNER', otro), 'photo')
  sql(`delete from public.servicios where id = '${otro}'`)
  assert.equal(cola(otro), 1, 'the file of a deleted product stays for ever')
})

test('PN-9: a business without an enabled account publishes nothing; "Descargar mis datos" brings the page to its owner only', async () => {
  const m = await tempUser({ verificado: false })
  try { denied(await m.client.rpc('negocio_pagina_guardar', PAGINA), 'not verified') } finally { await m.drop() }
  const slug = await publicar('OWNER')
  const datos = async (actor) => (await (await as(actor)).rpc('mis_datos_exportar')).data.pagina_publica
  const mia = await datos('OWNER')
  assert.deepEqual([mia.enlace, mia.ciudad, mia.publicada, 'negocio_id' in mia], [slug, 'Medellín', true, false])
  assert.deepEqual([await datos('CLIENT'), await datos('OFFICE')], [null, null])
})

test('PN-10: what each function may do and who calls it', () => {
  const fns = sql(`select proname, prosecdef, coalesce(proconfig @> array['search_path=""'], false) as pinned,
      has_function_privilege('anon', oid, 'execute') as anon, has_function_privilege('authenticated', oid, 'execute') as auth
    from pg_proc where pronamespace = 'public'::regnamespace
     and proname in ('negocio_pagina_guardar', 'negocio_publico', 'negocios_publicos', 'foto_publica', 'pagina_visible', 'resenas_de', 'plano', 'servicio_foto_salida', 'servicio_guardar') order by 1`)
  assert.deepEqual(fns.map((f) => [f.proname, f.prosecdef, f.pinned, f.anon, f.auth]), [
    ['foto_publica', true, true, true, true], ['negocio_pagina_guardar', true, true, false, true], ['negocio_publico', true, true, true, true],
    ['negocios_publicos', true, true, true, true], ['pagina_visible', true, true, false, false], ['plano', false, true, false, false],
    ['resenas_de', true, true, false, false], ['servicio_foto_salida', true, true, false, false], ['servicio_guardar', true, true, false, true],
  ])
})

// ---- the deployed staging Worker ------------------------------------------------------------------------------------
const FOTOS = (() => { try { return loadConfig().fotosUrl } catch { return undefined } })()
test('PN-W: the Worker keeps the photo of a product and serves it in public only while the page is', FOTOS ? {} : { skip: 'FOTOS_URL is not set (the staging photo Worker)' }, async () => {
  limpiar()
  const CLEAN = jpeg({ parts: [APP0, COMMENT], size: 2000 })
  const { data: id } = await servicio('OWNER')
  const worker = async (method, actor, body) => {
    const t = (await (await as(actor)).auth.getSession()).data.session.access_token
    return (await fetch(`${FOTOS}/s/${id}`, { method, body, headers: { authorization: `Bearer ${t}`, ...(body && { 'content-type': 'image/jpeg' }) } })).status
  }
  const visita = async () => (await fetch(`${FOTOS}/publico/s/${id}?t=${Math.random()}`)).status
  assert.deepEqual([await worker('PUT', 'OFFICE', CLEAN), await worker('PUT', 'OTHER', CLEAN), await worker('PUT', 'OWNER', CLEAN)], [403, 403, 201])
  assert.deepEqual([await worker('GET', 'CLIENT'), await worker('GET', 'OTHER'), await visita()], [200, 404, 404])
  const slug = await publicar('OWNER')
  assert.equal(await visita(), 200)
  await publicar('OWNER', { p_publicada: false })
  assert.equal(await visita(), 404, slug)
  assert.deepEqual([await worker('DELETE', 'CLIENT'), await worker('DELETE', 'OWNER'), await worker('GET', 'OWNER')], [403, 204, 404])
})
