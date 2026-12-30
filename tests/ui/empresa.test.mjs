// The portal of the business (docs/sdd/TASK-047.md), the owner and the office: every action of the annex is there and saves the
// same as before, and what is on screen holds with 0, 1 and 40 walkers, 300 dogs and data that did not arrive.
// By parts: `node --test --test-name-pattern="Inicio" tests/ui/empresa.test.mjs`.
import { describe, test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { abrir } from './_fotos.mjs'
import { ANCHOS, HOY, defectos, entrar, ir, llamado, refrescar } from './_portales.mjs'

let ui
before(async () => { ui = await abrir() }, { timeout: 60_000 })
after(() => ui?.cerrar())

const id = (tabla, n) => `${String(tabla).padStart(8, '0')}-0000-4000-8000-${String(n).padStart(12, '0')}`
const dia = (n) => new Date(Date.parse(`${HOY}T12:00:00Z`) + n * 864e5).toISOString().slice(0, 10)
const en = async (tamano, quien, seccion, cambia) => { const page = await entrar(ui, tamano, quien, { cambia }); if (seccion !== 'Inicio') await ir(page, seccion); return page }
const boton = (donde, name) => donde.getByRole('button', { name: llamado(name) })
const pulsa = (donde, name) => boton(donde, name).first().click()
const hay = async (donde, name) => await boton(donde, name).count() > 0
const hoja = (page) => page.getByRole('dialog').last()
const detalle = (page) => page.locator('.dd-detalle')
const fila = (page, texto) => page.locator('.dd-lista .dd-fila').filter({ hasText: texto }).first()
const titulo = (page) => detalle(page).locator('h2').innerText()
const seccion = (page) => page.locator('.dd-side .dd-lnk.dd-on').evaluate((b) => b.textContent.trim())
// What was saved since the last time it was asked.
const guardado = async (page, cuantas = 0) => { // at least that many, however busy the computer is
  for (let i = 0; i < 100 && page.escrituras.length < cuantas; i++) await page.waitForTimeout(50)
  await page.waitForTimeout(300)
  return page.escrituras.splice(0)
}
const bien = async (page) => { assert.deepEqual(page.errores, []); await page.context().close() }

// Forty walkers, 300 dogs, an outing of 12, names nobody expected and hours out of the usual.
const LARGO = 'Maximiliano'.repeat(9), MALO = '<img src=x onerror="window.colado=1">'
const grande = (t) => {
  const [uno, perro, dueno, paseo] = [t.profiles.find((p) => p.nombre === 'Santiago Ríos'), t.perros[0], t.perro_duenos[0], t.prestaciones.find((p) => p.fecha === HOY && p.estado === 'programado')]
  Object.assign(t.profiles.find((p) => p.nombre === 'Ana Torres'), { nombre: LARGO })
  for (let i = 0; i < 37; i++) t.profiles.push({ ...uno, id: id(2, 100 + i), nombre: i === 0 ? LARGO : i === 1 ? MALO : `Paseador ${i}` })
  for (let i = 0; i < 288; i++) {
    const p = { ...perro, id: id(3, 100 + i), nombre: i === 0 ? LARGO : i === 1 ? MALO : `Perro ${i}`, raza: i ? 'Criollo' : LARGO, foto_at: null }
    t.perros.push(p); t.perro_duenos.push({ ...dueno, id: id(8, 100 + i), perro_id: p.id, perros: p })
  }
  const otro = (n, hora, quien, dogs) => {
    const g = { ...t.grupos[0], id: id(4, 100 + n), nombre: n ? `Salida ${n}` : LARGO, zona: n ? 'Chicó' : LARGO, hora, cuidador_id: quien, grupo_membresias: [] }
    t.grupos.push(g)
    for (let i = 0; i < dogs; i++) {
      const p = t.perros.at(-1 - i - n * 12)
      g.grupo_membresias.push({ ...t.grupos[0].grupo_membresias[0], perro_id: p.id, perros: { nombre: p.nombre } })
      t.prestaciones.push({ ...paseo, id: id(6, 9000 + n * 20 + i), perro_id: p.id, perros: p, grupo_id: g.id, grupos: g, cuidador_id: quien, detalle: { ...paseo.detalle, hora } })
    }
  }
  otro(0, '05:30', id(2, 100), 12); otro(1, '21:30', id(2, 101), 1); otro(2, '08:00', uno.id, 2)
}
// Nothing wrong at any width, on what is on screen and with each layer open (`capas`: name -> what opens it; Escape closes).
async function mide(page, capas = {}) {
  const mal = []
  const anota = async (donde) => { for (const d of await defectos(page)) mal.push(`${donde}: ${d}`) }
  for (const [width, height] of ANCHOS) {
    await page.setViewportSize({ width, height })
    await page.waitForTimeout(60)
    await anota(`${width}x${height}`)
    for (const [nombre, abre] of Object.entries(capas)) {
      await abre(page)
      await page.waitForTimeout(80)
      await anota(`${width}x${height}, ${nombre}`)
      for (let n = 0; n < 4 && await page.locator('.dd-cal-scrim, .dd-detalle.abierta .dd-det-x:visible').count(); n++) { await page.keyboard.press('Escape'); await page.waitForTimeout(60) }
      if (await hay(detalle(page), 'Cancelar')) await pulsa(detalle(page), 'Cancelar')
    }
  }
  assert.deepEqual([...new Set(mal)], [])
  assert.equal(await page.evaluate(() => window.colado), undefined, 'a name ran as code')
}

describe('business portal', { concurrency: 3 }, () => {
// ---------------------------------------------------------------------------------------------------- Inicio
const nadie = (page) => page.getByRole('group', { name: 'Sin paseador' })
const bloque = (page, texto) => page.locator('.dd-tab-sal').filter({ hasText: texto })

test('Inicio, Z-1: the bell, the figures and the legal data to fill open where they did', async () => {
  const page = await en('escritorio', 'empresa', 'Inicio', (t) => { t.negocio_identidad = [] })
  await pulsa(page, 'Notificaciones')
  assert.equal(await hoja(page).getByText('Carlos Medina reservó un baño para Kira').isVisible(), true)
  await page.keyboard.press('Escape')
  for (const [texto, va] of [['3 Paseadores', 'Paseadores'], ['8 Clientes', 'Clientes'], ['12 Perros', 'Perros']]) {
    await page.locator('.dd-cifras').getByRole('button', { name: new RegExp(texto.replace(' ', '\\s*')) }).click()
    assert.equal(await seccion(page), va)
    await ir(page, 'Inicio')
  }
  await pulsa(page, /^Completa los datos legales/)
  assert.equal(await seccion(page), 'Perfil')
  await bien(page)
  const oficina = await en('escritorio', 'oficina', 'Inicio', (t) => { t.negocio_identidad = [] })
  assert.deepEqual([await oficina.locator('.dd-cifra').count(), await hay(oficina, /^Completa los datos legales/), await hay(oficina, 'Notificaciones')], [2, false, true])
  await bien(oficina)
})

test('Inicio, Z-1 and Z-12: what has nobody is there once, whatever week the agenda shows, and Asignar saves', async () => {
  for (const quien of ['empresa', 'oficina']) {
    const page = await en('escritorio', quien, 'Inicio')
    const son = () => nadie(page).locator('.dd-cat-item .nm').allInnerTexts()
    assert.deepEqual(await son(), ['Tarde Rosales', 'Baño y cepillado', 'Guardería de día'])
    const tablero = await page.locator('.dd-tab-sal').allInnerTexts()
    await ir(page, 'Agenda')
    await pulsa(page, 'Semana siguiente'); await pulsa(page, 'Semana siguiente')
    await page.waitForTimeout(400)
    await ir(page, 'Inicio')
    assert.deepEqual([await son(), await page.locator('.dd-tab-sal').allInnerTexts()], [['Tarde Rosales', 'Baño y cepillado', 'Guardería de día'], tablero])
    assert.match(await page.locator('.dd-lema').innerText(), /En curso ahora\s+2 salidas[^]*4 de 16 paseos listos/)
    // The server answers with what was saved: the outing and the booking are somebody's from then on.
    const son1 = page.tablas.prestaciones.filter((p) => p.grupo_id === id(4, 4)), bano = page.tablas.prestaciones.find((p) => p.tipo === 'bano')
    page.tablas.grupos[4].cuidador_id = id(2, 4); for (const p of son1) p.cuidador_id = id(2, 4)
    await pulsa(page, 'Asignar paseador a Tarde Rosales')
    await pulsa(hoja(page), 'Julián Peña')
    assert.deepEqual(await guardado(page), [{ rpc: 'grupo_asignar', datos: { p_grupo: id(4, 4), p_cuidador: id(2, 4) } }])
    assert.deepEqual(await son(), ['Baño y cepillado', 'Guardería de día'])
    bano.cuidador_id = id(2, 3)
    await pulsa(page, 'Asignar Baño y cepillado de Rocky')
    await pulsa(hoja(page), 'Valentina Mora')
    const [uno, ...mas] = await guardado(page)
    assert.deepEqual([uno.rpc, uno.datos.p_cuidador, mas], ['prestacion_asignar', id(2, 3), []])
    assert.deepEqual(await son(), ['Guardería de día'])
    await bien(page)
  }
})

test('Inicio: the board opens its outing in the agenda, and the phone comes back from it', async () => {
  const page = await en('escritorio', 'empresa', 'Inicio')
  await bloque(page, 'Tarde Cedritos').click()
  assert.deepEqual([await seccion(page), await titulo(page)], ['Agenda', 'Tarde Cedritos'])
  await bien(page)
  const tel = await en('telefono', 'empresa', 'Inicio')
  await bloque(tel, 'Tarde Cedritos').click()
  await tel.waitForTimeout(150)
  assert.equal(await detalle(tel).isVisible(), true)
  await tel.goBack()
  await tel.waitForTimeout(250)
  assert.deepEqual([await detalle(tel).isVisible(), await seccion(tel)], [false, 'Agenda'])
  await bien(tel)
})

test('Inicio, Z-5: two outings of a walker at the same hour, one before 6:00 and one at 21:30 are all in sight', async () => {
  const page = await en('escritorio', 'empresa', 'Inicio', grande)
  const cajas = await page.locator('.dd-tab-pista').evaluateAll((l) => l.map((p) => { const f = p.getBoundingClientRect(); return [...p.querySelectorAll('.dd-tab-sal')].map((b) => { const r = b.getBoundingClientRect(); return { x: r.left - f.left, y: r.top - f.top, w: r.width, h: r.height, sale: r.right > f.right + 1 || r.left < f.left - 1 || r.bottom > f.bottom + 1 } }) }))
  const pisa = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h
  assert.deepEqual(cajas.flatMap((l) => l.flatMap((a, i) => [...(a.sale ? [a] : []), ...l.slice(i + 1).filter((b) => pisa(a, b))])), [])
  assert.deepEqual([await bloque(page, '05:30').count(), await bloque(page, '21:30').count(), await bloque(page, '08:00').count()], [1, 1, 2])
  assert.match(await bloque(page, '05:30').innerText(), /12 perros/)
  await bien(page)
})

test('Inicio: a day with nothing, a purchase and a business that starts', async () => {
  const page = await en('escritorio', 'empresa', 'Inicio', (t) => { t.prestaciones = []; t.profiles = t.profiles.filter((p) => p.rol !== 'paseador'); t.grupos = [] })
  assert.deepEqual([await page.locator('.dd-tablero').count(), await page.locator('.dd-lema h1').innerText(), await page.locator('.dd-avance').count(), await nadie(page).getByText('No falta asignar nada.').isVisible()], [0, 'Hoy no hay salidas', 0, true])
  await bien(page)
  // What is bought has a date too, and it is not a walk.
  const compra = await en('escritorio', 'empresa', 'Inicio', (t) => { const c = t.servicios.find((s) => s.tipo === 'comida'); t.prestaciones.push({ ...t.prestaciones[0], id: id(6, 9999), fecha: HOY, estado: 'programado', tipo: 'comida', servicio_id: c.id, servicios: { nombre: c.nombre, duracion_min: 0 }, cuidador_id: null, grupo_id: null, grupos: null, detalle: {} }) })
  assert.match(await compra.locator('.dd-lema').innerText(), /4 de 16 paseos listos/)
  assert.deepEqual([await compra.locator('.dd-tab-sal').filter({ hasText: 'Concentrado' }).count(), await nadie(compra).getByText('Concentrado').count()], [0, 0])
  await ir(compra, 'Agenda')
  assert.equal(await fila(compra, 'Concentrado').count(), 1)
  await bien(compra)
})

test('Inicio, Z-9: what could not be read is said, and nothing is drawn as if there were none', async () => {
  const page = await entrar(ui, 'escritorio', 'empresa', {})
  page.tablas.prestaciones = undefined
  await page.reload()
  await page.getByRole('button', { name: 'Reintentar' }).first().waitFor()
  assert.deepEqual([await page.locator('.dd-tablero, .dd-nada, .dd-lema').count(), await page.getByText('No falta asignar nada.').count()], [0, 0])
  await page.context().close()
})

test('Inicio, Z-6: nothing wrong at any width, with 40 walkers', async () => {
  const page = await en('escritorio', 'empresa', 'Inicio', grande)
  await mide(page, { Asignar: (p) => nadie(p).getByRole('button', { name: /^Asignar/ }).first().click() })
  await bien(page)
})

// ---------------------------------------------------------------------------------------------------- Agenda
test('Agenda, Z-1: Ver ruta, Reprogramar and Asignar of the outing on screen', async () => {
  for (const quien of ['empresa', 'oficina']) {
    const page = await en('escritorio', quien, 'Agenda')
    assert.equal(await page.locator('.dd-dia.on').innerText().then((t) => t.split('\n')[1]), '15', 'today is chosen')
    await fila(page, 'Tarde Cedritos').click()
    await pulsa(detalle(page), 'Ver ruta')
    assert.equal(await hoja(page).getByText('Ruta · Tarde Cedritos 15:00').isVisible(), true)
    await page.keyboard.press('Escape')
    await pulsa(detalle(page), 'Reprogramar')
    await hoja(page).locator('input[type=date]').fill(dia(1))
    await hoja(page).getByRole('button', { name: /^Guardar|^Reprogramar/ }).last().click()
    assert.deepEqual(await guardado(page), [{ rpc: 'bloque_reprogramar', datos: { p_grupo: id(4, 3), p_fecha_old: HOY, p_fecha_new: dia(1), p_hora: '15:00', p_modo: 'hoy' } }])
    await pulsa(detalle(page), 'Asignar')
    await pulsa(hoja(page), 'Valentina Mora')
    assert.deepEqual(await guardado(page), [{ rpc: 'grupo_asignar', datos: { p_grupo: id(4, 3), p_cuidador: id(2, 3) } }])
    await page.locator('.dd-dia').nth(1).click()
    await fila(page, 'Baño y cepillado').click()
    assert.deepEqual([await hay(detalle(page), 'Ver ruta'), await hay(detalle(page), 'Reprogramar')], [false, false])
    await pulsa(detalle(page), 'Asignar')
    await pulsa(hoja(page), 'Julián Peña')
    const [una] = await guardado(page)
    assert.deepEqual([una.rpc, una.datos.p_cuidador], ['prestacion_asignar', id(2, 4)])
    await bien(page)
  }
})

test('Agenda, Z-1: the weeks, Proponer servicio and the days without service', async () => {
  const page = await en('escritorio', 'empresa', 'Agenda')
  await pulsa(page, 'Semana siguiente')
  await page.waitForTimeout(400)
  assert.match(await page.locator('.dd-cal-month').innerText(), /22 sep/)
  await boton(page.locator('.dd-lista'), 'Hoy').click()
  await page.waitForTimeout(400)
  await pulsa(page, 'Semana anterior')
  await page.waitForTimeout(400)
  assert.match(await page.locator('.dd-cal-month').innerText(), /8 sep/)
  assert.deepEqual([await hay(detalle(page), 'Reprogramar'), await hay(detalle(page), 'Asignar'), await hay(detalle(page), 'Ver ruta')], [false, false, true], 'a past day is not moved')
  await pulsa(page, 'Proponer servicio')
  const propone = hoja(page)
  await pulsa(propone, 'Kira'); await pulsa(propone, 'Baño y cepillado'); await propone.getByLabel('Fecha').fill(dia(5))
  await pulsa(propone, 'Enviar al cliente')
  const [una] = await guardado(page)
  assert.deepEqual([una.rpc, una.datos.p_perro, una.datos.p_servicio, una.datos.p_fecha], ['propuesta_crear', id(3, 2), id(5, 2), dia(5)])
  const cierres = page.getByRole('group', { name: 'Días sin servicio' })
  assert.equal(await boton(cierres, 'Agregar días sin servicio').isDisabled(), true)
  await cierres.getByLabel('Desde').fill('2026-12-24'); await cierres.getByLabel('Hasta').fill('2026-12-25'); await cierres.getByLabel('Motivo').fill('Navidad')
  await pulsa(cierres, 'Agregar días sin servicio')
  const alta = await guardado(page)
  assert.deepEqual([alta.length, JSON.stringify(alta[0].datos).match(/2026-12-2[45]|Navidad/g)], [1, ['2026-12-24', '2026-12-25', 'Navidad']])
  await cierres.getByRole('button', { name: 'Quitar días sin servicio' }).first().click()
  await pulsa(cierres, 'Sí, quitar')
  assert.equal((await guardado(page)).length, 1)
  await bien(page)
  const oficina = await en('escritorio', 'oficina', 'Agenda')
  assert.deepEqual([await oficina.getByText('Días sin servicio').count(), await hay(oficina, 'Proponer servicio')], [0, true])
  await bien(oficina)
})

test('Agenda, Z-2 and Z-3: changing asks for nothing, and the open one leaves', async () => {
  const page = await en('escritorio', 'empresa', 'Agenda')
  assert.equal(await titulo(page), 'Salida Chapinero', 'the one that is out')
  const antes = page.pedidos.length
  await fila(page, 'Tarde Cedritos').click()
  await page.locator('.dd-dia').nth(2).click()
  await fila(page, 'Salida Usaquén').click()
  assert.deepEqual([page.pedidos.slice(antes).filter((p) => !p.includes('foto')), await page.locator('.dd-lista .dd-fila[aria-current=true]').count()], [[], 1])
  await pulsa(detalle(page), 'Reprogramar')
  await page.keyboard.press('Escape')
  page.tablas.prestaciones = page.tablas.prestaciones.filter((p) => p.grupo_id !== id(4, 0))
  await refrescar(page)
  assert.deepEqual([await fila(page, 'Salida Usaquén').count(), await titulo(page), await detalle(page).locator('.dd-det-cuerpo').count()], [0, 'Salida Chapinero', 1])
  await bien(page)
  const tel = await en('telefono', 'empresa', 'Agenda')
  assert.equal(await hay(tel, 'Ver ruta'), false, 'the detail nobody opened is not there')
  await fila(tel, 'Tarde Rosales').click()
  tel.tablas.prestaciones = tel.tablas.prestaciones.filter((p) => p.grupo_id !== id(4, 4))
  await refrescar(tel)
  await detalle(tel).waitFor({ state: 'hidden' })
  await bien(tel)
})

test('Agenda, Z-9: a week that does not arrive has no detail and no empty drawing', async () => {
  const page = await en('escritorio', 'empresa', 'Agenda')
  page.tablas.prestaciones = undefined
  await pulsa(page, 'Semana siguiente')
  await page.waitForTimeout(500)
  assert.deepEqual([await page.locator('.dd-lista .dd-fila').count(), await page.locator('.dd-nada').count(), await detalle(page).count(), await hay(page, 'Reintentar')], [0, 0, 0, true])
  await page.context().close()
})

test('Agenda, Z-6: nothing wrong at any width, with an outing of 12 and its sheets', async () => {
  const page = await en('escritorio', 'empresa', 'Agenda', grande)
  const abre = (nombre) => async (p) => { await p.locator('.dd-lista .dd-fila').first().click(); if (nombre) await pulsa(detalle(p), nombre) }
  await mide(page, { detalle: abre(), Reprogramar: abre('Reprogramar'), Asignar: abre('Asignar'), Proponer: (p) => pulsa(p, 'Proponer servicio') })
  await bien(page)
})

// ---------------------------------------------------------------------------------------------------- Salidas
test('Salidas, Z-1: everything of an outing, for the owner and the office, and Agregar for the owner', async () => {
  for (const quien of ['empresa', 'oficina']) {
    const page = await en('escritorio', quien, 'Salidas'), d = detalle(page)
    assert.deepEqual(await page.locator('.dd-lista .dd-emp-hora').allInnerTexts(), ['08:00', '10:00', '10:00', '15:00', '16:30'])
    assert.match(await fila(page, 'Tarde Rosales').innerText(), /2 perros · Chicó\s+Sin paseador/)
    await fila(page, 'Salida Chicó').click()
    assert.equal(await d.locator('.dd-cara').count(), 4)
    await pulsa(d, 'Ver la ruta de hoy de Salida Chicó')
    assert.equal(await hoja(page).getByText('Ruta de hoy · Salida Chicó').isVisible(), true)
    await page.keyboard.press('Escape')
    await pulsa(d, 'Asignar paseador a Salida Chicó')
    await pulsa(hoja(page), 'Sin asignar')
    assert.deepEqual(await guardado(page), [{ rpc: 'grupo_asignar', datos: { p_grupo: id(4, 1), p_cuidador: null } }])
    await pulsa(d, /^Editar /)
    await hoja(page).getByPlaceholder('Salida Chapinero').fill('Salida Virrey')
    await pulsa(hoja(page), 'Guardar salida')
    const [edita] = await guardado(page)
    assert.deepEqual([edita.rpc ?? edita.tabla, /Salida Virrey/.test(JSON.stringify(edita.datos)), JSON.stringify(edita.datos).includes(id(4, 1))], ['grupo_actualizar', true, true])
    const kira = d.locator('.dd-cat-item').filter({ hasText: 'Kira' })
    await pulsa(kira, 'Cambiar días')
    await pulsa(hoja(page), 'Mover a otra salida')
    await hoja(page).getByRole('button', { name: /Tarde Cedritos/ }).click()
    await pulsa(hoja(page), 'Proponer el cambio')
    assert.deepEqual(await guardado(page), [{ rpc: 'propuesta_crear', datos: { p_tipo: 'mover', p_perro: id(3, 2), p_grupo: id(4, 3), p_modo: 'hoy', p_fecha: HOY } }])
    await pulsa(kira, 'Cambiar días')
    await pulsa(hoja(page), 'Guardar')
    assert.deepEqual(await guardado(page), [{ rpc: 'propuesta_crear', datos: { p_tipo: 'salida', p_perro: id(3, 2), p_grupo: id(4, 1), p_dias: [1, 2, 3, 4, 5] } }])
    await pulsa(kira, 'Quitar'); await pulsa(d, 'Sí, quitar')
    assert.deepEqual((await guardado(page)).map((e) => [e.rpc, e.datos.p_grupo, e.datos.p_perro]), [['grupo_quitar_perro', id(4, 1), id(3, 2)]])
    await pulsa(d, 'Agregar perro')
    await pulsa(hoja(page), 'Rocky')
    await pulsa(hoja(page), 'Guardar')
    assert.deepEqual(await guardado(page), [{ rpc: 'propuesta_crear', datos: { p_tipo: 'salida', p_perro: id(3, 0), p_grupo: id(4, 1), p_dias: null } }])
    await pulsa(d, 'Eliminar salida'); await pulsa(d, 'Sí, eliminar')
    assert.deepEqual((await guardado(page)).map((e) => [e.rpc, e.datos.p_grupo]), [['grupo_eliminar', id(4, 1)]])
    assert.equal(await hay(page, 'Agregar salida'), quien === 'empresa')
    if (quien === 'empresa') {
      await pulsa(page, 'Agregar salida')
      await hoja(page).getByPlaceholder('Salida Chapinero').fill('Salida nueva')
      await pulsa(hoja(page), 'Guardar salida')
      const [nueva] = await guardado(page)
      assert.deepEqual([nueva.tabla ?? nueva.rpc, nueva.datos.nombre ?? nueva.datos[0]?.nombre], ['grupos', 'Salida nueva'])
    }
    await bien(page)
  }
})

test('Salidas, Z-2 to Z-4: a question asked about one is not asked about the next, and the open one leaves', async () => {
  const page = await en('escritorio', 'empresa', 'Salidas'), d = detalle(page), antes = page.pedidos.length
  await fila(page, 'Tarde Cedritos').click()
  assert.deepEqual(page.pedidos.slice(antes).filter((p) => !p.includes('foto')), [])
  await pulsa(d, 'Eliminar salida')
  await fila(page, 'Salida Usaquén').click()
  assert.deepEqual([await hay(d, 'Sí, eliminar'), await titulo(page)], [false, 'Salida Usaquén'])
  await fila(page, 'Tarde Cedritos').click()
  assert.equal(await hay(d, 'Sí, eliminar'), false)
  page.tablas.grupos = page.tablas.grupos.filter((g) => g.nombre !== 'Tarde Cedritos')
  await refrescar(page)
  assert.deepEqual([await titulo(page), await d.locator('.dd-det-cuerpo').count()], ['Salida Usaquén', 1])
  page.tablas.grupos = []
  await refrescar(page)
  assert.deepEqual([await d.count(), await page.locator('.dd-nada').isVisible()], [0, true])
  await bien(page)
  const roto = await en('escritorio', 'empresa', 'Salidas', (t) => { delete t.grupos })
  assert.deepEqual([await detalle(roto).count(), await roto.locator('.dd-nada').count(), await hay(roto, 'Reintentar')], [0, 0, true])
  await roto.context().close()
})

test('Salidas, Z-6: nothing wrong at any width, with an outing of 12 and its sheets', async () => {
  const page = await en('escritorio', 'empresa', 'Salidas', grande)
  const abre = (nombre) => async (p) => { await p.locator('.dd-lista .dd-fila').first().click(); if (nombre) await detalle(p).getByRole('button', { name: nombre }).first().click() }
  await mide(page, { detalle: abre(), Editar: abre(/^Editar /), dias: abre('Cambiar días'), quitar: abre('Quitar'), eliminar: abre('Eliminar salida'), agregar: abre('Agregar perro') })
  await bien(page)
})

// ---------------------------------------------------------------------------------------------------- Paseadores y Clientes
// WhatsApp opens in another window: only where it goes.
const espiaVentana = (page) => page.evaluate(() => { window.abierto = []; window.open = (u) => { window.abierto.push(String(u)); return null } })
const ventanas = (page) => page.evaluate(() => window.abierto.splice(0))

test('Paseadores, Z-1: the owner writes, pays, verifies, invites and removes; the office only writes', async () => {
  const page = await en('escritorio', 'empresa', 'Paseadores'), d = detalle(page)
  await espiaVentana(page)
  await fila(page, 'Santiago Ríos').click()
  assert.match(await fila(page, 'Santiago Ríos').innerText(), /7 paseos hoy\s+Verificado/)
  assert.match(await d.innerText(), /\+57 300 000 0002[^]*1[.,]400[.,]000 al mes/)
  assert.deepEqual(await d.locator('.dd-det-sec .nm').allInnerTexts(), ['Salida Usaquén', 'Tarde Cedritos'])
  await pulsa(d, 'Escribir por WhatsApp a Santiago Ríos')
  assert.match((await ventanas(page))[0], /573000000002/)
  await pulsa(d, 'Editar salario de Santiago Ríos')
  await hoja(page).locator('input').fill('1500000')
  await hoja(page).getByRole('button', { name: /^Guardar/ }).click()
  assert.deepEqual(await guardado(page), [{ tabla: 'nomina', metodo: 'POST', datos: { user_id: id(2, 2), negocio_id: id(1, 1), salario_fijo: 1500000 } }])
  await pulsa(d, 'Quitar la verificación'); await pulsa(d, 'Sí, quitar')
  assert.deepEqual((await guardado(page)).map((e) => [e.rpc, Object.values(e.datos)]), [['paseador_verificar', [id(2, 2), false]]])
  await fila(page, 'Julián Peña').click()
  assert.match(await d.innerText(), /Sin registrar/i)
  await pulsa(d, 'Marcar como verificado por el negocio'); await pulsa(d, 'Sí, verificar')
  assert.deepEqual((await guardado(page)).map((e) => [e.rpc, Object.values(e.datos)]), [['paseador_verificar', [id(2, 4), true]]])
  await pulsa(d, 'Dar de baja'); await pulsa(d, 'Sí, dar de baja')
  assert.deepEqual((await guardado(page)).map((e) => [e.rpc, Object.values(e.datos)]), [['miembro_dar_de_baja', [id(2, 4)]]])
  await pulsa(page, 'Revocar invitación'); await pulsa(page, 'Sí, revocar')
  assert.equal((await guardado(page)).length, 1)
  await pulsa(page, 'Invitar')
  await hoja(page).locator('input').fill('otro@example.com')
  await hoja(page).getByRole('button', { name: /invitación|Crear|Generar/i }).last().click()
  assert.match(JSON.stringify(await guardado(page)), /otro@example\.com/)
  await d.locator('.dd-det-sec .dd-fila').first().click()
  assert.equal(await seccion(page), 'Agenda')
  await bien(page)
  const oficina = await en('escritorio', 'oficina', 'Paseadores')
  await fila(oficina, 'Santiago Ríos').click()
  assert.deepEqual(await detalle(oficina).locator('.dd-det-acts button, .dd-det-fin button').evaluateAll((l) => l.map((b) => b.getAttribute('aria-label'))), ['Escribir por WhatsApp a Santiago Ríos'])
  assert.deepEqual([await oficina.getByText(/al mes|salario/i).count(), await hay(oficina, 'Invitar'), await oficina.getByText('nuevo.paseador@example.com').count()], [0, false, 0])
  await bien(oficina)
})

test('Clientes, Z-1: the owner has the detail and the dogs; the office the names alone', async () => {
  const page = await en('escritorio', 'empresa', 'Clientes', (t) => { t.invitaciones[0].rol = 'cliente' }), d = detalle(page)
  await espiaVentana(page)
  await fila(page, 'Ana Torres').click()
  assert.match(await fila(page, 'Ana Torres').innerText(), /2 perros/)
  await pulsa(d, 'Escribir por WhatsApp a Ana Torres')
  assert.match((await ventanas(page))[0], /573000000020/)
  await pulsa(d, 'Dar de baja')
  await fila(page, 'Carlos Medina').click()
  assert.equal(await hay(d, 'Sí, dar de baja'), false, 'the question was about another')
  await pulsa(d, 'Dar de baja'); await pulsa(d, 'Sí, dar de baja')
  assert.deepEqual((await guardado(page)).map((e) => [e.rpc, Object.values(e.datos)]), [['miembro_dar_de_baja', [id(2, 21)]]])
  await pulsa(page, 'Revocar invitación'); await pulsa(page, 'Sí, revocar')
  assert.equal((await guardado(page)).length, 1)
  await pulsa(page, 'Invitar')
  assert.equal(await hoja(page).isVisible(), true)
  await page.keyboard.press('Escape')
  await d.getByRole('button', { name: /Kira/ }).click()
  assert.equal(await seccion(page), 'Perros')
  await ir(page, 'Clientes'); await fila(page, 'Ana Torres').click()
  assert.deepEqual(await d.locator('.dd-emp-dos .nm').allInnerTexts(), ['Nala', 'Rocky'], 'every dog of the person')
  await bien(page)
  const oficina = await en('escritorio', 'oficina', 'Clientes')
  assert.deepEqual([await oficina.locator('.dd-lista .dd-cat-item .nm').count(), await detalle(oficina).count(), await oficina.getByText('+57').count(), await oficina.locator('.dd-lista button').count(), await oficina.getByText('nuevo.paseador@example.com').count()], [8, 0, 0, 0, 0])
  await bien(oficina)
})

test('Paseadores and Clientes, Z-5 and Z-9: none, one, a search and what did not arrive', async () => {
  const page = await en('escritorio', 'empresa', 'Paseadores', (t) => { t.profiles = t.profiles.filter((p) => !['paseador', 'cliente'].includes(p.rol)); t.invitaciones = [] })
  assert.deepEqual([await detalle(page).count(), await page.locator('.dd-nada').innerText().then((t) => t.split('\n')[0])], [0, 'Sin paseadores'])
  await ir(page, 'Clientes')
  assert.deepEqual([await detalle(page).count(), await page.locator('.dd-nada').innerText().then((t) => t.split('\n')[0])], [0, 'Sin clientes'])
  await bien(page)
  const muchos = await en('escritorio', 'empresa', 'Paseadores', grande)
  await muchos.getByLabel('Buscar paseadores').fill('mora')
  assert.deepEqual([await muchos.locator('.dd-lista .dd-fila').count(), await titulo(muchos)], [1, 'Valentina Mora'])
  await muchos.getByLabel('Buscar paseadores').fill('zzz')
  assert.deepEqual([await muchos.locator('.dd-lista .dd-fila').count(), await detalle(muchos).count(), await muchos.getByText('Nadie se llama así.').isVisible()], [0, 0, true])
  await bien(muchos)
  const roto = await en('escritorio', 'empresa', 'Clientes', (t) => { delete t.perro_duenos })
  assert.equal(await hay(detalle(roto), 'Reintentar'), true, 'whose dogs are is not known')
  assert.equal(await roto.getByText('No tiene perros en el negocio').count(), 0)
  await roto.context().close()
})

test('Paseadores and Clientes, Z-6: nothing wrong at any width', async () => {
  const page = await en('escritorio', 'empresa', 'Paseadores', grande)
  const abre = (nombre) => async (p) => { await p.locator('.dd-lista .dd-fila').nth(3).click(); if (nombre) await detalle(p).getByRole('button', { name: nombre }).first().click() }
  const largo = async (p) => fila(p, LARGO).click()
  await mide(page, { largo, salario: abre(/^Editar salario/), baja: abre('Dar de baja'), invitar: (p) => pulsa(p, 'Invitar') })
  await ir(page, 'Clientes')
  await mide(page, { largo, baja: abre('Dar de baja') })
  await bien(page)
  const oficina = await en('escritorio', 'oficina', 'Clientes')
  await mide(oficina)
  await bien(oficina)
})

// ---------------------------------------------------------------------------------------------------- Perros
test('Perros, Z-1: the owner edits, relates, gives an owner and removes, always the dog on screen', async () => {
  const page = await en('escritorio', 'empresa', 'Perros'), d = detalle(page)
  await fila(page, 'Toby').click()
  assert.match(await d.innerText(), /Schnauzer · Pequeño[^]*Reactivo[^]*Salida Usaquén[^]*Isabel Cano[^]*Con cuidado/i)
  await pulsa(d, /^Editar (?!relación)/)
  const v = hoja(page)
  assert.deepEqual(await v.locator('.dd-cal-seg button').allInnerTexts(), ['Datos', 'Foto', 'Recogida', 'Dueños'])
  await v.locator('form input').first().fill('Tobías')
  await pulsa(v, 'Guardar perro')
  const [edita] = await guardado(page)
  assert.deepEqual([edita.tabla, edita.metodo, edita.datos.nombre], ['perros', 'PATCH', 'Tobías'])
  assert.match(page.pedidos.findLast((p) => p.startsWith('PATCH')), new RegExp(`id=eq.${id(3, 5)}`))
  await pulsa(d, 'Agregar relación')
  await pulsa(hoja(page), 'Rocky'); await pulsa(hoja(page), 'No se pueden ni ver')
  assert.match(await hoja(page).locator('.dd-hoja-res').innerText(), /Rocky\s+No se pueden ni ver/)
  await pulsa(hoja(page), 'Guardar relación')
  const relacion = await guardado(page, 2)
  assert.deepEqual([relacion.map((e) => e.datos.incompatibles.at(-1)).map((r) => [r.id, r.nivel]), page.pedidos.filter((p) => p.startsWith('PATCH')).slice(-2).map((p) => p.match(/eq\.([\w-]+)/)[1])], [[[id(3, 0), 'no_tolera'], [id(3, 5), 'no_tolera']], [id(3, 5), id(3, 0)]])
  await pulsa(d, 'Editar relación')
  assert.match(await hoja(page).locator('.dd-hoja-res').innerText(), /Max\s+Con cuidado/)
  await page.keyboard.press('Escape')
  await pulsa(d, 'Quitar relación'); await pulsa(d, 'Sí, quitar')
  assert.deepEqual([(await guardado(page, 2)).map((e) => e.datos), page.pedidos.filter((p) => p.startsWith('PATCH')).slice(-2).map((p) => p.match(/eq\.([\w-]+)/)[1])], [[{ incompatibles: [] }, { incompatibles: [] }], [id(3, 5), id(3, 4)]])
  await d.locator('.dd-rel-open', { hasText: 'Max' }).click()
  assert.equal(await titulo(page), 'Max')
  await pulsa(d, /^Editar (?!relación)/)
  await pulsa(hoja(page), 'Dueños')
  await pulsa(hoja(page).getByRole('group', { name: 'Dueño principal' }), 'Ana Torres')
  assert.match(JSON.stringify(await guardado(page)), new RegExp(`${id(3, 4)}.*${id(2, 20)}|${id(2, 20)}.*${id(3, 4)}`))
  await page.keyboard.press('Escape')
  await pulsa(d, 'Eliminar perro')
  await fila(page, 'Luna').click()
  assert.equal(await hay(d, 'Sí, eliminar'), false, 'the question was about another')
  await pulsa(page, 'Agregar perro')
  assert.deepEqual([await hoja(page).locator('.dd-cal-seg').count(), await hoja(page).locator('form input').first().inputValue()], [0, ''])
  await hoja(page).locator('form input').first().fill('Pipa')
  await pulsa(hoja(page), 'Guardar perro')
  assert.deepEqual((await guardado(page)).map((e) => [e.tabla, e.metodo, e.datos.nombre]), [['perros', 'POST', 'Pipa']])
  await d.getByRole('button', { name: /Salida Chicó/ }).click()
  assert.deepEqual([await seccion(page), await titulo(page)], ['Salidas', 'Salida Chicó'])
  await bien(page)
})

test('Perros, Z-1: the office keeps the photo and the pickup point, and nothing else', async () => {
  const page = await en('escritorio', 'oficina', 'Perros'), d = detalle(page)
  await fila(page, 'Rocky').click()
  assert.deepEqual([await hay(page, 'Agregar perro'), await hay(d, 'Eliminar perro'), await hay(d, 'Agregar relación'), await d.getByText('Dueños').count(), await d.getByText('Ana Torres').count()], [false, false, false, 0, 0])
  await pulsa(d, /^Editar (?!relación)/)
  const v = hoja(page)
  assert.deepEqual([await v.locator('.dd-cal-seg button').allInnerTexts(), await v.locator('form').count(), await v.getByText('Cambiar foto').isVisible()], [['Foto', 'Recogida'], 0, true])
  await pulsa(v, 'Quitar foto')
  assert.equal(await hay(v, 'Sí, quitar'), true)
  await pulsa(v, 'Cancelar')
  await pulsa(v, 'Recogida')
  await v.getByLabel('Nota para el paseador').fill('Torre 4')
  // What was typed is still there after going to another part and back.
  await pulsa(v, 'Foto'); await pulsa(v, 'Recogida')
  assert.equal(await v.getByLabel('Nota para el paseador').inputValue(), 'Torre 4')
  await pulsa(v, 'Guardar')
  assert.match(JSON.stringify(await guardado(page)), new RegExp(`${id(3, 0)}.*Torre 4|Torre 4.*${id(3, 0)}`))
  await page.keyboard.press('Escape')
  await pulsa(d, /^Editar (?!relación)/)
  assert.equal(await boton(hoja(page), 'Foto').getAttribute('aria-pressed'), 'true', 'it opens on its first part')
  await bien(page)
})

test('Perros, Z-3, Z-5 and Z-9: the search, the one that leaves and what did not arrive', async () => {
  const page = await en('escritorio', 'empresa', 'Perros', grande)
  assert.equal(await page.locator('.dd-lista .dd-fila').count(), 300)
  await page.getByLabel('Buscar perros').fill('beagle')
  assert.deepEqual([await page.locator('.dd-lista .dd-fila').count(), await titulo(page)], [1, 'Luna'])
  page.tablas.perros = page.tablas.perros.filter((p) => p.nombre !== 'Luna')
  await refrescar(page)
  assert.deepEqual([await page.locator('.dd-lista .dd-fila').count(), await detalle(page).count(), await page.getByText('Ningún perro coincide').isVisible()], [0, 0, true])
  await bien(page)
  for (const quien of ['empresa', 'oficina']) {
    const vacio = await en('telefono', quien, 'Perros', (t) => { t.perros = [] })
    assert.deepEqual([await detalle(vacio).count(), await vacio.locator('.dd-nada').isVisible(), await hay(vacio, 'Agregar perro')], [0, true, quien === 'empresa'])
    await bien(vacio)
  }
  const roto = await en('escritorio', 'empresa', 'Perros', (t) => { t.perros = undefined })
  assert.deepEqual([await detalle(roto).count(), await roto.locator('.dd-nada').count(), await hay(roto, 'Reintentar')], [0, 0, true])
  await roto.context().close()
})

test('Perros, Z-6: nothing wrong at any width, with 300 dogs and its windows', async () => {
  const page = await en('escritorio', 'empresa', 'Perros', (t) => { grande(t); t.perros = t.perros.slice(0, 12).concat(t.perros.slice(-60)) })
  const abre = (nombre, parte) => async (p) => { await fila(p, 'Toby').click(); if (nombre) await detalle(p).getByRole('button', { name: nombre }).first().click(); if (parte) await pulsa(hoja(p), parte) }
  await mide(page, { detalle: abre(), eliminar: abre('Eliminar perro'), relacion: abre('Agregar relación'), datos: abre(/^Editar (?!relación)/), foto: abre(/^Editar (?!relación)/, 'Foto') })
  await bien(page)
  const otra = await en('escritorio', 'empresa', 'Perros', (t) => { grande(t); t.perros = t.perros.slice(0, 17) })
  await mide(otra, { largo: async (p) => fila(p, LARGO).click(), recogida: abre(/^Editar (?!relación)/, 'Recogida'), duenos: abre(/^Editar (?!relación)/, 'Dueños') })
  await bien(otra)
})

// ---------------------------------------------------------------------------------------------------- Servicios, Reseñas, Incidentes
test('Servicios, Z-1: add, edit, remove, and the areas where the business works', async () => {
  const page = await en('escritorio', 'empresa', 'Servicios'), d = detalle(page)
  assert.match(await fila(page, 'Baño y cepillado').innerText(), /Baño · 90 min\s+\$\s?45[.,]000/)
  await fila(page, 'Paseo grupal').click()
  assert.equal(await d.locator('.dd-det-sec .dd-fila').count(), 5, 'the outings with this service')
  await pulsa(d, /^Editar /)
  await hoja(page).locator('form input').first().fill('Paseo en grupo')
  await pulsa(hoja(page), 'Guardar servicio')
  const edita = await guardado(page)
  assert.match(JSON.stringify(edita), /Paseo en grupo/)
  assert.ok(page.pedidos.some((p) => /^(PATCH|POST)/.test(p) && p.includes('servicio')))
  await pulsa(page, 'Agregar servicio')
  assert.equal(await hoja(page).locator('form input').first().inputValue(), '')
  await hoja(page).locator('form input').first().fill('Corte de uñas')
  await pulsa(hoja(page), 'Guardar servicio')
  assert.match(JSON.stringify(await guardado(page)), /Corte de uñas/)
  await fila(page, 'Guardería de día').click()
  await pulsa(d, 'Eliminar servicio')
  await fila(page, 'Baño y cepillado').click()
  assert.equal(await hay(d, 'Sí, eliminar'), false, 'the question was about another')
  await pulsa(d, 'Eliminar servicio'); await pulsa(d, 'Sí, eliminar')
  assert.equal((await guardado(page)).length, 1)
  assert.ok(page.pedidos.findLast((p) => /^(PATCH|DELETE)/.test(p)).includes(id(5, 2)))
  await page.getByLabel('Nueva zona').fill('Cedritos norte')
  await pulsa(page, 'Agregar zona')
  assert.match(JSON.stringify(await guardado(page)), /Cedritos norte/)
  await page.locator('.dd-zn-chip').getByRole('button', { name: 'Quitar la zona Chicó' }).click()
  await pulsa(page, 'Sí, quitar')
  assert.match(JSON.stringify(await guardado(page)), /Chicó|zona/)
  await bien(page)
})

test('Reseñas, Z-1: approve, or reject with one of the four causes', async () => {
  const page = await en('escritorio', 'empresa', 'Reseñas'), d = detalle(page)
  assert.equal(await titulo(page), 'Ana Torres', 'the one that waits')
  await pulsa(d, 'Rechazar')
  await fila(page, 'Carlos Medina').click()
  assert.equal(await page.getByRole('group', { name: 'Causa del rechazo' }).count(), 0, 'the question was about another')
  assert.equal(await hay(d, 'Aprobar'), false, 'approved already')
  for (const [n, [boton, causa]] of [['Ofensiva o discriminatoria', 'ofensiva'], ['Contiene datos personales', 'datos_personales'], ['No es sobre el servicio', 'no_relacionada'], ['Falsa o spam', 'falsa_o_spam']].entries()) {
    if (n) await refrescar(page) // the server has it as it was
    await fila(page, 'Ana Torres').click()
    await pulsa(d, 'Rechazar'); await pulsa(d, boton)
    assert.deepEqual((await guardado(page)).map((e) => [e.rpc, Object.values(e.datos)]), [['resena_moderar', [id(11, 0), 'rechazada', causa]]])
  }
  await pulsa(d, 'Aprobar')
  assert.deepEqual((await guardado(page)).map((e) => [e.rpc, e.datos.p_id ?? Object.values(e.datos)[0]]), [['resena_moderar', id(11, 0)]])
  await bien(page)
})

test('Incidentes, Z-1: Reportar says what is missing and saves what was chosen, for the owner and the office', async () => {
  for (const quien of ['empresa', 'oficina']) {
    const page = await en('escritorio', quien, 'Incidentes')
    assert.match(await detalle(page).innerText(), /Kira · Lesión[^]*Se cortó una almohadilla/)
    await pulsa(page, 'Reportar')
    const v = hoja(page), pie = v.locator('.dd-hoja-res')
    assert.deepEqual([await pie.innerText(), await boton(v, 'Reportar').isDisabled()], ['Elige el perro.', true])
    await pulsa(v, 'Rocky')
    assert.match(await pie.innerText(), /Rocky\s+Elige el tipo de incidente\./)
    await pulsa(v, 'Pelea')
    await v.getByLabel('Descripción del incidente').fill('Se peleó con otro perro en el parque.')
    assert.match(await pie.innerText(), /Rocky\s+Pelea/)
    await pulsa(v, 'Reportar')
    const [uno, ...mas] = await guardado(page)
    assert.deepEqual([uno.rpc, mas.length, [id(3, 0), 'pelea', 'Se peleó con otro perro en el parque.'].every((x) => Object.values(uno.datos).includes(x))], ['incidente_reportar', 0, true])
    await bien(page)
  }
  const muchos = await en('escritorio', 'empresa', 'Incidentes', (t) => { for (let i = 0; i < 70; i++) t.incidentes.push({ ...t.incidentes[0], id: id(13, 10 + i), descripcion: `Otro ${i}` }) })
  const antes = await muchos.locator('.dd-lista .dd-fila').count()
  await pulsa(muchos, 'Ver más')
  await muchos.waitForTimeout(400)
  assert.ok(await muchos.locator('.dd-lista .dd-fila').count() > antes)
  await bien(muchos)
})

test('Servicios, Reseñas and Incidentes, Z-5 and Z-9: none, and what did not arrive', async () => {
  const page = await en('escritorio', 'empresa', 'Servicios', (t) => { t.servicios = []; t.resenas = []; t.incidentes = [] })
  const roto = await en('escritorio', 'empresa', 'Servicios', (t) => { t.servicios = t.resenas = t.incidentes = undefined })
  for (const s of ['Servicios', 'Reseñas', 'Incidentes']) {
    await ir(page, s); await ir(roto, s)
    assert.deepEqual([s, await detalle(page).count(), await page.locator('.dd-nada').count()], [s, 0, 1])
    assert.deepEqual([s, await detalle(roto).count(), await roto.locator('.dd-nada').count(), await hay(roto, 'Reintentar')], [s, 0, 0, true])
  }
  await bien(page)
  await roto.context().close()
})

test('Servicios, Reseñas and Incidentes, Z-6: nothing wrong at any width', async () => {
  const page = await en('escritorio', 'empresa', 'Servicios', (t) => {
    t.servicios[1].nombre = LARGO; t.negocios[0].zonas.push(LARGO)
    Object.assign(t.resenas[0], { texto: LARGO + ' ' + MALO }); Object.assign(t.incidentes[0], { descripcion: LARGO + ' ' + MALO })
  })
  const abre = (nombre) => async (p) => { await p.locator('.dd-lista .dd-fila').first().click(); if (nombre) await pulsa(detalle(p), nombre) }
  await mide(page, { largo: (p) => fila(p, LARGO).click(), eliminar: abre('Eliminar servicio'), editar: abre(/^Editar /), zona: (p) => pulsa(p, /^Quitar la zona/) })
  await ir(page, 'Reseñas')
  await mide(page, { rechazar: async (p) => { await fila(p, 'Ana Torres').click(); await pulsa(detalle(p), 'Rechazar') } })
  await ir(page, 'Incidentes')
  await mide(page, { detalle: abre(), reportar: (p) => pulsa(p, 'Reportar') })
  await bien(page)
})


// ---------------------------------------------------------------------------------------------------- Reportes
const mesDe = (page) => page.getByRole('group', { name: 'Mes del reporte' })

test('Reportes, Z-1: another month, its files and what is still to charge', async () => {
  const page = await en('escritorio', 'empresa', 'Reportes')
  assert.equal(await mesDe(page).locator('.dd-cal-month').innerText(), 'Septiembre 2026')
  assert.equal(await boton(page, 'Mes siguiente').isDisabled(), true)
  page.pedidos.splice(0)
  await pulsa(page, 'Mes anterior')
  await page.waitForTimeout(400)
  assert.equal(await mesDe(page).locator('.dd-cal-month').innerText(), 'Agosto 2026')
  assert.ok(page.pedidos.some((p) => /cobros\?.*gte\.2026-08-01.*lte\.2026-08-31/.test(p)), 'August was not read')
  for (const [nombre, archivo] of [['CSV', 'cobros-2026-08.csv'], ['Excel', 'cobros-2026-08.xlsx']]) {
    const baja = page.waitForEvent('download')
    await pulsa(page.getByRole('group', { name: 'Exportar mes' }), nombre)
    assert.equal((await baja).suggestedFilename(), archivo)
  }
  for (let i = 0; i < 10; i++) await pulsa(page, 'Mes anterior')
  assert.deepEqual([await mesDe(page).locator('.dd-cal-month').innerText(), await boton(page, 'Mes anterior').isDisabled()], ['Octubre 2025', true])
  const deben = page.locator('.dd-bloque').filter({ hasText: 'Pendientes de cobro' }).locator('.dd-cat-item')
  assert.equal(await deben.count(), 8)
  await page.getByRole('button', { name: /^Ver los \d+$/ }).click()
  assert.equal(await deben.count(), 59)
  const primero = await deben.first().innerText()
  await pulsa(deben.first(), 'Cobrado')
  const [uno, ...mas] = await guardado(page)
  assert.deepEqual([uno.rpc, page.tablas.prestaciones.find((p) => p.id === uno.datos.p_prestacion).perros.nombre, mas.length], ['cobro_marcar', primero.split(' · ')[0], 0])
  await bien(page)
})

test('Reportes, Z-1: a monthly plan is activated and cancelled, and each walker has what it made', async () => {
  const page = await en('escritorio', 'empresa', 'Reportes', (t) => { t.servicios[1].modelo_cobro = 'mensual' })
  await pulsa(page, 'Activar plan mensual')
  await pulsa(hoja(page), 'Kira')
  await hoja(page).getByRole('button', { name: /^Baño/ }).click()
  await pulsa(hoja(page), 'Activar plan')
  const kira = page.tablas.perros.find((p) => p.nombre === 'Kira').id
  assert.deepEqual((await guardado(page)).map((e) => [e.rpc, Object.values(e.datos)]), [['plan_mensual_activar', [kira, id(5, 2)]]])
  await pulsa(page, 'Cancelar plan')
  await page.getByRole('button', { name: /^Sí/ }).click()
  assert.deepEqual((await guardado(page)).map((e) => [e.rpc, Object.values(e.datos)]), [['plan_mensual_cancelar', [id(10, 1)]]])
  assert.match(await page.locator('.dd-bloque').filter({ hasText: 'Por paseador (30d)' }).innerText(), /Santiago Ríos\s+151 paseos\s+\$\s?3\.020\.000/)
  await bien(page)
  const oficina = await en('escritorio', 'oficina', 'Inicio')
  assert.equal(await oficina.getByRole('button', { name: 'Reportes' }).count(), 0)
  await bien(oficina)
})

test('Reportes, Z-5 and Z-9: a month without money, and one that did not arrive', async () => {
  const page = await en('escritorio', 'empresa', 'Reportes', (t) => { t.cobros = []; t.suscripciones = [] })
  assert.match(await page.locator('.dd-sec').innerText(), /Todo al día — nada por cobrar\.[^]*Sin servicios realizados en este mes\.[^]*Ningún perro tiene un plan mensual\.[^]*Aún no hay paseos cobrables/)
  await bien(page)
  const roto = await en('escritorio', 'empresa', 'Reportes', (t) => { t.cobros = t.suscripciones = undefined })
  assert.equal(await roto.getByText('No pudimos cargar el reporte').isVisible(), true)
  assert.doesNotMatch(await roto.locator('.dd-sec').innerText(), /\$|Todo al día|Ningún perro|Sin servicios/)
  assert.deepEqual([await hay(roto, 'CSV'), await hay(roto, 'Mes anterior')], [false, true])
  await roto.context().close()
})

test('Reportes, Z-6: nothing wrong at any width', async () => {
  const page = await en('escritorio', 'empresa', 'Reportes', (t) => {
    grande(t); t.servicios[1].modelo_cobro = 'mensual'; t.servicios[1].nombre = LARGO
    Object.assign(t.suscripciones[0].perros, { nombre: LARGO })
    for (const [i, nombre] of [LARGO, MALO].entries()) t.cobros.filter((c) => !c.cobrado).at(i).prestaciones.perros = { nombre }
  })
  await mide(page, { cancelar: (p) => pulsa(p, 'Cancelar plan'), activar: (p) => pulsa(p, 'Activar plan mensual') })
  await bien(page)
})


// ---------------------------------------------------------------------------------------------------- Perfil
const gestion = (t) => t.invitaciones.push({ ...t.invitaciones[0], id: id(12, 7), rol: 'empresa', email: 'oficina.nueva@example.com' })

test('Perfil, Z-1: the name, the office staff and their finances', async () => {
  const page = await en('escritorio', 'empresa', 'Perfil', gestion)
  await pulsa(page, 'Cambiar nombre')
  await page.getByPlaceholder('Nombre del negocio').fill('Patas y Parque')
  await pulsa(page, 'Guardar nombre')
  assert.deepEqual((await guardado(page)).map((e) => [e.rpc, e.datos]), [['negocio_renombrar', { p_nombre: 'Patas y Parque' }]])
  await pulsa(page, 'Invitar')
  await hoja(page).getByPlaceholder('correo@ejemplo.com').fill('otra@example.com')
  await pulsa(hoja(page), 'Crear invitación')
  assert.deepEqual((await guardado(page)).map((e) => [e.rpc, e.datos]), [['invitacion_crear', { p_rol: 'empresa', p_email: 'otra@example.com' }]])
  for (const b of ['Revocar invitación', 'Sí, revocar']) await pulsa(page, b)
  assert.deepEqual((await guardado(page)).map((e) => [e.rpc, e.datos]), [['invitacion_revocar', { p_id: id(12, 7) }]])
  await page.getByLabel('Finanzas').click()
  assert.deepEqual((await guardado(page)).map((e) => [e.rpc, e.datos]), [['permiso_finanzas_set', { p_user: id(2, 5), p_on: true }]])
  await pulsa(page, 'Dar de baja')
  await page.getByRole('button', { name: /^Sí/ }).click()
  assert.deepEqual((await guardado(page)).map((e) => [e.rpc, e.datos]), [['miembro_dar_de_baja', { p_usuario: id(2, 5) }]])
  await bien(page)
})

test('Perfil, Z-1: the legal data and the policies', async () => {
  const page = await en('escritorio', 'empresa', 'Perfil')
  await pulsa(page, 'Cédula de ciudadanía')
  await page.getByPlaceholder('Número de documento').fill('123456')
  await pulsa(page, 'Guardar')
  const [legal] = await guardado(page)
  assert.deepEqual([legal.rpc, legal.datos.p_razon_social, legal.datos.p_doc_tipo, legal.datos.p_doc_numero], ['negocio_identidad_guardar', 'Patas al Parque SAS', 'CC', '123456'])
  const servicios = page.getByLabel('Servicios que prestamos')
  await servicios.fill('Paseos de una hora.')
  for (const t of await page.locator('.dd-pol-txt').all()) await t.fill((await t.inputValue()).replace('Ejemplo, edítalo según tu negocio: ', ''))
  await pulsa(page, 'Publicar nueva versión')
  const [pol] = await guardado(page)
  assert.equal(pol?.rpc, 'negocio_politica_publicar')
  assert.match(JSON.stringify(pol.datos), /Paseos de una hora\./)
  await bien(page)
})

test('Perfil, Z-1: the options of the owner and the office, who does not see what is the owner\'s', async () => {
  for (const quien of ['empresa', 'oficina']) {
    const page = await en('escritorio', quien, 'Perfil', gestion)
    const suyo = quien === 'empresa'
    assert.deepEqual([await page.getByRole('link', { name: 'Mis datos' }).getAttribute('href'), await page.getByRole('link', { name: 'Manual de uso' }).getAttribute('href')], ['/mis-datos', '/manual'])
    for (const b of ['Cambiar nombre', 'Invitar', 'Dar de baja', 'Guardar', 'Publicar nueva versión']) assert.equal(await hay(page, b), suyo, `${quien}: ${b}`)
    assert.equal(await page.locator('.dd-pf-stat').count(), suyo ? 3 : 1)
    assert.equal(await hay(page, 'Salir del negocio'), !suyo)
    if (!suyo) {
      await pulsa(page, 'Salir del negocio'); await pulsa(page, 'Cancelar')
      assert.deepEqual(await guardado(page), [])
      await pulsa(page, 'Salir del negocio'); await pulsa(page, 'Sí, salir del negocio')
      assert.deepEqual((await guardado(page)).map((e) => e.rpc), ['miembro_salir'])
    } else {
      await pulsa(page, 'Cerrar sesión')
      await page.waitForURL(/\/(login)?$/)
    }
    await bien(page)
  }
})

test('Perfil, Z-9 and Z-6: what did not arrive is said, and nothing is wrong at any width', async () => {
  const roto = await en('escritorio', 'empresa', 'Perfil', (t) => { t.negocio_identidad = t.negocio_politicas = undefined })
  assert.deepEqual([await hay(roto, 'Guardar'), await hay(roto, 'Publicar nueva versión'), await hay(roto, 'Cerrar sesión'), await boton(roto, 'Reintentar').count() > 0], [false, false, true, true])
  await roto.context().close()
  const page = await en('escritorio', 'empresa', 'Perfil', (t) => {
    gestion(t)
    for (const [i, nombre] of [LARGO, MALO].entries()) t.profiles.push({ ...t.profiles.find((p) => p.id === id(2, 5)), id: id(2, 90 + i), nombre })
    t.negocios[0].nombre = LARGO; t.invitaciones.at(-1).email = `${LARGO}@example.com`
    t.profiles.find((p) => p.id === id(2, 1)).nombre = LARGO
  })
  await mide(page, { baja: (p) => pulsa(p, 'Dar de baja'), revocar: (p) => pulsa(p, 'Revocar invitación'), invitar: (p) => pulsa(p, 'Invitar'), nombre: async (p) => { if (await hay(p, 'Cambiar nombre')) await pulsa(p, 'Cambiar nombre') } })
  await bien(page)
  const oficina = await en('escritorio', 'oficina', 'Perfil')
  await mide(oficina, { salir: async (p) => { if (await hay(p, 'Salir del negocio')) await pulsa(p, 'Salir del negocio') } })
  await bien(oficina)
})


// ---------------------------------------------------------------------------------------------------- Windows (TASK-048)
// Every window of the portal, by the section that opens it. They open the same on every width: first the row, then the button.
const deFila = (nombre, texto) => async (p) => { await (texto ? fila(p, texto) : p.locator('.dd-lista .dd-fila').first()).click(); await detalle(p).getByRole('button', { name: nombre }).first().click() }
const suelta = (nombre) => (p) => pulsa(p, nombre)
const HOJAS = {
  Inicio: { avisos: suelta('Notificaciones'), servicio: suelta('Asignar Baño y cepillado de Rocky'), mas: async (p) => { if (await boton(p, 'Más').isVisible()) await pulsa(p, 'Más') } },
  Paseadores: { salario: deFila(/^Editar salario/), invitar: suelta('Invitar') },
  Clientes: { invitar: suelta('Invitar') },
  Salidas: {
    agregar: suelta('Agregar salida'), editar: deFila(/^Editar /), asignar: deFila(/^Asignar paseador/), ruta: deFila(/^Ver la ruta/), perro: deFila('Agregar perro'), dias: deFila('Cambiar días'),
    mover: async (p) => { await deFila('Cambiar días')(p); await pulsa(hoja(p), 'Mover a otra salida') },
  },
  Agenda: { reprogramar: deFila('Reprogramar', 'Tarde Cedritos'), asignar: deFila('Asignar', 'Tarde Cedritos'), proponer: suelta('Proponer servicio') },
  Reportes: { plan: suelta('Activar plan mensual') },
  Perfil: { invitar: suelta('Invitar') },
}
for (const secciones of [['Inicio', 'Paseadores', 'Clientes'], ['Salidas'], ['Agenda', 'Reportes', 'Perfil']]) {
  test(`Ventanas, V-6: every window of ${secciones.join(', ')} at every width, with forty walkers and 300 dogs`, async () => {
    const page = await en('escritorio', 'empresa', 'Inicio', grande)
    for (const s of secciones) { if (s !== 'Inicio') await ir(page, s); await mide(page, HOJAS[s]) }
    await bien(page)
  })
}

test('Ventanas, V-6: the code of an invitation is seen once, and only Listo closes it', async () => {
  const page = await en('escritorio', 'empresa', 'Paseadores')
  await page.evaluate((email) => window.dispatchEvent(new CustomEvent('invite:code', { detail: { codigo: 'ABCD-EFGH-JKLM-NP', email } })), `${LARGO}@example.com`)
  await hoja(page).getByText('ABCD-EFGH-JKLM-NP').waitFor()
  const mal = []
  for (const [width, height] of ANCHOS) { await page.setViewportSize({ width, height }); await page.waitForTimeout(60); mal.push(...await defectos(page)) }
  assert.deepEqual(mal, [])
  await page.keyboard.press('Escape')
  assert.equal(await hoja(page).isVisible(), true)
  await pulsa(hoja(page), 'Listo')
  assert.equal(await page.getByRole('dialog').count(), 0)
  await bien(page)
})

test('Ventanas, V-3: the foot says what was chosen, and what is saved is that', async () => {
  const page = await en('escritorio', 'empresa', 'Salidas')
  const h = hoja(page), pie = async () => (await h.locator('.dd-hoja-res').innerText()).replace(/\s+/g, ' ')
  const falta = async (texto, accion) => assert.deepEqual([(await pie()).includes(texto), await boton(h, accion).isDisabled()], [true, true], `${await pie()} / ${accion}`)
  const elegido = async (nombre) => assert.equal(await boton(h, nombre).getAttribute('aria-pressed'), 'true', nombre)

  await pulsa(page, 'Agregar salida')
  await falta('Escribe el nombre', 'Guardar salida')
  await h.getByPlaceholder('Salida Chapinero').fill('Salida nueva')
  await pulsa(h, 'Chicó'); await pulsa(h, 'Verde')
  await elegido('Chicó'); await elegido('Verde'); await elegido('Sin servicio')
  assert.equal(await pie(), 'Salida nueva 08:00 · 60 min · Chicó')
  await pulsa(h, 'Guardar salida')
  const [nueva] = await guardado(page), g = nueva.datos[0] ?? nueva.datos
  assert.deepEqual([nueva.tabla, g.nombre, g.zona, g.color, String(g.hora).slice(0, 5)], ['grupos', 'Salida nueva', 'Chicó', 'green', '08:00'])

  await fila(page, 'Salida Chicó').click()
  await pulsa(detalle(page), 'Asignar paseador a Salida Chicó')
  assert.deepEqual(await h.locator('.dd-gchip[aria-pressed=true]').allInnerTexts().then((l) => l.length), 1)
  await page.keyboard.press('Escape')

  await pulsa(detalle(page).locator('.dd-cat-item').filter({ hasText: 'Kira' }), 'Cambiar días')
  await pulsa(h, 'Mover a otra salida')
  await falta('Elige una salida', 'Proponer el cambio')
  await pulsa(h, 'Tarde Cedritos · 15:00')
  await elegido('Solo ese día')
  await pulsa(h, 'Siempre desde ese día')
  await h.getByLabel('Desde qué día').fill(dia(2))
  await elegido('Siempre desde ese día')
  assert.match(await pie(), /^Tarde Cedritos · 15:00 .*17 sep?\b.* · siempre desde ese día$/)
  await pulsa(h, 'Proponer el cambio')
  assert.deepEqual(await guardado(page), [{ rpc: 'propuesta_crear', datos: { p_tipo: 'mover', p_perro: id(3, 2), p_grupo: id(4, 3), p_modo: 'siempre', p_fecha: dia(2) } }])

  await ir(page, 'Agenda')
  await fila(page, 'Tarde Cedritos').click()
  await pulsa(detalle(page), 'Reprogramar')
  await h.getByLabel('Hora').fill('16'); await h.getByLabel('Minuto').fill('30')
  await pulsa(h, 'Siempre a esa hora')
  assert.equal(await pie(), 'Hoy · 16:30 Siempre a esa hora')
  await pulsa(h, 'Guardar')
  assert.deepEqual(await guardado(page), [{ rpc: 'bloque_reprogramar', datos: { p_grupo: id(4, 3), p_fecha_old: HOY, p_fecha_new: HOY, p_hora: '16:30', p_modo: 'siempre' } }])

  await pulsa(page, 'Proponer servicio')
  await falta('Elige un perro Elige el servicio', 'Enviar al cliente')
  await pulsa(h, 'Kira'); await pulsa(h, 'Baño y cepillado')
  await falta('Kira Baño y cepillado · elige la fecha', 'Enviar al cliente')
  await h.getByLabel('Fecha').fill(dia(1))
  await elegido('Kira'); await elegido('Baño y cepillado')
  assert.equal(await pie(), 'Kira Baño y cepillado · mañana')
  await pulsa(h, 'Enviar al cliente')
  assert.deepEqual((await guardado(page)).map((e) => [e.rpc, e.datos.p_perro, e.datos.p_servicio, e.datos.p_fecha]), [['propuesta_crear', id(3, 2), id(5, 2), dia(1)]])

  await ir(page, 'Paseadores')
  await fila(page, 'Santiago Ríos').click()
  await pulsa(detalle(page), 'Editar salario de Santiago Ríos')
  await h.locator('input').fill('1500000')
  assert.match(await pie(), /^\$\s?1\.500\.000 Al mes$/)
  await pulsa(h, 'Cerrar')
  await pulsa(page, 'Invitar')
  await falta('Escribe el correo', 'Crear invitación')
  await h.locator('input').fill('otro@example.com')
  assert.equal(await pie(), 'otro@example.com')
  await bien(page)
})
})
