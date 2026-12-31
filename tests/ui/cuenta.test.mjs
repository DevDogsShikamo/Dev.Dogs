// One scroll, lists of eight and the account of each client in their record (docs/sdd/TASK-058.md), on the invented business.
import { describe, test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { abrir } from './_fotos.mjs'
import { SECCIONES, defectos, entrar, ir, llamado, refrescar } from './_portales.mjs'

let ui
before(async () => { ui = await abrir() }, { timeout: 60_000 })
after(() => ui?.cerrar())

const id = (tabla, n) => `${String(tabla).padStart(8, '0')}-0000-4000-8000-${String(n).padStart(12, '0')}`
const boton = (donde, name) => donde.getByRole('button', { name: llamado(name) })
const MALO = '<img src=x onerror="window.colado=1">'
const en = async (tamano, quien, seccion, cambia) => {
  const page = await entrar(ui, tamano, quien, { cambia })
  page.setDefaultTimeout(8000)
  if (seccion) await ir(page, seccion)
  return Object.assign(page, { filas: page.locator('.dd-lista .dd-fila'), det: page.locator('.dd-detalle') })
}
const cierra = async (page) => { assert.deepEqual(page.errores, []); await page.context().close() }
const hasta = async (page, f) => { for (let i = 0; i < 100 && !(await f()); i++) await page.waitForTimeout(50) }
const vistas = (lista) => lista.evaluateAll((l) => l.filter((f) => f.checkVisibility()).map((f) => f.querySelector('.nm').textContent))
const leidas = (page) => page.pedidos.filter((p) => p.includes('perro_id=in')) // the reads of an account, not the ones of the start that are still coming
const abre = (page, nombre) => page.filas.filter({ hasText: nombre }).first().click()

// Thirty of each thing, for both businesses.
const mucho = (t) => {
  for (const [tabla, k] of [['perros', 3], ['profiles', 2], ['servicios', 5], ['grupos', 4], ['resenas', 11], ['incidentes', 13], ['invitaciones', 12], ['suscripciones', 10]]) {
    for (const uno of [...new Map(t[tabla].map((f) => [f.negocio_id + (f.rol ?? ''), f])).values()]) {
      for (let i = 0; i < 30; i++) t[tabla].push({ ...uno, id: id(k, 1000 + t[tabla].length), ...(uno.nombre ? { nombre: `${uno.nombre} ${i}` } : {}) })
    }
  }
  t.perros.forEach((p, i) => { if (i >= 15) t.perro_duenos.push({ ...t.perro_duenos[p.negocio_id === id(1, 1) ? 0 : 12], id: id(8, 1000 + i), perro_id: p.id, perros: p }) })
  // Every service was done, so Reportes has a line for each one.
  t.cobros.forEach((c, i) => { const s = t.servicios.filter((x) => x.negocio_id === c.negocio_id); c.prestaciones.servicios = { nombre: s[i % s.length].nombre } })
}

describe('cuenta', { concurrency: 3 }, () => {
for (const quien of ['empresa', 'oficina', 'independiente', 'paseador', 'cliente']) test(`S-1, S-2 and P-1, ${quien}: one bar for each zone, and no list draws more than eight rows`, { timeout: 120_000 }, async () => {
  const page = await en({ width: 1533, height: 693 }, quien, null, mucho), mal = []
  for (const s of SECCIONES[quien]) {
    await ir(page, s)
    await page.waitForTimeout(350)
    mal.push(...await page.evaluate((s) => {
      const r = [], d = document.scrollingElement, menu = document.querySelector('.dd-side')
      if (d.scrollHeight > innerHeight + 1) r.push(`${s}: the window scrolls, ${d.scrollHeight} > ${innerHeight}`)
      if (menu.scrollHeight > menu.clientHeight + 1) r.push(`${s}: the menu scrolls, ${menu.scrollHeight} > ${menu.clientHeight}`)
      for (const l of document.querySelectorAll('.dd-content :is(.dd-filas, .dd-cat-list, .dd-emp-dos, .dd-hojas, .dd-emp-sin, .dd-tablero, .dd-salidas)')) {
        const n = [...l.children].filter((f) => f.checkVisibility() && !f.matches('.dd-tab-cab')).length
        if (n > 8 && !l.matches('.dd-pas.dd-ini .dd-salidas')) r.push(`${s}: ${l.className} draws ${n} rows`)
      }
      return r
    }, s))
  }
  assert.deepEqual(mal, [])
  await cierra(page)
})

test('S-1: with a notice above, the window and the menu still do not scroll', async () => {
  const page = await en({ width: 1533, height: 693 }, 'empresa', 'Reportes')
  await page.context().setOffline(true)
  await page.locator('.dd-netbar').first().waitFor()
  const alto = await page.evaluate(() => { const m = document.querySelector('.dd-side'); return [document.scrollingElement.scrollHeight - innerHeight, m.scrollHeight - m.clientHeight, Math.min(...[...m.querySelectorAll('.dd-lnk')].map((b) => b.offsetHeight))] })
  assert.ok(alto[0] <= 1 && alto[1] <= 1 && alto[2] >= 40, String(alto))
  await page.context().setOffline(false)
  await cierra(page)
})

test('P-1 and P-2: the arrows, a search, the row opened from another place and a page that empties', async () => {
  const page = await en('escritorio', 'empresa', 'Perros', (t) => { mucho(t); t.perros.push({ ...t.perros[0], id: id(3, 9999), nombre: MALO }) }), todos = await page.filas.count()
  const pie = page.locator('.dd-lista > .dd-pags'), antes = pie.getByRole('button', { name: 'Página anterior de Perros' }), sigue = pie.getByRole('button', { name: 'Página siguiente de Perros' })
  assert.deepEqual([todos > 40, (await vistas(page.filas)).length, await pie.innerText(), await antes.isDisabled()], [true, 8, `1–8 de ${todos}`, true])
  const primera = await vistas(page.filas)
  await sigue.click()
  assert.equal(await pie.innerText(), `9–16 de ${todos}`)
  assert.equal((await vistas(page.filas)).some((n) => primera.includes(n)), false)
  // The server answers again: the page stays.
  await refrescar(page)
  assert.equal(await pie.innerText(), `9–16 de ${todos}`)
  // With the keys to the end: the focus is never lost.
  await sigue.focus()
  while (!(await sigue.isDisabled())) await page.keyboard.press('Enter')
  assert.equal(await page.evaluate(() => document.activeElement.getAttribute('aria-label')), 'Página anterior de Perros')
  await page.getByLabel('Buscar perros').fill('trufa')
  assert.match(await pie.innerText(), /^1–8 de 31$/)
  await page.getByLabel('Buscar perros').fill('Toby')
  assert.deepEqual([await vistas(page.filas), await pie.isVisible()], [['Toby'], false])
  // From the record of the client to the dog, that is not among the first eight.
  await ir(page, 'Clientes'); await abre(page, 'Ana Torres')
  await page.det.locator('.dd-emp-dos .dd-fila').filter({ hasText: 'Trufa 29' }).evaluate((b) => b.click())
  assert.deepEqual([await page.det.locator('h2').innerText(), (await vistas(page.filas)).includes('Trufa 29')], ['Trufa 29', true])
  assert.equal(await page.evaluate(() => window.colado), undefined)
  await cierra(page)
})

test('P-1: the phone has the same pages, and nothing is out of its box', async () => {
  const page = await en('telefono', 'empresa', 'Clientes', mucho)
  assert.equal((await vistas(page.filas)).length, 8)
  assert.deepEqual(await defectos(page), [])
  await page.getByRole('button', { name: 'Página siguiente de Clientes' }).click()
  assert.equal((await vistas(page.filas)).length, 8)
  const top = await page.locator('.dd-lista .dd-filas').evaluate((l) => l.getBoundingClientRect().top)
  assert.ok(top > -2, `the list starts above the screen: ${top}`)
  await cierra(page)
})

// The list of clients of the business at the right, with the rows that fit (D-1 to D-6).
const lista = (page) => page.evaluate(() => {
  const l = document.querySelector('.dd-lista'), d = document.querySelector('.dd-detalle'), caja = (x) => x.getBoundingClientRect()
  const filas = [...l.querySelectorAll('.dd-fila')].filter((f) => f.checkVisibility()), pie = l.querySelector('.dd-pags')
  return {
    derecha: !!d && caja(l).left >= caja(d).right - 1 && caja(l).right >= innerWidth - 1, sobra: l.scrollHeight - l.clientHeight, ventana: document.scrollingElement.scrollHeight - innerHeight,
    n: filas.length, alto: filas.length && caja(filas[0]).height, hueco: pie.checkVisibility() && filas.length ? caja(pie).top - caja(filas.at(-1)).bottom : 0,
  }
})
const cabe = async (page, donde) => {
  await page.waitForTimeout(150) // the size is told to the page in its next frame
  const m = await lista(page)
  assert.ok(m.derecha && m.n > 0 && m.sobra <= 0 && m.ventana <= 0, `${donde}: ${JSON.stringify(m)}`)
  return m
}
const invitados = (t) => { for (const i of t.invitaciones) i.rol = 'cliente' }

test('D-1 and D-2: at any height the list is at the right, does not scroll, has no room for one more, and its pages have everybody', async () => {
  const page = await en({ width: 1533, height: 693 }, 'empresa', 'Clientes', (t) => { mucho(t); invitados(t) }), sigue = page.getByRole('button', { name: 'Página siguiente de Clientes' })
  const todos = await page.filas.count(), cuantas = []
  for (const [width, height] of [[1024, 560], [1366, 625], [1533, 693], [1920, 950], [2560, 1300]]) {
    await page.setViewportSize({ width, height })
    const { n, alto, hueco } = await cabe(page, `${width}x${height}`)
    assert.ok(hueco < alto + 16, `${width}x${height}: room for another row, ${hueco}`)
    assert.deepEqual(await defectos(page), [])
    cuantas.push(n)
  }
  assert.deepEqual([cuantas, cuantas.at(-1) > 8], [[...cuantas].sort((a, b) => a - b), true])
  await page.setViewportSize({ width: 1533, height: 693 })
  await cabe(page, 'again')
  const antes = page.getByRole('button', { name: 'Página anterior de Clientes' })
  while (await antes.isEnabled()) await antes.click()
  const vistos = await vistas(page.filas)
  while (await sigue.isEnabled()) { await sigue.click(); await cabe(page, 'a page'); vistos.push(...await vistas(page.filas)) }
  assert.deepEqual([vistos.length, new Set(vistos).size], [todos, todos])
  // With so little height that not even one fits, there is one, and the zone scrolls.
  await page.setViewportSize({ width: 1100, height: 300 })
  await page.waitForTimeout(150)
  assert.equal((await lista(page)).n, 1)
  await cierra(page)
})

test('D-3: the window changes, a notice comes, the last page is emptied: the client looked at is on screen and nothing scrolls', async () => {
  const page = await en({ width: 1533, height: 693 }, 'empresa', 'Clientes', mucho), sigue = page.getByRole('button', { name: 'Página siguiente de Clientes' })
  await sigue.click(); await sigue.click()
  const nombre = (await vistas(page.filas))[1]
  await page.filas.filter({ hasText: nombre }).filter({ visible: true }).first().click()
  for (const height of [700, 1100, 560, 900, 620, 1300, 580, 760, 693]) {
    await page.setViewportSize({ width: 1533, height })
    await cabe(page, `at ${height}`)
    assert.ok((await vistas(page.filas)).includes(nombre), `${nombre} is gone at ${height}`)
  }
  await page.setViewportSize({ width: 900, height: 693 }); await page.waitForTimeout(150)
  assert.deepEqual([(await vistas(page.filas)).length, (await vistas(page.filas)).includes(nombre)], [8, true], 'without room for two zones, eight as always')
  await page.setViewportSize({ width: 1533, height: 693 })
  await page.context().setOffline(true); await page.locator('.dd-netbar').first().waitFor()
  await cabe(page, 'with a notice')
  await page.context().setOffline(false); await page.locator('.dd-netbar').first().waitFor({ state: 'hidden' })
  while (await sigue.isEnabled()) await sigue.click()
  const fuera = await vistas(page.filas), quedan = await page.filas.count() - fuera.length
  page.tablas.profiles = page.tablas.profiles.filter((p) => !fuera.includes(p.nombre))
  await refrescar(page)
  await hasta(page, async () => await page.filas.count() === quedan)
  assert.deepEqual([await page.filas.count(), (await cabe(page, 'emptied')).n > 0], [quedan, true])
  await cierra(page)
})

test('D-4: the search finds anybody from any page, and does not move when nobody is called that', async () => {
  const page = await en({ width: 1533, height: 693 }, 'empresa', 'Clientes', mucho), caja = page.getByLabel('Buscar clientes'), sigue = page.getByRole('button', { name: 'Página siguiente de Clientes' })
  while (await sigue.isEnabled()) await sigue.click()
  const sitio = await caja.boundingBox()
  await caja.fill('Ana Torres')
  assert.equal((await vistas(page.filas))[0], 'Ana Torres')
  await cabe(page, 'a search')
  await abre(page, 'Ana Torres')
  await caja.fill('zzz')
  assert.equal(await page.det.locator('h2').innerText(), 'Ana Torres', 'the record that is open stays')
  assert.deepEqual([(await vistas(page.filas)).length, await page.getByText('Ningún cliente ni perro se llama así.').isVisible(), await caja.boundingBox()], [0, true, sitio])
  await caja.fill('')
  assert.ok((await cabe(page, 'all again')).n > 1)
  // Five clients already have it: a page can have fewer than that.
  const pocos = await en({ width: 1920, height: 1080 }, 'empresa', 'Clientes')
  assert.deepEqual([await pocos.getByLabel('Buscar clientes').isVisible(), (await vistas(pocos.filas)).length, await pocos.locator('.dd-lista > .dd-pags').isVisible()], [true, await pocos.filas.count(), false])
  await cabe(pocos, 'all of them')
  await cierra(pocos); await cierra(page)
})

test('D-5: the unused invitations are in the window that invites, on the computer and on the phone, and only for the owner', async () => {
  for (const tamano of ['escritorio', 'telefono']) {
    const page = await en(tamano, 'empresa', 'Clientes', (t) => { mucho(t); invitados(t); t.invitaciones[0].email = `${'x'.repeat(80)}@example.com` }), hoja = page.getByRole('dialog')
    assert.equal(await page.getByText('Invitaciones sin usar').count(), 0)
    await boton(page, 'Invitar').click()
    const items = hoja.locator('.dd-cat-list > *').filter({ visible: true })
    assert.equal(await items.count(), 8)
    await boton(hoja, 'Página siguiente de Invitaciones sin usar').click()
    await hoja.getByRole('button', { name: 'Revocar invitación' }).filter({ visible: true }).first().click()
    assert.equal(await boton(hoja, 'Sí, revocar').count(), 1)
    assert.deepEqual(await defectos(page), [])
    await page.keyboard.press('Escape')
    await boton(page, 'Invitar').click()
    assert.equal(await boton(hoja, 'Sí, revocar').count(), 0, 'the question of before is not there')
    assert.equal(page.escrituras.length, 0)
    await cierra(page)
  }
  const page = await en('escritorio', 'empresa', 'Paseadores', invitados)
  await boton(page, 'Invitar').click()
  assert.equal(await page.getByRole('dialog').getByText('Invitaciones sin usar').count(), 0, 'whoever invites a walker does not see those of clients')
  await cierra(page)
})

test('D-7: it starts with nobody open and says what to do, by role; the menu and a client that leaves lead to it again', async () => {
  const page = await en({ width: 1533, height: 693 }, 'empresa', null, mucho)
  page.pedidos.splice(0)
  await ir(page, 'Clientes')
  const inicio = page.det.getByRole('heading', { name: 'Selecciona un cliente' }), marcadas = page.locator('.dd-lista [aria-current=true]')
  assert.deepEqual([await inicio.isVisible(), await marcadas.count(), leidas(page), await page.det.locator('.dd-guia-p').count()], [true, 0, [], 5])
  assert.doesNotMatch(await page.det.innerText(), /\+57|\$/)
  for (const [width, height] of [[1533, 693], [1024, 600], [1920, 950]]) {
    await page.setViewportSize({ width, height }); await page.waitForTimeout(100)
    assert.ok(await page.det.evaluate((d) => d.scrollHeight <= d.clientHeight), `it scrolls at ${width}x${height}`)
    assert.deepEqual(await defectos(page), [])
  }
  await abre(page, 'Carlos Medina')
  assert.deepEqual([await inicio.count(), await page.det.locator('h2').innerText(), await marcadas.count()], [0, 'Carlos Medina', 1])
  await ir(page, 'Clientes')
  assert.equal(await inicio.isVisible(), true)
  await abre(page, 'Carlos Medina')
  page.tablas.profiles = page.tablas.profiles.filter((p) => p.nombre !== 'Carlos Medina')
  await refrescar(page)
  await inicio.waitFor()
  await cierra(page)
  const oficina = await en('escritorio', 'oficina', 'Clientes')
  assert.doesNotMatch(await oficina.det.innerText(), /Invitar|WhatsApp|estado de cuenta|te debe/i)
  assert.match(await oficina.det.innerText(), /Su historial/)
  await cierra(oficina)
  const telefono = await en('telefono', 'empresa', 'Clientes')
  assert.deepEqual([await telefono.getByText('Selecciona un cliente').isVisible(), (await vistas(telefono.filas)).length], [false, 8])
  await abre(telefono, 'Ana Torres')
  assert.equal(await telefono.det.locator('h2').innerText(), 'Ana Torres')
  await cierra(telefono)
})

test('E-1 to E-4: with a slow network each part of the account is there in the next frame, and a change never leaves it blank', async () => {
  const page = await en('escritorio', 'empresa', 'Clientes'), cuenta = page.det.locator('.dd-cuenta'), pie = cuenta.locator('.dd-pags')
  await page.route(/\/(cobros|prestaciones)\?/, async (r) => { await new Promise((s) => setTimeout(s, 700)); await r.fallback() })
  page.pedidos.splice(0)
  // Touches a button and says what the next frame has: rows and places of rows that are still to come.
  const toque = (nombre) => boton(cuenta, nombre).evaluate(async (b) => {
    const c = b.closest('.dd-cuenta')
    b.click(); await new Promise(requestAnimationFrame)
    return [[...c.querySelectorAll('.dd-cat-item')].filter((f) => f.checkVisibility()).length, c.querySelectorAll('.skel-b').length]
  })
  await abre(page, 'Ana Torres')
  assert.deepEqual(await toque('Historial'), [0, 4], 'before it could come: the places of the rows, not a blank')
  await cuenta.locator('.dd-cat-item').first().waitFor()
  await hasta(page, () => leidas(page).length === 2)
  await page.waitForTimeout(200)
  for (const b of ['Pagos', 'Historial', 'Página siguiente de Estado de cuenta', 'Por cobrar', 'Pagos', 'Página siguiente de Estado de cuenta']) assert.deepEqual(await toque(b), [8, 0], b)
  assert.equal(leidas(page).length, 2, page.pedidos.join('\n'))
  // The third page reads the ones after it, before the arrow is touched again.
  await toque('Página siguiente de Estado de cuenta')
  await hasta(page, () => leidas(page).length === 3)
  await page.waitForTimeout(200)
  assert.deepEqual([await toque('Página siguiente de Estado de cuenta'), (await pie.innerText()).slice(0, 5)], [[8, 0], '25–32'])
  // Somebody else changes something: it is never blank, and the new one comes.
  await toque('Historial')
  const antes = await pie.innerText()
  await page.evaluate(() => { const c = document.querySelector('.dd-cuenta'); window.menos = 99; new MutationObserver(() => { window.menos = Math.min(window.menos, c.querySelectorAll('.dd-cat-item').length) }).observe(c, { childList: true, subtree: true }) })
  const suya = page.tablas.prestaciones.find((p) => p.estado === 'finalizado' && p.perro_id === page.tablas.perro_duenos.find((d) => d.dueno_id === id(2, 20)).perro_id)
  page.tablas.prestaciones = page.tablas.prestaciones.filter((p) => p !== suya)
  await refrescar(page)
  await hasta(page, async () => await pie.innerText() !== antes)
  assert.notEqual(await pie.innerText(), antes)
  assert.ok(await page.evaluate(() => window.menos) >= 7, 'the list was emptied')
  await cierra(page)
})

test('E-4: what was just charged is the first of the payments, with the payments already read', async () => {
  const page = await entrar(ui, 'escritorio', 'empresa', { responde: (rpc, d, t) => { if (rpc === 'cobro_marcar') Object.assign(t.cobros.find((c) => c.prestacion_id === d.p_prestacion), { cobrado: true, confirmado_at: '2026-09-15T15:00:00Z' }) } })
  const cuenta = page.locator('.dd-detalle .dd-cuenta'), pie = cuenta.locator('.dd-pags'), total = async () => +(await pie.innerText()).match(/de (\d+)$/)[1]
  await ir(page, 'Clientes'); await page.locator('.dd-lista .dd-fila').first().click()
  await boton(cuenta, 'Pagos').click(); await pie.waitFor()
  const antes = await total()
  await boton(cuenta, 'Por cobrar').click()
  await cuenta.locator('.dd-cobrar-btn').first().click()
  await boton(cuenta, 'Pagos').click()
  await hasta(page, async () => await total() === antes + 1)
  assert.equal(await total(), antes + 1)
  await cierra(page)
})

// Laura looks up who owes by the dog, charges, and sees it in the payments.
test('C-1, C-2 and C-3: by the name of the dog to the account of its owner, in both portals', async () => {
  for (const [quien, clientes, perro, cliente] of [['empresa', 'Clientes', 'Coco', 'Marta Lucía Rincón'], ['independiente', 'Perfil/Clientes', 'Thor', 'Tomás Gil']]) {
    const page = await en('escritorio', quien, clientes, (t) => { for (let i = 0; i < 9; i++) for (const n of [1, 2]) t.profiles.push({ ...t.profiles.find((p) => p.rol === 'cliente' && p.negocio_id === id(1, n)), id: id(2, 500 + i * 2 + n), nombre: `Zoe ${i}` }) })
    await page.getByLabel('Buscar clientes').fill(perro)
    assert.deepEqual(await vistas(page.filas), [cliente])
    assert.match(await page.filas.first().innerText(), /\$/)
    await page.filas.first().click()
    const dueno = page.tablas.profiles.find((p) => p.nombre === cliente).id, suyos = page.tablas.perro_duenos.filter((d) => d.dueno_id === dueno).map((d) => d.perro_id)
    const de = (f) => page.tablas.cobros.filter((c) => suyos.includes(c.prestaciones.perro_id) && c.cobrable && f(c))
    const debe = de((c) => !c.cobrado && c.prestaciones.estado === 'finalizado'), cuenta = page.det.locator('.dd-cuenta'), items = cuenta.locator('.dd-cat-item')
    assert.match(await cuenta.innerText(), new RegExp(`Por cobrar: \\$\\s?${String(debe.reduce((t, c) => t + c.precio_aplicado, 0)).replace(/\B(?=(\d{3})+$)/g, '.')}`))
    assert.equal(await items.count(), debe.length)
    // The history and the payments are read as the record opens; touching them asks for nothing.
    await hasta(page, () => leidas(page).some((p) => p.includes('/cobros') && suyos.every((s) => p.includes(s))))
    const yaLeidas = leidas(page).length
    await boton(cuenta, 'Pagos').click()
    await items.first().waitFor()
    const pagados = de((c) => c.cobrado).length
    assert.deepEqual([leidas(page).length - yaLeidas, await items.count(), await cuenta.locator('.dd-pags').innerText()], [0, Math.min(8, pagados), `1–8 de ${pagados}`])
    assert.match(await items.first().innerText(), /Pagado el/)
    await boton(cuenta, 'Página siguiente de Estado de cuenta').click()
    await hasta(page, async () => (await cuenta.locator('[aria-busy=true]').count()) === 0)
    assert.match(await cuenta.locator('.dd-pags').innerText(), new RegExp(`^9–${Math.min(16, pagados)} de ${pagados}$`))
    await boton(cuenta, 'Historial').click()
    await cuenta.locator('.dd-est').first().waitFor()
    assert.match(await items.first().innerText(), quien === 'empresa' ? /Coco · .*(Santiago Ríos|Valentina Mora|Julián Peña)[^]*(Finalizado|En curso)/ : /(Canela|Thor) · .*Camilo Rojas/)
    // Another record starts by what is to be charged.
    await page.getByLabel('Buscar clientes').fill('')
    await page.filas.first().click()
    assert.equal(await boton(cuenta, 'Por cobrar').getAttribute('aria-pressed'), 'true')
    await abre(page, cliente)
    await boton(cuenta, 'Por cobrar').click()
    const n = await items.count()
    await items.first().getByRole('button').click()
    await hasta(page, () => page.escrituras.length)
    assert.deepEqual([page.escrituras.map((e) => [e.rpc, Object.values(e.datos)]), await items.count()], [[['cobro_marcar', [debe.sort((a, b) => a.prestaciones.fecha < b.prestaciones.fecha ? -1 : 1)[0].prestacion_id]]], n - 1])
    for (const [b, ext] of [['CSV', 'csv'], ['Excel', 'xlsx']]) {
      const [archivo] = await Promise.all([page.waitForEvent('download'), boton(cuenta, b).click()])
      assert.equal(archivo.suggestedFilename(), `estado-de-cuenta-${cliente.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replaceAll(' ', '-')}.${ext}`)
    }
    assert.deepEqual(await defectos(page), [])
    await cierra(page)
  }
})

test('C-3: Reportes says who owes, the largest first, and opens the record; who is no longer a client, a window', async () => {
  const page = await en('escritorio', 'empresa', 'Reportes', (t) => {
    const coco = t.perros.find((p) => p.nombre === 'Coco')
    t.perros = t.perros.filter((p) => p !== coco); t.perro_duenos = t.perro_duenos.filter((d) => d.perro_id !== coco.id)
  })
  const filas = page.locator('.dd-bloque').filter({ hasText: 'Pendientes de cobro' }).locator('.dd-fila'), montos = (await filas.locator('.dd-emp-monto').allInnerTexts()).map((m) => +m.replace(/\D/g, ''))
  assert.deepEqual(montos, [...montos].sort((a, b) => b - a))
  assert.equal(`$ ${montos.reduce((a, b) => a + b).toLocaleString('es-CO')}`, (await page.getByRole('heading', { name: /Pendientes de cobro/ }).innerText()).split(' · ')[1].replace(/\s/g, ' '))
  assert.equal(await page.locator('.dd-cobrar-btn').count(), 0)
  await filas.filter({ hasText: 'Coco' }).click()
  const hoja = page.getByRole('dialog')
  assert.match(await hoja.innerText(), /Estado de cuenta — Coco[^]*Ya no está en tu negocio/)
  await hoja.locator('.dd-cobrar-btn').first().click()
  await hasta(page, () => page.escrituras.length)
  assert.equal(page.escrituras[0].rpc, 'cobro_marcar')
  await page.keyboard.press('Escape')
  await filas.filter({ hasText: 'Isabel Cano' }).click()
  assert.deepEqual([await page.locator('.dd-side .dd-on').innerText(), await page.det.locator('h2').innerText()], ['Clientes', 'Isabel Cano'])
  await cierra(page)
})

test('C-4: a co-owner has no account, and the dog leads to the one of its owner', async () => {
  const page = await en('escritorio', 'empresa', 'Clientes', (t) => { const [d] = t.perro_duenos; t.perro_duenos = t.perro_duenos.filter((x) => x.dueno_id !== id(2, 24)); t.perro_duenos.push({ ...d, id: id(8, 900), dueno_id: id(2, 24), rol: 'co', profiles: { nombre: 'Marta Lucía Rincón' } }) })
  await abre(page, 'Marta Lucía')
  assert.match(await page.det.innerText(), /Es co-dueño[^]*Todo al día/)
  await page.det.locator('.dd-emp-dos .dd-fila').click()
  assert.match(await page.det.innerText(), /Rocky[^]*Ana Torres\s*Dueño principal[^]*Marta Lucía Rincón\s*Co-dueño[^]*Estado de cuenta[^]*Historial/)
  await cierra(page)
})

test('who sees what: the office without finances, with them, and the walker of a company', async () => {
  const oficina = await en('escritorio', 'oficina', 'Clientes')
  await abre(oficina, 'Isabel Cano')
  assert.deepEqual(await oficina.det.locator('.dd-emp-dos .nm').allInnerTexts(), ['Max', 'Toby'])
  await boton(oficina.det, 'Ver historial').click()
  await oficina.det.locator('.dd-cuenta .dd-cat-item').first().waitFor()
  assert.doesNotMatch(await oficina.locator('.dd-content').innerText(), /\$|\+57|Por cobrar|Pagos|CSV|Dar de baja/)
  assert.equal(oficina.pedidos.some((p) => p.includes('/cobros?')), false)
  await cierra(oficina)
  const finanzas = await en('escritorio', 'oficina', 'Clientes', (t) => { t.rpc = { has_finanzas: true } })
  await abre(finanzas, 'Marta Lucía')
  assert.match(await finanzas.det.innerText(), /Por cobrar: \$[^]*Cobrado/)
  assert.doesNotMatch(await finanzas.det.innerText(), /\+57|Dar de baja/)
  await cierra(finanzas)
  const paseador = await en('escritorio', 'paseador', 'Perros')
  await boton(paseador.det, 'Ver historial').click()
  await paseador.det.locator('.dd-cuenta .dd-cat-item').first().waitFor()
  assert.doesNotMatch(await paseador.det.innerText(), /\$|Pagos|Por cobrar|Dueños/)
  await cierra(paseador)
})

test('what could not be read is said, and an account is not drawn as paid', async () => {
  const page = await en('escritorio', 'empresa', 'Clientes', (t) => { t.cobros = undefined; t.prestaciones_ = t.prestaciones })
  const cuenta = page.det.locator('.dd-cuenta')
  await abre(page, 'Ana Torres')
  assert.doesNotMatch(await cuenta.innerText(), /Todo al día|\$/)
  assert.equal(await boton(cuenta, 'Reintentar').count(), 1)
  await boton(cuenta, 'Pagos').click()
  await hasta(page, () => cuenta.getByRole('alert').count())
  assert.doesNotMatch(await cuenta.innerText(), /Aún no hay pagos/)
  await page.context().close()
})
})
