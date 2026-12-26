// How the bot compares words (norm, sonido, cercanos) and how it reads the scheduling talk: the days and the hour a client asks for
// and the key phrase with which the business confirms (docs/sdd/TASK-031.md). Fixed rules, no AI: what they do not understand does
// nothing. Names are compared in SQL with public.wa_norm, which must give the same result as norm().

// Lowercase, no accents (ñ -> n), anything but a-z 0-9 becomes a space, spaces collapsed.
export const norm = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
  .replace(/[^a-z0-9]+/g, ' ').trim()

// How a word sounds in Spanish, to compare spellings: b = v, s = z = c(e, i) = final x, k = c = qu, i = y = ll, mute h, no double letters.
// Kept in memory: every word of a message is compared with every dog and every word of the vocabulary.
const SONIDOS = new Map()
export function sonido(s) {
  if (!SONIDOS.has(s)) { if (SONIDOS.size > 9999) SONIDOS.clear(); SONIDOS.set(s, suena(s)) }
  return SONIDOS.get(s)
}
const suena = (s) => norm(s).replace(/ /g, '').replace(/ph/g, 'f').replace(/ch|sh/g, '8').replace(/h/g, '')
  .replace(/qu|q|c(?![ei])/g, 'k').replace(/c|z/g, 's').replace(/g(?=[ei])/g, 'j').replace(/x/g, 'ks').replace(/ks$/, 's').replace(/v/g, 'b')
  .replace(/w/g, 'u').replace(/ll|y/g, 'i').replace(/(.)\1+/g, '$1')

