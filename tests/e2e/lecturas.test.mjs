// What could not be read is said, in every list (TASK-039), in a real browser against STAGING. The reads are cut in the
// browser; nothing is written. The loaders one by one, against stubs: tests/client/lecturas.test.mjs.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { credentials, day, seed } from '../security/_actors.mjs'
import { iniciar, startApp } from './_app.mjs'

let app
before(async () => { await seed(); app = await startApp() }, { timeout: 120_000 })
after(() => app?.stop())

const TODO = '**/rest/v1/**'
// What a list says when it is empty. "Sin conexión" is the state of the network, not of a list.
const VACIO = /(^|\n)\s*(Sin (?!conexi)|Aún no|Todavía no|No tienes|Ningún|Primero crea|Nada )[^\n]*/g
const cargado = (page) => page.getByRole('button', { name: 'Perfil', exact: true }).first().waitFor({ timeout: 60_000 })

async function loginAs(actor, url) {
  const page = await app.newPage()
  await page.route('**/_reload', (r) => r.abort())
  await page.goto(`${app.url}/login`)
  const { email, password } = credentials(actor)
  await iniciar(page, email, password)
  await page.waitForURL('**' + url, { timeout: 30_000 })
  await cargado(page)
  await page.waitForLoadState('networkidle')
  return page
}
// Opens the portal again with those reads cut, as with no connection.
async function sinLeer(page, ...rutas) {
  for (const r of rutas) await page.route(r, (x) => x.abort())
  await page.reload()
  await cargado(page)
}
const avisos = (page) => page.getByRole('alert').filter({ hasText: 'No pudimos cargar esta información', visible: true })
const ir = (page, name) => page.getByRole('button', { name, exact: true }).filter({ visible: true }).first().click()
const pantalla = (page) => page.locator('.dd-screen').innerText()
async function vacios(page) { return [...(await pantalla(page)).matchAll(VACIO)].map((m) => m[0].trim()) }
// Every section: one path of buttons each.
const PORTALES = {
  CLIENT: ['/cliente', [['Inicio'], ['Mis perros'], ['Reservar'], ['Tienda'], ['Agenda'], ['Perfil']]],
  OWNER: ['/empresa', [['Inicio'], ['Paseadores'], ['Clientes'], ['Salidas'], ['Agenda'], ['Servicios'], ['Perros'], ['Reseñas'], ['Incidentes'], ['Perfil']]],
  WALKER_IND: ['/app', [['Inicio'], ['Agenda'], ['Grupos'], ['Perros'], ['Perfil', 'Servicios y precios'], ['Perfil', 'Mis grupos'], ['Perfil', 'Clientes'],
    ['Perfil', 'Datos legales del negocio'], ['Perfil', 'Página de tu negocio'], ['Perfil', 'Políticas de tu negocio'], ['Perfil', 'Incidentes'], ['Perfil', 'Planes mensuales'], ['Perfil', 'Reseñas'], ['Perfil', 'Mi horario']]],
}

for (const [actor, [url, secciones]] of Object.entries(PORTALES)) {
  test(`L7 ${actor}: with the reads cut no section says it is empty; "Reintentar" fills them`, async () => {
    const page = await loginAs(actor, url)
    try {
      await page.evaluate(() => { for (const k of Object.keys(localStorage)) if (k.startsWith('muten:grupos:')) localStorage.removeItem(k) })
      await sinLeer(page, TODO)
      for (const camino of secciones) {
        for (const b of camino) await ir(page, b)
        await avisos(page).first().waitFor({ timeout: 30_000 }).catch(() => assert.fail(`${camino}: no notice\n`))
        assert.deepEqual(await vacios(page), [], camino.join(' › '))
        assert.equal(await page.locator('.dd-lectura .skel-b:visible').count(), 0, `${camino}: still a skeleton`)
      }
      await page.unroute(TODO)
      await ir(page, 'Reintentar')
      for (const camino of secciones) {
        for (const b of camino) await ir(page, b)
        await page.waitForFunction(() => !document.querySelector('.dd-lectura > *, .dd-ph-corto'), null, { timeout: 30_000 }).catch(() => assert.fail(`${camino}: nothing arrived`))
      }
    } finally { await page.close() }
  })
}

test('L7: when the connection returns, what had failed is read again by itself', async () => {
  const page = await loginAs('OWNER', '/empresa')
  try {
    await sinLeer(page, TODO)
    await ir(page, 'Perros')
    await avisos(page).first().waitFor({ timeout: 30_000 })
    await page.context().setOffline(true)
    await page.unroute(TODO)
    await page.context().setOffline(false)
    await page.locator('.dd-lista .dd-fila').first().waitFor({ timeout: 30_000 }) // the dogs of the business
    assert.equal(await avisos(page).count(), 0)
  } finally { await page.close() }
})

