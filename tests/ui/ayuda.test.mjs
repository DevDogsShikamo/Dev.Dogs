// "¿Qué puedo hacer aquí?" (docs/sdd/TASK-052.md): the help of each screen, with the invented business of _portales.mjs.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { abrir } from './_fotos.mjs'
import { entrar, ir, QUIEN, SECCIONES } from './_portales.mjs'

let ui
before(async () => { ui = await abrir() }, { timeout: 60_000 })
after(() => ui?.cerrar())
const pide = (page) => page.locator('.dd-ayuda-ir:visible').first().evaluate((b) => b.click())
const frases = (page) => page.locator('.dd-ayuda-l > *').allTextContents()
const VOZ = (idiomas) => {
  window.dicho = []; window.callado = 0
  window.SpeechSynthesisUtterance = class { constructor(t) { this.text = t } }
  Object.defineProperty(window, 'speechSynthesis', { value: { getVoices: () => idiomas.map((lang) => ({ lang, localService: true })), speak: (u) => window.dicho.push(u), cancel: () => { window.callado++ } } })
}

test('M-4: every section has its help for each role, and each button it names is there', { timeout: 240_000 }, async () => {
  const mal = []
  await Promise.all(Object.keys(QUIEN).map(async (quien) => {
    const page = await entrar(ui, 'escritorio', quien)
    const nombres = () => page.locator('.dd-content :is(button, a, [role=checkbox]):visible, .dd-app [role=dialog] button:visible, .dd-ajustes button:visible, .dd-top button:visible').evaluateAll((bs) => bs.map((b) => ((b.getAttribute('aria-label') || '') + '\n' + b.innerText).trim())) // what is seen and what is heard
    for (const s of SECCIONES[quien]) {
      if (s === 'Inicio' && ['paseador', 'independiente'].includes(quien)) { assert.equal(await page.locator('.dd-ayuda-ir').count(), 0, 'the published home (TASK-049)'); continue }
      await ir(page, s)
      await pide(page)
      const texto = await frases(page)
      if (texto.length < 2) mal.push(`${quien}, ${s}: without help`)
      await page.keyboard.press('Escape')
      const faltan = new Set(texto.flatMap((t) => [...t.matchAll(/«([^»]+)»/g)].map((m) => m[1])))
      const quita = async () => { const hay = await nombres(); for (const f of faltan) if (hay.some((n) => new RegExp(`(^|\\n)${f}(?!\\p{L})`, 'u').test(n))) { faltan.delete(f); if (f === 'Finalizar paseo') faltan.delete('Iniciar paseo') } } // one button, before and after
      await quita()
      // What is not on the section itself is in what one of its buttons opens, or one step further.
      const botones = page.locator('.dd-content button:visible:not([disabled], .dd-ayuda-ir)'), n = await botones.count()
      for (let i = 0; i < n && faltan.size; i++) {
        await ir(page, s)
        const b = botones.nth(i)
        if (!(await b.count()) || /Cerrar sesión|Idioma/.test(await b.innerText())) continue
        await b.evaluate((x) => x.click())
        await page.waitForTimeout(80)
        await quita()
        if (faltan.has('Finalizar paseo') && (await nombres()).includes('Iniciar paseo')) { await page.getByRole('button', { name: 'Iniciar paseo', exact: true }).click(); await page.waitForTimeout(150); await quita() }
        for (let k = 0; k < 2 && (await page.locator('[role=dialog]:visible').count()); k++) { await page.keyboard.press('Escape'); await page.waitForTimeout(30) }
      }
      if (faltan.size) mal.push(`${quien}, ${s}: no ${[...faltan].join(', ')}`)
    }
    mal.push(...page.errores.map((e) => `${quien}: ${e}`))
    await page.context().close()
  }))
  assert.equal(mal.join('\n'), '')
})

test('M-5: "Escuchar" says the help with a voice of the language, again stops it, and closing the window too; without such a voice there is no button', async () => {
  const page = await entrar(ui, 'telefono', 'cliente')
  const conVoz = async (...idiomas) => { await page.addInitScript(VOZ, idiomas); await page.reload(); await page.locator('.dd-app .dd-sec:not(.skel-col)').first().waitFor(); await pide(page) }
  const [escuchar, parar] = ['Escuchar', 'Parar'].map((name) => page.getByRole('button', { name, exact: true }))
  await conVoz('en-US', 'es-MX')
  await escuchar.click()
  assert.deepEqual(await page.evaluate(() => window.dicho.map((u) => [u.text, u.lang])), (await frases(page)).map((t) => [t.replace(/[«»]/g, ''), 'es-MX']))
  await page.evaluate(() => window.dicho.at(-1).onend())
  await escuchar.click() // it said all of it: from the start again
  const callado = () => page.evaluate(() => window.callado), antes = await callado()
  await parar.click()
  await escuchar.waitFor()
  assert.equal(await callado(), antes + 1)
  await escuchar.click()
  await page.getByRole('dialog').getByRole('button', { name: 'Cerrar' }).click()
  assert.equal(await callado(), antes + 3, 'closed: silent')
  await conVoz('en-US')
  assert.ok((await frases(page)).length > 1)
  assert.equal(await escuchar.count(), 0)
  await page.context().close()
})