// Typing mistakes between two words: letters missing, extra, changed or swapped with the next one. Over max, Infinity.
export function distancia(a, b, max = Infinity) {
  if (Math.abs(a.length - b.length) > max) return Infinity
  let antes = [], fila = Array(b.length + 1)
  for (let j = 0; j <= b.length; j++) fila[j] = j
  for (let i = 1; i <= a.length; i++) {
    const nueva = [i]
    let menor = i
    for (let j = 1; j <= b.length; j++) {
      let v = Math.min(fila[j] + 1, nueva[j - 1] + 1, fila[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, antes[j - 2] + 1)
      nueva[j] = v
      if (v < menor) menor = v
    }
    if (menor > max) return Infinity
    antes = fila
    fila = nueva
  }
  return fila[b.length]
}

// The entries of lista closest to palabra, in sound or in letters, if within the mistakes allowed for their length: { d, res }. When
// several are as close, the letters may tell: "nalla" is Nala and not Gaia. Names of three letters are not corrected.
// The entries are already normalised (norm).
export function cercanos(palabra, lista, clave = (x) => x, tope = (n) => (n < 4 ? 0 : n < 7 ? 1 : 2)) {
  const s = sonido(palabra), n = norm(palabra)
  let d = Infinity, res = []
  for (const x of lista) {
    const kn = clave(x), max = Math.min(d, tope(Math.min(kn.length, n.length + 1))), dx = Math.min(distancia(s, sonido(kn), max), distancia(n, kn, max))
    if (dx > max) continue
    if (dx < d) { d = dx; res = [] }
    res.push(x)
  }
  const letras = res.length > 1 ? res.map((x) => distancia(n, clave(x))) : [0]
  return { d, res: res.filter((_, i) => letras[i] - Math.min(...letras) < 2) }
}

// One vowel for another makes another word and not a typo: "programa" is not "programo", "salieran" is not "salieron". Except the
// neighbours on the keyboard: "saluó" is "salió".
export const otraVocal = (a, b) => {
  const dif = a.length === b.length ? [...a].map((x, i) => x + b[i]).filter((x) => x[0] !== x[1]) : []
  return dif.length === 1 && /^[aeiou]{2}$/.test(dif[0]) && !/^(iu|ui|io|oi)$/.test(dif[0])
}

const DIAS = { lunes: 1, martes: 2, miercoles: 3, jueves: 4, viernes: 5, sabado: 6, domingo: 7 }
const CORTOS = { lun: 1, mar: 2, mie: 3, mier: 3, mierc: 3, jue: 4, juev: 4, vie: 5, vier: 5, sab: 6, dom: 7 }

// The weekday a word names, 1..7 or 0: whole, short ("mié") or misspelt ("savado", "juebes").
function diaDe(w) {
  if (DIAS[w] ?? CORTOS[w]) return DIAS[w] ?? CORTOS[w]
  if (w.length < 5 || /^(vienes|partes|nueves)$/.test(w)) return 0
  const r = cercanos(w, Object.keys(DIAS), (x) => x, () => 1).res
  return r.length === 1 && !otraVocal(w, r[0]) ? DIAS[r[0]] : 0
}

// "a las 8", "8am", "8:30 a.m.", "8 de la mañana", "a las ocho y media" -> 'HH:MM'; null if there is none, or several different.
// shortcut: 1–6 without am/pm assumed pm (nobody walks dogs at 3 in the morning); if the business ever does, ask am/pm.
const HORAS = { una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10, once: 11, doce: 12 }
const HORA = new RegExp(`(?<antes>\\b(?:a |desde |tipo |sobre )?las? +|\\b(?:tipo|sobre) +)?(?<![\\d:./])\\b(?<h>\\d{1,2}|${Object.keys(HORAS).join('|')})`
  + `(?:[:.](?<min>\\d{2})| y (?<frac>media|cuarto|\\d{2}))?(?![\\d:/])(?: *(?<suf>[ap]\\.? ?m\\b)| +de la (?<parte>mañana|manana|tarde|noche)| +del (?<medio>mediod[ií]a|d[ií]a))?`, 'g')
const ENTRE = /\b(de|entre) (las? )?\d{1,2}(:\d\d)? ?([ap]\.? ?m\.?)? ?(a|y|-) (las? )?\d{1,2}\b/i                    // "de 8 a 10"
export function parseHora(texto) {
  if (ENTRE.test(texto)) return null
  const horas = new Set()
  for (const { groups: g } of String(texto ?? '').toLowerCase().matchAll(HORA)) {
    const letras = g.h in HORAS, fin = g.suf || g.parte || g.medio
    if (!fin && !g.min && !/^[mc]/.test(g.frac ?? '') && (!g.antes || /^(dos|tres|cuatro)$/.test(g.h))) continue   // "las dos" may be two dogs
    let h = letras ? HORAS[g.h] : Number(g.h)
    const min = { media: 30, cuarto: 15 }[g.frac] ?? Number(g.min ?? g.frac ?? 0)
    const pm = /^p/.test(g.suf ?? '') || g.parte === 'tarde' || (g.parte === 'noche' && h !== 12) || g.medio, am = /^a/.test(g.suf ?? '') || /^ma/.test(g.parte ?? '') || g.parte === 'noche'
    if (pm && h < 12) h += 12
    else if (!pm && am && h === 12) h = 0
    else if (!fin && h >= 1 && h <= 6) h += 12
    if (h < 24 && min < 60) horas.add(`${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`)
  }
  return horas.size === 1 ? [...horas][0] : null
}

// Days and time of day: "lunes: mañana/tarde martes: tarde", "de lun a vie en la mañana", "entre semana menos el miércoles", "a las 8am".
// -> { dias: [{ dia: 1..7, franjas: ['m'|'t'] }], hora: 'HH:MM' | null }. A time of day said once with no day before
// it ("en la mañana el lunes y el martes") applies to every day without its own. A day denied is left out. No day at all when the
// message cancels something, gives a choice ("lunes o martes") or speaks of one date ("este lunes"): what is scheduled repeats weekly.
export function parsePlan(texto) {
  const hora = parseHora(texto), dias = new Map(), sueltas = new Set()
  const t = String(texto ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/\b(entre semana|dias de semana)\b/g, 'lunes a viernes').replace(/\b(fin(es)? de semana|findes?)\b/g, 'sabado domingo')
    .replace(/\b(todos los dias|toda la semana|cada dia|a diario|diariamente)\b/g, 'lunes a domingo').replace(/\b(de|en|por|x) la manana\b/g, 'la manana')
    .replace(/(?<![a-z]|- *)([a-z]+) *- *([a-z]+)(?![a-z]| *-)/g, (todo, a, b) => (diaDe(a) && diaDe(b) ? `${a} a ${b}` : todo))   // "lun-vie"
  if (/\b(cancel|suspend|quit[aeo]|elimin|retir)|\b(ya no|esta semana|proxim[oa]|que viene|unica vez)\b/.test(t)) return { dias: [], hora }
  const w = t.match(/[a-z0-9]+|[,;.:!?\n]/g) ?? []
  // actual: the days a time of day refers to, those named since the last one; clausula: the days since the last sign.
  let actual = [], dicha = false, clausula = [], niega = false
  for (let i = 0; i < w.length; i++) {
    const d = diaDe(w[i])
    if (/^[,;.!?\n]$/.test(w[i])) { niega = false; clausula = [] }
    else if (d) {
      const rango = /^(a|al|hasta)$/.test(w[i + 1]) && diaDe(w[i + 2] ?? '')
      const ds = rango ? Array.from({ length: ((rango - d + 7) % 7) + 1 }, (_, k) => ((d - 1 + k) % 7) + 1) : [d]
      if (w[i - 1] === 'este' || (w[i + 1] === 'o' && w.slice(i + 2, i + 4).some(diaDe))) return { dias: [], hora }
      if (rango) i += 2
      actual = dicha ? ds : [...actual, ...ds]
      dicha = false
      if (niega) { for (const x of ds) dias.delete(x); continue }
      clausula.push(...ds)
      for (const x of ds) if (!dias.has(x)) dias.set(x, new Set())
    } else if (/^(menos|excepto|salvo)$/.test(w[i])) niega = true
    else if (w[i] === 'no') {
      const antes = diaDe(w[i - 1] ?? ''), despues = diaDe((/^(el|los)$/.test(w[i + 1]) ? w[i + 2] : w[i + 1]) ?? '')
      if (antes && despues) return { dias: [], hora }                           // "lunes no martes": which one?
      if (antes) { for (const x of clausula) dias.delete(x); clausula = [] } else niega = true
    } else if (w[i] === 'tarde' || w[i] === 'manana') {
      const f = w[i] === 'tarde' ? 't' : 'm'
      if (f === 'm' && !actual.length && w[i - 1] !== 'la') return { dias: [], hora }      // "mañana lunes": tomorrow
      if (actual.length) for (const x of actual) dias.get(x)?.add(f)
      else sueltas.add(f)
      dicha = true
    }
  }
  for (const fs of dias.values()) if (!fs.size) for (const f of sueltas) fs.add(f)
  return { dias: [...dias].sort((a, b) => a[0] - b[0]).map(([dia, fs]) => ({ dia, franjas: [...fs].sort() })), hora }
}

// The business's key phrase: "de una, ya te programo esos días", "te los agendé", "queda programado", "listo, reservado". Not when it
// is denied, asked ("¿te programo el lunes?", "te programo el lunes, ¿te parece?") or still depends on something ("si me confirmas").
const VERBOS = ['program', 'agend', 'anot', 'apunt', 'reserv', 'separ', 'cuadr']
const HAGO = VERBOS.flatMap((v) => [v + 'o', v + 'e', v + 'amos']), HECHO = [...VERBOS, 'confirm'].flatMap((v) => [v + 'ado', v + 'ada', v + 'ados', v + 'adas'])
// "te anoto el número de cuenta", "te separo las bolsas": these verbs count only for a dog, a day or a place in the outing.
const paraQuien = (resto) => !resto.length || /^(a|para|es[eo]s?|entonces|ya|y|con)$/.test(resto[0]) || resto.slice(0, 4).some((x) => diaDe(x) || x === 'cupo')
const DEPENDE = /\bsi (me|quieres?|puedes?|hay|no|gustas|deseas|confirm\w*|alcanz\w*|te (sirve|parece|queda|funciona|interesa|animas))\b|\b(cuando|apenas|en cuanto|tan pronto|una vez)\b|\b(manana|luego|despues|mas tarde) (te|se|lo|la|los|las)\b/
export function esConfirmacion(texto) {
  const s = String(texto ?? '')
  return s.split(/[.!\n]+/).some((frase) => {
    if (DEPENDE.test(norm(frase))) return false
    const partes = frase.split(/[,;:]+/)
    return partes.some((parte, k) => {
      if (/[?¿]/.test(partes.slice(k).join())) return false
      const w = norm(parte).split(' ').map((x) => {
        const r = x.length < 6 || HAGO.includes(x) || HECHO.includes(x) ? [] : cercanos(x, [...HAGO, ...HECHO], (y) => y, () => 1).res.filter((y) => !otraVocal(x, y))
        return r[0] ?? x
      })
      return w.some((x, i) => {
        const antes = w.slice(Math.max(0, i - 4), i)
        if (antes.some((y) => /^(no|nunca|sin)$/.test(y))) return false
        if (HAGO.includes(x)) return (/^(program|agend)/.test(x) || paraQuien(w.slice(i + 1))) && antes.slice(-2).some((y) => /^(te?|se|les?|l[oa]s?)$/.test(y))
        return HECHO.includes(x) && (w.length < 4 || antes.some((y) => /^(qued[aoe]\w*|estan?|list[oa]s?|ya|dej[oea]\w*|van?)$/.test(y)))
      })
    })
  })
}
