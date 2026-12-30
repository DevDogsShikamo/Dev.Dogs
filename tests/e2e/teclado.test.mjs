// In and around the three portals with the keys alone, on a real account of each (docs/sdd/TASK-044.md: A2, DC-2, DC-6).
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { credentials, seed } from '../security/_actors.mjs'
import { startApp } from './_app.mjs'

// An employee of the office sees fewer sections than the owner: the box must not offer the others.
const ROLES = { OWNER: ['empresa', 'Servicios'], OFFICE: ['empresa', null], WALKER_CO: ['app', 'Grupos'], CLIENT: ['cliente', 'Tienda'] }
let app
before(async () => { await seed(); app = await startApp() }, { timeout: 180_000 })
after(() => app?.stop())

const tapa = (page) => page.evaluate(() => document.elementFromPoint(innerWidth / 2, innerHeight / 2).closest('#boot') !== null)

for (const [actor, [portal, destino]] of Object.entries(ROLES)) {
  test(`${actor}: signs in, waits behind one screen, and moves without the mouse`, { timeout: 120_000 }, async () => {
    const page = await app.newPage()
    await page.goto(app.url + '/login')
    await page.waitForFunction(() => document.activeElement?.getAttribute('aria-label') === 'Correo')
    const { email, password } = credentials(actor)
    // The portal's data takes two seconds more: the screen stays until it is there.
    await page.route('**/rest/v1/**', async (r) => { if (new URL(page.url()).pathname !== '/login') await new Promise((ok) => setTimeout(ok, 2000)); await r.continue().catch(() => {}) })
    await page.keyboard.type(email)
    await page.keyboard.press('Tab')
    while (await page.evaluate(() => document.activeElement?.getAttribute('aria-label')) !== 'Contraseña') await page.keyboard.press('Tab') // the button that clears the mail
    await page.keyboard.type(password)
    await page.keyboard.press('Enter')
    await page.waitForURL(`**/${portal}`, { timeout: 60_000 })
    assert.equal(await tapa(page), true, 'the portal shows half drawn')
    await page.waitForFunction(() => getComputedStyle(document.getElementById('boot')).visibility === 'hidden', null, { timeout: 15_000 })
    assert.equal(await page.locator('.muten-outlet .skel-col').count(), 0, 'it went before the data came')
    await page.unroute('**/rest/v1/**')

    const caja = page.getByRole('dialog', { name: '¿A dónde quieres ir?' })
    await page.keyboard.press('Control+k')
    await caja.waitFor()
    const menu = (await page.locator('.dd-side .dd-lnk').allInnerTexts()).map((s) => s.trim())
    assert.deepEqual(await caja.locator('.dd-pf-opt').allInnerTexts(), menu)
    assert.equal(menu.includes('Servicios'), actor === 'OWNER')
    await page.keyboard.type((destino || menu[2]).slice(0, 5))
    await page.keyboard.press('Enter')
    await caja.waitFor({ state: 'detached' })
    assert.equal((await page.locator('.dd-side .dd-on').innerText()).trim(), destino || menu[2])
    await page.keyboard.press('Alt+ArrowUp')
    assert.equal((await page.locator('.dd-side .dd-on').innerText()).trim(), menu[menu.indexOf(destino || menu[2]) - 1])
    await page.context().close()
  })
}
