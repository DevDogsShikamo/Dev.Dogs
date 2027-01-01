// The public page of a business, the directory and what its owner does for them (docs/sdd/TASK-060.md), with invented answers of the server.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { abrir } from './_fotos.mjs'
import { entrar, ir, refrescar, toca } from './_portales.mjs'

let ui
before(async () => { ui = await abrir() }, { timeout: 60_000 })
after(() => ui?.cerrar())
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }
const ID = (n) => `00000000-0000-4000-8000-0000000006${String(n).padStart(2, '0')}`
const cosa = (n, tipo, nombre, mas) => ({ id: ID(n), tipo, nombre, descripcion: 'Una descripción.', precio: 20000 + n, minutos: 0, mensual: false, foto_at: null, ...mas })
const PAGINA = { id: ID(1), slug: 'patitas', nombre: 'Patitas del Norte', logo_at: null, tema: 'margarita', titular: "Your Pet's Spa & Store.", frase: 'Siempre a tiempo', presentacion: 'Somos seis personas.', ciudad: 'Medellín', direccion: 'Calle 1 # 2-3', whatsapp: '573001234567', instagram: 'patitas', zonas: ['Laureles', 'Belén'],
  servicios: [cosa(10, 'paseo', 'Paseo grupal', { minutos: 60 }), cosa(11, 'bano', 'Baño'), ...Array.from({ length: 11 }, (_, i) => cosa(20 + i, i % 2 ? 'comida' : 'accesorio', `Producto ${i + 1}`, i ? {} : { foto_at: '2027-01-01T00:00:00Z' }))],
  resenas: { total: 3, promedio: 4.67, items: [{ autor: 'Laura G.', rating: 5, texto: 'Llegan puntuales.' }] }, politicas: [{ titulo: 'Cancelaciones', texto: 'Hasta 24 horas antes.' }], legal: { razon_social: 'Patitas SAS', nit: '900123456-7' } }
// Somebody without an account: `responde(rpc, datos)` is the server.
async function visita(ruta, tamano, responde) {
  const context = await ui.navegador.newContext({ viewport: tamano, reducedMotion: 'reduce', serviceWorkers: 'block', bypassCSP: true, locale: 'es-CO' })
  await context.addInitScript((cfg) => { window.__DD_CFG = cfg; window.abiertos = []; window.open = (u) => { window.abiertos.push(u) } }, { url: 'https://nada.test', key: 'nada', fotos: 'https://fotos.test' })
  const page = await context.newPage(), errores = [], pedidos = []
  page.on('pageerror', (e) => errores.push(e.message))
  await context.route((u) => u.origin !== ui.url, (r) => {
    const q = r.request(), rpc = q.url().split('/rpc/')[1]
    if (q.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: CORS })
    if (q.url().startsWith('https://fotos.test')) { pedidos.push(q.url()); return r.fulfill({ status: 404, headers: CORS }) }
    if (!rpc) return r.abort()
    const datos = q.postDataJSON(), json = responde(rpc, datos)
    pedidos.push([rpc, datos])
    return json === undefined ? r.fulfill({ status: 500, headers: CORS, json: { message: 'x' } }) : r.fulfill({ headers: CORS, json })
  })
  await page.goto(ui.url + ruta)
  return Object.assign(page, { errores, pedidos })
}
const pagina = async (tamano, mas) => { const p = await visita('/negocio/patitas', tamano, () => ({ ...PAGINA, ...mas })); await p.locator('.mg-titular').waitFor(); await p.evaluate(() => document.fonts.ready); return p }

