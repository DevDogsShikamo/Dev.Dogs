// The keys of the app (docs/sdd/TASK-044.md, DC-5 to DC-7), on the catalogue: it has a menu and needs no account.
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { abrir } from './_fotos.mjs'

let ui
before(async () => { ui = await abrir() }, { timeout: 60_000 })
after(() => ui?.cerrar())

const entrar = async (ruta = '/catalogo') => {
  const page = await ui.pagina('escritorio')
  const errores = []
  page.on('pageerror', (e) => errores.push(e.message))
  await page.goto(ui.url + ruta)
  await page.locator('.muten-outlet > *').first().waitFor({ timeout: 15_000 })
  await page.addStyleTag({ content: '#boot{display:none!important} *{animation:none!important}' })
  return { page, errores, caja: page.getByRole('dialog', { name: '¿A dónde quieres ir?' }), abierta: () => page.locator('.dd-side .dd-on').innerText() }
}
// Two sheets one over the other, as a portal has them; what each one was asked to do is in window.cerradas.
const hojas = (page) => page.evaluate(() => {
  window.cerradas = []
  for (const n of ['abajo', 'arriba']) {
    const d = document.createElement('div')
    d.innerHTML = `<div class="dd-cal-scrim" data-n="${n}"><div class="dd-cal-scrimbg"></div><div class="dd-cal-sheet"><input aria-label="${n}" type="search"></div></div>`
    document.querySelector('.dd-app').append(d)
    d.querySelector('.dd-cal-scrimbg').addEventListener('click', () => { window.cerradas.push(n); d.remove() })
  }
})
const cerradas = (page) => page.evaluate(() => window.cerradas)

test('DC-5: Escape closes one layer at a time, the one on top, and nothing when there is none', async () => {
  const { page, errores } = await entrar()
  await page.keyboard.press('Escape')
  await hojas(page)
  await page.keyboard.press('Escape')
  assert.deepEqual(await cerradas(page), ['arriba'])
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')
  assert.deepEqual([await cerradas(page), errores], [['arriba', 'abajo'], []])
  await page.context().close()
})

test('DC-5: what is written is not lost, and what is seen only once does not close', async () => {
  const { page } = await entrar()
  await hojas(page)
  const campo = page.getByLabel('arriba')
  await campo.fill('Nala, alérgica al pollo')
  await page.keyboard.press('Escape')
  assert.deepEqual([await cerradas(page), await campo.inputValue(), await campo.evaluate((e) => e === document.activeElement)], [[], 'Nala, alérgica al pollo', false])
  await page.keyboard.press('Escape')
  assert.deepEqual(await cerradas(page), ['arriba'])
  await page.evaluate(() => document.querySelector('[data-n="abajo"] .dd-cal-scrimbg').remove()) // like the sheet of the invitation code
  await page.keyboard.press('Escape')
  assert.equal(await page.locator('[data-n="abajo"]').count(), 1)
  await page.context().close()
})

test('DC-6: Ctrl+K goes to a section of the menu with the keys alone', async () => {
  const { page, caja, abierta } = await entrar()
  assert.equal(await abierta(), 'Sección abierta')
  await page.keyboard.press('Control+k')
  await caja.waitFor()
  const opciones = caja.locator('.dd-pf-opt')
  assert.deepEqual(await opciones.allInnerTexts(), ['Sección abierta', 'Otra sección'])
  await page.keyboard.type('SECCION') // no accent, other letters
  assert.equal(await opciones.count(), 2)
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('ArrowDown')
  assert.equal(await opciones.nth(1).evaluate((e) => e === document.activeElement), true)
  await page.keyboard.press('Enter')
  await caja.waitFor({ state: 'detached' })
  assert.equal(await abierta(), 'Otra sección')
  await page.keyboard.press('Control+k')
  await page.keyboard.type('abi')
  await page.keyboard.press('Enter') // the first one that is left
  await caja.waitFor({ state: 'detached' })
  assert.equal(await abierta(), 'Sección abierta')
  await page.context().close()
})

test('DC-6: it offers only what the menu shows, writes nothing as HTML, and gives the cursor back', async () => {
  const { page, caja, errores } = await entrar()
  await page.locator('.dd-side .dd-lnk').nth(1).evaluate((e) => e.remove()) // a role without that section
  const campo = page.locator('.ui-pieza input[type="search"]').first()
  await campo.focus()
  await page.keyboard.press('Control+k')
  await caja.waitFor()
  assert.deepEqual(await caja.locator('.dd-pf-opt').allInnerTexts(), ['Sección abierta'])
  await page.keyboard.type('<img src=x onerror=alert(1)>')
  await caja.getByText('No hay ninguna sección con ese nombre.').waitFor()
  assert.equal(await caja.locator('img').count(), 0)
  await page.keyboard.press('Enter')
  await page.keyboard.press('Escape') // with something written too: nothing to lose here
  await caja.waitFor({ state: 'detached' })
  assert.equal(await campo.evaluate((e) => e === document.activeElement), true)
  await page.keyboard.press('Control+k')
  await caja.waitFor()
  assert.equal(await caja.getByLabel('Sección').inputValue(), '', 'it starts again')
  await page.keyboard.press('Control+k')
  await caja.waitFor({ state: 'detached' })
  assert.deepEqual(errores, [])
  await page.context().close()
})

test('DC-6: neither under a sheet nor without a menu', async () => {
  const { page, caja } = await entrar()
  await hojas(page)
  await page.keyboard.press('Control+k')
  await page.waitForTimeout(150)
  assert.equal(await caja.count(), 0)
  await page.context().close()
  const { page: login, caja: ninguna, errores } = await entrar('/login')
  await login.keyboard.press('Control+k')
  await login.keyboard.press('Alt+ArrowDown')
  await login.keyboard.press('Escape')
  await login.waitForTimeout(150)
  assert.deepEqual([await ninguna.count(), errores], [0, []])
  await login.context().close()
})

test('DC-7: Alt+arrows go through the menu and stop at its ends, never while writing', async () => {
  const { page, abierta } = await entrar()
  await page.keyboard.press('Alt+ArrowUp')
  assert.equal(await abierta(), 'Sección abierta')
  await page.locator('.ui-pieza input[type="search"]').first().focus()
  await page.keyboard.press('Alt+ArrowDown')
  assert.equal(await abierta(), 'Sección abierta')
  await page.evaluate(() => document.activeElement.blur())
  await page.keyboard.press('Alt+ArrowDown')
  assert.equal(await abierta(), 'Otra sección')
  await page.keyboard.press('Alt+ArrowDown')
  assert.equal(await abierta(), 'Otra sección')
  await page.context().close()
})

test('a button with only an icon says its name on resting the pointer; one with words does not', async () => {
  const { page } = await entrar()
  const x = page.locator('#ui-hoja').getByRole('button', { name: 'Cerrar' }).first()
  await x.hover()
  assert.equal(await x.getAttribute('title'), 'Cerrar')
  const guardar = page.locator('#ui-botones').getByRole('button', { name: 'Guardar', exact: true })
  await guardar.hover()
  assert.equal(await guardar.getAttribute('title'), null)
  await page.context().close()
})
