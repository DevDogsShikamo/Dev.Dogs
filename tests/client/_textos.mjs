// The texts of the app, read from its files: which ones go through tx() (docs/sdd/TASK-050.md) and which ones do not.
import { readFileSync, readdirSync } from 'node:fs'
import { transformSync } from 'esbuild'

const RAIZ = new URL('../../', import.meta.url)
const leer = (f) => readFileSync(new URL(f, RAIZ), 'utf8').replaceAll('\r\n', '\n')
const archivos = (re) => readdirSync(new URL('src', RAIZ), { recursive: true }).map((f) => 'src/' + String(f).replaceAll('\\', '/')).filter((f) => re.test(f))

// Something a person reads: a phrase, an accent, or a word with a capital.
export const visible = (s) => /[a-záéíóúñ]{2}/i.test(s) && (/[áéíóúñü¿¡…]/i.test(s) || /[a-záéíóú,.:;%)»] [«(%¿a-záéíóú]/i.test(s) || /^[A-ZÁÉÍÓÚ][a-záéíóúñ]+[.:]?$/.test(s))
// The same in every language: names of brands and of the libraries, types of document, samples of what to write.
const IGUALES = /^(DevDogs|Byte|WhatsApp|Google|Android|Windows|Capacitor|CSV|Excel|Required|Email|Didit|DAISY.*|Noto Sans .*|America\/Bogota|\+?[\d .]+|https?:.*)$/