test('PG-1: on the computer the panel is the design of the owner: each piece in its place, in units of 1366 × 760', async () => {
  const page = await pagina({ width: 1440, height: 900 })
  const r = await page.evaluate(() => {
    const p = document.querySelector('.mg-hero').getBoundingClientRect(), u = p.width / 1366
    const de = (s) => { const b = document.querySelector(s).getBoundingClientRect(); return [(b.left - p.left) / u, (b.top - p.top) / u, b.width / u].map(Math.round) }
    return { panel: [p.left, p.top, p.width, p.height].map(Math.round), perro: de('.mg-perro'), flor: de('.mg-flor'), color: getComputedStyle(document.querySelector('.mg-hero')).backgroundColor, letra: getComputedStyle(document.querySelector('.mg-titular')).fontFamily, lineas: document.querySelector('.mg-titular').textContent.split('\n') }
  })
  assert.deepEqual(r.panel, [37, 102, 1366, 760])
  assert.deepEqual([r.perro, r.flor], [[350, 178, 560], [400, 313, 140]])
  assert.equal(r.color, 'rgb(219, 165, 213)')
  assert.match(r.letra, /^"Afacad Flux"/)
  assert.deepEqual(r.lineas, ["Your Pet's", 'Spa & Store.'])
  assert.deepEqual(page.errores, [])
  await page.context().close()
})

test('PG-2: at any width, with any text, the headline stays in its panel and nothing scrolls sideways', { timeout: 120_000 }, async () => {
  const raros = { corto: { titular: 'Mimos', ciudad: '', frase: '', zonas: [] }, largo: { titular: 'Supercalifragilístico espialidoso y perro', frase: 'W'.repeat(60), ciudad: 'San Andrés de Sotavento Córdoba Colombia', nombre: 'N'.repeat(60), zonas: ['Z'.repeat(60), 'b', 'c', 'd'], instagram: 'a'.repeat(30) }, auto: { titular: '' } }
  for (const mas of Object.values(raros)) {
    const page = await pagina({ width: 1440, height: 900 }, mas)
    for (const [w, h, letra] of [[320, 640], [390, 844], [768, 1024], [1024, 600], [1280, 720], [1920, 1080], [390, 844, 'muy-grande'], [1280, 720, 'muy-grande']]) {
      await page.setViewportSize({ width: w, height: h })
      if (letra) await page.evaluate((l) => { document.documentElement.dataset.letra = l }, letra)
      const mal = await page.evaluate(() => {
        const m = [], p = document.querySelector('.mg-hero').getBoundingClientRect(), rg = document.createRange()
        rg.selectNodeContents(document.querySelector('.mg-titular'))
        const t = rg.getBoundingClientRect()
        if (t.left < p.left || t.right > p.right) m.push(`headline ${Math.round(t.left)}–${Math.round(t.right)} of ${Math.round(p.left)}–${Math.round(p.right)}`)
        if (document.documentElement.scrollWidth > innerWidth + 1) m.push(`sideways ${document.documentElement.scrollWidth}`)
        for (const s of ['.mg-lugar', '.mg-lado']) { const b = document.querySelector(s).getBoundingClientRect(); if (b.bottom > p.bottom + 1 || b.right > p.right + 1) m.push(`${s} out of the panel`) }
        return m
      })
      assert.deepEqual(mal, [], `${w}×${h} ${letra ?? ''} ${mas.titular}`)
    }
    await page.context().close()
  }
})

test('PG-3: the page has everything the business offers, eight products at a time; it asks the photos by the public path and no table', async () => {
  const page = await pagina({ width: 390, height: 844 })
  const ver = page.locator('#tienda .mg-producto:visible')
  assert.equal(await ver.count(), 8)
  await page.getByRole('button', { name: 'Página siguiente de Tienda.' }).click()
  assert.equal(await ver.count(), 3)
  const texto = await page.locator('.mg-todo').innerText()
  for (const t of ['Paseo grupal', '60 min', '$ 20.010', 'Llegan puntuales.', '4,7 de 5', '3 reseñas', 'Calle 1 # 2-3, Medellín', 'Patitas SAS · NIT 900123456-7', 'Somos seis personas.', '@patitas']) assert.ok(texto.replace(/\s/g, ' ').includes(t), t)
  assert.doesNotMatch(texto, /Hasta 24 horas/, 'the policies open when they are asked for')
  await page.getByRole('button', { name: 'Leer las políticas del negocio' }).click()
  await page.getByText('Hasta 24 horas antes.').waitFor()
  assert.deepEqual(page.pedidos.filter((p) => typeof p === 'string'), [`https://fotos.test/publico/s/${ID(20)}?v=${Date.parse('2027-01-01T00:00:00Z')}`])
  assert.deepEqual(page.pedidos.filter((p) => typeof p !== 'string'), [['negocio_publico', { p_slug: 'patitas' }]])
  await page.getByRole('button', { name: 'Preguntar por Baño' }).click()
  assert.match((await page.evaluate(() => window.abiertos))[0], /^https:\/\/wa\.me\/573001234567\?text=.*Ba%C3%B1o$/)
  await page.getByRole('button', { name: 'Reservar', exact: true }).click()
  await page.waitForFunction(() => { const b = document.querySelector('#contacto').getBoundingClientRect(); return b.top < innerHeight && b.bottom > 0 })
  assert.equal(await page.title(), 'Patitas del Norte | DevDogs')
  await page.context().close()
})

