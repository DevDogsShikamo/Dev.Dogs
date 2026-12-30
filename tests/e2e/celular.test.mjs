// The portals on a narrow phone (360 px): what people read is never squeezed, covered or cut, the walker's week opens at
// today, and the forms speak Spanish. Fixtures of tenant A, plus three throwaway bookings and one outing.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { admin, credentials, day, ids, seed, writePrestaciones } from '../security/_actors.mjs'
import { iniciar, startApp } from './_app.mjs'
import { diaCorto, diaLargo } from '../../src/lib/isla.js'

const A = ids.negocios.A
const u = ids.users
const PORTAL = { OWNER: 'empresa', CLIENT: 'cliente', WALKER_CO: 'app', WALKER_IND: 'app' }
const SALIDA = 'Salida Celular E2E'
const made = []
let app

async function cleanup() {
  const db = admin()
  if (made.length) await db.from('prestaciones').delete().in('id', made)
  for (const g of (await db.from('grupos').select('id').eq('negocio_id', A).eq('nombre', SALIDA)).data) {
    await db.from('prestaciones').delete().eq('grupo_id', g.id)
    await db.from('grupo_membresias').delete().eq('grupo_id', g.id)
    await db.from('grupos').delete().eq('id', g.id)
  }
}
before(async () => {
  await seed()
  await cleanup()
  const walk = { negocio_id: A, perro_id: ids.perros.d1, tipo: 'paseo', servicio_id: ids.servicios.paseoA, grupo_id: null, cuidador_id: u.WALKER_CO, precio_aplicado: 20000, estado: 'programado' }
  const { data } = await writePrestaciones([
    { ...walk, fecha: day(1), detalle: { hora: '08:00' } },
    { ...walk, fecha: day(2), detalle: { hora: '07:00' } },
    { ...walk, fecha: day(0), detalle: { hora: '10:00' } },
  ])
  made.push(...data.map((r) => r.id))
  const { data: g, error } = await admin().from('grupos').insert({ negocio_id: A, nombre: SALIDA, zona: 'Norte', servicio_id: ids.servicios.paseoA, cuidador_id: u.WALKER_CO, hora: '23:59', duracion_min: 60 }).select('id').single()
  assert.equal(error, null, error?.message)
  assert.equal((await admin().from('grupo_membresias').insert({ grupo_id: g.id, perro_id: ids.perros.d1 })).error, null)
  app = await startApp()
}, { timeout: 120_000 })
after(async () => {
  await cleanup()
  await app?.stop()
})

