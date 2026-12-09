// The user manual (/manual): the owner's <devdogs-manual> book (public/manual/), loaded by the Manual Custom.
// Public without a session (every page); signed in it opens from the portal's Perfil and shows the pages of the role;
// the production bundle runs it under the real CSP (its brush font is embedded as data:, allowed by font-src).
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { credentials, seed } from '../security/_actors.mjs'
import { startApp } from './_app.mjs'

let app
before(async () => {
  await seed()
  app = await startApp()
}, { timeout: 120_000 })
after(async () => { await app?.stop() })

const book = (page) => page.locator('devdogs-manual')
// The book shows "Portada" on its closed cover; opening it leaves the page counter "Páginas 1–2 de N".
async function openBook(page) {
  await book(page).getByText('Portada', { exact: true }).waitFor({ timeout: 30_000 })
  await page.getByRole('button', { name: 'Abrir el manual' }).click()
  const counter = await page.getByText(/^Páginas 1–2 de \d+$/).textContent({ timeout: 30_000 })
  return Number(counter.match(/de (\d+)$/)[1])
}

test('without a session /manual opens the whole book, turns pages and logs no error', async () => {
  const page = await app.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto(`${app.url}/manual`)
  assert.equal(await book(page).getAttribute('rol'), null, 'no role filter without a session')
  const all = await openBook(page)
  assert.ok(all > 10, `the whole manual has its pages (${all})`)
  await page.getByRole('button', { name: 'Página siguiente' }).click()
  await page.getByText(/^Páginas 3–4 de \d+$/).waitFor()
  assert.equal(await page.getByRole('link', { name: '← Volver' }).getAttribute('href'), '/app')
  assert.deepEqual(errors, [])
  await page.close()
})

test('a client opens the manual from Perfil and sees the owner pages (fewer than the whole book)', async () => {
  const page = await app.newPage()
  const { email, password } = credentials('CLIENT')
  await page.goto(`${app.url}/login`)
  await page.getByPlaceholder('tu@correo.com').fill(email)
  await page.getByPlaceholder('••••••••').fill(password)
  await page.getByRole('button', { name: 'Entrar', exact: true }).click()
  await page.waitForURL('**/cliente', { timeout: 60_000 })
  await page.getByRole('button', { name: 'Perfil', exact: true }).filter({ visible: true }).first().click()
  await page.getByRole('link', { name: 'Manual de uso' }).click()
  await page.waitForURL('**/manual', { timeout: 30_000 })
  assert.equal(await book(page).getAttribute('rol'), 'dueno')
  const pages = await openBook(page)
  const whole = await (async () => {
    const other = await app.newPage()
    await other.goto(`${app.url}/manual`)
    const n = await openBook(other)
    await other.close()
    return n
  })()
  assert.ok(pages < whole, `owner pages (${pages}) leave out the walker pages (${whole} in all)`)
  await page.close()
})

test('the production bundle runs the manual under the real CSP: nothing blocked, the brush font loads', async () => {
  const bundle = await startApp({ bundle: true }) // the dev server injects inline scripts of its own
  try {
    const page = await bundle.newPage({ csp: true })
    await page.addInitScript(() => {
      window.__csp = []
      document.addEventListener('securitypolicyviolation', (e) => window.__csp.push(`${e.violatedDirective} ${e.blockedURI}`))
    })
    await page.goto(`${bundle.url}/manual`)
    await openBook(page)
    await page.waitForFunction(() => document.fonts.check("16px 'DevDogs Pincel'"), null, { timeout: 15_000 })
    assert.deepEqual(await page.evaluate(() => window.__csp), [], 'no CSP violation')
    await page.close()
  } finally {
    await bundle.stop()
  }
})
