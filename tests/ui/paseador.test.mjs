// The walker's portal (docs/sdd/TASK-047.md, section 5): the company's walker and the independent one, on the invented business.
// Every action of the annex is pressed and what it asks the server is compared; no account and no staging.
import { describe, test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { abrir } from './_fotos.mjs'
import { ANCHOS, alFinal, defectos, entrar, HOY, ir, llamado, refrescar } from './_portales.mjs'

let ui
before(async () => { ui = await abrir() }, { timeout: 60_000 })
after(() => ui?.cerrar())

const CAMILO = '00000002-0000-4000-8000-000000000009', SANTI = '00000002-0000-4000-8000-000000000002'
const camara = 'public/login-hero.jpg'
const boton = (donde, name, exact = true) => donde.getByRole('button', { name: exact ? llamado(name) : name })
// The rows of one outing of today, as the server has them.
const deHoy = (t, quien, hora) => t.prestaciones.filter((p) => p.cuidador_id === quien && p.fecha === HOY && p.detalle.hora === hora)
// What the two functions of a walk do on the server.
const paseos = (rpc, datos, t) => {
  for (const p of t.prestaciones) {
    if (rpc === 'paseo_marcar' && datos.p_ids.includes(p.id) && p.estado !== 'no_asistio') p.estado = datos.p_estado
    if (rpc === 'paseo_no_salio' && p.id === datos.p_id) { p.estado = 'no_asistio'; p.detalle.motivo_no_salio = datos.p_motivo }
  }
}
const entra = async (quien, tamano, seccion, opciones) => {
  const page = await entrar(ui, tamano, quien, { responde: paseos, ...opciones })
  page.setDefaultTimeout(8000)
  if (seccion) await ir(page, seccion)
  return Object.assign(page, { filas: page.locator('.dd-lista .dd-fila'), det: page.locator('.dd-detalle') })
}
const titulo = (page) => page.det.locator('h2').innerText()
const hasta = async (page, f) => { for (let i = 0; i < 100 && !(await f()); i++) await page.waitForTimeout(50) }
const cierra = async (page) => { assert.deepEqual(page.errores, []); await page.context().close() }
const perro = (page, nombre) => page.det.locator('.dd-paseo-dog').filter({ hasText: nombre })
const seccion = (page) => page.locator('.dd-side .dd-on').innerText()
// Every size, with what is open now: nothing out of its box, small, pale or without a name.
const revisa = async (page, que, anchos = ANCHOS) => { for (const [width, height] of anchos) { await page.setViewportSize({ width, height }); await page.waitForTimeout(60); assert.deepEqual(await defectos(page), [], `${que}, ${width}x${height}`) } }

describe('inicio', { concurrency: 3 }, () => {
// How it looks is in inicio.test.mjs (TASK-049); here, where each thing of it leads.
test('Z-1: the doors of the home', async () => {
  const page = await entra('paseador', 'escritorio')
  assert.equal(await page.getByRole('button', { name: /Notificaciones|datos legales/ }).count(), 0, 'what is the owner\'s')
  for (const [abre, donde] of [[page.locator('.dd-cifra').first(), 'Grupos'], [page.locator('.dd-cifra').last(), 'Perros'], [boton(page, 'Ver alertas de compatibilidad'), 'Grupos'], [boton(page, 'Agregar perro / editar grupos'), 'Grupos']]) {
    await ir(page, 'Inicio')
    await abre.click()
    assert.equal(await seccion(page), donde)
  }
  await ir(page, 'Inicio')
  await boton(page, 'Ver el grupo de las 08:00').click()
  assert.deepEqual([await seccion(page), await titulo(page)], ['Grupos', 'Usaquén'], 'the outing touched, not the next one')
  await ir(page, 'Inicio')
  await boton(page, 'Abrir modo paseo').click()
  assert.deepEqual([await seccion(page), await titulo(page)], ['Grupos', 'Cedritos'])
  await ir(page, 'Inicio')
  await boton(page, 'Ver mapa de recogidas de hoy').click()
  assert.equal(await page.getByRole('dialog', { name: 'Mapa de recogidas de hoy' }).getByText('15:00 · Nala').count(), 1)
  await cierra(page)

  const tel = await entra('paseador', 'telefono')
  await boton(tel, 'Abrir modo paseo').click()
  assert.equal(await tel.det.evaluate((d) => d.classList.contains('abierta')), true, 'on the phone it covers the list')
  await cierra(tel)

  const camilo = await entra('independiente', 'escritorio')
  await boton(camilo, /^Completa los datos legales/).click()
  await camilo.getByRole('button', { name: 'Volver' }).first().waitFor()
  await ir(camilo, 'Inicio')
  await boton(camilo, 'Notificaciones').click()
  assert.equal(await camilo.getByText('Carlos Medina reservó un baño para Kira').isVisible(), true)
  await cierra(camilo)
})

})

describe('the outing', { concurrency: 3 }, () => {
test('A2 and Z-1: start and finish send the dogs of the outing drawn, touched or not, and it stays on screen', async () => {
  const page = await entra('paseador', 'escritorio', 'Grupos')
  const suyos = (hora) => deHoy(page.tablas, SANTI, hora).map((p) => p.id)
  await boton(page.det, 'Iniciar paseo').click() // the default one: no row was touched
  await page.waitForTimeout(300)
  assert.deepEqual(page.escrituras, [{ rpc: 'paseo_marcar', datos: { p_ids: suyos('15:00'), p_estado: 'en_curso' } }])
  assert.match(await page.filas.nth(1).innerText(), /En curso/)
  await boton(page.det, 'Finalizar paseo').click()
  await page.waitForTimeout(300)
  assert.deepEqual(page.escrituras[1], { rpc: 'paseo_marcar', datos: { p_ids: suyos('15:00'), p_estado: 'finalizado', p_nota: null } })
  assert.deepEqual([await titulo(page), await page.det.getByText('Paseo finalizado').isVisible(), await boton(page.det, 'Iniciar paseo').count()], ['Cedritos', true, 0])
  assert.equal(await page.filas.filter({ hasText: 'Finalizado' }).count(), 2)
  await cierra(page)
})

test('a double tap on Iniciar does not finish the walk nor starts the next one', async () => {
  const page = await entra('paseador', 'telefono', 'Grupos', { cambia: (t) => { for (const p of deHoy(t, SANTI, '08:00')) { p.estado = 'programado'; p.detalle = { ...p.detalle, hora: '10:00', hora_recibido: undefined, hora_entrega: undefined } } } })
  await page.filas.first().click()
  await boton(page.det, 'Iniciar paseo').dblclick()
  await page.waitForTimeout(300)
  assert.deepEqual(page.escrituras.map((e) => e.datos.p_estado), ['en_curso'])
  assert.equal(await titulo(page), 'Usaquén')
  await boton(page.det, 'Finalizar paseo').dblclick()
  await page.waitForTimeout(300)
  assert.deepEqual(page.escrituras.map((e) => e.datos.p_estado), ['en_curso', 'finalizado'])
  await cierra(page)
})

test('Z-4: "No salió" and the incident left open in one outing are not asked nor sent in another', async () => {
  const page = await entra('paseador', 'escritorio', 'Grupos', { cambia: (t) => deHoy(t, SANTI, '15:00').forEach((p) => { p.estado = 'en_curso' }) })
  // Coco goes out twice today: the same dog in both outings.
  await boton(perro(page, 'Coco'), 'No salió').click()
  await boton(perro(page, 'Nala'), 'Incidente').click()
  await page.filas.first().click()
  assert.deepEqual([await titulo(page), await boton(page, 'Enfermo').count(), await page.getByRole('group', { name: 'Reportar incidente' }).count()], ['Usaquén', 0, 0])
  await page.filas.nth(1).click()
  assert.deepEqual([await boton(page, 'Enfermo').count(), await page.getByRole('group', { name: 'Reportar incidente' }).count()], [0, 0], 'nor when coming back')
  const coco = deHoy(page.tablas, SANTI, '15:00').find((p) => p.perros.nombre === 'Coco')
  for (const [motivo, texto] of [['Enfermo', 'enfermo'], ['No estaba', 'no estaba'], ['Canceló', 'canceló']]) {
    await boton(perro(page, 'Coco'), 'No salió').click()
    await boton(perro(page, 'Coco'), motivo).click()
    await perro(page, 'Coco').getByText(`No salió · ${texto}`).waitFor()
    await page.waitForTimeout(200)
    coco.estado = 'en_curso'
    await refrescar(page)
  }
  assert.deepEqual(page.escrituras.map((e) => [e.rpc, e.datos.p_id, e.datos.p_motivo]), ['enfermo', 'ausente', 'cancelo'].map((m) => ['paseo_no_salio', coco.id, m]))
  await boton(perro(page, 'Coco'), 'No salió').click()
  await boton(perro(page, 'Coco'), 'Cancelar').click()
  assert.equal(await boton(page, 'Enfermo').count(), 0)
  await cierra(page)
})

test('Z-1: the incident says which walk and which dog; what was written survives a reading of the server', async () => {
  const page = await entra('independiente', 'telefono', 'Grupos')
  await page.filas.first().click()
  await boton(perro(page, 'Thor'), 'Incidente').click()
  const forma = page.getByRole('group', { name: 'Reportar incidente' })
  assert.equal(await boton(forma, 'Reportar').isDisabled(), true)
  for (const tipo of ['Pérdida', 'Lesión', 'Problema de salud', 'Fallecimiento', 'Otro', 'Pelea']) await boton(forma, tipo).click()
  const texto = forma.getByLabel('Descripción del incidente')
  await texto.pressSequentially('Se enfrentó con otro')
  await refrescar(page)
  await page.keyboard.type(' perro.') // the row was not made again: the cursor is still there
  assert.equal(await texto.inputValue(), 'Se enfrentó con otro perro.')
  await boton(forma, 'Reportar').click()
  const thor = deHoy(page.tablas, CAMILO, '09:30').find((p) => p.perros.nombre === 'Thor')
  const { p_id, ...datos } = page.escrituras[0].datos
  assert.match(p_id, /^[0-9a-f-]{36}$/)
  assert.deepEqual([page.escrituras[0].rpc, datos, await forma.count()], ['incidente_reportar', { p_perro: thor.perro_id, p_prestacion: thor.id, p_tipo: 'pelea', p_descripcion: 'Se enfrentó con otro perro.' }, 0])
  await boton(perro(page, 'Thor'), 'Incidente').click()
  await boton(forma, 'Cancelar').click()
  assert.equal(await forma.count(), 0)
  await page.context().close()
})

const conDosEnCurso = (t) => { for (const hora of ['08:00', '15:00']) for (const p of deHoy(t, SANTI, hora)) p.estado = 'en_curso' }
const unaFoto = { cambia: conDosEnCurso, responde: (rpc) => rpc === 'foto_registrar' ? '00000007-0000-4000-8000-000000000001' : null }
const etiquetas = (page) => page.escrituras.filter((e) => e.rpc === 'foto_registrar').map((e) => e.datos.p_prestaciones)

test('photos: they carry the dogs ticked, and one still going up stays in its outing', async () => {
  const page = await entra('paseador', 'escritorio', 'Grupos', unaFoto)
  let suelta
  await page.route('http://fotos.invalid/f/*', async (r) => {
    if (r.request().method() !== 'PUT') return r.fallback()
    await new Promise((ok) => { suelta = ok })
    return r.fulfill({ status: 201, headers: { 'access-control-allow-origin': '*' } })
  })
  await page.filas.filter({ hasText: 'Usaquén' }).click()
  const marcas = page.det.getByRole('checkbox')
  assert.deepEqual([await marcas.count(), await marcas.evaluateAll((l) => l.every((c) => c.checked))], [4, true])
  await page.det.getByRole('checkbox', { name: 'Max' }).uncheck()
  await page.locator('.dd-fotoup input[type=file]').setInputFiles(camara)
  await hasta(page, () => suelta)
  await page.filas.filter({ hasText: 'Cedritos' }).click()
  suelta()
  await page.waitForTimeout(300)
  assert.deepEqual([await titulo(page), await page.det.locator('img.dd-paseo-foto').count()], ['Cedritos', 0], 'not under other dogs')
  assert.deepEqual(etiquetas(page), [deHoy(page.tablas, SANTI, '08:00').filter((p) => p.perros.nombre !== 'Max').map((p) => p.id)])
  await page.filas.filter({ hasText: 'Usaquén' }).click()
  assert.equal(await page.det.locator('img.dd-paseo-foto').count(), 1, 'it is in its own outing')
  assert.ok(!(await page.evaluate(() => JSON.stringify(localStorage))).includes('blob:'), 'nothing of it stays on the device')
  await cierra(page)
})

test('photos: the picker open while the outing on screen changes by itself', async () => {
  const page = await entra('paseador', 'escritorio', 'Grupos', unaFoto)
  assert.equal(await titulo(page), 'Usaquén') // the default one: nobody touched a row
  const [picker] = await Promise.all([page.waitForEvent('filechooser'), page.det.locator('.dd-fotoup-btn').click()])
  const suyos = deHoy(page.tablas, SANTI, '08:00').map((p) => p.id)
  for (const p of deHoy(page.tablas, SANTI, '08:00')) p.estado = 'finalizado' // it was finished on another device
  await refrescar(page)
  assert.equal(await titulo(page), 'Cedritos')
  await picker.setFiles(camara)
  await hasta(page, () => etiquetas(page).length)
  assert.deepEqual(etiquetas(page), [suyos], 'the dogs it was opened for')
  assert.equal(await page.det.locator('img.dd-paseo-foto').count(), 0)
  await cierra(page)
})

test('Z-3: the server changes the outing meanwhile', async () => {
  for (const tamano of ['escritorio', 'telefono']) {
    const page = await entra('paseador', tamano, 'Grupos')
    await page.filas.filter({ hasText: 'Cedritos' }).click()
    await boton(perro(page, 'Nala'), 'No salió').click()
    deHoy(page.tablas, SANTI, '15:00').find((p) => p.perros.nombre === 'Nala').estado = 'cancelado'
    await refrescar(page)
    assert.deepEqual([await page.det.locator('.dd-paseo-dog').count(), await boton(page, 'Enfermo').count()], [2, 0], 'the dog left with its question')
    // The outing moves to another hour: nothing that was open applies to the one that shows now.
    for (const p of deHoy(page.tablas, SANTI, '15:00')) p.detalle = { ...p.detalle, hora: '16:00' }
    await refrescar(page)
    if (tamano === 'telefono') assert.equal(await page.det.isVisible(), false)
    for (const p of deHoy(page.tablas, SANTI, '16:00')) p.cuidador_id = null
    await refrescar(page)
    if (tamano === 'escritorio') assert.deepEqual([await titulo(page), await page.det.locator('.dd-det-cuerpo').count(), await boton(page.det, 'Iniciar paseo').count()], ['Usaquén', 1, 0])
    for (const p of deHoy(page.tablas, SANTI, '08:00')) p.cuidador_id = null
    await refrescar(page)
    assert.deepEqual([await page.filas.count(), await page.det.count(), await page.locator('.dd-nada').isVisible()], [0, 0, true])
    assert.deepEqual(page.escrituras, [])
    await cierra(page)
  }
})

test('without signal: the walk starts, a dog stays and it ends; the server hears it in that order when the signal returns', async () => {
  const page = await entra('paseador', 'telefono', 'Grupos')
  const senal = async (hay) => { await page.context().setOffline(!hay); await page.waitForTimeout(150) }
  await page.waitForTimeout(500)
  await senal(false)
  await page.filas.filter({ hasText: 'Cedritos' }).click()
  await boton(page.det, 'Iniciar paseo').click()
  await boton(perro(page, 'Oreo'), 'No salió').click()
  await boton(perro(page, 'Oreo'), 'Enfermo').click()
  await perro(page, 'Oreo').getByText('No salió · enfermo').waitFor()
  await boton(page.det, 'Finalizar paseo').click()
  assert.equal(await page.det.getByText('Paseo finalizado').isVisible(), true)
  assert.deepEqual(page.escrituras, [])
  const ids = deHoy(page.tablas, SANTI, '15:00')
  await senal(true)
  await page.waitForFunction(() => localStorage.getItem('dd:outbox') === '[]')
  await page.waitForTimeout(400)
  assert.deepEqual(page.escrituras.map((e) => [e.rpc, e.datos.p_estado ?? e.datos.p_motivo, e.datos.p_ids ?? e.datos.p_id]), [['paseo_marcar', 'en_curso', ids.map((p) => p.id)], ['paseo_no_salio', 'enfermo', ids.find((p) => p.perros.nombre === 'Oreo').id], ['paseo_marcar', 'finalizado', ids.map((p) => p.id)]])
  assert.match(await page.filas.nth(1).innerText(), /Finalizado/)
  await page.context().close()
})

test('a dog in heat, one contagious and one without certificate say it, and only the others start', async () => {
  const page = await entra('paseador', 'escritorio', 'Grupos', { cambia: (t) => { const [a, b, c] = deHoy(t, SANTI, '15:00'); a.perros.en_celo = true; b.perros.enfermedad_contagiosa = true; c.perros.certificado_salud = null } })
  assert.ok(await perro(page, 'Nala').getByText('En celo: no sale').isVisible())
  assert.ok(await perro(page, 'Coco').getByText('Enfermedad contagiosa: no sale').isVisible())
  assert.ok(await perro(page, 'Oreo').getByText('Sin certificado de salud').isVisible())
  await boton(page.det, 'Iniciar paseo').click()
  await page.waitForTimeout(200)
  assert.deepEqual(page.escrituras[0].datos.p_ids, [deHoy(page.tablas, SANTI, '15:00')[2].id])
  // All held back: there is nobody to start with.
  for (const p of deHoy(page.tablas, SANTI, '15:00')) { p.estado = 'programado'; p.perros.en_celo = true }
  await refrescar(page)
  assert.equal(await boton(page.det, 'Iniciar paseo').isDisabled(), true)
  await cierra(page)
})

test('Z-2 and Z-7: opening another outing asks the server for nothing; the phone opens it with the keys and closes what is on top first', async () => {
  const page = await entra('paseador', 'escritorio', 'Grupos')
  await page.waitForTimeout(400)
  const antes = page.pedidos.length
  await page.filas.first().click()
  assert.deepEqual([page.pedidos.slice(antes), await page.filas.evaluateAll((l) => l.map((f) => f.getAttribute('aria-current')))], [[], ['true', 'false']])
  await cierra(page)
  const tel = await entra('paseador', 'telefono', 'Grupos')
  assert.deepEqual([await tel.det.isVisible(), await tel.getByRole('button', { name: 'Iniciar paseo' }).count()], [false, 0])
  await tel.filas.nth(1).focus()
  await tel.keyboard.press('Enter')
  await tel.waitForTimeout(100)
  assert.equal(await tel.evaluate(() => document.activeElement.getAttribute('aria-label')), 'Volver a la lista')
  await boton(tel, 'Ver mapa').click()
  await tel.keyboard.press('Escape')
  assert.deepEqual([await tel.getByRole('dialog').count(), await tel.det.isVisible()], [0, true])
  await tel.keyboard.press('Escape')
  await tel.waitForTimeout(100)
  assert.equal(await tel.det.isVisible(), false)
  assert.match(await tel.evaluate(() => document.activeElement.getAttribute('aria-label')), /^Abrir modo paseo de Cedritos/)
  await cierra(tel)
})

test('Z-9: what could not be read is said', async () => {
  const page = await entra('paseador', 'escritorio', 'Grupos', { cambia: (t) => { delete t.prestaciones } })
  assert.deepEqual([await page.det.count(), await page.locator('.dd-content .dd-nada, .dd-content .dd-fila').count(), await boton(page, 'Reintentar').first().isVisible()], [0, 0, true])
  await page.context().close()
})

test('Z-5 and Z-6: the groups and the outing at every size, with its questions open', async () => {
  const largo = 'Maximiliano'.repeat(10), malo = '<img src=x onerror="window.colado=1">'
  const page = await entra('independiente', 'escritorio', 'Grupos', { cambia: (t) => {
    const hoy = deHoy(t, CAMILO, '09:30')
    hoy[0].perros.nombre = largo; hoy[1].perros.nombre = malo; hoy[1].perros.certificado_salud = null
    for (const p of hoy) for (const hora of ['06:00', '12:00', '14:00']) t.prestaciones.push({ ...structuredClone(p), id: p.id.replace(/^.{8}/, `000006${hora.slice(0, 2)}`), estado: hora === '06:00' ? 'finalizado' : 'programado', grupos: { nombre: largo, zona: hora === '12:00' ? largo : '' }, detalle: { hora, duracion: 60 } })
  } })
  await revisa(page, 'groups')
  await page.setViewportSize({ width: 390, height: 844 })
  await page.filas.filter({ hasText: 'En curso' }).click()
  await revisa(page, 'outing')
  await boton(perro(page, largo), 'No salió').click()
  await boton(perro(page, malo), /^Incidente de /).click()
  await revisa(page, 'outing with its questions')
  assert.equal(await page.evaluate(() => window.colado), undefined)
  await cierra(page)
})
})

const arrastra = async (page, desde, hasta) => {
  await page.waitForTimeout(300) // what was saved is read again and draws it anew
  await Promise.all([desde, hasta].map((l) => l.waitFor()))
  const [a, b] = [await desde.boundingBox(), await hasta.boundingBox()]
  await page.mouse.move(a.x + 20, a.y + a.height / 2)
  await page.mouse.down()
  await page.mouse.move(b.x + b.width / 2, b.y + b.height - 12, { steps: 6 })
  await page.mouse.up()
}

describe('groups', { concurrency: 3 }, () => {
test('Z-1: Organizar moves a dog, today or always, and a whole group to another hour', async () => {
  const page = await entra('independiente', 'escritorio', 'Grupos', { cambia: (t) => { for (const g of t.grupos) g.grupo_membresias = g.grupo_membresias.filter((m) => m.perros.nombre !== 'Thor') } })
  await boton(page, 'Organizar').click()
  const [manana, tarde] = ['Mañana Teusaquillo', 'Tarde Teusaquillo'].map((n) => page.locator('.dd-org-gcard').filter({ hasText: n }))
  const chip = (donde, n) => donde.locator('.dd-org-chip').filter({ hasText: n }), id = (l, n) => l.find((x) => x.nombre === n).id
  const [canela, thor] = ['Canela', 'Thor'].map((n) => id(page.tablas.perros, n)), [gm, gt] = ['Mañana Teusaquillo', 'Tarde Teusaquillo'].map((n) => id(page.tablas.grupos, n))
  await arrastra(page, chip(manana, 'Canela'), tarde.locator('.dd-org-drop'))
  await boton(page, 'Solo hoy').click()
  await arrastra(page, chip(manana, 'Canela'), tarde.locator('.dd-org-drop'))
  await boton(page, 'Siempre (recurrente)').click()
  await arrastra(page, chip(page.locator('.dd-org > .dd-org-gcard'), 'Thor'), tarde.locator('.dd-org-drop'))
  await boton(page, 'Siempre (recurrente)').click()
  await arrastra(page, manana.locator('.dd-org-ghead'), page.locator('.dd-org-lane[data-hora="13:00"]'))
  await arrastra(page, chip(manana, 'Mora'), tarde.locator('.dd-org-drop'))
  await boton(page, 'Cancelar').click()
  await hasta(page, () => page.escrituras.length > 3)
  assert.deepEqual(page.escrituras.map((e) => [e.rpc, e.datos]), [
    ['propuesta_crear', { p_tipo: 'mover', p_perro: canela, p_grupo: gt, p_modo: 'hoy', p_fecha: HOY }],
    ['propuesta_crear', { p_tipo: 'mover', p_perro: canela, p_grupo: gt, p_modo: 'siempre', p_fecha: HOY }],
    ['propuesta_crear', { p_tipo: 'salida', p_perro: thor, p_grupo: gt, p_dias: null }],
    ['grupo_set_hora', { p_grupo: gm, p_hora: '13:00', p_fecha: HOY }],
  ])
  await boton(page, 'Por hora').click()
  assert.equal(await titulo(page), 'Teusaquillo')
  await cierra(page)
})

test('Z-5 and Z-6: Organizar at every size; the company\'s walker does not have it', async () => {
  const page = await entra('independiente', 'escritorio', 'Grupos', { cambia: (t) => { t.grupos.at(-1).grupo_membresias = []; for (const p of t.perros.slice(-2)) p.nombre = 'Maximiliano'.repeat(6) } })
  await boton(page, 'Organizar').click()
  await page.locator('.dd-org').waitFor()
  await revisa(page, 'organizer')
  await cierra(page)
  const santi = await entra('paseador', 'telefono', 'Grupos')
  assert.equal(await boton(santi, 'Organizar').count(), 0)
const alerta = (await santi.locator('.dd-alert-item').innerText()).replace(/\s+/g, ' ')
  for (const t of ['Max', 'Toby', 'Con cuidado', 'Reactividad', 'Usaquén · 08:00', 'Se gruñen por la pelota']) assert.ok(alerta.includes(t), alerta)
  await cierra(santi)
})
})

describe('dogs', { concurrency: 3 }, () => {
const MORA = { cambia: (t) => { const [m, , h] = t.perros.slice(-3); m.incompatibles = [{ id: h.id, nivel: 'no_tolera', motivo: 'celos', nota: 'Con la comida' }]; h.incompatibles = [{ id: m.id, nivel: 'no_tolera', motivo: 'celos', nota: 'Con la comida' }] } }
const id = (page, n) => page.tablas.perros.find((p) => p.nombre === n).id
const fila = (page, n) => page.filas.filter({ hasText: n })
const rpcs = (page) => page.escrituras.map((e) => e.rpc ? [e.rpc, e.datos] : [e.tabla, e.metodo, e.datos])
// A relation is written in both dogs: [dog, its list] each time.
const relaciones = (page) => page.pedidos.filter((p) => p.startsWith('PATCH')).map((p, i) => [p.split('id=eq.')[1], page.escrituras.filter((e) => e.metodo === 'PATCH')[i].datos.incompatibles])

test('Z-1: the company\'s walker looks up a dog and reads its sheet, with nothing of the owner\'s', async () => {
  const page = await entra('paseador', 'escritorio', 'Perros')
  const buscar = page.getByPlaceholder('Buscar por nombre o raza')
  await buscar.fill('SCHN')
  assert.deepEqual([await page.filas.count(), await titulo(page)], [1, 'Toby'], 'by breed, and its sheet is the one drawn')
  await buscar.fill('zzz')
  assert.deepEqual([await page.filas.count(), await page.det.count(), await page.getByText('Ningún perro coincide con tu búsqueda').count()], [0, 0, 1])
  await boton(page, 'Limpiar').click()
  assert.equal(await page.filas.count(), 12)
  await buscar.fill('toby')
  await page.det.locator('.dd-rel-open', { hasText: 'Max' }).click()
  assert.deepEqual([await titulo(page), await buscar.inputValue(), await page.filas.count()], ['Max', '', 12], 'the search does not hide the dog that was asked for')
  assert.match(await page.det.innerText(), /Certificado de salud vigente[\s\S]*Conducta\s+Sociable[\s\S]*Pasa primero el portón/i)
  assert.deepEqual([await page.locator('.dd-content').getByRole('button', { name: /Editar|Eliminar|Agregar|Quitar/ }).count(), await page.getByText('Dueños').count()], [0, 0])
  await cierra(page)
})

test('Z-1 and Z-7: an alert and a relation open the sheet of the dog; on the phone it covers the list and Back leaves it', async () => {
  const page = await entra('paseador', 'telefono', 'Grupos')
  await boton(page, 'Ver ficha de Toby').click()
  assert.deepEqual([await page.locator('.dd-tabbar .dd-on').getAttribute('aria-label'), await titulo(page)], ['Perros', 'Toby'])
  await page.waitForTimeout(100)
  assert.equal(await page.evaluate(() => document.activeElement.getAttribute('aria-label')), 'Volver a la lista')
  await page.setViewportSize({ width: 390, height: 420 })
  await page.det.locator('.dd-rel-open', { hasText: 'Max' }).click()
  await page.waitForTimeout(100)
  assert.deepEqual([await titulo(page), await page.det.evaluate((d) => d.scrollTop)], ['Max', 0], 'the other dog is read from its top')
  await page.goBack()
  await page.waitForTimeout(100)
  assert.deepEqual([await page.det.isVisible(), await page.filas.count(), await page.evaluate(() => document.activeElement.classList.contains('dd-fila'))], [false, 12, true])
  await cierra(page)
})

test('Z-1 and A2: the owner writes how two dogs get on; a question left open is not asked about another dog', async () => {
  const page = await entra('independiente', 'escritorio', 'Perros', MORA)
  const [canela, mora, thor] = ['Canela', 'Mora', 'Thor'].map((n) => id(page, n)), hoja = page.getByRole('dialog')
  assert.equal(await titulo(page), 'Canela', 'nobody touched a row')
  await boton(page, 'Agregar relación').click()
  assert.deepEqual([await hoja.locator('.dd-hoja-res').innerText(), await boton(hoja, 'Guardar relación').isDisabled()], ['Elige un perro', true])
  for (const n of ['Thor', 'Se toleran en paseo', 'Agresión']) await boton(hoja, n).click()
  await hoja.getByRole('searchbox').or(hoja.getByRole('textbox')).fill('Solo sueltos')
  assert.equal(await hoja.locator('.dd-hoja-res').innerText(), 'Thor\nSe toleran en paseo')
  await boton(hoja, 'Guardar relación').click()
  await hasta(page, () => page.escrituras.length > 1)
  const nueva = { nivel: 'tolera', nota: 'Solo sueltos', motivo: 'agresion' }, vieja = { nivel: 'no_tolera', nota: 'Con la comida', motivo: 'celos' }
  assert.deepEqual(relaciones(page), [[canela, [{ id: thor, ...nueva }]], [thor, [{ id: mora, ...vieja }, { id: canela, ...nueva }]]])
  page.escrituras.length = page.pedidos.length = 0
  await fila(page, 'Mora').click()
  await boton(page, 'Editar relación').click()
  assert.deepEqual([await hoja.locator('.dd-hoja-res').innerText(), await hoja.getByRole('searchbox').or(hoja.getByRole('textbox')).inputValue()], ['Thor\nNo se pueden ni ver', 'Con la comida'])
  await boton(hoja, 'Cancelar').click()
  await boton(page, 'Quitar relación').click()
  await fila(page, 'Thor').click()
  await fila(page, 'Mora').click()
  assert.equal(await boton(page, 'Sí, quitar').count(), 0, 'the question went away with its dog')
  await boton(page, 'Quitar relación').click()
  await boton(page, 'Sí, quitar').click()
  await hasta(page, () => page.escrituras.length > 1)
  assert.deepEqual(relaciones(page), [[mora, []], [thor, []]])
  await cierra(page)
})

test('Z-1: the window of a dog, part by part; what was written is still there after looking at another part', async () => {
  const page = await entra('independiente', 'escritorio', 'Perros'), hoja = page.getByRole('dialog')
  await fila(page, 'Mora').click()
  await boton(page, 'Editar Mora').click()
  await hoja.getByLabel('Nombre').fill('Mora Luz')
  await boton(hoja, 'Foto').click()
  await hoja.locator('input[type=file]').setInputFiles(camara)
  await hasta(page, () => page.pedidos.some((p) => p.startsWith('PUT /p/')))
  assert.ok(page.pedidos.includes(`PUT /p/${id(page, 'Mora')}`), 'the photo of this dog')
  await boton(hoja, 'Datos').click()
  await boton(hoja, 'Foto').click()
  assert.equal(await boton(hoja, 'Cambiar foto').isEnabled(), true)
  await boton(hoja, 'Recogida').click()
  const nota = hoja.getByLabel('Nota para el paseador')
  await nota.fill('Portería 3')
  await boton(hoja, 'Quitar').click()
  await boton(hoja, 'Sí, quitar').click()
  await boton(hoja, 'Datos').click()
  await boton(hoja, 'Recogida').click()
  await hasta(page, async () => (await hoja.getByText('Guardado:').count()) === 1)
  assert.equal(await hoja.getByText('Guardado:').count(), 1, 'the point is read again')
  await boton(hoja, 'Dueños').click()
  await hoja.getByRole('group', { name: 'Dueño principal' }).getByRole('button', { name: 'Tomás Gil' }).click()
  await boton(hoja, /^Agregar a .* como co-dueño$/).click()
  await boton(hoja, 'Datos').click()
  assert.equal(await hoja.getByLabel('Nombre').inputValue(), 'Mora Luz')
  await boton(hoja, 'Guardar perro').click()
  await hasta(page, () => page.escrituras.some((e) => e.metodo === 'PATCH'))
  const tomas = page.tablas.profiles.find((p) => p.nombre === 'Tomás Gil').id, m = id(page, 'Mora')
  assert.deepEqual(rpcs(page).map((e) => e.length < 3 ? e : [e[0], e[1], e[2].nombre, e[2].raza]), [
    ['recogida_borrar', { p_perro: m }], ['perro_dueno_principal', { p_perro: m, p_cliente: tomas }], ['coduenio_agregar', { p_perro: m, p_dueno: tomas }], ['perros', 'PATCH', 'Mora Luz', 'Criollo']])
  assert.equal(await titulo(page), 'Mora Luz')
  await cierra(page)
})

test('Z-1: a co-owner and a photo are taken away, a dog is removed and another one added', async () => {
  const page = await entra('independiente', 'escritorio', 'Perros', { cambia: (t) => {
    const canela = t.perros.find((p) => p.nombre === 'Canela'), sofia = t.profiles.find((p) => p.nombre === 'Sofía León')
    t.perro_duenos.push({ id: 'co', perro_id: canela.id, dueno_id: sofia.id, rol: 'co', estado: 'activo', profiles: { nombre: sofia.nombre }, perros: canela })
  } }), hoja = page.getByRole('dialog')
  const canela = id(page, 'Canela'), sofia = page.tablas.profiles.find((p) => p.nombre === 'Sofía León').id
  assert.match(await page.det.innerText(), /Dueños\s+T\s+Tomás Gil\s+Dueño principal\s+S\s+Sofía León\s+Co-dueño/)
  await boton(page, 'Editar Canela').click()
  await boton(hoja, 'Dueños').click()
  await boton(hoja, 'Quitar co-dueño').click()
  await boton(hoja, 'Sí, quitar').click()
  await boton(hoja, 'Foto').click()
  await boton(hoja, 'Quitar foto').click()
  await boton(hoja, 'Sí, quitar').click()
  await hasta(page, () => page.pedidos.some((p) => p.startsWith('DELETE')))
  await boton(hoja, 'Cerrar').click()
  await boton(page, 'Eliminar Canela').click()
  await fila(page, 'Thor').click()
  assert.equal(await boton(page, 'Sí, eliminar').count(), 0)
  await fila(page, 'Canela').click()
  await boton(page, 'Eliminar Canela').click()
  await boton(page, 'Sí, eliminar').click()
  await hasta(page, () => page.escrituras.length > 1)
  assert.deepEqual([page.pedidos.filter((p) => p.startsWith('DELETE')), rpcs(page)], [[`DELETE /p/${canela}`, `DELETE /p/${canela}`], [['coduenio_quitar', { p_perro: canela, p_dueno: sofia }], ['perro_eliminar', { p_id: canela }]]])
  await boton(page, 'Agregar perro').click()
  assert.deepEqual([await hoja.getByLabel('Nombre').inputValue(), await hoja.locator('.dd-cal-seg').count()], ['', 0], 'a new one: only its data')
  await hoja.getByLabel('Nombre').fill('Nube')
  await boton(hoja, 'Guardar perro').click()
  await hasta(page, () => page.escrituras.length > 2)
  const [tabla, metodo, datos] = rpcs(page).at(-1)
  assert.deepEqual([tabla, metodo, (Array.isArray(datos) ? datos[0] : datos).nombre], ['perros', 'POST', 'Nube'])
  await cierra(page)
})

test('Z-5, Z-6 and V-6: dogs at every size, with a name of 110 letters, and every part of the window', async () => {
  const largo = 'Maximiliano'.repeat(10)
  const page = await entra('independiente', 'escritorio', 'Perros', { cambia: (t) => { MORA.cambia(t); const [m, c, h] = t.perros.slice(-3); m.nombre = largo; h.nombre = '<img src=x onerror="window.colado=1">'; c.en_celo = c.enfermedad_contagiosa = true; for (const p of t.profiles.slice(-2)) p.nombre = largo; for (const d of t.perro_duenos) d.profiles.nombre = largo } })
  await fila(page, largo).click()
  await revisa(page, 'dogs')
  await boton(page, 'Editar relación').click()
  await revisa(page, 'relation')
  await boton(page, 'Cancelar').click()
  await boton(page, `Editar ${largo}`).click()
  for (const parte of ['Datos', 'Foto', 'Recogida', 'Dueños']) { await boton(page.getByRole('dialog'), parte).click(); await revisa(page, `window of the dog, ${parte}`) }
  assert.equal(await page.evaluate(() => window.colado), undefined)
  await cierra(page)
})

test('Z-9: dogs that could not be read are said, not drawn as none', async () => {
  const page = await entra('independiente', 'escritorio', 'Perros', { cambia: (t) => { delete t.perros } })
  assert.deepEqual([await boton(page, 'Reintentar').first().isVisible(), await page.locator('.dd-content .dd-nada').count()], [true, 0])
  await page.context().close()
  const nadie = await entra('paseador', 'escritorio', 'Perros', { cambia: (t) => { t.perros = [] } })
  assert.deepEqual([await nadie.locator('.dd-content .dd-nada').count(), await nadie.det.count()], [1, 0])
  await nadie.context().close()
})
})

describe('agenda', { concurrency: 3 }, () => {
const ventana = (page) => page.getByRole('dialog')
const bloque = (page, zona, dia) => page.locator('.dd-cal-ev').filter({ hasText: dia }).filter({ hasText: zona })
const vista = (page, n) => boton(page.locator('.dd-cal-bar'), n)

test('Z-1: the week of the owner: the day, the month, the arrows and what is shown', async () => {
  const page = await entra('independiente', 'escritorio', 'Agenda')
  const mes = page.locator('.dd-cal-month'), mini = page.locator('.dd-cal-mini')
  assert.equal(await vista(page, 'Semana').getAttribute('aria-pressed'), 'true')
  assert.equal(await page.locator('.dd-cal-dh').count(), 7)
  assert.equal(await page.locator('.dd-cal-ev').count(), 9)
  assert.deepEqual((await bloque(page, 'Teusaquillo', HOY).innerText()).split('\n').filter((x) => !x.includes('~')), ['Teusaquillo', '09:30 – 10:30'])
  await boton(page, 'Siguiente').click(); assert.equal(await mes.innerText(), '21–27 sep 2026')
  await boton(page, 'Anterior').click(); await boton(page, 'Anterior').click(); assert.equal(await mes.innerText(), '7–13 sep 2026')
  await boton(page, 'Hoy').click(); assert.equal(await mes.innerText(), '14–20 sep 2026')
  await vista(page, 'Día').click(); assert.equal(await mes.innerText(), 'Martes 15 sep 2026')
  assert.ok((await page.locator('.dd-cal-ev').innerText()).includes('Mora, Canela y Thor'), 'the day says who goes')
  await vista(page, 'Mes').click(); assert.equal(await mes.innerText(), 'Septiembre 2026')
  await boton(page, 'Mes siguiente').click(); assert.ok((await mini.innerText()).startsWith('Octubre 2026'))
  await boton(page, 'Mes anterior').click()
  await mini.getByRole('button', { name: 'Miércoles 16 de septiembre', exact: true }).click()
  assert.equal(await page.locator('.dd-cal-dy.sel').innerText(), '16')
  await vista(page, 'Semana').click()
  await hasta(page, async () => await page.locator('.dd-cal-ev').count() === 9)
  for (const n of ['Paseos', 'Guardería', 'Veterinaria', 'Descanso', 'Adiestramiento']) {
    const f = page.locator('.dd-cal-sitem').filter({ hasText: n }), antes = await f.getAttribute('aria-pressed')
    await f.click()
    assert.notEqual(await f.getAttribute('aria-pressed'), antes, n)
    if (n === 'Paseos') { assert.equal(await page.locator('.dd-cal-ev').count(), 0); await f.click() }
  }
  assert.equal(await page.locator('.dd-cal-ev').count(), 9)
  assert.deepEqual(page.escrituras, [])
  await cierra(page)
})

test('an outing at 06:00 is drawn at six, and two at the same hour are two', async () => {
  const page = await entra('independiente', 'escritorio', 'Agenda', { cambia: (t) => { for (const p of t.prestaciones) if (p.cuidador_id === CAMILO) { if (p.detalle.hora === '09:30') p.detalle.hora = '06:00'; else p.detalle.hora = p.fecha === '2026-09-16' ? '06:00' : '07:30' } } })
  const [seis, siete] = [bloque(page, '06:00 –', '2026-09-14'), bloque(page, '07:30 –', '2026-09-14')]
  const alto = async (l) => (await l.boundingBox()).y - (await page.locator('.dd-cal-times span').first().boundingBox()).y
  assert.ok(Math.abs(await alto(seis)) < 3 && Math.abs(await alto(siete) - 72) < 3, `${await alto(seis)} and ${await alto(siete)}`)
  const dos = await bloque(page, '06:00 –', '2026-09-16').evaluateAll((l) => l.map((e) => e.getBoundingClientRect()).map((r) => [r.left, r.right]).sort((a, b) => a[0] - b[0]))
  assert.equal(dos.length, 2)
  assert.ok(dos[0][1] <= dos[1][0], 'side by side')
  await bloque(page, '06:00 –', '2026-09-16').last().click()
  assert.equal(await page.locator('.dd-det-cuerpo .dd-fila').count(), 2, 'only the dogs of that outing')
  await cierra(page)
})

test('Z-1 and Z-7: an event opens beside the week, its dog opens a window, and Escape closes one at a time', async () => {
  const page = await entra('paseador', 'escritorio', 'Agenda')
  await bloque(page, 'Usaquén', HOY).click()
  assert.equal(await titulo(page), 'Usaquén')
  assert.ok((await page.det.innerText()).includes('Paseo grupal · Mar 15 sep · 08:00 – 09:00'))
  assert.equal(await page.locator('.dd-cal-ev[aria-current=true]').count(), 1)
  assert.equal(await page.locator('.dd-cal-side').isVisible(), false)
  await boton(page.det, 'Ver ficha de Rocky').click()
  assert.ok((await ventana(page).innerText()).includes('Labrador'))
  await page.keyboard.press('Escape'); assert.equal(await ventana(page).count(), 0)
  assert.equal(await titulo(page), 'Usaquén')
  await page.keyboard.press('Escape'); assert.equal(await page.det.count(), 0)
  await bloque(page, 'Cedritos', HOY).click()
  await boton(page, 'Cerrar ficha').click(); assert.equal(await page.det.count(), 0)
  assert.equal(await page.getByRole('button', { name: /descanso|Proponer|Tomar/i }).filter({ hasNotText: /^Descanso\d*$/ }).count(), 0, 'what is the owner\'s')
  await cierra(page)
})

test('Z-1: the owner drags an outing to another hour, today or always, and to another day; the walker of a company cannot', async () => {
  const page = await entra('independiente', 'escritorio', 'Agenda'), gm = page.tablas.grupos.find((g) => g.nombre === 'Mañana Teusaquillo').id
  const hacia = async (dia, hora) => {
    const a = await bloque(page, '09:30 –', HOY).boundingBox(), col = await page.locator('.dd-cal-col').filter({ hasText: dia }).boundingBox(), fila = await page.locator('.dd-cal-times span').filter({ hasText: hora }).boundingBox()
    await page.mouse.move(a.x + a.width / 2, a.y + 10); await page.mouse.down()
    await page.mouse.move(col.x + col.width / 2, fila.y + 40, { steps: 4 }); await page.mouse.move(col.x + col.width / 2, fila.y + 1); await page.mouse.up()
  }
  await hacia(HOY, '11:00'); await boton(page, 'Solo hoy').click(); await page.waitForTimeout(400)
  await hacia(HOY, '06:00'); await boton(page, 'Siempre (recurrente)').click(); await page.waitForTimeout(400)
  await hacia('2026-09-17', '14:00'); await hasta(page, () => page.escrituras.length > 2)
  const datos = (fecha, hora, modo) => ['bloque_reprogramar', { p_grupo: gm, p_fecha_old: HOY, p_fecha_new: fecha, p_hora: hora, p_modo: modo }]
  assert.deepEqual(page.escrituras.map((e) => [e.rpc, e.datos]), [datos(HOY, '11:00', 'hoy'), datos(HOY, '06:00', 'siempre'), datos('2026-09-17', '14:00', 'hoy')])
  await cierra(page)
  const suya = await entra('paseador', 'escritorio', 'Agenda'), b = await bloque(suya, 'Usaquén', HOY).boundingBox()
  await suya.mouse.move(b.x + 20, b.y + 10); await suya.mouse.down(); await suya.mouse.move(b.x + 20, b.y + 150, { steps: 4 }); await suya.mouse.up()
  assert.equal(await suya.locator('.dd-cal-ghost').count() + await boton(suya, 'Solo hoy').count(), 0)
  assert.deepEqual(suya.escrituras, [])
  await cierra(suya)
})

test('Z-1 and V-3: days off, taking a booking and proposing a service', async () => {
  const page = await entra('independiente', 'escritorio', 'Agenda', { responde: (rpc, d, t) => { if (rpc === 'prestacion_asignar') t.prestaciones.find((p) => p.id === d.p_id).cuidador_id = d.p_cuidador }, cambia: (t) => {
    t.negocios[1].cierres = [{ desde: '2026-09-18', hasta: '2026-09-19', nota: 'Puente' }]
    const p = structuredClone(t.prestaciones.find((x) => x.cuidador_id === CAMILO && x.fecha === HOY))
    t.prestaciones.push(Object.assign(p, { id: '00000006-0000-4000-8000-000000099999', fecha: '2026-09-16', estado: 'programado', cuidador_id: null, grupo_id: null, grupos: null }))
  } })
  assert.equal(await page.locator('.dd-cal-descanso').count(), 2)
  await page.locator('.dd-cal-sitem').filter({ hasText: 'Descanso' }).click(); assert.equal(await page.locator('.dd-cal-descanso').count(), 0)
  await boton(page, 'Tomar').click(); assert.equal(await boton(page, 'Tomar').count(), 0)
  await boton(page, 'Agregar descanso').click()
  const pie = ventana(page).locator('.dd-hoja-res'), agregar = boton(ventana(page), 'Agregar descanso')
  assert.equal(await pie.innerText(), 'Elige desde y hasta')
  await ventana(page).getByLabel('Desde').fill('2026-09-25'); await ventana(page).getByLabel('Hasta').fill('2026-09-24')
  assert.ok((await pie.innerText()).includes('Hasta va después de Desde') && await agregar.isDisabled())
  await ventana(page).getByLabel('Hasta').fill('2026-09-26')
  assert.equal(await pie.innerText(), 'Vie 25 sep → Sáb 26 sep')
  await agregar.click(); assert.equal(await ventana(page).count(), 0)
  await boton(page, 'Agregar descanso').click()
  await ventana(page).locator('.dd-va-item').filter({ hasText: 'Puente' }).getByRole('button').click()
  await boton(ventana(page), 'Sí, quitar').click()
  await boton(ventana(page), 'Cerrar').click()
  await boton(page, 'Proponer servicio').click()
  const enviar = boton(ventana(page), 'Enviar al cliente')
  assert.equal(await pie.innerText(), 'Elige un perro')
  await boton(ventana(page), 'Canela').click(); await boton(ventana(page), 'Paseo de barrio').click(); assert.ok(await enviar.isDisabled())
  await ventana(page).getByLabel('Fecha').fill('2026-09-21')
  assert.deepEqual((await pie.innerText()).split('\n'), ['Canela', 'Paseo de barrio', 'Lun 21 sep'])
  assert.equal(await ventana(page).locator('[aria-pressed=true]').count(), 2)
  await enviar.click(); await hasta(page, () => page.escrituras.length > 3)
  const id = (l, n) => page.tablas[l].find((x) => x.nombre === n).id
  assert.deepEqual(page.escrituras.map((e) => [e.rpc, e.datos]), [
    ['prestacion_asignar', { p_id: '00000006-0000-4000-8000-000000099999', p_cuidador: CAMILO }],
    ['negocio_cierre_agregar', { p_desde: '2026-09-25', p_hasta: '2026-09-26', p_nota: '' }],
    ['negocio_cierre_quitar', { p_desde: '2026-09-18' }],
    ['propuesta_crear', { p_tipo: 'reserva', p_perro: id('perros', 'Canela'), p_servicio: id('servicios', 'Paseo de barrio'), p_grupo: null, p_fecha: '2026-09-21' }],
  ])
  await cierra(page)
})

test('the phone starts on the day; the seven days and the whole month fit in it', async () => {
  const page = await entra('paseador', 'telefono', 'Agenda')
  assert.equal(await vista(page, 'Día').getAttribute('aria-pressed'), 'true')
  assert.equal(await page.locator('.dd-cal-dh').count(), 1)
  await vista(page, 'Semana').click()
  const dias = await page.locator('.dd-cal-dh').evaluateAll((l) => l.map((e) => e.getBoundingClientRect().right))
  assert.ok(dias.length === 7 && dias.every((x) => x <= 391), dias.join())
  await vista(page, 'Mes').click()
  const mes = await page.locator('.dd-cal-mcell').evaluateAll((l) => l.map((e) => e.getBoundingClientRect()).map((r) => [r.height, r.bottom]))
  const barra = (await page.locator('.dd-tabbar').boundingBox()).y
  assert.ok(mes.length >= 28 && mes.every(([alto, fin]) => alto < 96 && fin <= barra), mes.join(' '))
  await vista(page, 'Día').click()
  await page.locator('.dd-cal-ev').first().click(); assert.equal(await titulo(page), 'Usaquén')
  await page.goBack(); assert.equal(await page.det.count(), 0)
  await cierra(page)
})

test('Z-5, Z-6 and V-6: the agenda at every size, with an event and its windows open', async () => {
  const page = await entra('independiente', 'escritorio', 'Agenda')
  for (const v of ['Día', 'Semana', 'Mes']) { await vista(page, v).click(); await revisa(page, v) }
  await vista(page, 'Semana').click()
  for (const b of ['Agregar descanso', 'Proponer servicio']) { await boton(page, b).click(); await revisa(page, b); await page.keyboard.press('Escape') }
  await page.locator('.dd-cal-ev').first().click(); await revisa(page, 'the event')
  await boton(page.det, 'Ver ficha de Mora').click(); await revisa(page, 'the dog')
  await cierra(page)
})

test('Z-9: a week that could not be read is said, not drawn as empty', async () => {
  const page = await entra('paseador', 'escritorio', null)
  delete page.tablas.prestaciones
  await ir(page, 'Agenda'); await boton(page, 'Siguiente').click()
  await boton(page.locator('.dd-cal-main'), 'Reintentar').waitFor()
  assert.equal(await page.locator('.dd-cal-sitem .cnt').count(), 0, 'no count of what was not read')
  await page.context().close()
})
})

describe('profile', { concurrency: 3 }, () => {
const NEG = '00000001-0000-4000-8000-000000000002', SOFIA = '00000002-0000-4000-8000-000000000040', TOMAS = '00000002-0000-4000-8000-000000000041'
const id = (l, n) => l.find((x) => x.nombre === n).id
const fila = (page, n) => page.filas.filter({ hasText: n })
// What the page asked the server to change, as [function or table, data].
const pedido = (page) => page.escrituras.map((e) => [e.rpc ?? `${e.metodo} ${e.tabla}`, e.datos])
const escrito = (page, n) => hasta(page, () => page.escrituras.length >= n)
// Camilo's business with what the invented one lacks: two reviews, an invitation, a plan and a monthly service.
const lleno = (t) => {
  t.resenas.push(...[['Sofía León', SOFIA, 5, 'Mora vuelve feliz.'], ['Tomás Gil', TOMAS, 2, 'Llegó tarde dos veces.']].map(([nombre, autor_id, rating, texto], i) => ({ ...t.resenas[0], id: `0000001a-0000-4000-8000-00000000000${i}`, negocio_id: NEG, autor_id, rating, texto, estado: 'pendiente', publicar_nombre: !i, profiles: { nombre } })))
  t.invitaciones.push({ ...t.invitaciones[0], id: '0000001b-0000-4000-8000-000000000001', negocio_id: NEG, rol: 'cliente', email: 'nueva@example.com' })
  t.suscripciones.push({ ...t.suscripciones[0], id: '0000001c-0000-4000-8000-000000000001', negocio_id: NEG, perro_id: id(t.perros, 'Mora'), perros: { nombre: 'Mora' }, servicios: { nombre: 'Barrio al mes', tarifas: [{ precio_mensual: 280000 }] } })
  t.servicios.push({ ...t.servicios.find((s) => s.negocio_id === NEG), id: '0000001d-0000-4000-8000-000000000001', nombre: 'Barrio al mes', modelo_cobro: 'mensual', tarifas: { precio: 0, precio_mensual: 280000 } })
  t.incidentes = Array.from({ length: 52 }, (_, i) => ({ ...t.incidentes[0], id: `0000001e-0000-4000-8000-0000000000${10 + i}`, negocio_id: NEG, descripcion: `Raspón número ${i}`, created_at: new Date(Date.parse('2026-09-10T12:00:00Z') - i * 36e5).toISOString(), perros: { nombre: 'Thor' } }))
}
const OPCIONES = { independiente: ['Servicios y precios', 'Mis grupos', 'Clientes', 'Datos legales del negocio', 'Página de tu negocio', 'Políticas de tu negocio', 'Incidentes', 'Planes mensuales', 'Reportes y cobros', 'Reseñas', 'Mis datos', 'Mi horario', 'Editar perfil', 'Manual de uso', 'Idioma y letra', 'Ayuda y soporte'], paseador: ['Servicios y precios', 'Mis grupos', 'Mis datos', 'Mi horario', 'Editar perfil', 'Manual de uso', 'Idioma y letra', 'Ayuda y soporte'] }

test('Z-1: each walker has his options, the language at every size, and the help with who to contact', async () => {
  for (const [quien, tamano] of [['independiente', 'escritorio'], ['paseador', 'telefono']]) {
    const page = await entra(quien, tamano, 'Perfil'), hoja = page.getByRole('dialog')
    assert.deepEqual(await page.locator('.dd-perfil > .dd-pf-list > *').allInnerTexts(), OPCIONES[quien])
    assert.equal(await boton(page, 'Cambiar nombre').count(), quien === 'paseador' ? 0 : 1)
    await boton(page, 'Idioma y letra').click()
    assert.equal(await hoja.getByRole('button', { name: 'Español' }).getAttribute('aria-pressed'), 'true')
    await page.keyboard.press('Escape')
    await boton(page, 'Ayuda y soporte').click()
    const texto = await hoja.innerText()
    assert.ok(texto.includes(quien === 'paseador' ? 'hola@example.com' : 'Tu negocio aún no registró sus datos de contacto.'), texto)
    assert.deepEqual(await hoja.locator('a').evaluateAll((l) => l.map((a) => a.getAttribute('href'))), ['/manual', '/politicas'])
    await hoja.getByRole('button', { name: 'Cerrar', exact: true }).click(); assert.equal(await hoja.count(), 0)
    await cierra(page)
  }
})

test('Z-1: the company\'s walker reads services and groups without prices nor buttons to change them, and leaves the business after a question', async () => {
  const page = await entra('paseador', 'escritorio', 'Perfil/Servicios')
  assert.deepEqual([await page.filas.count(), await page.locator('.dd-content .dd-sv-price').count(), await page.getByText('$').count()], [3, 0, 0])
  await boton(page, 'Ver productos').click()
  assert.deepEqual([await page.filas.count(), await page.locator('.dd-content .dd-sv-price').count(), await page.getByText('$').count()], [1, 0, 0])
  await boton(page, 'Ver servicios').click()
  await fila(page, 'Baño y cepillado').click()
  assert.deepEqual((await page.det.innerText()).split('\n').filter(Boolean), ['Baño y cepillado', 'Baño', 'DURACIÓN', '90 min', 'Con champú para piel sensible.'])
  await ir(page, 'Perfil/Mis grupos')
  assert.deepEqual([await page.filas.count(), await page.locator('.dd-content button:not(.dd-fila, .dd-hor-back, .dd-det-x, .dd-ayuda-ir):visible').count()], [5, 0])
  await ir(page, 'Perfil')
  await boton(page, 'Salir del negocio').click(); await boton(page, 'Cancelar').click()
  assert.equal(page.escrituras.length, 0)
  await boton(page, 'Salir del negocio').click(); await boton(page, 'Sí, salir del negocio').click()
  await escrito(page, 1)
  assert.equal(page.escrituras[0].rpc, 'miembro_salir')
  await cierra(page)
})

test('Z-1 and V-4: a service is added, edited and removed; an area with the button, with Enter and out', async () => {
  const page = await entra('independiente', 'escritorio', 'Perfil/Servicios'), hoja = page.getByRole('dialog'), s = id(page.tablas.servicios, 'Paseo de barrio')
  await boton(page, 'Agregar servicio', true).first().click()
  await hoja.getByLabel('Nombre').fill('Baño en casa')
  await hoja.getByLabel('Tipo').selectOption('bano')
  await hoja.getByLabel(/Precio/).fill('40000')
  await boton(hoja, 'Guardar servicio').click()
  await boton(page, 'Editar Paseo de barrio').click()
  assert.deepEqual([await hoja.getByLabel('Nombre').inputValue(), await hoja.getByLabel(/Precio/).inputValue()], ['Paseo de barrio', '18000'])
  await hoja.getByLabel(/Precio/).fill('19000')
  await boton(hoja, 'Guardar servicio').click()
  assert.match(await fila(page, 'Paseo de barrio').innerText(), /19\.000/)
  const zona = page.getByLabel('Nueva zona', { exact: false })
  await zona.fill('Galerías'); await zona.press('Enter')
  await zona.fill('Palermo'); await boton(page, 'Agregar zona').click()
  await boton(page, 'Quitar Teusaquillo').click(); await boton(page, 'Cancelar').click()
  await boton(page, 'Quitar Teusaquillo').click(); await boton(page, 'Sí, quitar').click()
  await escrito(page, 5)
  await boton(page, 'Eliminar Paseo de barrio').click(); await boton(page, 'Sí, eliminar').click()
  await escrito(page, 6)
  assert.deepEqual(pedido(page), [
    ['servicio_guardar', { p_id: null, p_nombre: 'Baño en casa', p_tipo: 'bano', p_duracion: 0, p_precio: 40000, p_modelo: 'por_uso', p_descripcion: '' }],
    ['servicio_guardar', { p_id: s, p_nombre: 'Paseo de barrio', p_tipo: 'paseo', p_duracion: 60, p_precio: 19000, p_modelo: 'por_uso', p_descripcion: '' }],
    ['PATCH negocios', { zonas: ['Teusaquillo', 'Galerías'] }], ['PATCH negocios', { zonas: ['Teusaquillo', 'Palermo'] }], ['PATCH negocios', { zonas: [] }],
    ['PATCH servicios', { activo: false }]])
  await cierra(page)
})

test('Z-1 and V-4: a group is made, edited and removed, and its dogs with their days', async () => {
  const page = await entra('independiente', 'escritorio', 'Perfil/Mis grupos'), hoja = page.getByRole('dialog'), res = hoja.locator('.dd-hoja-res')
  const [g, tarde] = ['Mañana Teusaquillo', 'Tarde Teusaquillo'].map((n) => id(page.tablas.grupos, n)), [mora, canela] = ['Mora', 'Canela'].map((n) => id(page.tablas.perros, n)), s = id(page.tablas.servicios, 'Paseo de barrio')
  await boton(page, 'Agregar grupo').click()
  assert.deepEqual([await boton(hoja, 'Guardar grupo').isDisabled(), (await res.innerText()).split('\n')[0]], [true, 'Escribe el nombre'])
  await hoja.getByLabel('Nombre').fill('Noche')
  await boton(hoja, 'Teusaquillo').click(); await boton(hoja, 'Paseo de barrio').click(); await boton(hoja, 'Verde').click()
  await hoja.getByLabel('Hora de salida').fill('18'); await hoja.getByLabel('Minuto').fill('5')
  assert.deepEqual((await res.innerText()).split('\n'), ['Noche', '18:05 · 60 min · Teusaquillo'])
  assert.equal(await boton(hoja, 'Verde').getAttribute('aria-pressed'), 'true')
  await boton(hoja, 'Guardar grupo').click()
  await escrito(page, 1)
  await boton(page, 'Editar Mañana Teusaquillo').click()
  assert.equal(await hoja.getByLabel('Nombre').inputValue(), 'Mañana Teusaquillo')
  await boton(hoja, 'Sin servicio').click(); await boton(hoja, 'Guardar grupo').click()
  await escrito(page, 2)
  // Its dogs: the days of one, one out after a question, one in.
  await boton(page, 'Cambiar días de Canela').click()
  await hoja.getByLabel('Sáb').uncheck(); await boton(hoja, 'Guardar').click()
  await escrito(page, 3)
  await boton(page, 'Quitar a Mora').click(); await boton(page, 'Cancelar').click()
  await boton(page, 'Quitar a Mora').click(); await boton(page, 'Sí, quitar').click()
  await escrito(page, 4)
  // A question left open in one group is not asked in another.
  await boton(page, 'Eliminar Mañana Teusaquillo').click()
  await fila(page, 'Tarde Teusaquillo').click()
  assert.equal(await page.getByRole('group', { name: 'Confirmar' }).count(), 0)
  await boton(page.det, 'Agregar perro').click()
  await hoja.locator('.dd-gchip', { hasText: 'Canela' }).click(); await boton(hoja, 'Guardar').click()
  await escrito(page, 5)
  await boton(page, 'Eliminar Tarde Teusaquillo').click(); await boton(page, 'Sí, eliminar').click()
  await escrito(page, 6)
  const campos = { nombre: 'Noche', zona: 'Teusaquillo', hora: '18:05', duracion_min: 60, servicio_id: s, color: 'green' }
  assert.deepEqual(pedido(page).map(([a, d]) => [a, a.startsWith('POST') ? d : Object.fromEntries(Object.entries(d).filter(([k]) => ['p_grupo', 'p_nombre', 'p_servicio', 'p_perro', 'p_dias'].includes(k)))]), [
    ['POST grupos', { negocio_id: NEG, cuidador_id: CAMILO, activo: true, ...campos }],
    ['grupo_actualizar', { p_grupo: g, p_nombre: 'Mañana Teusaquillo', p_servicio: null }],
    ['propuesta_crear', { p_perro: canela, p_grupo: g, p_dias: [1, 2, 3, 4, 5] }],
    ['grupo_quitar_perro', { p_grupo: g, p_perro: mora }],
    ['propuesta_crear', { p_perro: canela, p_grupo: tarde, p_dias: null }],
    ['grupo_eliminar', { p_grupo: tarde }]])
  await cierra(page)
})

test('Z-1: a client is invited, an invitation withdrawn and a client removed; no phone is shown', async () => {
  const page = await entra('independiente', 'escritorio', 'Perfil/Clientes', { cambia: lleno, responde: (rpc) => rpc === 'invitacion_crear' ? 'ABCD-EFGH-JKLM-NP' : null })
  await page.evaluate(() => { window.copiado = []; Object.defineProperty(navigator, 'clipboard', { value: { writeText: (t) => (window.copiado.push(t), Promise.resolve()) } }) })
  await boton(page, 'Invitar').click()
  assert.equal(await boton(page, 'Crear invitación').isDisabled(), true)
  await page.getByLabel('Correo del cliente').fill('Otro@example.com'); await boton(page, 'Crear invitación').click()
  await page.getByText('ABCD-EFGH-JKLM-NP').waitFor()
  await boton(page, 'Copiar código').click(); await boton(page, 'Copiar link').click()
  const [, codigo, link] = await page.evaluate(() => window.copiado)
  assert.equal(codigo, 'ABCD-EFGH-JKLM-NP'); assert.match(link, /\/unirse\?codigo=ABCD-EFGH-JKLM-NP$/)
  await boton(page, 'Listo').click(); assert.equal(await page.getByText('ABCD-EFGH-JKLM-NP').count(), 0)
  await boton(page, 'Revocar invitación').click(); await boton(page, 'Sí, revocar').click()
  await fila(page, 'Tomás Gil').click()
  assert.equal((await page.det.innerText()).includes('+57'), false)
  await boton(page, 'Dar de baja a Tomás Gil').click()
  await fila(page, 'Sofía León').click(); await fila(page, 'Tomás Gil').click()
  assert.equal(await boton(page, 'Sí, dar de baja').count(), 0, 'the question is forgotten')
  await boton(page, 'Dar de baja a Tomás Gil').click(); await boton(page, 'Sí, dar de baja').click()
  await escrito(page, 3)
  assert.deepEqual(pedido(page), [['invitacion_crear', { p_rol: 'cliente', p_email: 'Otro@example.com' }], ['invitacion_revocar', { p_id: '0000001b-0000-4000-8000-000000000001' }], ['miembro_dar_de_baja', { p_usuario: TOMAS }]])
  assert.deepEqual(await page.det.locator('.dd-fila .nm').allInnerTexts(), ['Canela', 'Thor'])
  await boton(page.det, 'Ver ficha de Canela').click()
  assert.equal(await titulo(page), 'Canela')
  await cierra(page)
})

test('Z-1: a review is approved, and rejected only with one of the four causes', async () => {
  const page = await entra('independiente', 'escritorio', 'Perfil/Reseñas', { cambia: lleno }), causas = ['Ofensiva o discriminatoria', 'Contiene datos personales', 'No es sobre el servicio', 'Falsa o spam']
  await fila(page, 'Sofía León').click(); await boton(page, 'Aprobar').click()
  assert.match(await fila(page, 'Sofía León').innerText(), /Aprobada/)
  await fila(page, 'Tomás Gil').click()
  assert.match(await page.det.innerText(), /Sin permiso para publicar su nombre/)
  await boton(page, 'Rechazar').click(); await boton(page, 'Cancelar').click()
  for (const c of causas) {
    await boton(page, 'Rechazar').click(); await boton(page, c).click()
    assert.match(await page.det.innerText(), /Rechazada/)
    if (c !== causas.at(-1)) await boton(page, 'Aprobar').click()
  }
  const [r0, r1] = ['0', '1'].map((n) => `0000001a-0000-4000-8000-00000000000${n}`), si = ['resena_moderar', { p_id: r1, p_estado: 'aprobada', p_motivo: null }], no = (m) => ['resena_moderar', { p_id: r1, p_estado: 'rechazada', p_motivo: m }]
  await escrito(page, 8)
  assert.deepEqual(pedido(page), [['resena_moderar', { ...si[1], p_id: r0 }], no('ofensiva'), si, no('datos_personales'), si, no('no_relacionada'), si, no('falsa_o_spam')])
  await cierra(page)
})

test('Z-1: the seven days and the two slots of the schedule', async () => {
  const page = await entra('paseador', 'telefono', 'Perfil/Mi horario'), dias = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom']
  for (const d of dias) { await boton(page, d).click(); assert.equal(await boton(page, d).getAttribute('aria-pressed'), 'true') }
  await boton(page, 'Dom').click()
  await page.getByLabel('Hasta', { exact: true }).fill('6')
  assert.deepEqual([await boton(page, 'Guardar horario').isDisabled(), await page.locator('.dd-hor-err').count()], [true, 1])
  await page.getByLabel('Hasta', { exact: true }).fill('11')
  await boton(page, 'Segunda franja (tarde)').click()
  await page.getByLabel('Segunda franja (tarde), Hasta').fill('19')
  await boton(page, 'Guardar horario').click()
  await escrito(page, 1)
  assert.deepEqual(pedido(page), [['PATCH profiles', { horario: { dias: ['lun', 'mar', 'mie', 'jue', 'vie', 'sab'], franjas: [['07:00', '11:00'], ['15:00', '19:00']] } }]])
  await cierra(page)
})

test('Z-1 and V-4: an incident is reported from its window, and the older ones are read with "Ver más"', async () => {
  const page = await entra('independiente', 'escritorio', 'Perfil/Incidentes', { cambia: lleno }), hoja = page.getByRole('dialog'), res = hoja.locator('.dd-hoja-res')
  assert.equal(await page.filas.count(), 50)
  await fila(page, 'Raspón número 7').click()
  assert.match(await page.det.innerText(), /Raspón número 7/)
  await alFinal(page); await boton(page, 'Ver más').click(); await hasta(page, async () => await page.filas.count() > 50)
  assert.deepEqual([await page.filas.count(), await boton(page, 'Ver más').count()], [52, 0])
  assert.match(await page.det.innerText(), /Raspón número 7/, 'the one on screen stays')
  await boton(page, 'Reportar un incidente').click()
  const enviar = boton(hoja, 'Reportar')
  assert.deepEqual([await enviar.isDisabled(), await res.innerText()], [true, 'Elige el perro.'])
  await boton(hoja, 'Thor').click(); assert.match(await res.innerText(), /Thor\nElige el tipo/)
  for (const t of ['Pérdida', 'Lesión', 'Problema de salud', 'Fallecimiento', 'Otro', 'Pelea']) { await boton(hoja, t).click(); assert.ok((await res.innerText()).includes(t), t) }
  assert.equal(await hoja.locator('.dd-gchip[aria-pressed="true"]').count(), 2)
  await hoja.getByLabel('Descripción del incidente').fill('Corto'); assert.equal(await enviar.isDisabled(), true)
  await boton(hoja, 'Cancelar').click(); assert.equal(await hoja.count(), 0)
  await boton(page, 'Reportar un incidente').click()
  await boton(hoja, 'Thor').click(); await boton(hoja, 'Pelea').click()
  await hoja.getByLabel('Descripción del incidente').fill('Se peleó por una pelota en el parque'); await enviar.click()
  await escrito(page, 1)
  const [[rpc, { p_id, ...datos }]] = pedido(page)
  assert.deepEqual([rpc, datos, typeof p_id], ['incidente_reportar', { p_perro: id(page.tablas.perros, 'Thor'), p_prestacion: null, p_tipo: 'pelea', p_descripcion: 'Se peleó por una pelota en el parque' }, 'string'])
  await cierra(page)
})

test('Z-1 and V-4: a monthly plan is activated and another cancelled; months, files and charges of the reports', async () => {
  const page = await entra('independiente', 'escritorio', 'Perfil/Planes', { cambia: lleno }), hoja = page.getByRole('dialog'), res = hoja.locator('.dd-hoja-res')
  await boton(page, 'Activar plan mensual').click()
  assert.equal(await boton(hoja, 'Activar plan').isDisabled(), true)
  await boton(hoja, 'Thor').click(); await hoja.getByRole('button', { name: /Barrio al mes/ }).click()
  assert.match(await res.innerText(), /^Thor\nBarrio al mes · \$/)
  await boton(hoja, 'Activar plan').click()
  await boton(page, 'Cancelar plan').click()
  await ir(page, 'Perfil/Reseñas'); await ir(page, 'Perfil/Planes')
  assert.equal(await page.getByRole('button', { name: /^Sí,/ }).count(), 0, 'the question is forgotten')
  await boton(page, 'Cancelar plan').click(); await page.getByRole('button', { name: /^Sí,/ }).click()
  await escrito(page, 2)
  assert.deepEqual(pedido(page), [['plan_mensual_activar', { p_perro: id(page.tablas.perros, 'Thor'), p_servicio: '0000001d-0000-4000-8000-000000000001' }], ['plan_mensual_cancelar', { p_plan: '0000001c-0000-4000-8000-000000000001' }]])
  await ir(page, 'Perfil/Reportes')
  const mes = page.locator('.dd-rep-cab .dd-cal-month'), este = await mes.innerText()
  await boton(page, 'CSV').waitFor()
  assert.equal(await boton(page, 'Mes siguiente').isDisabled(), true)
  await boton(page, 'Mes anterior').click(); assert.notEqual(await mes.innerText(), este)
  await boton(page, 'Mes siguiente').click(); assert.equal(await mes.innerText(), este)
  for (const [b, ext] of [['CSV', /\.csv$/], ['Excel', /\.xls/]]) {
    const [archivo] = await Promise.all([page.waitForEvent('download'), boton(page, b).click()])
    assert.match(archivo.suggestedFilename(), ext)
  }
  await page.locator('.dd-bloque').filter({ hasText: 'Pendientes de cobro' }).locator('.dd-fila').first().click()
  await page.det.locator('.dd-cobrar-btn').first().click(); await escrito(page, 3)
  assert.equal(page.escrituras.at(-1).rpc, 'cobro_marcar')
  await cierra(page)
})

test('Z-1: legal data, policies and the name of the business are saved; signing out with work unsent asks first', async () => {
  const page = await entra('independiente', 'escritorio', 'Perfil/Datos legales')
  for (const [campo, v] of [['Nombre o razón social', 'Camilo Rojas'], ['Número de documento', '1000000000'], ['Dirección de notificaciones', 'Calle 1'], ['Teléfono', '+57 300 000 0009'], ['correo@ejemplo.com', 'camilo@example.com']]) await page.getByPlaceholder(campo, { exact: true }).fill(v)
  await boton(page, 'Cédula de ciudadanía').click(); await boton(page, 'Guardar').click()
  await escrito(page, 1)
  await ir(page, 'Perfil/Políticas')
  const n = await page.locator('.dd-pol-txt').count()
  assert.ok(n > 3)
  for (const c of await page.locator('.dd-pol-txt').all()) await c.fill('Texto propio de esta política, con lo que hace el negocio.')
  await boton(page, 'Publicar nueva versión').click(); await escrito(page, 2)
  await ir(page, 'Perfil'); await boton(page, 'Cambiar nombre').click()
  await page.getByPlaceholder('Nombre del negocio').fill('Paseos Camilo'); await boton(page, 'Guardar nombre').click(); await escrito(page, 3)
  const [[a, legal], [b, pol], c] = pedido(page)
  assert.deepEqual([a, Object.values(legal).map(String).sort()], ['negocio_identidad_guardar', ['+57 300 000 0009', '1000000000', 'CC', 'Calle 1', 'Camilo Rojas', 'camilo@example.com']])
  assert.equal(b, 'negocio_politica_publicar'); assert.match(JSON.stringify(pol), /Texto propio de esta política/)
  assert.deepEqual(c, ['negocio_renombrar', { p_nombre: 'Paseos Camilo' }])
  // Without signal an incident waits in the device: leaving now would lose it.
  await ir(page, 'Perfil/Incidentes'); await page.context().setOffline(true)
  await boton(page, 'Reportar un incidente').click()
  const hoja = page.getByRole('dialog')
  await boton(hoja, 'Mora').click(); await boton(hoja, 'Lesión').click(); await hoja.getByLabel('Descripción del incidente').fill('Una cortada en la pata'); await boton(hoja, 'Reportar').click()
  await ir(page, 'Perfil'); await boton(page, 'Cerrar sesión').click()
  await page.getByText('1 sin enviar: se perderán si cierras sesión').waitFor()
  await boton(page, 'Cancelar').click(); assert.equal(await boton(page, 'Descartar y salir').count(), 0)
  await boton(page, 'Cerrar sesión').click(); await page.context().setOffline(false); await boton(page, 'Descartar y salir').click()
  await page.waitForURL(/\/login/)
  assert.deepEqual(page.errores, [])
  await page.context().close()
})

test('Z-7: on the phone each option opens its row over the list, and Back returns one step at a time', async () => {
  const page = await entra('independiente', 'telefono', null, { cambia: lleno })
  for (const [op, nombre] of [['Servicios', 'Paseo de barrio'], ['Mis grupos', 'Mañana Teusaquillo'], ['Clientes', 'Sofía León'], ['Reseñas', 'Tomás Gil'], ['Incidentes', 'Raspón número 3']]) {
    await ir(page, `Perfil/${op}`)
    assert.equal(await page.locator('.dd-detalle.abierta').count(), 0, op)
    await fila(page, nombre).first().click()
    assert.ok((await page.locator('.dd-detalle.abierta').innerText()).includes(nombre), op)
    await hasta(page, () => page.evaluate(() => history.state?.detalle))
    await page.goBack()
    assert.deepEqual([await page.locator('.dd-detalle.abierta').count(), await fila(page, nombre).count() > 0], [0, true], op)
    await boton(page, /^Volver/).first().click()
    assert.equal(await page.locator('.dd-perfil').count(), 1, op)
  }
  await cierra(page)
})

const TODAS = ['', '/Servicios', '/Mis grupos', '/Clientes', '/Datos legales', '/Políticas', '/Incidentes', '/Planes', '/Reportes', '/Reseñas', '/Mi horario']
for (const [nombre, lista] of [['first half', TODAS.slice(0, 5)], ['second half', TODAS.slice(5)]]) test(`Z-5 and Z-6: the profile and its options at every size, ${nombre}`, async () => {
  const page = await entra('independiente', 'escritorio', null, { cambia: (t) => { lleno(t); t.profiles.find((p) => p.nombre === 'Tomás Gil').nombre = 'Maximiliano'.repeat(10); t.grupos.at(-1).nombre = 'Teusaquillo'.repeat(10) } })
  for (const op of lista) { await ir(page, `Perfil${op}`); if (await page.filas.count()) await page.filas.filter({ visible: true }).last().click(); await revisa(page, op || 'profile') }
  await cierra(page)
})

test('V-6: the windows of the profile at every size', async () => {
  const page = await entra('independiente', 'escritorio', null, { cambia: lleno })
  for (const [op, b] of [['', 'Ayuda y soporte'], ['/Servicios', 'Editar Paseo de barrio'], ['/Mis grupos', 'Editar Mañana Teusaquillo'], ['/Mis grupos', 'Agregar perro'], ['/Mis grupos', 'Cambiar días de Canela'], ['/Clientes', 'Invitar'], ['/Incidentes', 'Reportar un incidente'], ['/Planes', 'Activar plan mensual']]) {
    await page.setViewportSize({ width: 1280, height: 800 })
    await ir(page, `Perfil${op}`); await boton(page, b).click(); await page.getByRole('dialog').waitFor()
    await revisa(page, b); await page.keyboard.press('Escape')
    assert.equal(await page.getByRole('dialog').count(), 0, b)
  }
  await cierra(page)
})

test('Z-9: what an option could not read is said, and nothing can be saved over it', async () => {
  const page = await entra('independiente', 'escritorio', null, { cambia: (t) => { for (const x of ['servicios', 'invitaciones', 'resenas', 'incidentes', 'suscripciones', 'negocio_identidad']) delete t[x] } })
  for (const op of ['Servicios', 'Clientes', 'Reseñas', 'Incidentes', 'Planes', 'Datos legales']) {
    await ir(page, `Perfil/${op}`)
    await boton(page.locator('.dd-content'), 'Reintentar').first().waitFor()
    assert.equal(await page.locator('.dd-content').getByText(/^(Sin |Aún no|No tienes|Ningún)/).count(), 0, op)
  }
  assert.equal(await boton(page, 'Guardar').count(), 0)
  await page.context().close()
})
})