test('PG-4: a page that is not there says so, and one that could not be read is asked again', async () => {
  const no = await visita('/negocio/otra', { width: 390, height: 844 }, () => null)
  await no.getByRole('heading', { name: 'Esta página no existe.' }).waitFor()
  await no.getByRole('link', { name: 'Explorar negocios' }).click()
  await no.waitForURL('**/negocios')
  await no.context().close()
  let falla = true
  const page = await visita('/negocio/patitas', { width: 390, height: 844 }, () => (falla ? undefined : PAGINA))
  await page.getByRole('heading', { name: 'No se pudo cargar.' }).waitFor()
  falla = false
  await page.getByRole('button', { name: 'Reintentar' }).click()
  await page.locator('.mg-titular').waitFor()
  await page.context().close()
})

test('PG-5: what a business writes is text, never part of the page', async () => {
  const malo = '<img src=x onerror="window.roto=1">'
  const page = await pagina({ width: 390, height: 844 }, { nombre: malo, titular: '', frase: malo, presentacion: malo, ciudad: malo, direccion: malo, instagram: 'a', zonas: [malo], servicios: [cosa(10, 'comida', malo, { descripcion: malo })], politicas: [{ titulo: malo, texto: malo }], legal: { razon_social: malo, nit: malo } })
  await page.getByRole('button', { name: 'Leer las políticas del negocio' }).click()
  await page.waitForTimeout(300)
  assert.equal(await page.evaluate(() => window.roto), undefined)
  assert.equal(await page.locator('.mg img[src="x"]').count(), 0)
  await page.context().close()
})

test('PG-6: the directory asks the server for what is written and chosen, and starts again from its first page', async () => {
  const fila = (n) => ({ id: ID(n), slug: `s${n}`, nombre: `Negocio ${n}`, logo_at: null, ciudad: 'Medellín', frase: '', tipos: ['paseo', 'comida'], resenas: { total: n === 1 ? 3 : 0, promedio: n === 1 ? 4.67 : null } })
  const page = await visita('/negocios', { width: 390, height: 844 }, (rpc, d) => (d.p_busca === 'nada' ? { total: 0, items: [] } : { total: 11, items: Array.from({ length: d.p_desde ? 3 : 8 }, (_, i) => fila(d.p_desde + i + 1)) }))
  const tarjetas = page.locator('.dir-tarjeta'), ultimo = () => page.pedidos.at(-1)[1]
  await tarjetas.nth(7).waitFor()
  assert.match(await tarjetas.first().innerText(), /Negocio 1[\s\S]*Paseo y Comida[\s\S]*4,7 de 5 · 3 reseñas/)
  await page.getByRole('button', { name: /^Página siguiente/ }).click()
  await page.getByText('Negocio 11').waitFor()
  assert.deepEqual(ultimo(), { p_busca: '', p_tipo: '', p_desde: 8 })
  await page.getByRole('button', { name: 'Veterinaria' }).click()
  await tarjetas.nth(7).waitFor()
  assert.deepEqual(ultimo(), { p_busca: '', p_tipo: 'veterinaria', p_desde: 0 })
  await page.getByPlaceholder('Busca por nombre, ciudad, zona o producto').fill('nada')
  await page.getByText('Sin resultados').waitFor()
  assert.deepEqual(ultimo(), { p_busca: 'nada', p_tipo: 'veterinaria', p_desde: 0 })
  await page.getByPlaceholder('Busca por nombre, ciudad, zona o producto').fill('')
  await tarjetas.first().waitFor()
  assert.equal(await tarjetas.first().getAttribute('href'), '/negocio/s1')
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1))
  assert.deepEqual(page.errores, [])
  await page.context().close()
})

