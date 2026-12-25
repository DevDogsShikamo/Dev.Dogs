// Reads the business's WhatsApp messages (docs/sdd/TASK-031.md). Fixed rules, no AI: a message the rules do not
// understand does nothing. Names are compared in SQL with public.wa_norm, which must give the same result as norm().

// Lowercase, no accents (ñ -> n), anything but a-z 0-9 becomes a space, spaces collapsed.
export const norm = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
  .replace(/[^a-z0-9]+/g, ' ').trim()

// Splits on any of the separators, except inside parentheses (a reason may hold commas or slashes).
function splitTop(s, seps) {
  const out = []
  let cur = '', depth = 0
  for (const ch of s) {
    if (ch === '(') depth++
    if (ch === ')') depth = Math.max(0, depth - 1)
    if (depth === 0 && seps.includes(ch)) { out.push(cur); cur = '' } else cur += ch
  }
  out.push(cur)
  return out.map((x) => x.trim()).filter(Boolean)
}

// "Nala, ruffo y Toby" -> [{ nombre: 'nala' }, …]; "Mora (Se estaban mudando)" -> { nombre: 'mora', motivo: '…' }.
function nombres(lista) {
  return splitTop(lista, [',', ';']).flatMap((x) => x.split(/\s+y\s+(?![^(]*\))/i)).map((x) => {
    const m = x.match(/^([^(]*)\((.*)\)\s*$/)
    const nombre = norm(m ? m[1] : x)
    return nombre && (m ? { nombre, motivo: m[2].trim().slice(0, 500) } : { nombre })
  }).filter(Boolean)
}

const CABEZA = /^\s*(grupo\s*[^:]{1,20}?|no\s+salieron|no\s+sali[oó]|no\s+fueron)\s*:\s*(.*)$/is

// "Grupo 1: Nala, ruffo / grupo 2: Gaia / No salieron: Mora (mudanza)" -> { grupos: [{ grupo: '1', nombres }], no: [...] }.
// Null when the message is not in that shape (every section must have a known heading).
export function parseAsistencia(texto) {
  const partes = splitTop(String(texto ?? ''), ['\n', '/'])
  if (!partes.length) return null
  const res = { grupos: [], no: [] }
  for (const p of partes) {
    const m = p.match(CABEZA)
    if (!m) return null
    const cab = norm(m[1])
    if (cab.startsWith('grupo')) res.grupos.push({ grupo: norm(cab.slice(5)), nombres: nombres(m[2]).map((x) => x.nombre) })
    else res.no.push(...nombres(m[2]))
  }
  return res.grupos.some((g) => g.nombres.length) || res.no.length ? res : null
}

const DIAS = { lunes: 1, martes: 2, miercoles: 3, jueves: 4, viernes: 5, sabado: 6, domingo: 7 }

// "a las 8am", "8:30 am", "a las 3 pm" -> 'HH:MM'. Without am/pm an hour of 1–6 is read as afternoon.
// shortcut: 1–6 without am/pm assumed pm (nobody walks dogs at 3 in the morning); if the business ever does, ask am/pm.
export function parseHora(texto) {
  const t = String(texto ?? '').toLowerCase()
  const m = t.match(/\b(\d{1,2})(?::(\d{2}))?\s*(a\.?\s?m\.?|p\.?\s?m\.?)(?![a-z])/) ?? t.match(/\ba\s+las?\s+(\d{1,2})(?::(\d{2}))?\b/)
  if (!m) return null
  let h = Number(m[1])
  const min = Number(m[2] ?? 0)
  const suf = (m[3] ?? '').replace(/[^ap]/g, '')
  if (suf === 'p' && h < 12) h += 12
  else if (suf === 'a' && h === 12) h = 0
  else if (!suf && h >= 1 && h <= 6) h += 12
  if (h > 23 || min > 59) return null
  return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`
}

// Days and time of day: "lunes: mañana/tarde martes: tarde", "de lunes a viernes en la mañana", "a las 8am".
// -> { dias: [{ dia: 1..7, franjas: ['m'|'t'] }], hora: 'HH:MM' | null }. A time of day said once with no day before
// it ("en la mañana el lunes y el martes") applies to every day without its own.
export function parsePlan(texto) {
  const t = norm(texto)
  const palabras = t.split(' ')
  const dias = new Map()
  const sueltas = new Set()
  let actual = null
  for (let i = 0; i < palabras.length; i++) {
    const w = palabras[i]
    if (w in DIAS) {
      // "lunes a viernes": the range.
      if (palabras[i + 1] === 'a' && palabras[i + 2] in DIAS) {
        const a = DIAS[w], b = DIAS[palabras[i + 2]]
        for (let d = a; d <= (b >= a ? b : b + 7); d++) {
          const dd = ((d - 1) % 7) + 1
          if (!dias.has(dd)) dias.set(dd, new Set())
        }
        actual = { rango: [a, b] }
        i += 2
        continue
      }
      if (!dias.has(DIAS[w])) dias.set(DIAS[w], new Set())
      actual = DIAS[w]
    } else if (w === 'manana' || w === 'tarde') {
      const f = w === 'manana' ? 'm' : 't'
      if (actual === null) sueltas.add(f)
      else if (typeof actual === 'number') dias.get(actual).add(f)
      else for (const [d, fs] of dias) if (inRango(d, actual.rango)) fs.add(f)
    }
  }
  for (const fs of dias.values()) if (!fs.size) for (const f of sueltas) fs.add(f)
  return {
    dias: [...dias].sort((a, b) => a[0] - b[0]).map(([dia, fs]) => ({ dia, franjas: [...fs].sort() })),
    hora: parseHora(texto),
  }
}
const inRango = (d, [a, b]) => (b >= a ? d >= a && d <= b : d >= a || d <= b)

// The business's key phrase: "de una, ya te programo esos días", "te los agendo", "quedan programados". A question
// ("¿te programo el lunes?") or a negation ("no te programo") is not a confirmation.
export function esConfirmacion(texto) {
  const s = String(texto ?? '')
  if (s.includes('?')) return false
  const t = norm(s)
  return /\b(te (lo |la |los |las )?(programo|agendo)|(queda|quedan|quedo|quedaron) (programad|agendad))/.test(t)
    && !/\bno (te |se )?(lo |la |los |las )?(programo|agendo|queda|quedan|quedo)/.test(t)
}