async function loginAs(actor) {
  const page = await app.newPage()
  await page.setViewportSize({ width: 360, height: 740 })
  await page.goto(`${app.url}/login`)
  const { email, password } = credentials(actor)
  await iniciar(page, email, password)
  await page.waitForURL(`**/${PORTAL[actor]}`, { timeout: 60_000 })
  await page.getByRole('button', { name: 'Inicio', exact: true }).filter({ visible: true }).first().waitFor({ timeout: 60_000 })
  await page.waitForLoadState('networkidle')
  return page
}
const go = async (page, name) => {
  await page.getByRole('button', { name, exact: true }).filter({ visible: true }).first().click()
  await page.waitForLoadState('networkidle')
}
// Cards whose text column is narrower than 6.5rem or lies under the buttons, amounts out of their box, and anything wider
// than the screen.
const problems = (page) => page.evaluate(() => {
  const out = []
  if (document.documentElement.scrollWidth > innerWidth) out.push(`the page is ${document.documentElement.scrollWidth}px wide`)
  for (const card of document.querySelectorAll('.dd-cat-item')) {
    const [a, b] = ['.dd-cat-info', '.acts'].map((s) => card.querySelector(s)?.getBoundingClientRect())
    if (!a || !b || !a.width) continue
    const name = card.innerText.split('\n')[0]
    if (a.width < 104) out.push(`${name}: the text has ${Math.round(a.width)}px`)
    if (a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom) out.push(`${name}: the buttons cover the text`)
  }
  // The rows of a list: the text beside its picture and its state.
  for (const row of document.querySelectorAll('.dd-fila')) {
    const [a, ...rest] = [row.querySelector('.nm'), ...[...row.children].filter((e) => !e.matches('.dd-fila-txt'))].map((e) => e.getBoundingClientRect())
    if (!a.width) continue
    const name = row.innerText.split('\n')[0]
    if (a.width < 104) out.push(`${name}: the text has ${Math.round(a.width)}px`)
    if (rest.some((b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom)) out.push(`${name}: something covers the text`)
  }
  for (const v of document.querySelectorAll('.dd-emp-kpi .v')) {
    if (v.getBoundingClientRect().right > v.parentElement.getBoundingClientRect().right) out.push(`${v.textContent} leaves its box`)
  }
  return out
})

test('client: the walks and the dogs read in full, with their buttons below', async () => {
  const page = await loginAs('CLIENT')
  await page.locator('.dd-lema h1').waitFor({ timeout: 30_000 })
  await page.locator('.dd-semana').getByRole('button', { name: new RegExp(`^${diaLargo(day(1))}:`) }).click()
  await page.locator('.dd-fila').filter({ hasText: '08:00 · Rex' }).first().waitFor({ timeout: 30_000 })
  assert.deepEqual(await problems(page), [], 'Inicio')
  for (const [section, row, action] of [['Mis perros', 'Rex', 'Editar'], ['Reservar', '23:59', 'Reservar'], ['Agenda', '08:00 · Rex', 'Reprogramar']]) {
    await go(page, section)
    // In the Agenda, the one of tomorrow: today's cannot be moved once its hour has gone.
    const desde = section === 'Agenda' ? page.locator('.dd-lista').getByRole('heading', { name: diaCorto(day(1)), exact: true }).locator(`xpath=following::button[contains(., "${row}")][1]`) : page.locator('.dd-lista .dd-fila').filter({ hasText: row }).first()
    await desde.click({ timeout: 30_000 })
    await page.locator('.dd-detalle').getByRole('button', { name: action, exact: true }).waitFor({ timeout: 30_000 })
    assert.deepEqual(await problems(page), [], `${section}, the detail`)
    await go(page, 'Volver a la lista')
    await page.locator('.dd-lista .dd-fila').first().waitFor()
    assert.deepEqual(await problems(page), [], section)
  }
  await page.close()
})

test('client: the agenda starts with the next walk and leaves the past ones apart, the latest first', async () => {
  const page = await loginAs('CLIENT')
  await go(page, 'Agenda')
  // Each row as its date and hour: the date is the title above it ("Mañana"), and one without an hour closes its day.
  const read = async (desde) => {
    const fechas = Array.from({ length: 120 }, (_, i) => day(desde + i))
    await page.locator('.dd-lista .dd-fila').first().waitFor({ timeout: 30_000 })
    const lines = await page.locator('.dd-lista').locator('h3, .dd-fila').evaluateAll((els) => els.map((e) => e.matches('h3') ? { dia: e.textContent.trim() } : { hora: e.querySelector('.nm').textContent.match(/^\d\d:\d\d/)?.[0] ?? '99', estado: e.querySelector('.dd-est').textContent }))
    assert.ok(lines[0].dia, 'the list starts with the title of a day')
    let fecha
    return lines.flatMap((l) => { if (l.dia) { fecha = fechas.find((d) => diaCorto(d) === l.dia); return [] } return fecha ? [{ cuando: `${fecha} ${l.hora}`, estado: l.estado }] : [] })
  }
  const next = await read(0)
  assert.ok(new Set(next.map((w) => w.cuando.slice(0, 10))).size > 1, 'precondition: upcoming walks on different days')
  assert.deepEqual(next.map((w) => w.cuando), next.map((w) => w.cuando).sort(), 'the next walk first')
  assert.deepEqual(next.filter((w) => w.estado === 'Finalizado'), [], 'a finished walk is not upcoming')
  await go(page, 'Anteriores')
  const past = (await read(-119)).map((w) => w.cuando.slice(0, 10))
  assert.ok(past.length > 0, 'precondition: past walks')
  assert.deepEqual(past, [...past].sort().reverse(), 'the latest first')
  await page.close()
})

test('client: the dog form speaks Spanish and still saves the stored codes', async () => {
  const page = await loginAs('CLIENT')
  await go(page, 'Mis perros')
  await go(page, 'Registrar perro')
  const form = page.getByRole('dialog').locator('form')
  const tamano = form.getByLabel('Tamaño', { exact: true })
  await tamano.waitFor({ timeout: 10_000 })
  assert.deepEqual(await tamano.locator('option').allTextContents(), ['Pequeño', 'Mediano', 'Grande'])
  assert.equal(await tamano.inputValue(), 'pequeno')
  assert.ok((await form.getByLabel('Conducta', { exact: true }).locator('option').allTextContents()).includes('Enérgico'))
  await form.getByRole('button', { name: 'Guardar perro' }).click()
  await form.getByText('Este dato es obligatorio.').waitFor({ timeout: 10_000 })
  await page.close()
})

test('business: each dog of an outing reads beside its buttons', async () => {
  const page = await loginAs('OWNER')
  await go(page, 'Salidas')
  await page.locator('.dd-lista .dd-fila', { hasText: SALIDA }).click()
  const perros = page.locator('.dd-detalle .dd-cat-item')
  await perros.first().waitFor({ timeout: 30_000 })
  assert.deepEqual(await problems(page), [])
  for (const [ancho, tapado] of await perros.evaluateAll((els) => els.map((e) => {
    const t = e.querySelector('.dd-fila-txt').getBoundingClientRect()
    return [t.width, [...e.querySelectorAll('button')].some((b) => { const r = b.getBoundingClientRect(); return r.left < t.right && t.left < r.right && r.top < t.bottom && t.top < r.bottom })]
  }))) assert.ok(ancho >= 104 && !tapado, `the name has ${ancho}px, covered: ${tapado}`)
  await page.close()
})

// Opens the first outing of the week that can still be moved.
async function abrirMovible(page) {
  const mover = page.locator('.dd-detalle').getByRole('button', { name: 'Reprogramar', exact: true })
  for (const dia of await page.locator('.dd-dia').all()) {
    await dia.click()
    for (const fila of await page.locator('.dd-lista .dd-filas .dd-fila').all()) {
      await fila.click()
      if (await mover.count()) return mover
      await page.getByRole('button', { name: 'Volver a la lista' }).click()
    }
  }
  assert.fail('no outing of the week can be moved')
}

test('business: the agenda and the days, move and reschedule sheets fit in the phone', async () => {
  const page = await loginAs('OWNER')
  await go(page, 'Agenda')
  await page.locator('.dd-lista .dd-dia').first().waitFor({ timeout: 30_000 })
  assert.deepEqual(await problems(page), [], 'Agenda')
  await (await abrirMovible(page)).click()
  await page.getByRole('dialog', { name: 'Reprogramar salida' }).waitFor()
  assert.deepEqual(await problems(page), [], 'Reprogramar')
  await page.getByRole('button', { name: 'Cerrar', exact: true }).click()
  await page.getByRole('button', { name: 'Volver a la lista' }).click()
  await go(page, 'Salidas')
  await page.locator('.dd-lista .dd-fila', { hasText: SALIDA }).click()
  await page.getByRole('button', { name: 'Cambiar días' }).first().click()
  await page.getByRole('button', { name: 'Mover a otra salida', exact: true }).click()
  await page.getByRole('dialog', { name: 'Mover a otra salida' }).waitFor()
  assert.deepEqual(await problems(page), [], 'Mover')
  await page.close()
})

test('business: large amounts of money stay inside their boxes in the reports', async () => {
  const page = await loginAs('OWNER')
  await go(page, 'Más')
  await go(page, 'Reportes')
  await page.locator('.dd-rep-kpi .v').first().waitFor({ timeout: 30_000 })
  await page.locator('.dd-rep-kpi .v').evaluateAll((els) => els.forEach((e) => { e.textContent = '$12.345.678' }))
  assert.deepEqual(await problems(page), [])
  await page.close()
})

test('independent walker: the service and dog forms name their button', async () => {
  const page = await loginAs('WALKER_IND')
  await go(page, 'Perros')
  await go(page, 'Agregar perro')
  await page.getByRole('button', { name: 'Guardar perro', exact: true }).waitFor({ timeout: 10_000 })
  await page.getByRole('button', { name: 'Cerrar', exact: true }).filter({ visible: true }).first().click()
  await go(page, 'Perfil')
  await go(page, 'Servicios y precios')
  await page.locator('.dd-sv-add').filter({ visible: true }).first().click()
  await page.getByRole('button', { name: 'Guardar servicio', exact: true }).waitFor({ timeout: 10_000 })
  await page.close()
})

test('walker: the agenda opens at today, a one-hour walk shows its name, the week fits, and nothing covers the menu', async () => {
  const page = await loginAs('WALKER_CO')
  // What an earlier version kept on the phone: the agenda opened on that old week.
  await page.evaluate(() => { for (const k of ['anchor', 'sel']) localStorage.setItem(`muten:calendario:${k}`, '"2026-01-05"') })
  await page.reload()
  await page.getByRole('button', { name: 'Perfil', exact: true }).filter({ visible: true }).first().waitFor({ timeout: 60_000 })
  await go(page, 'Agenda')
  const block = page.locator('.dd-cal-ev', { hasText: '10:00' }).first()
  await block.waitFor({ timeout: 30_000 })
  await page.waitForTimeout(500)
  const days = page.locator('.dd-cal-dh')
  assert.deepEqual([await days.count(), await page.locator('.dd-cal-dh.today').count()], [1, 1], 'the phone opens at today')
  await go(page, 'Siguiente')
  await page.locator('.dd-cal-dh:not(.today)').waitFor()
  await go(page, 'Hoy')
  await page.locator('.dd-cal-dh.today').waitFor() // "Hoy" brings today back
  const cut = () => block.locator('.dd-cal-et').evaluate((e) => {
    const t = e.getBoundingClientRect(), b = e.closest('.dd-cal-ev').getBoundingClientRect()
    return e.scrollHeight > e.clientHeight + 1 || t.top < b.top || t.bottom > b.bottom
  })
  assert.equal(await cut(), false, 'the name of the walk is cut')
  // The seven days fit beside the hours, without moving them sideways.
  await go(page, 'Semana')
  await days.nth(6).waitFor()
  const r = await page.evaluate(() => ({ hours: document.querySelector('.dd-cal-tzh').getBoundingClientRect().right, days: [...document.querySelectorAll('.dd-cal-dh')].map((e) => e.getBoundingClientRect()).map((b) => [b.left, b.right]), width: innerWidth }))
  assert.ok(r.days.length === 7 && r.days.every(([left, right]) => left >= r.hours - 1 && right <= r.width + 1), `a day is out of sight: ${JSON.stringify(r)}`)
  assert.equal(await cut(), false, 'the name of the walk is cut in the week')
  const covered = await page.getByRole('button', { name: 'Perfil', exact: true }).filter({ visible: true }).first().evaluate((b) => {
    const { left, right, top, height } = b.getBoundingClientRect()
    return [left + 2, (left + right) / 2, right - 2].filter((x) => !b.contains(document.elementFromPoint(x, top + height / 2))).length
  })
  assert.equal(covered, 0, 'something covers the menu')
  await go(page, 'Perfil')
  await page.getByRole('button', { name: 'Idioma y letra' }).filter({ visible: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'English' }).click()
  await page.locator('html[lang=en]').waitFor()
  await page.close()
})