test('L2: a list on screen whose refresh fails keeps its rows', async () => {
  const page = await loginAs('OWNER', '/empresa')
  try {
    await ir(page, 'Perros')
    const filas = page.locator('.dd-lista .dd-fila')
    await filas.first().waitFor({ timeout: 30_000 })
    const antes = await filas.count()
    await page.route(TODO, (r) => r.abort())
    const fallo = page.waitForEvent('requestfailed')
    await page.evaluate(() => window.dispatchEvent(new CustomEvent('supa:refresh')))
    await fallo
    await page.waitForTimeout(9000) // the library gives up after its four tries, about seven seconds
    assert.deepEqual([await filas.count(), await avisos(page).count()], [antes, 0])
  } finally { await page.close() }
})

test('L4: nothing is offered from what could not be read', async () => {
  const cliente = await loginAs('CLIENT', '/cliente')
  try {
    await sinLeer(cliente, '**/rest/v1/resenas*')
    await ir(cliente, 'Perfil')
    await avisos(cliente).first().waitFor({ timeout: 30_000 })
    assert.equal(await cliente.getByRole('button', { name: 'Dejar una reseña' }).count(), 0)
    await sinLeer(cliente, '**/rest/v1/prestaciones*', '**/rest/v1/rpc/recogida_de*')
    await ir(cliente, 'Mis perros')
    await cliente.getByRole('button', { name: 'Editar', exact: true }).filter({ visible: true }).first().click()
    const ficha = cliente.getByRole('dialog')
    await ficha.getByRole('button', { name: 'Recogida', exact: true }).click()
    await avisos(ficha).first().waitFor({ timeout: 30_000 }) // the pickup point
    assert.equal(await cliente.getByRole('button', { name: 'Eliminar perro' }).count(), 0)
    assert.equal(await cliente.getByRole('button', { name: 'Usar mi ubicación actual' }).count(), 0, 'saving a point would erase its note')
  } finally { await cliente.close() }

  const duena = await loginAs('OWNER', '/empresa')
  try {
    await sinLeer(duena, '**/rest/v1/negocio_identidad?*')
    await ir(duena, 'Perfil')
    await avisos(duena).first().waitFor({ timeout: 30_000 })
    assert.equal(await duena.getByPlaceholder('Dirección de notificaciones').count(), 0, 'the empty legal form would replace the real data')
  } finally { await duena.close() }

  const paseador = await loginAs('WALKER_IND', '/app')
  try {
    await sinLeer(paseador, /\/rest\/v1\/profiles\?select=horario/)
    await ir(paseador, 'Perfil')
    await ir(paseador, 'Mi horario')
    await avisos(paseador).first().waitFor({ timeout: 30_000 })
    assert.equal(await paseador.getByRole('button', { name: 'Guardar horario' }).count(), 0, 'an empty schedule could be saved')
  } finally { await paseador.close() }
})

test('L6: without connection the walker opens the stored day only when it is today\'s', async () => {
  const page = await loginAs('WALKER_CO', '/app')
  try {
    // The day read is stored with its date.
    await page.waitForFunction((d) => localStorage.getItem('muten:grupos:dia') === JSON.stringify(d), day(0), { timeout: 30_000 })
    await sinLeer(page, TODO)
    await page.locator('.dd-cifras').waitFor({ timeout: 30_000 })
    await page.waitForTimeout(9000)
    assert.equal(await avisos(page).count(), 0, 'the home of today stays open')
    await page.evaluate((d) => localStorage.setItem('muten:grupos:dia', JSON.stringify(d)), day(-1))
    await page.reload()
    await cargado(page)
    await avisos(page).first().waitFor({ timeout: 30_000 })
    assert.equal(await page.locator('.dd-cifras').count(), 0, 'the day of yesterday is shown as today')
  } finally { await page.close() }
})

test('L8: an account that is really empty still reads its empty texts', async () => {
  const page = await loginAs('CLIENT', '/cliente')
  try {
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-expose-headers': '*' }
    await page.route(/\/rest\/v1\/(perro_duenos|grupos|servicios)\?/, (r) => r.fulfill({ status: 200, headers: { ...cors, 'content-range': '*/0' }, json: [] }))
    await page.reload()
    await cargado(page)
    for (const s of ['Mis perros', 'Reservar', 'Tienda', 'Agenda']) {
      await ir(page, s)
      await page.waitForFunction((v) => new RegExp(v).test(document.querySelector('.dd-screen').innerText), VACIO.source, { timeout: 30_000 }).catch(async () => assert.fail(`${s}:\n${await pantalla(page)}`))
      assert.equal(await avisos(page).count(), 0, s)
    }
  } finally { await page.close() }
})
