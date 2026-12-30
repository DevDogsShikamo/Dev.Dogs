// The walker's portal (docs/sdd/TASK-047.md, section 5): the company's walker and the independent one, on the invented business.
// Every action of the annex is pressed and what it asks the server is compared; no account and no staging.
import { describe, test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { abrir } from './_fotos.mjs'
import { ANCHOS, defectos, entrar, HOY, ir, refrescar } from './_portales.mjs'

let ui
before(async () => { ui = await abrir() }, { timeout: 60_000 })
after(() => ui?.cerrar())

const CAMILO = '00000002-0000-4000-8000-000000000009', SANTI = '00000002-0000-4000-8000-000000000002'
const boton = (donde, name, exact = true) => donde.getByRole('button', { name, exact })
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

describe('home and the outing', { concurrency: 3 }, () => {
test('the home: figures, what comes next with how much is done, and today\'s outings as rows', async () => {
  const page = await entra('paseador', 'escritorio')
  assert.deepEqual(await page.locator('.dd-cifra').allInnerTexts(), ['2\nsalidas hoy', '6\nperros hoy'])
  const lema = await page.locator('.dd-lema').innerText()
  for (const t of ['Sigue a las 15:00', 'Cedritos', 'Nala, Coco y Oreo', '1 de 2']) assert.ok(lema.includes(t), `${t}: ${lema}`)
  assert.deepEqual(await page.filas.evaluateAll((l) => l.map((f) => f.innerText.split('\n'))), [['08:00', 'Usaquén', 'Rocky, Max, Toby y Coco', 'Finalizado'], ['15:00', 'Cedritos', 'Nala, Coco y Oreo', 'Programado']])
  assert.equal(await titulo(page), 'Cedritos')
  assert.equal(await page.getByRole('button', { name: /Notificaciones|datos legales/ }).count(), 0, 'what is the owner\'s')
  await cierra(page)
})

test('Z-1: the doors of the home', async () => {
  const page = await entra('paseador', 'escritorio')
  for (const [abre, donde] of [[page.locator('.dd-cifra').first(), 'Grupos'], [page.locator('.dd-cifra').last(), 'Perros'], [boton(page, 'Ver alertas de compatibilidad'), 'Grupos'], [boton(page, 'Agregar perro / editar grupos'), 'Grupos']]) {
    await ir(page, 'Inicio')
    await abre.click()
    assert.equal(await seccion(page), donde)
  }
  await ir(page, 'Inicio')
  await boton(page, 'Ver mapa de recogidas de hoy').click()
  assert.equal(await page.getByRole('dialog', { name: 'Mapa de recogidas de hoy' }).getByText('15:00 · Nala').count(), 1)
  await cierra(page)

  const camilo = await entra('independiente', 'escritorio')
  assert.match(await camilo.locator('.dd-lema').innerText(), /En curso desde 09:30\s+Teusaquillo\s+Mora, Canela y Thor/)
  await boton(camilo, 'Completar los datos legales').click()
  await camilo.getByRole('button', { name: 'Volver' }).first().waitFor()
  await ir(camilo, 'Inicio')
  await boton(camilo, 'Notificaciones').click()
  assert.equal(await camilo.getByText('Carlos Medina reservó un baño para Kira').isVisible(), true)
  await cierra(camilo)
})

test('A2 and Z-1: start and finish send the dogs of the outing drawn, touched or not, and it stays on screen', async () => {
  const page = await entra('paseador', 'escritorio')
  const suyos = (hora) => deHoy(page.tablas, SANTI, hora).map((p) => p.id)
  await boton(page.det, 'Iniciar paseo').click() // the default one: no row was touched
  await page.waitForTimeout(300)
  assert.deepEqual(page.escrituras, [{ rpc: 'paseo_marcar', datos: { p_ids: suyos('15:00'), p_estado: 'en_curso' } }])
  assert.match(await page.filas.nth(1).innerText(), /En curso/)
  await boton(page.det, 'Finalizar paseo').click()
  await page.waitForTimeout(300)
  assert.deepEqual(page.escrituras[1], { rpc: 'paseo_marcar', datos: { p_ids: suyos('15:00'), p_estado: 'finalizado', p_nota: null } })
  assert.deepEqual([await titulo(page), await page.det.getByText('Paseo finalizado').isVisible(), await boton(page.det, 'Iniciar paseo').count()], ['Cedritos', true, 0])
  assert.match(await page.locator('.dd-lema').innerText(), /2 de 2/)
  await cierra(page)
})

test('a double tap on Iniciar does not finish the walk nor starts the next one', async () => {
  const page = await entra('paseador', 'telefono', null, { cambia: (t) => { for (const p of deHoy(t, SANTI, '08:00')) { p.estado = 'programado'; p.detalle = { ...p.detalle, hora: '10:00', hora_recibido: undefined, hora_entrega: undefined } } } })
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
  const page = await entra('paseador', 'escritorio', null, { cambia: (t) => deHoy(t, SANTI, '15:00').forEach((p) => { p.estado = 'en_curso' }) })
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
  const page = await entra('independiente', 'telefono')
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
const camara = 'public/login-hero.jpg'

test('photos: they carry the dogs ticked, and one still going up stays in its outing', async () => {
  const page = await entra('paseador', 'escritorio', null, unaFoto)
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
  const page = await entra('paseador', 'escritorio', null, unaFoto)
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
    const page = await entra('paseador', tamano)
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
  const page = await entra('paseador', 'telefono')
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
  const page = await entra('paseador', 'escritorio', null, { cambia: (t) => { const [a, b, c] = deHoy(t, SANTI, '15:00'); a.perros.en_celo = true; b.perros.enfermedad_contagiosa = true; c.perros.certificado_salud = null } })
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
  const page = await entra('paseador', 'escritorio')
  await page.waitForTimeout(400)
  const antes = page.pedidos.length
  await page.filas.first().click()
  assert.deepEqual([page.pedidos.slice(antes), await page.filas.evaluateAll((l) => l.map((f) => f.getAttribute('aria-current')))], [[], ['true', 'false']])
  await cierra(page)
  const tel = await entra('paseador', 'telefono')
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
  const page = await entra('paseador', 'escritorio', null, { cambia: (t) => { delete t.prestaciones } })
  assert.deepEqual([await page.det.count(), await page.locator('.dd-nada, .dd-lema, .dd-cifra').count(), await boton(page, 'Reintentar').first().isVisible()], [0, 0, true])
  await page.context().close()
})

test('Z-5 and Z-6: the home and the outing at every size, with its questions open', async () => {
  const largo = 'Maximiliano'.repeat(10), malo = '<img src=x onerror="window.colado=1">'
  const page = await entra('independiente', 'escritorio', null, { cambia: (t) => {
    const hoy = deHoy(t, CAMILO, '09:30')
    hoy[0].perros.nombre = largo; hoy[1].perros.nombre = malo; hoy[1].perros.certificado_salud = null
    for (const p of hoy) for (const hora of ['06:00', '12:00', '14:00']) t.prestaciones.push({ ...structuredClone(p), id: p.id.replace(/^.{8}/, `000006${hora.slice(0, 2)}`), estado: hora === '06:00' ? 'finalizado' : 'programado', grupos: { nombre: largo, zona: hora === '12:00' ? largo : '' }, detalle: { hora, duracion: 60 } })
  } })
  await revisa(page, 'home')
  await page.setViewportSize({ width: 390, height: 844 })
  await page.filas.filter({ hasText: 'En curso' }).click()
  await revisa(page, 'outing')
  await boton(perro(page, largo), 'No salió').click()
  await boton(perro(page, malo), 'Incidente').click()
  await revisa(page, 'outing with its questions')
  await page.setViewportSize({ width: 1280, height: 800 })
  await ir(page, 'Grupos')
  await revisa(page, 'groups')
  assert.equal(await page.evaluate(() => window.colado), undefined)
  await cierra(page)
})
})

const arrastra = async (page, desde, hasta) => {
  await page.waitForTimeout(300) // what was saved is read again and draws it anew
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
  await boton(page, 'Timeline').click()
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
