// TASK-059, F-1 to F-5: the photo of a person and the logo of a business (20270101100001_fotos_de_cuentas.sql).
// A person sets only its own; only it and the owner of its business see it. The owner sets the logo; the business sees it.
// The shared fixtures end as they were: without photos.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { admin, as, ids, seed, tempUser } from './_actors.mjs'
import { loadConfig } from './_env.mjs'
import { sql } from './_sql.mjs'
import { APP0, COMMENT, jpeg } from '../../worker/test/_jpeg.mjs'

const u = ids.users, A = ids.negocios.A, B = ids.negocios.B
const ok = (res, what) => assert.equal(res.error, null, `${what}: ${res.error?.message}`)
const denied = (res, what = '') => assert.equal(res.error?.code, '42501', `${what} expected 42501, got ${res.error?.code ?? 'no error'} ${res.error?.message ?? ''}`)
const autorizar = async (db, ruta, id) => (await db).rpc('foto_cuenta_autorizar', { p_ruta: ruta, p_id: id })
const marcar = async (db, ruta, id, puesta = true) => (await db).rpc('foto_cuenta_marcar', { p_ruta: ruta, p_id: id, p_puesta: puesta })
const foto = (id) => sql(`select foto_at from public.perfil_fotos where user_id = '${id}'`)[0]?.foto_at ?? null
const logo = (id) => sql(`select logo_at from public.negocios where id = '${id}'`)[0].logo_at
const cola = (clave) => sql(`select count(*)::int n from public.r2_por_borrar where clave = '${clave}'`)[0].n
const ve = async (actor, id) => { const r = await (await as(actor)).from('perfil_fotos').select('user_id').eq('user_id', id); ok(r, actor); return r.data.length === 1 }
const DE_A = ['OWNER', 'OFFICE', 'OFFICE_FIN', 'WALKER_CO', 'WALKER_CO2', 'CLIENT', 'CLIENT2', 'CLIENT3', 'COOWNER']
const limpiar = () => sql(`do $$ begin delete from public.perfil_fotos where user_id::text like '0d0d0d%'; update public.negocios set logo_at = null where id::text like '0d0d0d%';
  delete from public.r2_por_borrar where clave like 'u/0d0d0d%' or clave like 'n/0d0d0d%'; end $$`)

before(async () => { await seed(); limpiar() })
after(limpiar)

test('FC-1: each person marks only its own photo, whatever its role', async () => {
  for (const actor of [...DE_A, 'WALKER_IND', 'CLIENT_I']) {
    const res = await autorizar(as(actor), 'u', u[actor])
    ok(res, actor)
    assert.equal(res.data, `u/${u[actor]}.jpg`, actor)
  }
  for (const actor of ['OWNER', 'OFFICE_FIN', 'WALKER_CO', 'CLIENT2', 'COOWNER', 'OTHER', 'CLIENT_I', 'NOPROFILE', 'ANON']) {
    denied(await autorizar(as(actor), 'u', u.CLIENT), `${actor} autorizar`)
    denied(await marcar(as(actor), 'u', u.CLIENT), `${actor} marcar`)
    denied(await marcar(as(actor), 'u', u.CLIENT, false), `${actor} quitar`)
  }
  denied(await autorizar(as('NOPROFILE'), 'u', u.NOPROFILE), 'without a business there is nobody to show it to')
  for (const [ruta, id] of [['p', u.CLIENT], ['f', u.CLIENT], ['U', u.CLIENT], ['', u.CLIENT], [null, u.CLIENT], ['u', null], ['u/../r', u.CLIENT]]) {
    denied(await autorizar(as('CLIENT'), ruta, id), `${ruta} ${id}`)
  }
  assert.equal(foto(u.CLIENT), null, 'a refused call marked it')
  assert.match((await marcar(as('CLIENT'), 'u', u.CLIENT, null)).error?.message ?? 'no error', /foto_invalida/)
})