for (const [quien, donde] of [['empresa', 'Servicios'], ['independiente', 'Perfil/Servicios']]) {
  test(`PG-7: ${quien} adds a product with its description, changes it and puts its photo`, async () => {
    const page = await entrar(ui, 'telefono', quien, { cambia: (t) => { t.servicios.push({ ...t.servicios.at(-1), id: ID(50), negocio_id: t.negocios[1].id, nombre: 'Correa', tipo: 'accesorio', descripcion: 'De dos metros.', foto_at: null }) } })
    await ir(page, donde)
    await page.getByRole('button', { name: 'Ver productos' }).click()
    await page.getByRole('button', { name: 'Agregar producto' }).click()
    const hoja = page.getByRole('dialog', { name: 'Datos del producto' })
    await hoja.getByLabel('Nombre').fill('Galletas')
    assert.deepEqual(await hoja.locator('option').allTextContents(), ['Comida', 'Snack/Accesorio'])
    await hoja.getByLabel('Precio (COP)').fill('15000')
    await hoja.getByLabel('Descripción (opcional)').fill('Bolsa de 300 g')
    await hoja.getByRole('button', { name: 'Guardar producto' }).click()
    await hoja.waitFor({ state: 'detached' })
    assert.deepEqual(page.escrituras.at(-1), { rpc: 'servicio_guardar', datos: { p_id: null, p_nombre: 'Galletas', p_tipo: 'comida', p_duracion: 0, p_precio: 15000, p_modelo: 'por_uso', p_descripcion: 'Bolsa de 300 g' } })
    const suyo = page.tablas.servicios.find((s) => ['comida', 'accesorio'].includes(s.tipo) && s.negocio_id === page.tablas.negocios[quien === 'empresa' ? 0 : 1].id)
    await toca(page, suyo.nombre)
    await page.getByRole('button', { name: `Editar ${suyo.nombre}` }).click()
    assert.equal(await hoja.getByLabel('Descripción (opcional)').inputValue(), suyo.descripcion, 'what it had is there')
    await hoja.getByLabel('Precio (COP)').fill('9000')
    await hoja.getByRole('button', { name: 'Guardar producto' }).click()
    await hoja.waitFor({ state: 'detached' })
    assert.deepEqual([page.escrituras.at(-1).datos.p_id, page.escrituras.at(-1).datos.p_precio, page.escrituras.at(-1).datos.p_descripcion], [suyo.id, 9000, suyo.descripcion])
    await page.locator('.dd-fotosv input[type=file]').setInputFiles('public/login-hero.jpg')
    await page.waitForFunction(() => /Foto actualizada/.test(document.body.innerText))
    assert.ok(page.pedidos.some((p) => p.startsWith(`PUT /s/${suyo.id}`)), page.pedidos.filter((p) => p.startsWith('PUT')).join())
    assert.deepEqual(page.errores, [])
    await page.context().close()
  })
}

test('PG-8: an employee walker sees both lists and changes nothing; the office has no section', async () => {
  const page = await entrar(ui, 'telefono', 'paseador')
  await ir(page, 'Perfil/Servicios')
  await page.getByRole('button', { name: 'Ver productos' }).click()
  await toca(page, 'Concentrado')
  assert.match(await page.locator('.dd-detalle').innerText(), /Pollo y arroz/)
  for (const n of [/^Agregar/, /^Editar/, /Subir foto/, /Quitar foto/, /^Eliminar/]) assert.equal(await page.getByRole('button', { name: n }).count(), 0, String(n))
  await page.context().close()
})

