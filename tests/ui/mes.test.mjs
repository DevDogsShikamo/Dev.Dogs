// The month of the walker's agenda: its squares had the height of the window, because the manual's page had the same class.
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { abrir } from './_fotos.mjs'
import { entrar, ir } from './_portales.mjs'

let ui
before(async () => { ui = await abrir() }, { timeout: 60_000 })
after(() => ui?.cerrar())

test('the squares of the month are squares, and the whole month fits', async () => {
  const page = await entrar(ui, 'escritorio', 'independiente')
  await ir(page, 'Agenda')
  await page.getByRole('button', { name: 'Mes', exact: true }).click()
  const altos = await page.locator('.dd-cal-mcell').evaluateAll((l) => l.map((c) => c.getBoundingClientRect().height / parseFloat(getComputedStyle(document.documentElement).fontSize)))
  assert.ok(altos.length >= 28 && altos.every((a) => a < 8), `${altos.length} squares, up to ${Math.max(...altos)}rem`)
  await page.context().close()
})