// Every string of a .muten or .store file: { desde, hasta, antes, partes, dentro } — partes = text, expression, text…;
// dentro = the string whose {…} holds it.
export function cadenas(src) {
  const out = []
  function cadena(i, dentro) { // src[i] === '"'; dentro = the string that holds it
    const c = { desde: i, dentro, antes: src.slice(Math.max(0, i - 90), i), partes: [] }
    let j = i + 1, t = ''
    while (src[j] !== '"') {
      if (src[j] === '\\') { t += src[j] + src[j + 1]; j += 2; continue }
      if (src[j] === '{') {
        let n = 1, k = j + 1
        while (n) { if (src[k] === '"') k = cadena(k, c); else { if (src[k] === '{') n++; if (src[k] === '}') n--; k++ } }
        c.partes.push(t, src.slice(j + 1, k - 1)); t = ''; j = k; continue
      }
      t += src[j++]
    }
    c.partes.push(t); c.hasta = j + 1
    out.push(c)
    return j + 1
  }
  for (let i = 0; i < src.length;) {
    if (src[i] === '#') { i = src.indexOf('\n', i); if (i < 0) break; continue }
    if (src[i] === '"') { i = cadena(i, null); continue }
    i++
  }
  return out.sort((a, b) => a.desde - b.desde)
}
// Not a text: a class, an icon, an address, a code compared with a value, a declaration.
export const CODIGO = /(\bclass\(|\bstyle\([^)]*|\bIcon|->|\bfrom|==|!=|\bid\(|\brole:|\blive:|\bcurrent:|\bautocomplete:|\bcontains|\bdroptarget\(|\bfocus\(|\bkind\(|\burl:|\bmethod:|\bapi:|\bir:|\blista:|\bseccion:|\bdibujo:|\bclave:|\btipo:|\bmode:|\brol:|\bid:|\blang|\bmeta \{[^}]*)\s*$/

// A string that a person reads: a phrase, what a text primitive draws, or a word chosen inside a text.
const DIBUJA = /\b(Text|Title|Span|Button|Link|alt\(|label:|(SearchField|Password|Number|Date) bind\([^)]*\)( (min|max|step)\([^)]*\))*|options\([^)]*\)|submit\([^)]*\)|checked\([^)]*\))\s*$/
export function seLee(c) {
  const s = c.partes.filter((_, i) => i % 2 === 0).join('§'), letras = s.replaceAll('§', '').trim()
  if (!/[a-záéíóúñ]{2}/i.test(letras) || IGUALES.test(letras) || CODIGO.test(c.antes) || (c.dentro && CODIGO.test(c.dentro.antes))) return false
  return visible(s) || (c.partes.length > 1 && /(^|[\s(])[a-záéíóúñ]{2,}([\s:.,)]|$)/i.test(s) && !/^\S*[-_/]\S*$/.test(s)) || DIBUJA.test(c.antes) || (!!c.dentro && /[?:,(]\s*$/.test(c.antes) && !/\bcontains\s*\(?$/.test(c.antes))
}

// What stays in Spanish (TASK-050 §3), and the catalogue, which is for whoever builds the app.
export const EN_ESPANOL = ['src/parts/documentoslegales.muten', 'src/parts/politicatexto.muten', 'src/parts/terminosnegocio.muten', 'src/lib/politicaNegocio.js', 'src/pages/catalogo/catalogo.muten']

// A page as it is read in Spanish, for the tests that look for its words: "{tx("Quedan %1", n)}" → "Quedan {n}".
export const enClaro = (src) => src.replace(/\btx\(("(?:[^"\\]|\\.)*")((?:, (?:[^()]|\((?:[^()]|\([^()]*\))*\))+)?)\)/g, (_, clave, datos) => {
  const d = datos.slice(2).split(/, (?![^(]*\))/)
  return clave.replace(/%(\d)/g, (_, n) => `{${d[n - 1]}}`)
}).replace(/"\{("[^"]*")\}"/g, '$1').replace(/\{"([^"]*)"\}/g, '$1')

// The parameters of each part that the part itself translates: Text "{tx($titulo)}".
export function partes() {
  const m = new Map()
  for (const f of archivos(/^src\/parts\/.*\.muten$/)) {
    const src = leer(f), nombre = src.match(/^part (\w+)/m)?.[1]
    m.set(nombre, new Set([...src.matchAll(/\btx\(\$(\w+)\)/g)].map((x) => x[1])))
  }
  return m
}
// The parameter that a string fills, if it is the argument of a part: Nada(titulo: "…").
function argumento(src, desde, mapa) {
  const p = src.slice(0, desde).match(/(\w+):\s*$/)?.[1]
  if (!p) return
  let n = 0
  for (let i = desde - 1; i >= 0; i--) {
    if (src[i] === ')') n++
    if (src[i] === '(' && n-- === 0) { const parte = src.slice(0, i).match(/([A-Z]\w*)$/)?.[1]; return mapa.has(parte) ? { parte, traduce: mapa.get(parte).has(p) } : undefined }
  }
}

// { claves: Map(clave -> file), sueltos: ["file:line  text"] }. 
export function textos(fuera = EN_ESPANOL) {
  const claves = new Map(), sueltos = [], mapa = partes()
  const suelto = (f, src, desde, s) => sueltos.push(`${f}:${src.slice(0, desde).split('\n').length}  ${s}`)
  for (const f of archivos(/\.(muten|store)$/)) {
    const src = leer(f)
    for (const c of cadenas(src)) {
      const s = c.partes.filter((_, i) => i % 2 === 0).join('§')
      if (/\btx\(\s*$/.test(c.antes)) { claves.set(c.partes.join(''), f); continue }
      if (/\b(submit|options)\([^)]*\)\s*$/.test(c.antes)) continue // the button of a Form, the empty choice of a Select: src/lib/campos.ts
      if (fuera.includes(f)) continue
      const arg = argumento(src, c.desde, mapa)
      if (arg?.traduce) { if (s) claves.set(s, f); continue }
      if (seLee(c)) suelto(f, src, c.desde, s)
    }
  }
  for (const f of [...archivos(/\.(js|ts)$/), 'public/boot.js']) {
    if (fuera.includes(f)) { for (const m of leer(f).matchAll(/\btx\(("(?:[^"\\]|\\.)*")/g)) claves.set(JSON.parse(m[1]), f); continue }
    // Without comments and with double quotes.
    const { code } = transformSync(leer(f), { loader: f.endsWith('ts') ? 'ts' : 'js', legalComments: 'none', charset: 'utf8' })
    for (const m of code.matchAll(/(\btx\(\s*)?("(?:[^"\\\n]|\\.)*"|`(?:[^`\\]|\\.)*`)/g)) {
      const s = m[2][0] === '"' ? JSON.parse(m[2]) : m[2].slice(1, -1)
      if (m[1]) { claves.set(s, f); continue }
      const antes = code.slice(Math.max(0, m.index - 40), m.index)
      if (/(\.select\(|querySelector(All)?\(|closest\(|matchMedia\(|\.append\(|createElement\(|Error\()\s*$/.test(antes) || /[<>={}[\]]|px\b|\bdd-|^\.|^\w+,\w+|^ ?(MB|M|L)\b|^(Enter|Escape|Tab|No|Bearer |Content-Type|Authorization)/.test(s)) continue
      if (visible(s.replace(/\$\{[^}]*\}/g, '§')) && !IGUALES.test(s)) sueltos.push(`${f}  ${s}`)
    }
  }
  return { claves, sueltos }
}
