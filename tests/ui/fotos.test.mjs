// The photo of a person and the logo of a business on screen (docs/sdd/TASK-059.md), on the invented business.
import { describe, test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { abrir } from './_fotos.mjs'
import { defectos, entrar, ir, llamado, refrescar, toca } from './_portales.mjs'

let ui
before(async () => { ui = await abrir() }, { timeout: 60_000 })
after(() => ui?.cerrar())

const id = (tabla, n) => `${String(tabla).padStart(8, '0')}-0000-4000-8000-${String(n).padStart(12, '0')}`
const YO = { cliente: id(2, 20), empresa: id(2, 1), oficina: id(2, 5), paseador: id(2, 2), independiente: id(2, 9) }, NEG = { 1: id(1, 1), 2: id(1, 2) }
const boton = (donde, name) => donde.getByRole('button', { name: llamado(name) })
const cierra = async (page) => { assert.deepEqual(page.errores, []); await page.context().close() }
const hasta = async (page, f) => { for (let i = 0; i < 100 && !(await f()); i++) await page.waitForTimeout(50) }
const cuentas = (page) => page.pedidos.filter((p) => /^\w+ \/[un]\//.test(p))
// Everybody has a photo and both businesses a logo, but Carlos Medina, who did not want to.
const todos = (t) => {
  for (const p of t.profiles) if (p.nombre !== 'Carlos Medina') p.perfil_fotos = { foto_at: '2026-09-01' }
  for (const n of t.negocios) n.logo_at = '2026-09-01'
}
const en = async (tamano, quien, seccion, cambia) => {
  const page = await entrar(ui, tamano, quien, { cambia })
  page.setDefaultTimeout(8000)
  if (seccion) await ir(page, seccion)
  return page
}

describe('fotos', { concurrency: 3 }, () => {
for (const tamano of ['telefono', 'escritorio']) test(`F-1, ${tamano}: a client puts a photo, sees it, and takes it away after saying yes`, async () => {
  const page = await en(tamano, 'cliente', 'Perfil'), yo = page.tablas.profiles.find((p) => p.id === YO.cliente), cara = page.locator('.dd-pf-av')
  const caja = JSON.stringify(await cara.boundingBox())
  assert.deepEqual([await cara.innerText(), await cara.locator('img').count(), await boton(page, 'Quitar foto').count()], ['A', 0, 0])
  await page.getByText('Es opcional. Usa una foto tuya: solo la ven tú y el dueño del negocio.').waitFor()
  yo.perfil_fotos = { foto_at: '2026-09-15' } // what the server says once the Worker has marked it
  await page.locator('.dd-fotocta input[type=file]').setInputFiles('public/login-hero.jpg')
  await page.getByText('Foto actualizada').waitFor()
  await cara.locator('img').waitFor()
  assert.deepEqual(cuentas(page), [`PUT /u/${YO.cliente}`, `GET /u/${YO.cliente}`])
  assert.equal(JSON.stringify(await cara.boundingBox()), caja, 'the photo moved the page')
  assert.equal(await page.locator('.dd-ua img').count(), 1, 'the menu has it too')
  assert.deepEqual(await defectos(page), [])
  await boton(page, 'Quitar foto').click()
  await page.getByText('¿Quitar la foto? El archivo se elimina.').waitFor()
  await boton(page, 'Cancelar').click()
  assert.deepEqual([cuentas(page).length, await cara.locator('img').count()], [2, 1])
  await boton(page, 'Quitar foto').click()
  yo.perfil_fotos = null
  await boton(page, 'Sí, quitar').click()
  await page.getByText('Foto quitada').waitFor()
  await hasta(page, async () => !(await cara.locator('img').count()))
  assert.deepEqual([cuentas(page).at(-1), await cara.innerText(), await boton(page, 'Quitar foto').count()], [`DELETE /u/${YO.cliente}`, 'A', 0])
  await cierra(page)
})

test('F-2: the owner sees the photo of its clients and walkers in the lists and in the record; who has none keeps the letter', async () => {
  const page = await en('escritorio', 'empresa', 'Clientes', todos), fila = (n) => page.locator('.dd-lista .dd-fila').filter({ hasText: n }).locator('.dd-per')
  await fila('Ana Torres').locator('img').waitFor()
  assert.deepEqual([await fila('Carlos Medina').locator('img').count(), await fila('Carlos Medina').innerText()], [0, 'C'])
  const [con, sin] = await Promise.all(['Ana Torres', 'Carlos Medina'].map(async (n) => { const b = await fila(n).boundingBox(); return [b.x, b.width, b.height] }))
  assert.deepEqual(con, sin, 'the same size with a photo and without it')
  await toca(page, 'Ana Torres')
  await page.locator('.dd-det-head .dd-per img').waitFor()
  await ir(page, 'Paseadores')
  await toca(page, 'Santiago Ríos')
  await page.locator('.dd-det-head .dd-per img').waitFor()
  const antes = cuentas(page).length
  await refrescar(page)
  assert.equal(cuentas(page).length, antes, 'the same photos are not downloaded again')
  page.tablas.profiles.find((p) => p.id === YO.cliente).perfil_fotos = null
  await refrescar(page)
  await ir(page, 'Clientes')
  await hasta(page, async () => !(await fila('Ana Torres').locator('img').count()))
  assert.equal(await fila('Ana Torres').innerText(), 'A', 'Ana took it away')
  await cierra(page)
})

test('F-2: the office and the walker of a company see only their own, and the logo', async () => {
  await Promise.all([['oficina', 'Clientes'], ['paseador', 'Perros']].map(async ([quien, seccion]) => {
    const page = await en('escritorio', quien, seccion, todos)
    await page.locator('.dd-ua img').waitFor()
    await page.waitForTimeout(300)
    assert.deepEqual(cuentas(page).sort(), [`GET /n/${NEG[1]}`, `GET /u/${YO[quien]}`], quien)
    assert.equal(await page.locator('.dd-lista .dd-per img').count(), 0, quien)
    await ir(page, 'Perfil')
    assert.deepEqual([await page.locator('.dd-fotocta').count(), await page.getByText('Nombre y logo del negocio').count()], [1, 0], `${quien}: only the owner changes the logo`)
    await cierra(page)
  }))
})

for (const [quien, n, donde] of [['empresa', 1, 'Paseadores'], ['independiente', 2, 'Perfil/Clientes']]) test(`F-3, ${quien}: the owner puts the logo and takes it away; its own photo is apart`, async () => {
  const page = await en('escritorio', quien, 'Perfil'), logo = page.locator('.dd-pf-team').filter({ hasText: 'Nombre y logo del negocio' }), neg = page.tablas.negocios.find((x) => x.id === NEG[n])
  await page.getByText('Es opcional. Usa una foto tuya: solo la ves tú.').waitFor()
  await logo.getByText('El logo es opcional. Lo ven tu equipo y tus clientes, y cualquiera si publicas tu página.').waitFor()
  neg.logo_at = '2026-09-15'
  await logo.locator('input[type=file]').setInputFiles('public/icon-512.png')
  await logo.locator('.av img').waitFor()
  assert.deepEqual(cuentas(page), [`PUT /n/${NEG[n]}`, `GET /n/${NEG[n]}`])
  assert.equal(await page.locator('.dd-pf-av img').count(), 0, 'the photo of the person is another')
  assert.deepEqual(await defectos(page), [])
  assert.equal(await boton(logo, 'Cambiar logo').count(), 1)
  await boton(logo, 'Quitar logo').click()
  assert.deepEqual([await logo.getByText('¿Quitar el logo? El archivo se elimina.').count(), await page.getByText('¿Quitar la foto? El archivo se elimina.').count()], [1, 0], 'it asks once, where it was touched')
  await ir(page, donde)
  await ir(page, 'Perfil')
  neg.logo_at = null
  if (!(await boton(logo, 'Sí, quitar').count())) await boton(logo, 'Quitar logo').click()
  await boton(logo, 'Sí, quitar').click()
  await hasta(page, async () => !(await logo.locator('.av img').count()))
  assert.equal(cuentas(page).at(-1), `DELETE /n/${NEG[n]}`)
  await cierra(page)
})

for (const tamano of ['telefono', 'escritorio']) test(`F-3, ${tamano}: the client sees the logo beside who provides the service, and nothing in its place without one`, async () => {
  const con = await en(tamano, 'cliente', null, todos), linea = (p) => p.locator('.dd-prov').filter({ visible: true })
  await linea(con).locator('img').waitFor()
  assert.deepEqual([await linea(con).count(), await linea(con).innerText()], [1, 'Servicio de Patas al Parque'])
  assert.deepEqual(await defectos(con), [])
  await cierra(con)
  const sin = await en(tamano, 'cliente')
  assert.deepEqual([await linea(sin).innerText(), await linea(sin).locator('img').count()], ['Servicio de Patas al Parque', 0])
  await cierra(sin)
})

test('F-4: who signs out leaves no photo for the next one', async () => {
  const page = await en('escritorio', 'cliente', 'Perfil', todos)
  await page.locator('.dd-pf-av img').waitFor()
  await boton(page, 'Cerrar sesión').click()
  await page.getByPlaceholder('tu@correo.com').waitFor() // the address changes before the page does
  assert.equal(await page.locator('img[src^="blob:"]').count(), 0)
  await cierra(page)
})

test('F-4: the files that cannot be read leave the letters, without an error on screen', async () => {
  const page = await entrar(ui, 'escritorio', 'empresa', { cambia: todos })
  await page.context().route((u) => /^\/[un]\//.test(u.pathname), (r) => r.fulfill({ status: 404, headers: { 'access-control-allow-origin': '*' } }))
  await page.evaluate(() => 0)
  page.tablas.profiles.forEach((p) => { if (p.perfil_fotos) p.perfil_fotos = { foto_at: '2026-09-02' } })
  await refrescar(page)
  await ir(page, 'Clientes')
  assert.equal(await page.locator('.dd-lista .dd-fila .dd-per').first().innerText(), 'A')
  assert.deepEqual(await defectos(page), [])
  await cierra(page)
})
})
