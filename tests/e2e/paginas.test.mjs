// TASK-060 in a real browser against STAGING and its photo Worker: a store adds a product with its photo and publishes its page;
// somebody without an account finds it in the directory and sees everything; a client of the store sees the same product and buys it;
// when the page is taken down, neither the page nor the photos are public any more.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import sharp from 'sharp'
import { admin, credentials, day, ids, seed } from '../security/_actors.mjs'
import { loadConfig } from '../security/_env.mjs'
import { iniciar, startApp } from './_app.mjs'

const FOTOS = (() => { try { return loadConfig().fotosUrl } catch { return undefined } })()
const opts = FOTOS ? { timeout: 240_000 } : { skip: 'FOTOS_URL is not set (the staging photo Worker)' }
const A = ids.negocios.A, NOMBRE = 'E2E galletas de avena', TITULAR = 'Tienda y veterinaria'
const limpiar = async () => {
  const db = admin(), { data } = await db.from('servicios').select('id').eq('nombre', NOMBRE)
  const s = data.map((r) => r.id)
  await db.from('prestaciones').delete().in('servicio_id', s)
  await db.from('servicios').delete().in('id', s)
  await db.from('negocio_paginas').delete().eq('negocio_id', A)
  await db.from('negocios').update({ slug: null }).eq('id', A)
}
let app
before(async () => { if (!FOTOS) return; await seed(); await limpiar(); app = await startApp() }, { timeout: 120_000 })
after(async () => { if (!FOTOS) return; await limpiar(); await app?.stop() })

const navTo = (page, name) => page.getByRole('button', { name, exact: true }).filter({ visible: true }).first().click()
async function login(actor, portal) {
  const page = await app.newPage(), { email, password } = credentials(actor)
  await page.goto(`${app.url}/login`)
  await iniciar(page, email, password)
  await page.waitForURL(`**/${portal}`, { timeout: 60_000 })
  await page.getByRole('button', { name: 'Perfil', exact: true }).first().waitFor({ timeout: 60_000 })
  return page
}
const cargada = (img) => img.evaluate((i) => i.decode().then(() => i.naturalWidth))

test('a store publishes its products, a visitor explores them and its client buys', opts, async () => {
  const tienda = await login('OWNER', 'empresa')
  await navTo(tienda, 'Servicios')
  await tienda.getByRole('button', { name: 'Ver productos' }).click()
  await tienda.getByRole('button', { name: 'Agregar producto' }).click()
  const hoja = tienda.getByRole('dialog', { name: 'Datos del producto' })
  await hoja.getByLabel('Nombre').fill(NOMBRE)
  await hoja.getByLabel('Precio (COP)').fill('18000')
  await hoja.getByLabel('Descripción (opcional)').fill('Bolsa de 300 gramos.')
  await hoja.getByRole('button', { name: 'Guardar producto' }).click()
  await hoja.waitFor({ state: 'detached' })
  await tienda.getByRole('button', { name: new RegExp(NOMBRE) }).first().click()
  const jpg = await sharp({ create: { width: 1600, height: 1200, channels: 3, background: '#c58f4a' } }).jpeg().toBuffer()
  await tienda.locator('.dd-fotosv input[type=file]').setInputFiles({ name: 'galletas.jpg', mimeType: 'image/jpeg', buffer: jpg })
  await tienda.getByText('Foto actualizada').first().waitFor({ timeout: 60_000 })
  const { data: [prod] } = await admin().from('servicios').select('id,tipo,descripcion,foto_at,tarifas(precio)').eq('nombre', NOMBRE)
  assert.deepEqual([prod.tipo, Number([prod.tarifas].flat()[0].precio), prod.descripcion, prod.foto_at !== null], ['comida', 18000, 'Bolsa de 300 gramos.', true])

  // Not published yet: nobody finds it, and its photo is not public.
  const publica = `${FOTOS}/publico/s/${prod.id}?v=1`
  assert.equal((await fetch(publica)).status, 404)
  await navTo(tienda, 'Perfil')
  const caja = tienda.locator('.dd-pf-team').filter({ has: tienda.getByRole('heading', { name: 'Página de tu negocio' }) })
  await caja.getByLabel('Titular (hasta 40 letras)').fill(TITULAR)
  await caja.getByLabel('Ciudad').fill('Medellín')
  await caja.getByLabel('WhatsApp para clientes nuevos').fill('300 123 4567')
  await caja.getByRole('button', { name: 'Publicar mi página' }).click()
  const ver = caja.getByRole('link', { name: 'Ver mi página' })
  await ver.waitFor({ timeout: 30_000 })
  const ruta = await ver.getAttribute('href')
  assert.match(ruta, /^\/negocio\/[a-z0-9-]+$/)

  // Somebody without an account looks for the product, not for the name of the store.
  const visita = await app.newPage()
  await visita.goto(`${app.url}/negocios`)
  await visita.getByPlaceholder('Busca por nombre, ciudad, zona o producto').fill(NOMBRE)
  await visita.locator(`a.dir-tarjeta[href="${ruta}"]`).click()
  await visita.locator('.mg-titular').waitFor({ timeout: 30_000 })
  const producto = visita.locator('#tienda .mg-producto').filter({ hasText: NOMBRE })
  assert.match((await producto.innerText()).replace(/\s/g, ' '), /\$ 18\.000/)
  const foto = producto.locator('img').first()
  assert.ok((await foto.getAttribute('src')).startsWith(`${FOTOS}/publico/s/${prod.id}`))
  assert.ok(await cargada(foto) > 300, 'the photo is seen')

  // Its client sees the same in the app, and buys it.
  const cliente = await login('CLIENT', 'cliente')
  await navTo(cliente, 'Tienda')
  await cliente.getByRole('button', { name: new RegExp(NOMBRE) }).first().click()
  const ficha = cliente.locator('.dd-detalle')
  await ficha.getByText('Bolsa de 300 gramos.').waitFor()
  assert.ok(await cargada(ficha.getByRole('img', { name: NOMBRE })) > 300)
  await ficha.getByRole('button', { name: 'Comprar' }).click()
  const compra = cliente.getByRole('dialog', { name: `Comprar ${NOMBRE}` })
  await compra.getByRole('button', { name: /Rex/ }).click()
  await compra.getByLabel('Cantidad').fill('2')
  await compra.getByRole('button', { name: 'Confirmar compra' }).click()
  await compra.waitFor({ state: 'detached' })
  let fila
  for (let i = 0; !fila && i < 40; i++) {
    const { data, error } = await admin().from('prestaciones').select('fecha,perro_id,negocio_id,cobros(precio_aplicado)').eq('servicio_id', prod.id)
    assert.equal(error, null)
    fila = data[0]
    if (!fila) await cliente.waitForTimeout(250)
  }
  assert.deepEqual([Number([fila?.cobros].flat()[0]?.precio_aplicado), fila?.fecha, fila?.perro_id, fila?.negocio_id], [36000, day(), ids.perros.d1, A])

  // Taken down: the page and its photo stop being public at once.
  await caja.getByRole('button', { name: 'Dejar de publicar', exact: true }).click()
  await caja.getByRole('button', { name: 'Sí, dejar de publicar' }).click()
  await caja.getByRole('button', { name: 'Publicar mi página' }).waitFor({ timeout: 30_000 })
  await visita.goto(app.url + ruta)
  await visita.getByRole('heading', { name: 'Esta página no existe.' }).waitFor({ timeout: 30_000 })
  assert.equal((await fetch(`${FOTOS}/publico/s/${prod.id}?v=2`)).status, 404)
})