test('FC-2: the photo is seen by the person and by the owner of its business, and by nobody else', async () => {
  for (const actor of ['CLIENT', 'OWNER', 'WALKER_CO', 'CLIENT_I']) ok(await marcar(as(actor), 'u', u[actor]), actor)
  for (const actor of ['CLIENT', 'OWNER']) assert.equal(await ve(actor, u.CLIENT), true, actor)
  for (const actor of ['OFFICE', 'OFFICE_FIN', 'WALKER_CO', 'CLIENT2', 'COOWNER', 'OTHER', 'WALKER_IND', 'CLIENT_I', 'NOPROFILE']) assert.equal(await ve(actor, u.CLIENT), false, actor)
  denied(await (await as('ANON')).from('perfil_fotos').select('user_id'), 'anon')
  // The list the owner draws: everybody of the business that has one, and only that.
  const lista = await (await as('OWNER')).from('profiles').select('id,perfil_fotos!inner(foto_at)').eq('negocio_id', A)
  ok(lista, 'the list of the owner')
  assert.deepEqual(lista.data.map((p) => p.id).sort(), [u.CLIENT, u.OWNER, u.WALKER_CO].sort())
  const oficina = await (await as('OFFICE')).from('profiles').select('id,perfil_fotos!inner(foto_at)').eq('negocio_id', A)
  ok(oficina, 'the office')
  assert.deepEqual(oficina.data, [], 'the office learned who has a photo')
  assert.equal(await ve('WALKER_IND', u.CLIENT_I), true, 'the independent walker is the owner of its business')
  ok(await marcar(as('CLIENT'), 'u', u.CLIENT, false), 'taken away')
  assert.equal(foto(u.CLIENT), null)
  ok(await marcar(as('CLIENT'), 'u', u.CLIENT, false), 'there is none: a success')
})

test('FC-3: only the owner sets the logo, and the whole business sees it', async () => {
  for (const actor of [...DE_A.slice(1), 'OTHER', 'WALKER_IND', 'NOPROFILE', 'ANON']) {
    denied(await autorizar(as(actor), 'n', A), `${actor} autorizar`)
    denied(await marcar(as(actor), 'n', A), `${actor} marcar`)
  }
  assert.equal(logo(A), null)
  assert.equal((await autorizar(as('OWNER'), 'n', A)).data, `n/${A}.jpg`)
  ok(await marcar(as('OWNER'), 'n', A), 'the owner')
  for (const actor of DE_A) assert.ok((await (await as(actor)).from('negocios').select('logo_at').eq('id', A).single()).data.logo_at, actor)
  for (const actor of ['OTHER', 'CLIENT_I']) assert.deepEqual((await (await as(actor)).from('negocios').select('logo_at').eq('id', A)).data, [], actor)
  ok(await marcar(as('OWNER'), 'n', A, false), 'taken away')
  assert.equal(logo(A), null)
  assert.equal(logo(B), null)
})

test('FC-4: nothing is written through the tables, not even its own', async () => {
  ok(await marcar(as('CLIENT'), 'u', u.CLIENT), 'mark')
  const at = foto(u.CLIENT)
  for (const actor of ['CLIENT', 'OWNER', 'OTHER']) {
    const t = (await as(actor)).from('perfil_fotos')
    denied(await t.insert({ user_id: u.CLIENT2 }), `${actor} insert`)
    denied(await (await as(actor)).from('perfil_fotos').update({ foto_at: '2020-01-01T00:00:00Z' }).eq('user_id', u.CLIENT), `${actor} update`)
    denied(await (await as(actor)).from('perfil_fotos').delete().eq('user_id', u.CLIENT), `${actor} delete`)
  }
  denied(await (await as('OWNER')).from('negocios').update({ logo_at: new Date().toISOString() }).eq('id', A), 'logo_at')
  assert.equal(foto(u.CLIENT), at)
  for (const fn of ['foto_cuenta_borrada', 'perfil_foto_salida']) assert.ok((await (await as('OWNER')).rpc(fn)).error, fn)
})

test('FC-5: who leaves the business takes the photo along and its file is queued; coming back with another one saves it', async () => {
  const m = await tempUser()
  try {
    ok(await admin().from('profiles').insert({ id: m.id, negocio_id: A, rol: 'cliente', nombre: 'De paso' }), 'profile')
    ok(await marcar(m.client, 'u', m.id), 'mark')
    assert.equal(await ve('OWNER', m.id), true)
    ok(await (await as('OWNER')).rpc('miembro_dar_de_baja', { p_usuario: m.id }), 'removed')
    assert.deepEqual([foto(m.id), cola(`u/${m.id}.jpg`)], [null, 1])
    denied(await autorizar(m.client, 'u', m.id), 'without a business')
    ok(await admin().from('profiles').update({ negocio_id: B, baja_at: null }).eq('id', m.id), 'another business')
    assert.equal(await ve('OTHER', m.id), false, 'the new owner sees the photo given to the one before')
    ok(await marcar(m.client, 'u', m.id), 'another photo')
    assert.equal(cola(`u/${m.id}.jpg`), 0, 'the daily drain would delete the new photo')
  } finally { await m.drop() }
  assert.equal(cola(`u/${m.id}.jpg`), 1, 'the file of a deleted account stays for ever')
  sql(`delete from public.r2_por_borrar where clave = 'u/${m.id}.jpg'`)
})