test('PG-9: the client sees the photo and the description before buying', async () => {
  const page = await entrar(ui, 'telefono', 'cliente')
  await ir(page, 'Tienda')
  await toca(page, 'Concentrado')
  const ficha = page.locator('.dd-detalle')
  await ficha.getByText('Pollo y arroz, para perros de más de un año.').waitFor()
  await ficha.getByRole('img', { name: 'Concentrado adulto 3 kg' }).waitFor()
  await ficha.getByRole('button', { name: 'Comprar' }).click()
  await page.getByRole('dialog').waitFor()
  assert.deepEqual(page.errores, [])
  await page.context().close()
})

for (const [quien, donde] of [['empresa', 'Perfil'], ['independiente', 'Perfil/Página de tu negocio']]) {
  test(`PG-10: ${quien} writes its page, publishes it and takes it down after saying yes`, async () => {
    const mia = (t) => t.negocios[quien === 'empresa' ? 0 : 1]
    const page = await entrar(ui, 'escritorio', quien, {
      cambia: (t) => { mia(t).negocio_paginas = null; mia(t).slug = null },
      responde: (rpc, d, t) => { if (rpc !== 'negocio_pagina_guardar') return; mia(t).slug = 'mi-negocio'; mia(t).negocio_paginas = { publicada: d.p_publicada, titular: d.p_titular, frase: d.p_frase, presentacion: d.p_presentacion, ciudad: d.p_ciudad, direccion: d.p_direccion, whatsapp: '573001234567', instagram: 'mi.negocio' }; return 'mi-negocio' },
    })
    await ir(page, donde)
    const caja = page.locator('.dd-pf-team').filter({ has: page.getByRole('heading', { name: 'Página de tu negocio' }) })
    await caja.getByLabel('Titular (hasta 40 letras)').fill('x'.repeat(41))
    assert.ok(await caja.getByRole('button', { name: 'Publicar mi página' }).isDisabled(), 'too long')
    await caja.getByLabel('Titular (hasta 40 letras)').fill('Paseos y tienda')
    await caja.getByLabel('Ciudad').fill('Bogotá')
    await caja.getByLabel('WhatsApp para clientes nuevos').fill('300 123 4567')
    await caja.getByLabel('Instagram').fill('@mi.negocio')
    await caja.getByRole('button', { name: 'Publicar mi página' }).click()
    await caja.getByText('/negocio/mi-negocio').waitFor()
    assert.deepEqual(page.escrituras.at(-1), { rpc: 'negocio_pagina_guardar', datos: { p_publicada: true, p_titular: 'Paseos y tienda', p_frase: '', p_presentacion: '', p_ciudad: 'Bogotá', p_direccion: '', p_whatsapp: '300 123 4567', p_instagram: '@mi.negocio' } })
    assert.equal(await caja.getByLabel('WhatsApp para clientes nuevos').inputValue(), '573001234567', 'as the database keeps it')
    assert.equal(await caja.getByRole('link', { name: 'Ver mi página' }).getAttribute('href'), '/negocio/mi-negocio')
    // Somebody writes and the app reads everything again: what is being typed stays.
    await caja.getByLabel('Ciudad').fill('Cali')
    await refrescar(page)
    assert.equal(await caja.getByLabel('Ciudad').inputValue(), 'Cali')
    await ir(page, 'Inicio')
    await ir(page, donde)
    assert.equal(await caja.getByLabel('Ciudad').inputValue(), 'Cali', 'also after going to another section')
    await caja.getByRole('button', { name: 'Dejar de publicar', exact: true }).click()
    const n = page.escrituras.length
    await caja.getByRole('button', { name: 'Cancelar' }).click()
    assert.equal(page.escrituras.length, n, 'nothing until it says yes')
    await caja.getByRole('button', { name: 'Dejar de publicar', exact: true }).click()
    await caja.getByRole('button', { name: 'Sí, dejar de publicar' }).click()
    await caja.getByRole('button', { name: 'Publicar mi página' }).waitFor()
    assert.equal(page.escrituras.at(-1).datos.p_publicada, false)
    assert.deepEqual(page.errores, [])
    await page.context().close()
  })
}
