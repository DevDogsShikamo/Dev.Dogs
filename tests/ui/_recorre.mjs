// The three portals gone through by hand: every section, every kind of button in it, and those of the window it opens.
import { entrar, ir, lista, QUIEN, SECCIONES } from './_portales.mjs'

const PORTAL = { oficina: 'empresa', independiente: 'paseador' }
// `prepara(page, quien)` once for each page; `mira(page)` gives the faults on screen, and each one is told once with where it was seen.
export async function recorrer(ui, { prepara, mira }) {
  const cola = Object.keys(QUIEN).flatMap((q) => Array.from({ length: Math.ceil(SECCIONES[q].length / 2) }, (_, i) => [q, SECCIONES[q].slice(i * 2, i * 2 + 2)]))
  const hechos = new Set(), mal = [] // hechos: a button that two roles have opens the same window, pressed once
  async function pieza([quien, secciones]) {
    const page = await entrar(ui, 'escritorio', quien), vistos = new Set()
    await prepara?.(page, quien)
    page.setDefaultTimeout(4000)
    const anota = async (donde) => { for (const x of await mira(page)) if (!vistos.has(x)) { vistos.add(x); mal.push(`${quien}, ${donde}: ${x}`) } }
    const botones = () => page.locator('.dd-content button:visible:not([disabled])')
    for (const s of secciones) {
      await ir(page, s)
      await page.waitForTimeout(150)
      await anota(s)
      // One of each kind: rows and days of a list are the same but for their data. (⟦…⟧: the made-up language of idiomas.test.mjs.)
      const clases = await botones().evaluateAll((bs) => bs.map((b) => (/dd-(fila|dia|cal-)/.test(b.className) ? b.className : (b.getAttribute('aria-label') || b.textContent).replace(/[^⟦]*⟧|\d/g, (x) => x.replace(/\d| [A-ZÁÉÍÓÚ]\S*(?=⟧)/g, '')))))
      for (const i of clases.map((_, i) => i).filter((i) => clases.indexOf(clases[i]) === i && !/Cerrar sesión|Idioma/.test(clases[i]))) {
        const clave = [PORTAL[quien] ?? quien, s, clases[i]].join()
        if (hechos.has(clave)) continue
        hechos.add(clave)
        await ir(page, s)
        const b = botones().nth(i)
        if (!(await b.count())) continue
        await b.evaluate((x) => x.click())
        await page.waitForTimeout(80)
        await anota(`${s} > ${clases[i]}`)
        const caja = page.locator('[role=dialog]:visible').last()
        for (const c of (await caja.count()) ? (await caja.locator('button:visible:not([disabled], .dd-cal-sheet-x)').all()).slice(0, 10) : []) { await c.evaluate((x) => x.click(), null, { timeout: 500 }).catch(() => {}); await page.waitForTimeout(30); await anota(`${s} > ${clases[i]} > window`) }
        for (let n = 0; n < 3 && (await page.locator('[role=dialog]:visible').count()); n++) { await page.keyboard.press('Escape'); await page.waitForTimeout(30) }
        if (await page.locator('[role=dialog]:visible').count() || !(await page.locator('.dd-side').count())) { await page.goto(`${ui.url}/app`); await lista(page) } // a window that is seen only once
      }
    }
    mal.push(...page.errores.map((e) => `${quien}: ${e}`))
    await page.context().close()
  }
  await Promise.all(Array.from({ length: 6 }, async () => { while (cola.length) await pieza(cola.shift()) }))
  return mal
}
