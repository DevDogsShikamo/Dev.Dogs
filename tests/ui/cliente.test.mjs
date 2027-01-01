// The client's portal (docs/sdd/TASK-047.md): every action of the annex in its place, saving what it saved before, and what
// may not go wrong with it. The invented business of _portales.mjs: Ana has Rocky and Nala; it is Tuesday, 10:20.
import { describe, test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { abrir } from './_fotos.mjs'
import { ANCHOS, HOY, defectos, entrar, ir, llamado, refrescar } from './_portales.mjs'

let ui
before(async () => { ui = await abrir() }, { timeout: 60_000 })
after(() => ui?.cerrar())

const MANANA = '2026-09-16', MISMOS = { timeout: 90_000 }
const POLITICAS = [{ version: 3, vigente: true, publicada_at: '2026-08-01T12:00:00Z', secciones: [{ clave: 'cancelacion', titulo: 'Cancelaciones', texto: 'Con dos horas de aviso.' }] }]
const botones = (donde, name) => donde.getByRole('button', { name: llamado(name) })
const pulsar = (donde, name) => botones(donde, name).filter({ visible: true }).first().click()
const hoja = (page) => page.getByRole('dialog').last()
const resumen = (page) => hoja(page).locator('.dd-hoja-res').innerText()
const marcado = (page) => hoja(page).locator('.dd-gchip[aria-pressed=true]').allInnerTexts()
const mio = (t, nombre) => t.perros.find((p) => p.nombre === nombre).id
const paseos = (t, nombre, si = () => true) => t.prestaciones.filter((p) => p.perro_id === mio(t, nombre) && si(p))
// The last thing the app tried to save.
const guardado = async (page, que) => { await page.waitForTimeout(150); const e = page.escrituras.at(-1); assert.ok(e, `${que}: nothing was sent`); return [e.rpc ?? e.tabla, e.datos] }

// A signed-in client in one section; `lista`, `filas` and `ficha` are the zones of that section.
async function en(tamano, seccion, opciones) {
  const page = await entrar(ui, tamano, 'cliente', opciones)
  if (seccion !== 'Inicio') await ir(page, seccion)
  return Object.assign(page, { filas: page.locator('.dd-lista .dd-fila'), ficha: page.locator('.dd-detalle'), lema: page.locator('.dd-lema') })
}
const cerrar = async (page, errores = 0) => { assert.equal(page.errores.length, errores, page.errores.join('\n')); await page.context().close() }
// Each section, and the detail or the sheet to open in it.
async function abreFicha(page, texto) {
  await page.filas.filter({ hasText: texto }).first().click()
  await page.ficha.filter({ visible: true }).waitFor()
}

describe('client: what is next', { concurrency: 3 }, () => {
  test('the card says the next walk, how much of today is done, and opens it in the Agenda', MISMOS, async () => {
    for (const tamano of ['telefono', 'escritorio']) {
      const page = await en(tamano, 'Inicio')
      assert.match(await page.lema.innerText(), /Hoy 15:00[\s\S]*Nala · Paseo grupal[\s\S]*1 de 2/, tamano)
      await pulsar(page.lema, 'Ver en la agenda')
      assert.match(await page.ficha.innerText(), /Hoy 15:00[\s\S]*Nala · Paseo grupal[\s\S]*Programado/, tamano)
      // On the phone the focus is in what opened, and Back closes it.
      if (tamano === 'telefono') {
        assert.equal(await page.evaluate(() => document.activeElement.getAttribute('aria-label')), 'Volver a la lista')
        await page.goBack()
        await page.waitForTimeout(250)
        assert.equal(await page.ficha.isVisible(), false)
      }
      await cerrar(page)
    }
  })

  test('next is really next: not a walk whose hour went by, nor a product, nor a cancelled one', MISMOS, async () => {
    const page = await en('escritorio', 'Inicio', { cambia: (t) => {
      paseos(t, 'Nala', (p) => p.fecha === HOY).forEach((p) => { p.detalle.hora = '09:00' })
      paseos(t, 'Rocky', (p) => p.fecha === HOY).forEach((p) => { p.estado = 'cancelado' })
      const uno = paseos(t, 'Nala', (p) => p.fecha === MANANA)[0]
      t.prestaciones.push({ ...uno, id: uno.id.replace(/^0+6/, '00000066'), fecha: HOY, tipo: 'comida', detalle: { cantidad: 1 }, servicios: { nombre: 'Concentrado' } })
    } })
    assert.match(await page.lema.innerText(), /Mañana 08:00[\s\S]*Rocky · Paseo grupal/)
    assert.equal(await page.lema.locator('.dd-avance').count(), 0, 'one walk today: no bar')
    assert.equal(await page.locator('.dd-inicio-main').getByText('Concentrado').count(), 0)
    await cerrar(page)
  })

  test('the walk that is out goes first, and two dogs that go together are in one card', MISMOS, async () => {
    const page = await en('escritorio', 'Inicio', { cambia: (t) => { paseos(t, 'Nala', (p) => p.fecha === HOY).forEach((p) => { p.estado = 'en_curso'; p.detalle = { hora: '10:00', hora_recibido: '10:05' } }) } })
    assert.match(await page.lema.innerText(), /En curso[\s\S]*Hoy 10:00[\s\S]*Nala · Paseo grupal[\s\S]*Recibido 10:05/)
    // The business finishes it and Rocky joins Nala tomorrow.
    paseos(page.tablas, 'Nala', (p) => p.fecha === HOY).forEach((p) => { p.estado = 'finalizado' })
    page.tablas.prestaciones = page.tablas.prestaciones.filter((p) => !(p.fecha === MANANA && p.perro_id === mio(page.tablas, 'Rocky')))
    const uno = paseos(page.tablas, 'Nala', (p) => p.fecha === MANANA)[0]
    page.tablas.prestaciones.push({ ...uno, id: uno.id.replace(/^0+6/, '00000067'), perro_id: mio(page.tablas, 'Rocky'), perros: page.tablas.perros.find((p) => p.nombre === 'Rocky') })
    await refrescar(page)
    assert.match(await page.lema.innerText(), /Mañana 15:00[\s\S]*Nala, Rocky · Paseo grupal/)
    assert.deepEqual([await page.lema.count(), await page.lema.locator('.dd-cara').count()], [1, 2])
    await cerrar(page)
  })

  test('nothing coming invites to reserve; without a dog, to register it', MISMOS, async () => {
    const page = await en('telefono', 'Inicio', { cambia: (t) => { t.prestaciones = t.prestaciones.filter((p) => p.fecha < HOY) } })
    await pulsar(page.lema, 'Reservar')
    assert.ok(await page.getByRole('heading', { name: 'Reservar' }).isVisible())
    page.tablas.perro_duenos = []
    await ir(page, 'Inicio')
    await refrescar(page)
    await pulsar(page.lema, 'Registrar perro')
    await hoja(page).getByRole('heading', { name: 'Registrar perro' }).waitFor()
    await cerrar(page)
  })

  test('the week: seven days from today with how many walks; a day shows its walks and one opens in the Agenda', MISMOS, async () => {
    const page = await en('telefono', 'Inicio', { cambia: (t) => { paseos(t, 'Nala', (p) => p.fecha === MANANA).forEach((p) => { p.estado = 'cancelado' }) } })
    const dias = page.locator('.dd-semana .dd-dia'), filas = page.locator('.dd-inicio-main .dd-fila')
    assert.deepEqual(await dias.evaluateAll((l) => l.map((d) => d.getAttribute('aria-label'))), ['Martes 15 de septiembre: 2 paseos', 'Miércoles 16 de septiembre: 2 paseos', 'Jueves 17 de septiembre: 2 paseos', 'Viernes 18 de septiembre: 2 paseos', 'Sábado 19 de septiembre: 0 paseos', 'Domingo 20 de septiembre: 0 paseos', 'Lunes 21 de septiembre: 2 paseos'])
    assert.deepEqual(await filas.locator('.nm').allInnerTexts(), ['08:00 · Rocky', '15:00 · Nala'])
    const antes = page.pedidos.length
    await dias.nth(1).click()
    assert.equal(await dias.nth(1).getAttribute('aria-current'), 'true')
    // The cancelled one is not counted, and is there with its state.
    assert.deepEqual(await filas.locator('.nm').allInnerTexts(), ['08:00 · Rocky', '14:00 · Rocky', '15:00 · Nala'])
    assert.match(await filas.nth(2).innerText(), /Cancelado/)
    assert.equal(page.pedidos.length, antes, 'a day asks the server for nothing')
    await dias.nth(4).click()
    assert.ok(await page.getByText('Sin paseos este día.').isVisible())
    await dias.nth(1).click()
    await filas.nth(1).click()
    assert.match(await page.ficha.innerText(), /Mañana 14:00[\s\S]*Rocky · Baño y cepillado/)
    await cerrar(page)
  })

  test('what the business proposes: approve and reject', MISMOS, async () => {
    for (const [boton, p_aprobar] of [['Aprobar', true], ['Rechazar', false]]) {
      const page = await en('telefono', 'Inicio')
      const caja = page.getByRole('group', { name: 'Propuestas de tu negocio' })
      assert.match(await caja.innerText(), /Agendar Baño y cepillado para Nala el sábado 19 de septiembre a las 11:00/)
      await pulsar(caja, boton)
      const [rpc, datos] = await guardado(page, boton)
      assert.deepEqual([rpc, datos.p_aprobar, typeof datos.p_id], ['propuesta_responder', p_aprobar, 'string'])
      await cerrar(page)
    }
  })

  test('balance, dogs, reserve, last photos, news and Byte', MISMOS, async () => {
    const page = await en('escritorio', 'Inicio')
    assert.equal(await page.locator('.dd-isla').count(), 1)
    const lado = page.locator('.dd-inicio-lado')
    assert.match(await page.locator('.dd-saldo').innerText(), /Saldo pendiente\s+\$/)
    await pulsar(lado, /Ver estados de cuenta$/)
    assert.ok(await page.getByRole('heading', { name: 'Mis perros' }).isVisible())
    await ir(page, 'Inicio')
    await pulsar(lado, 'Nala')
    assert.equal(await page.ficha.locator('h2').innerText(), 'Nala')
    await ir(page, 'Inicio')
    await pulsar(lado, 'Reservar')
    assert.ok(await page.getByRole('heading', { name: 'Reservar' }).isVisible())
    await ir(page, 'Inicio')
    const fotos = lado.getByRole('button', { name: /^Ver el paseo de Rocky/ })
    assert.deepEqual([await fotos.count(), await fotos.first().getAttribute('aria-label')], [3, 'Ver el paseo de Rocky, Martes 15 de septiembre'], 'the latest first')
    await fotos.nth(1).click()
    assert.deepEqual([await page.ficha.locator('h2').innerText(), await page.ficha.locator('img.dd-paseo-foto').count()], ['Lun 14 sep 08:00', 1])
    await ir(page, 'Inicio')
    await pulsar(page, 'Novedades')
    await hoja(page).getByRole('button', { name: /Fotos del paseo de Rocky/ }).first().click()
    assert.deepEqual([await page.locator('.dd-cal-scrim').count(), await page.ficha.locator('h2').innerText()], [0, 'Hoy 08:00'])
    await cerrar(page)
  })
})

describe('client: my dogs', { concurrency: 3 }, () => {
  test('the detail says the next walk, plan, health, behaviour and notes; the walk opens in the Agenda', MISMOS, async () => {
    const page = await en('telefono', 'Mis perros', { cambia: (t) => { t.suscripciones[0].perro_id = mio(t, 'Rocky') } })
    await abreFicha(page, 'Rocky')
    const texto = await page.ficha.innerText()
    for (const algo of [/Labrador · Grande/, /Próximo paseo[\s\S]*Mañana 08:00[\s\S]*Paseo grupal/, /Plan\s+Paseo grupal/i, /Sin certificado de salud/, /Enérgico/, /Pasa primero el portón/]) assert.match(texto, algo)
    await page.ficha.locator('.dd-fila').click()
    assert.match(await page.ficha.innerText(), /Mañana 08:00[\s\S]*Rocky · Paseo grupal/)
    await cerrar(page)
  })

  test('register, edit and the statement with its two files', MISMOS, async () => {
    const page = await en('telefono', 'Mis perros')
    await pulsar(page, 'Registrar perro')
    await hoja(page).getByLabel(/^nombre$/i).fill('Kiko')
    await pulsar(hoja(page), 'Guardar perro')
    let [rpc, datos] = await guardado(page, 'Registrar')
    assert.deepEqual([rpc, datos.p_nombre], ['crear_mi_perro', 'Kiko'])
    await abreFicha(page, 'Nala')
    await pulsar(page.ficha, 'Editar')
    await hoja(page).getByLabel(/^raza$/i).fill('Pug')
    await pulsar(hoja(page), 'Guardar perro')
    ;[rpc, datos] = await guardado(page, 'Editar')
    assert.deepEqual([rpc, datos.p_perro, datos.p_nombre, datos.p_raza, datos.p_tamano], ['mi_perro_actualizar', mio(page.tablas, 'Nala'), 'Nala', 'Pug', 'mediano'])
    await pulsar(page.ficha, 'Estado de cuenta')
    assert.ok(await hoja(page).getByText('Este documento no es una factura electrónica.').isVisible())
    assert.ok(await hoja(page).getByText('Prestado por Patas al Parque').isVisible())
    for (const [boton, archivo] of [['CSV', /nala.*\.csv$/], ['Excel', /nala.*\.xls/]]) {
      const [baja] = await Promise.all([page.waitForEvent('download'), pulsar(hoja(page), boton)])
      assert.match(baja.suggestedFilename(), archivo)
    }
    await cerrar(page)
  })

  test('the sheet of a dog keeps its photo, its pickup point and removing one registered by mistake', MISMOS, async () => {
    const page = await en('escritorio', 'Mis perros', { cambia: (t) => { t.prestaciones = t.prestaciones.filter((p) => p.perro_id !== mio(t, 'Rocky')) } })
    const rocky = mio(page.tablas, 'Rocky')
    await page.context().grantPermissions(['geolocation'])
    await page.context().setGeolocation({ latitude: 4.7, longitude: -74.05, accuracy: 10 })
    await pulsar(page.ficha, 'Editar')
    await pulsar(hoja(page), 'Foto')
    assert.equal(await hoja(page).getByRole('button', { name: 'Cambiar foto' }).isVisible(), true)
    await pulsar(hoja(page), 'Quitar foto')
    assert.equal(page.pedidos.some((p) => p.startsWith('DELETE')), false, 'it asks first')
    await Promise.all([page.waitForRequest((r) => r.method() === 'DELETE' && r.url().endsWith(`/p/${rocky}`)), pulsar(hoja(page), 'Sí, quitar')])
    await pulsar(hoja(page), 'Recogida')
    await pulsar(hoja(page), 'Usar mi ubicación actual')
    await hoja(page).getByText(/Nueva ubicación: 4\.70000, -74\.05000/).waitFor()
    await pulsar(hoja(page), 'Guardar')
    let [rpc, datos] = await guardado(page, 'Guardar')
    assert.deepEqual([rpc, datos.p_perro, datos.p_lat], ['recogida_guardar', rocky, 4.7])
    const [mapa] = await Promise.all([page.waitForEvent('popup'), pulsar(hoja(page), 'Ver en el mapa')])
    await mapa.close()
    await pulsar(hoja(page), 'Quitar')
    await pulsar(hoja(page), 'Sí, quitar')
    ;[rpc, datos] = await guardado(page, 'Quitar')
    assert.deepEqual([rpc, datos.p_perro], ['recogida_borrar', rocky])
    await pulsar(hoja(page), 'Más')
    await pulsar(hoja(page), 'Eliminar perro')
    await pulsar(hoja(page), 'Sí, eliminar')
    await page.waitForTimeout(200)
    ;[rpc, datos] = await guardado(page, 'Eliminar perro')
    assert.deepEqual([rpc, datos.p_perro], ['mi_perro_eliminar', rocky])
    await cerrar(page)
  })
})

describe('client: windows', { concurrency: 3 }, () => {
  test('the four parts of a dog: the options do not move, what was typed or read stays, and each part works after coming back', MISMOS, async () => {
    for (const tamano of ['telefono', 'escritorio']) {
      const page = await en(tamano, 'Mis perros'), rocky = mio(page.tablas, 'Rocky')
      await page.context().grantPermissions(['geolocation'])
      await page.context().setGeolocation({ latitude: 4.7, longitude: -74.05, accuracy: 10 })
      const subidas = []
      await page.route((u) => u.pathname === `/p/${rocky}`, (r) => r.request().method() === 'PUT' ? (subidas.push(r.request().url()), r.fulfill({ status: 201, headers: { 'access-control-allow-origin': '*' } })) : r.fallback())
      await abreFicha(page, 'Rocky')
      await pulsar(page.ficha, 'Editar')
      const opciones = hoja(page).locator('.dd-cal-seg'), alto = async () => { await page.waitForTimeout(300); return Math.round((await opciones.boundingBox()).y) }
      assert.deepEqual([await opciones.getByRole('button').allInnerTexts(), await opciones.locator('[aria-pressed=true]').innerText()], [['Datos', 'Foto', 'Recogida', 'Más'], 'Datos'])
      const donde = await alto()
      await hoja(page).getByLabel('Raza').fill('Pug')
      await pulsar(hoja(page), 'Recogida')
      await pulsar(hoja(page), 'Usar mi ubicación actual')
      const leida = hoja(page).getByText(/Nueva ubicación: 4\.70000, -74\.05000/)
      await leida.waitFor()
      for (const parte of ['Foto', 'Más', 'Recogida']) { await pulsar(hoja(page), parte); assert.equal(await alto(), donde, `${tamano}, ${parte}`) }
      assert.ok(await leida.isVisible(), 'the reading was lost')
      await pulsar(hoja(page), 'Foto')
      await hoja(page).locator('.dd-fotoup input[type=file]').setInputFiles('public/login-hero.jpg')
      await page.getByText('Foto del perro actualizada').waitFor()
      assert.equal(subidas.length, 1)
      await pulsar(hoja(page), 'Datos')
      assert.equal(await hoja(page).getByLabel('Raza').inputValue(), 'Pug')
      await pulsar(hoja(page), 'Guardar perro')
      assert.deepEqual((({ p_perro, p_nombre, p_raza }) => [p_perro, p_nombre, p_raza])((await guardado(page, 'Editar'))[1]), [rocky, 'Rocky', 'Pug'])
      // Opened again, and for a new dog, it starts at the first part; a new dog has only that one.
      await pulsar(page.ficha, 'Editar')
      await pulsar(hoja(page), 'Más')
      await page.keyboard.press('Escape')
      await pulsar(page.ficha, 'Editar')
      assert.ok(await botones(hoja(page), 'Guardar perro').isVisible())
      await page.keyboard.press('Escape')
      if (tamano === 'telefono') await pulsar(page.ficha, 'Volver a la lista')
      await pulsar(page, 'Registrar perro')
      assert.equal(await opciones.count(), 0)
      await cerrar(page)
    }
  })

  test('what is chosen is marked and written in the foot, and the numbers are the ones that will be charged', MISMOS, async () => {
    const page = await en('escritorio', 'Reservar')
    await pulsar(page.ficha, 'Reservar')
    assert.equal(await resumen(page), 'Elige un perro\nPrestado por Patas al Parque')
    await pulsar(hoja(page), 'Rocky')
    await pulsar(hoja(page), 'Nala')
    assert.deepEqual([(await marcado(page)).map((t) => t.replace(/\s+/g, ' ')), await resumen(page)], [['N Nala'], 'Nala\nElige la fecha\nPrestado por Patas al Parque'])
    await hoja(page).getByLabel('Fecha').fill('2026-09-17')
    assert.match(await resumen(page), /^Nala · Jue 17 sep\n\$\s?20\.000\nPrestado por/)
    await page.keyboard.press('Escape'); await page.keyboard.press('Escape')
    await pulsar(page, 'Servicios')
    await pulsar(page.ficha, 'Pedir')
    await pulsar(hoja(page), 'Rocky')
    await hoja(page).getByLabel('Fecha').fill(MANANA)
    assert.match(await resumen(page), /^Rocky · Mañana\n\$\s?45\.000\nPrestado por/)
    await page.keyboard.press('Escape'); await page.keyboard.press('Escape')
    await ir(page, 'Tienda')
    // Whole units from 1 to 20 is what is bought, whatever was typed.
    for (const [puesto, dicho, enviado] of [['2', /2 unidades · \$\s?144\.000/, 2], ['50', /20 unidades/, 20], ['', /1 unidad · \$\s?72\.000/, 1], ['3.7', /3 unidades/, 3]]) {
      await pulsar(page.ficha, 'Comprar')
      await pulsar(hoja(page), 'Rocky')
      await hoja(page).getByLabel('Cantidad').fill(puesto)
      assert.match(await resumen(page), dicho, puesto)
      await pulsar(hoja(page), 'Confirmar compra')
      assert.equal((await guardado(page, 'Comprar'))[1].p_cantidad, enviado, puesto)
    }
    await ir(page, 'Mis perros')
    await pulsar(page.ficha, 'Estado de cuenta')
    const filas = await hoja(page).locator('.dd-fac-row:not(.dd-fac-head)').count()
    assert.match(await hoja(page).locator('.dd-cat-formhead').innerText(), new RegExp(`Estado de cuenta · Rocky\\s+Ana Torres · ${filas} servicios`))
    assert.match(await resumen(page), /^Total\n\$\s?500\.000\nPrestado por/)
    await cerrar(page)
  })

  test('no row of a phone looks chosen before it is touched', MISMOS, async () => {
    const page = await en('telefono', 'Inicio')
    for (const [seccion, luego] of [['Mis perros'], ['Reservar'], ['Reservar', 'Servicios'], ['Tienda'], ['Agenda'], ['Agenda', 'Anteriores']]) {
      await ir(page, seccion)
      if (luego) await pulsar(page, luego)
      const vistas = await page.filas.evaluateAll((l) => l.slice(0, 3).map((f) => [f, f.querySelector('.dd-ic, .dd-cara')].map((e) => { const s = getComputedStyle(e); return [s.backgroundColor, s.borderColor, s.color].join() }).join(' ')))
      assert.ok(vistas.length)
      assert.equal(new Set(vistas).size, 1, `${seccion} ${luego ?? ''}: ${vistas}`)
    }
    await cerrar(page)
  })
})

describe('client: reserve and buy', { concurrency: 3 }, () => {
  test('an outing, a service and a product: what it is, its price, who provides it, and the same booking', MISMOS, async () => {
    for (const tamano of ['telefono', 'escritorio']) {
      const page = await en(tamano, 'Reservar')
      const nala = mio(page.tablas, 'Nala')
      await abreFicha(page, 'Cedritos')
      for (const algo of [/Cedritos/, /15:00/, /Paseo grupal/, /60 min/, /\$\s?20\.000/, /Prestado por Patas al Parque/]) assert.match(await page.ficha.innerText(), algo)
      await pulsar(page.ficha, 'Reservar')
      assert.ok(await hoja(page).getByText('Prestado por Patas al Parque').isVisible())
      assert.ok(await botones(hoja(page), 'Confirmar reserva').isDisabled())
      await pulsar(hoja(page), 'Nala')
      assert.ok(await botones(hoja(page), 'Confirmar reserva').isDisabled(), 'without a date the sheet does not close')
      await hoja(page).locator('input[type=date]').fill(MANANA)
      await pulsar(hoja(page), 'Confirmar reserva')
      const g = page.tablas.grupos.find((x) => x.zona === 'Cedritos')
      assert.deepEqual(await guardado(page, 'Reservar'), ['reservar', { p_perro: nala, p_servicio: g.servicio_id, p_grupo: g.id, p_fecha: MANANA }])
      if (tamano === 'telefono') await pulsar(page.ficha, 'Volver a la lista')
      await pulsar(page, 'Servicios')
      await abreFicha(page, 'Baño y cepillado')
      for (const algo of [/Baño/, /\$\s?45\.000/, /Prestado por Patas al Parque/]) assert.match(await page.ficha.innerText(), algo)
      await pulsar(page.ficha, 'Pedir')
      await pulsar(hoja(page), 'Nala')
      await hoja(page).locator('input[type=date]').fill(MANANA)
      await pulsar(hoja(page), 'Confirmar')
      const s = page.tablas.servicios.find((x) => x.tipo === 'bano')
      assert.deepEqual(await guardado(page, 'Pedir'), ['reservar', { p_perro: nala, p_servicio: s.id, p_grupo: null, p_fecha: MANANA }])
      await ir(page, 'Tienda')
      await abreFicha(page, 'Concentrado adulto 3 kg')
      for (const algo of [/Comida/, /\$\s?72\.000/, /Prestado por Patas al Parque/]) assert.match(await page.ficha.innerText(), algo)
      await pulsar(page.ficha, 'Comprar')
      await pulsar(hoja(page), 'Nala')
      await hoja(page).locator('input[type=number]').fill('2')
      await pulsar(hoja(page), 'Confirmar compra')
      assert.deepEqual(await guardado(page, 'Comprar'), ['comprar_producto', { p_perro: nala, p_servicio: page.tablas.servicios.find((x) => x.tipo === 'comida').id, p_cantidad: 2 }])
      await cerrar(page)
    }
  })

  test('an outing without a service and a product are not offered; a list with nothing says so', MISMOS, async () => {
    const page = await en('escritorio', 'Reservar', { cambia: (t) => { t.grupos.find((g) => g.zona === 'Cedritos').servicio_id = null } })
    assert.equal(await page.filas.count(), 4)
    assert.equal(await page.filas.filter({ hasText: 'Cedritos' }).count(), 0)
    await pulsar(page, 'Servicios')
    assert.deepEqual(await page.filas.locator('.nm').allInnerTexts(), ['Baño y cepillado', 'Guardería de día'])
    page.tablas.servicios = []
    page.tablas.grupos = []
    await refrescar(page)
    for (const [s, titulo] of [['Reservar', 'Sin servicios'], ['Tienda', 'Sin productos']]) {
      await ir(page, s)
      assert.deepEqual([await page.locator('.dd-nada h2').innerText(), await page.ficha.count()], [titulo, 0])
    }
    await ir(page, 'Reservar')
    await pulsar(page, 'Salidas')
    assert.equal(await page.locator('.dd-nada h2').innerText(), 'Sin salidas')
    await cerrar(page)
  })
})

describe('client: the agenda', { concurrency: 3 }, () => {
  test('the coming walks by day and the past ones apart, the latest first', MISMOS, async () => {
    const page = await en('escritorio', 'Agenda')
    const dias = page.locator('.dd-lista h3:visible')
    assert.deepEqual((await dias.allInnerTexts()).slice(0, 4), ['Hoy', 'Mañana', 'Jue 17 sep', 'Vie 18 sep'])
    assert.equal(await page.ficha.locator('h2').innerText(), 'Hoy 15:00', 'the next one, without touching')
    assert.equal(await page.filas.filter({ hasText: 'Finalizado' }).count(), 0)
    await pulsar(page, 'Anteriores')
    assert.deepEqual((await dias.allInnerTexts()).slice(0, 3), ['Hoy', 'Lun 14 sep', 'Vie 11 sep'])
    assert.equal(await page.filas.filter({ hasText: 'Programado' }).count(), 0)
    assert.match(await page.ficha.innerText(), /Hoy 08:00[\s\S]*Rocky[\s\S]*Finalizado[\s\S]*Recibido\s+08:04[\s\S]*Entregado\s+09:07/i)
    await cerrar(page)
  })

  test('move and cancel: they ask, "No" sends nothing, and each one takes the walk on screen', MISMOS, async () => {
    for (const tamano of ['telefono', 'escritorio']) {
      const page = await en(tamano, 'Agenda')
      await page.filas.filter({ hasText: 'Nala' }).first().click()
      const p_prestacion = paseos(page.tablas, 'Nala', (p) => p.fecha === HOY)[0].id
      const mueve = page.getByRole('dialog', { name: 'Reprogramar la reserva' }), cancela = page.ficha.getByRole('group', { name: 'Confirmar la cancelación' })
      assert.ok(await page.ficha.getByText('Prestado por Patas al Parque').isVisible())
      await pulsar(page.ficha, 'Reprogramar')
      await pulsar(mueve, 'No')
      await pulsar(page.ficha, 'Cancelar')
      await pulsar(cancela, 'No')
      await pulsar(page.ficha, 'Cancelar')
      await pulsar(page.ficha, 'Reprogramar') // one question at a time
      assert.deepEqual([await cancela.count(), page.escrituras.length], [0, 0])
      assert.ok(await botones(mueve, 'Guardar nueva fecha').isDisabled())
      assert.equal(await resumen(page), 'Nala · Paseo grupal\nHoy')
      await mueve.getByLabel('Nueva fecha').fill('2026-09-24')
      assert.equal(await resumen(page), 'Nala · Paseo grupal\nHoy → Jue 24 sep')
      await pulsar(mueve, 'Guardar nueva fecha')
      assert.deepEqual(await guardado(page, 'Reprogramar'), ['reserva_reprogramar', { p_prestacion, p_fecha: '2026-09-24' }])
      await page.filas.filter({ hasText: 'Nala' }).first().click() // back on the list of the coming ones: the one that was open is cancelled
      await pulsar(page.ficha, 'Cancelar')
      await pulsar(cancela, 'Sí, cancelar')
      assert.deepEqual(await guardado(page, 'Cancelar'), ['reserva_cancelar', { p_id: p_prestacion }])
      await cerrar(page)
    }
  })

  test('Z-4: a question open for one walk is not asked for the next one touched, nor after leaving the section', MISMOS, async () => {
    const page = await en('escritorio', 'Agenda')
    const pregunta = page.ficha.getByRole('group')
    await page.filas.nth(1).click()
    await pulsar(page.ficha, 'Cancelar')
    assert.equal(await pregunta.count(), 1)
    await page.filas.nth(2).click()
    await page.filas.nth(1).click()
    assert.equal(await pregunta.count(), 0, 'another walk')
    await pulsar(page.ficha, 'Cancelar')
    await ir(page, 'Perfil')
    await ir(page, 'Agenda')
    await page.filas.nth(1).click()
    assert.equal(await pregunta.count(), 0, 'another section')
    // The window that moves a walk: the date typed for one is not kept for the next.
    await pulsar(page.ficha, 'Reprogramar')
    await hoja(page).getByLabel('Nueva fecha').fill('2026-09-24')
    await pulsar(hoja(page), 'No')
    await page.filas.nth(0).click()
    await pulsar(page.ficha, 'Reprogramar')
    assert.deepEqual([await hoja(page).getByLabel('Nueva fecha').inputValue(), await botones(hoja(page), 'Guardar nueva fecha').isDisabled(), await resumen(page)], ['', true, 'Nala · Paseo grupal\nHoy'])
    await pulsar(hoja(page), 'No')
    await cerrar(page)
  })

  test('Z-3: the open walk ends, or goes, while it is on screen', MISMOS, async () => {
    const page = await en('escritorio', 'Agenda')
    await page.filas.filter({ hasText: 'Nala' }).first().click()
    await pulsar(page.ficha, 'Cancelar')
    paseos(page.tablas, 'Nala', (p) => p.fecha === HOY).forEach((p) => { p.estado = 'finalizado'; p.detalle.hora_entrega = '16:07' })
    await refrescar(page)
    // It stays on screen, now among the past ones, with nothing to cancel.
    assert.match(await page.ficha.innerText(), /Hoy 15:00[\s\S]*Finalizado[\s\S]*Entregado\s+16:07/i)
    assert.deepEqual([await botones(page.ficha, 'Cancelar').count(), await botones(page.ficha, 'Sí, cancelar').count()], [0, 0])
    assert.match(await page.filas.and(page.locator('[aria-current=true]')).innerText(), /15:00 · Nala/)
    page.tablas.prestaciones = page.tablas.prestaciones.filter((p) => !(p.fecha === HOY && p.perro_id === mio(page.tablas, 'Nala')))
    await refrescar(page)
    assert.deepEqual([await page.ficha.locator('.dd-det-cuerpo').count(), /Nala · /.test(await page.ficha.innerText()) && /Hoy 15:00/.test(await page.ficha.innerText())], [1, false])
    page.tablas.prestaciones = []
    await refrescar(page)
    assert.deepEqual([await page.filas.count(), await page.ficha.count(), await page.locator('.dd-nada').count()], [0, 0, 1])
    await cerrar(page)
  })

  test('the photos of a walk, each with its report and its three reasons', MISMOS, async () => {
    const page = await en('telefono', 'Agenda')
    await pulsar(page, 'Anteriores')
    await page.filas.filter({ hasText: 'Rocky' }).first().click()
    const foto = page.ficha.locator('img.dd-paseo-foto')
    await foto.waitFor()
    assert.equal(await foto.getAttribute('alt'), 'Foto del paseo de Rocky')
    await pulsar(page.ficha, 'Reportar foto')
    await pulsar(page.ficha, 'Cancelar')
    assert.equal(page.escrituras.length, 0)
    for (const [boton, p_motivo] of [['Aparece una persona', 'aparece_persona'], ['Aparece un menor de edad', 'aparece_menor'], ['Otro motivo', 'otro']]) {
      await pulsar(page.ficha, 'Reportar foto')
      await pulsar(page.ficha, boton)
      const [rpc, datos] = await guardado(page, boton)
      assert.deepEqual([rpc, datos.p_motivo, typeof datos.p_foto], ['foto_reportar', p_motivo, 'string'])
    }
    await cerrar(page)
  })

  test('a walk cancelled, a no-show, one without an hour and a product read in words', MISMOS, async () => {
    const page = await en('escritorio', 'Agenda', { cambia: (t) => {
      const [a, b, c] = paseos(t, 'Nala', (p) => p.fecha > HOY)
      a.estado = 'cancelado'
      b.detalle = {}
      Object.assign(c, { tipo: 'comida', servicios: { nombre: 'Concentrado' }, detalle: { cantidad: 1 }, fecha: '2026-09-14', estado: 'finalizado' })
      paseos(t, 'Nala', (p) => p.fecha === '2026-09-14' && p.tipo === 'paseo').forEach((p) => { p.estado = 'no_asistio' })
    } })
    const sinHora = page.filas.filter({ has: page.locator('.nm', { hasText: /^Nala$/ }) })
    assert.equal(await sinHora.count(), 1)
    await sinHora.click()
    assert.equal(await page.ficha.locator('h2').innerText(), 'Jue 17 sep')
    await pulsar(page, 'Anteriores')
    for (const palabra of ['Cancelado', 'No asistió', 'Concentrado']) assert.ok(await page.filas.filter({ hasText: palabra }).count() > 0, palabra)
    await cerrar(page)
  })
})

describe('client: profile', { concurrency: 3 }, () => {
  test('the review: write, edit and remove', MISMOS, async () => {
    const page = await en('telefono', 'Perfil')
    await pulsar(page, 'Editar')
    await pulsar(hoja(page), '4 estrellas')
    await pulsar(hoja(page), 'Enviar reseña')
    let [rpc, datos] = await guardado(page, 'Editar')
    assert.deepEqual([rpc, datos.p_rating, datos.p_texto, datos.p_publicar_nombre], ['resena_guardar', 4, 'Rocky llega feliz y cansado. Siempre avisan a la hora.', true])
    await pulsar(page, 'Eliminar')
    const pregunta = page.getByRole('group', { name: 'Confirmar' })
    await pulsar(pregunta, 'Cancelar')
    await pulsar(page, 'Eliminar')
    // Z-4: leaving the section drops the question.
    await ir(page, 'Agenda')
    await ir(page, 'Perfil')
    assert.equal(await pregunta.count(), 0)
    await pulsar(page, 'Eliminar')
    await pulsar(pregunta, 'Sí, eliminar')
    ;[rpc] = await guardado(page, 'Eliminar')
    assert.equal(rpc, 'resena_borrar')
    page.tablas.resenas = []
    await refrescar(page)
    await pulsar(page, 'Dejar una reseña')
    await pulsar(hoja(page), '5 estrellas')
    await hoja(page).locator('textarea').fill('Todo muy bien con ellos.')
    await pulsar(hoja(page), 'Enviar reseña')
    ;[rpc, datos] = await guardado(page, 'Dejar una reseña')
    assert.deepEqual([rpc, datos.p_rating, datos.p_publicar_nombre], ['resena_guardar', 5, false])
    await cerrar(page)
  })

  test('the business, its WhatsApp and its policies; my data, the manual, leaving and signing out', MISMOS, async () => {
    const page = await en('escritorio', 'Perfil', { cambia: (t) => { t.negocio_politicas = POLITICAS } })
    for (const algo of ['Patas al Parque SAS', '900000000-0', 'Calle 100 # 10-10, Bogotá', 'hola@example.com']) assert.ok(await page.getByText(algo, { exact: true }).isVisible(), algo)
    await page.evaluate(() => { window.open = (u) => { window.abierto = u } })
    await pulsar(page, 'Escribir por WhatsApp')
    assert.equal(await page.evaluate(() => window.abierto), 'https://wa.me/573000000000')
    await pulsar(page, 'Ver las políticas')
    assert.ok(await hoja(page).getByText('Con dos horas de aviso.').isVisible())
    await pulsar(hoja(page), 'Cerrar las políticas')
    assert.deepEqual(await page.locator('.dd-content a').evaluateAll((l) => l.map((a) => a.getAttribute('href'))), ['/mis-datos', '/negocios', '/manual'])
    await pulsar(page, 'Salir del negocio')
    await pulsar(page.getByRole('group', { name: 'Confirmar la salida del negocio' }), 'Cancelar')
    await pulsar(page, 'Salir del negocio')
    await pulsar(page, 'Sí, salir del negocio')
    assert.equal((await guardado(page, 'Salir'))[0], 'miembro_salir')
    await page.waitForURL('**/login')
    await page.context().close()
    const otra = await en('telefono', 'Perfil')
    await pulsar(otra, 'Cerrar sesión')
    await otra.waitForURL('**/login')
    await otra.context().close()
  })
})

describe('client: what may not go wrong', { concurrency: 3 }, () => {
  test('Z-9: what could not be read is said in each place, and "Reintentar" reads it', MISMOS, async () => {
    let guarda
    const page = await en('escritorio', 'Inicio', { cambia: (t) => { guarda = t.prestaciones; delete t.prestaciones } }).catch(() => null)
    assert.ok(page, 'the home did not open')
    const dicho = () => page.getByRole('button', { name: 'Reintentar' }).count()
    assert.deepEqual([await page.lema.count(), await page.locator('.dd-semana').count(), await dicho()], [0, 0, 1])
    await ir(page, 'Agenda')
    assert.deepEqual([await page.ficha.count(), await page.locator('.dd-nada').count(), await dicho()], [0, 0, 1])
    await ir(page, 'Mis perros')
    assert.equal(await page.ficha.getByText('Sin paseos próximos').count(), 0)
    assert.equal(await page.ficha.getByRole('button', { name: 'Reintentar' }).count(), 1)
    page.tablas.prestaciones = guarda
    await pulsar(page, 'Reintentar')
    await page.waitForTimeout(400)
    assert.match(await page.ficha.innerText(), /Mañana 08:00/)
    await page.context().close()
  })

  test('Z-9: outings, services, review and legal data that did not arrive', MISMOS, async () => {
    const page = await en('escritorio', 'Reservar', { cambia: (t) => { delete t.grupos; delete t.servicios; delete t.resenas } })
    const mira = async () => [await page.ficha.count(), await page.locator('.dd-nada').count(), await page.getByRole('button', { name: 'Reintentar' }).count()]
    assert.deepEqual(await mira(), [0, 0, 1])
    await pulsar(page, 'Servicios')
    assert.deepEqual(await mira(), [0, 0, 1])
    await ir(page, 'Tienda')
    assert.deepEqual(await mira(), [0, 0, 1])
    await ir(page, 'Perfil')
    assert.equal(await botones(page, 'Dejar una reseña').count(), 0)
    await page.context().close()
  })

  // Each section with what it opens. `detalle` = its row; `luego` = what is opened from there.
  const PANTALLAS = [
    ['Inicio', [async (p) => pulsar(p, 'Novedades')]],
    ['Mis perros', [async (p) => p.filas.first().click(), async (p) => pulsar(p.ficha, 'Editar'), async (p) => pulsar(hoja(p), 'Foto'), async (p) => pulsar(hoja(p), 'Quitar foto'), async (p) => pulsar(hoja(p), 'Recogida'), async (p) => pulsar(hoja(p), 'Más')]],
    ['Mis perros', [async (p) => pulsar(p, 'Registrar perro')]],
    ['Mis perros', [async (p) => p.filas.first().click(), async (p) => pulsar(p.ficha, 'Estado de cuenta')]],
    ['Reservar', [async (p) => p.filas.first().click(), async (p) => pulsar(p.ficha, 'Reservar'), async (p) => pulsar(hoja(p), 'Nala'), async (p) => hoja(p).getByLabel('Fecha').fill(MANANA)]],
    ['Reservar', [async (p) => pulsar(p, 'Servicios'), async (p) => p.filas.first().click(), async (p) => pulsar(p.ficha, 'Pedir'), async (p) => pulsar(hoja(p), 'Nala')]],
    ['Tienda', [async (p) => p.filas.first().click(), async (p) => pulsar(p.ficha, 'Comprar'), async (p) => pulsar(hoja(p), 'Nala')]],
    ['Agenda', [async (p) => p.filas.first().click(), async (p) => pulsar(p.ficha, 'Cancelar'), async (p) => pulsar(p.ficha, 'Reprogramar')]],
    ['Agenda', [async (p) => pulsar(p, 'Anteriores'), async (p) => p.filas.first().click(), async (p) => pulsar(p.ficha, 'Reportar foto')]],
    ['Perfil', [async (p) => pulsar(p, 'Eliminar'), async (p) => pulsar(p, 'Salir del negocio'), async (p) => pulsar(p, 'Editar')]],
    ['Perfil', [async (p) => pulsar(p, 'Ver las políticas')]],
  ]
  for (const [width, height] of ANCHOS) {
    test(`Z-6, Z-7, Z-10, Z-11, V-6: every section, its detail and its windows at ${width}x${height}`, MISMOS, async () => {
      const page = await en({ width, height }, 'Inicio', { cambia: (t) => { t.negocio_politicas = POLITICAS } }), mal = []
      const mira = async (donde) => { for (const d of await defectos(page)) mal.push(`${donde}: ${d}`) }
      for (const [seccion, pasos] of PANTALLAS) {
        await ir(page, seccion)
        await mira(seccion)
        for (const [i, paso] of pasos.entries()) { await paso(page); await page.waitForTimeout(60); await mira(`${seccion}, step ${i + 1}`) }
        while (await page.locator('.dd-cal-scrim').count()) await page.keyboard.press('Escape')
      }
      assert.deepEqual([...new Set(mal)], [])
      await cerrar(page)
    })
  }

  test('the hour, the dog, the service and the product read in full in every list, from a small phone to a computer', MISMOS, async () => {
    const page = await en('telefono', 'Inicio'), cortado = []
    for (const width of [360, 390, 430, 768, 1024, 1280, 1440]) {
      await page.setViewportSize({ width, height: 800 })
      for (const pasos of [['Inicio'], ['Mis perros'], ['Reservar', 'Salidas'], ['Reservar', 'Servicios'], ['Tienda'], ['Agenda', 'Próximos'], ['Agenda', 'Anteriores']]) {
        await ir(page, pasos[0])
        if (pasos[1]) await pulsar(page, pasos[1])
        const textos = await page.locator('.dd-fila .nm, .dd-fila .meta').evaluateAll((l) => l.filter((e) => e.checkVisibility()).map((e) => [e.textContent, e.scrollWidth > e.clientWidth]))
        assert.ok(textos.length, `${width}, ${pasos}: no rows`)
        for (const [t, si] of textos) if (si) cortado.push(`${width}, ${pasos}: ${t}`)
      }
    }
    assert.deepEqual([...new Set(cortado)], [])
    await cerrar(page)
  })

  test('Z-5: long names, code in a name, ten dogs and 300 walks, at every width', MISMOS, async () => {
    const largo = 'Maximiliano'.repeat(10), malo = '<img src=x onerror="window.colado=1">'
    const page = await en('telefono', 'Inicio', { cambia: (t) => {
      const uno = t.perro_duenos[0], paseo = paseos(t, 'Rocky', (p) => p.fecha === MANANA)[0]
      t.perro_duenos = Array.from({ length: 10 }, (_, i) => { const id = uno.perro_id.slice(0, -3) + (500 + i), perros = { ...uno.perros, id, nombre: [largo, malo][i] ?? `Perro ${i}`, raza: i ? 'Criollo' : largo, tips: i ? null : largo, foto_at: null }; t.perros.push(perros); return { ...uno, id, perro_id: id, perros } })
      t.prestaciones = Array.from({ length: 300 }, (_, i) => { const d = t.perro_duenos[i % 10].perros; return { ...paseo, id: paseo.id.slice(0, -4) + (5000 + i), perro_id: d.id, perros: d, estado: i < 10 ? 'en_curso' : 'programado', fecha: new Date(Date.parse(`${HOY}T12:00:00Z`) + Math.floor(i / 10) * 864e5).toISOString().slice(0, 10), detalle: { hora: i % 10 < 5 ? '17:00' : '18:30' }, servicios: { nombre: i % 3 ? 'Paseo grupal' : largo } } })
      t.servicios.forEach((s) => { s.nombre = largo })
      t.grupos.forEach((g) => { g.zona = largo })
      t.resenas.forEach((r) => { r.texto = largo })
      t.negocio_identidad?.forEach((n) => { n.razon_social = largo })
    } })
    const mal = []
    for (const [width, height] of ANCHOS) {
      await page.setViewportSize({ width, height })
      for (const s of ['Inicio', 'Mis perros', 'Reservar', 'Tienda', 'Agenda', 'Perfil']) {
        await ir(page, s)
        for (const d of await defectos(page)) mal.push(`${width}, ${s}: ${d}`)
        // Ten dogs out together: the hour is not squeezed by their faces.
        if (s === 'Inicio') assert.ok(await page.lema.locator('h1').evaluate((h) => { const r = document.createRange(); r.selectNodeContents(h); return r.getClientRects().length === 1 }), `${width}: the hour in several lines`)
        if (!['Inicio', 'Perfil'].includes(s)) {
          await page.filas.first().click()
          for (const d of await defectos(page)) mal.push(`${width}, ${s}, detail: ${d}`)
          if (width >= 1024) assert.equal(await page.evaluate(() => document.scrollingElement.scrollHeight <= innerHeight + 1 && document.querySelector('.dd-content').scrollHeight <= document.querySelector('.dd-content').clientHeight + 1), true, `${width}, ${s}: the page scrolls`)
        }
      }
    }
    assert.deepEqual([...new Set(mal)], [])
    await ir(page, 'Agenda')
    assert.deepEqual([await page.filas.count(), await page.evaluate(() => window.colado)], [300, undefined])
    await cerrar(page)
  })
})