test('FC-6: "Descargar mis datos" says it, and the record of changes names no photo of anybody', async () => {
  ok(await marcar(as('CLIENT'), 'u', u.CLIENT), 'mark')
  const { data } = await (await as('CLIENT')).rpc('mis_datos_exportar')
  assert.ok(data.perfil.foto_at)
  assert.equal(data.negocio.logo_at, null)
  const [fila] = sql(`select actor, operacion, fila, valores from public.auditoria where tabla = 'perfil_fotos' order by id desc limit 1`)
  assert.deepEqual([fila.actor, fila.fila, fila.valores], [u.CLIENT, u.CLIENT, null])
})

test('FC-7: the functions are definer, pinned and closed to anon; those of the triggers are closed to everybody', () => {
  const fns = sql(`select proname, prosecdef, coalesce(proconfig @> array['search_path=""'], false) as pinned,
      has_function_privilege('anon', oid, 'execute') as anon, has_function_privilege('authenticated', oid, 'execute') as auth
    from pg_proc where pronamespace = 'public'::regnamespace and proname in ('foto_cuenta_autorizar', 'foto_cuenta_marcar', 'foto_cuenta_borrada', 'perfil_foto_salida', 'mis_datos_exportar') order by 1`)
  assert.deepEqual(fns.map((f) => [f.proname, f.prosecdef, f.pinned, f.anon, f.auth]),
    [['foto_cuenta_autorizar', true], ['foto_cuenta_borrada', false], ['foto_cuenta_marcar', true], ['mis_datos_exportar', true], ['perfil_foto_salida', false]].map(([n, auth]) => [n, true, true, false, auth]))
})

// ---- the deployed staging Worker ------------------------------------------------------------------------------------
const FOTOS = (() => { try { return loadConfig().fotosUrl } catch { return undefined } })()
const worker = async (method, ruta, id, actor, body) => {
  const t = (await (await as(actor)).auth.getSession()).data.session.access_token
  return fetch(`${FOTOS}/${ruta}/${id}`, { method, body, headers: { authorization: `Bearer ${t}`, ...(body && { 'content-type': 'image/jpeg' }) } })
}
test('FC-W: the Worker stores and serves them by the same rules', FOTOS ? {} : { skip: 'FOTOS_URL is not set (the staging photo Worker)' }, async () => {
  limpiar()
  const CLEAN = jpeg({ parts: [APP0, COMMENT], size: 2000 })
  const estados = async (ruta, id, actores) => Object.fromEntries(await Promise.all(actores.map(async (a) => [a, (await worker('GET', ruta, id, a)).status])))
  try {
    assert.equal((await worker('PUT', 'u', u.CLIENT, 'OWNER', CLEAN)).status, 403, 'not even the owner puts it for somebody')
    assert.equal((await worker('PUT', 'n', A, 'OFFICE_FIN', CLEAN)).status, 403)
    assert.equal((await worker('PUT', 'u', u.CLIENT, 'CLIENT', CLEAN)).status, 201)
    assert.equal((await worker('PUT', 'n', A, 'OWNER', CLEAN)).status, 201)
    assert.deepEqual(await estados('u', u.CLIENT, ['CLIENT', 'OWNER', 'OFFICE_FIN', 'WALKER_CO', 'CLIENT2', 'OTHER']), { CLIENT: 200, OWNER: 200, OFFICE_FIN: 404, WALKER_CO: 404, CLIENT2: 404, OTHER: 404 })
    assert.deepEqual(await estados('n', A, ['CLIENT', 'OWNER', 'OFFICE', 'WALKER_CO', 'OTHER', 'CLIENT_I']), { CLIENT: 200, OWNER: 200, OFFICE: 200, WALKER_CO: 200, OTHER: 404, CLIENT_I: 404 })
    assert.equal((await fetch(`${FOTOS}/u/${u.CLIENT}`)).status, 401)
    for (const [ruta, id, actor] of [['u', u.CLIENT, 'OWNER'], ['n', A, 'OFFICE']]) assert.equal((await worker('DELETE', ruta, id, actor)).status, 403)
  } finally {
    assert.equal((await worker('DELETE', 'u', u.CLIENT, 'CLIENT')).status, 204)
    assert.equal((await worker('DELETE', 'n', A, 'OWNER')).status, 204)
  }
  sql(`insert into public.perfil_fotos (user_id) values ('${u.CLIENT}')`)
  assert.equal((await worker('GET', 'u', u.CLIENT, 'CLIENT')).status, 404, 'the file itself is gone')
})
