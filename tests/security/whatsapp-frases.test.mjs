// The exams of whatsapp-frases.mjs. What matters most: the bot never records something the message does not say (a walk done is
// charged). Then, how many it understands without asking: the figure of each exam may only go up.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { leerAsistencia } from '../../supabase/functions/whatsapp-webhook/asistencia.js'
import { esConfirmacion, parsePlan } from '../../supabase/functions/whatsapp-webhook/parser.js'
import { CONFIRMA, EXAMENES, NO_CONFIRMA, PLANES } from './whatsapp-frases.mjs'

const BIEN = [94, 94, 101, 107, 111, 87, 95, 65, 59]             // understood whole, per exam

function leer(m, { PASEOS, OTROS, APODOS }) {
  const ctx = { paseos: PASEOS, perros: OTROS, apodos: APODOS, hoy: '2026-12-25' }
  const r = leerAsistencia(m, ctx)
  return r?.fuera.includes('ayer') && ![r.si, r.no, r.dudas, r.varios].some((x) => x.length) ? leerAsistencia(m, { ...ctx, dia: 'ayer' }) : r
}

EXAMENES.forEach((examen, i) => {
  test(`WF-${i + 1} exam ${i + 1}: ${examen.FRASES.length} messages, none recorded wrong, ${BIEN[i]} or more understood whole`, () => {
    const mal = [], regular = []
    for (const [m, si, no, pide = ''] of examen.FRASES) {
      const r = leer(m, examen), eSi = si.split(' ').filter(Boolean), eNo = no.split('; ').filter(Boolean).map((x) => x.split('=')[0])
      const gSi = r?.si.map((x) => x.paseo.perro) ?? [], gNo = r?.no.map((x) => x.paseo.perro) ?? []
      const demas = [...gSi.filter((p) => !eSi.includes(p)).map((p) => `${p} went out`), ...gNo.filter((p) => !eNo.includes(p)).map((p) => `${p} did not`)]
      if (demas.length) mal.push(`${JSON.stringify(m)}: recorded ${demas.join(', ')}`)
      const dice = !pide || pide === 'nada' || (pide === 'fecha' ? r?.fuera.length > 0 : pide.startsWith('raro:') ? r?.raros.join('|') === pide.slice(5)
        : pide.startsWith('sin:') ? r?.sinPaseo.join(' ') === pide.slice(4) : r !== null)
      if (demas.length || !dice || gSi.length < eSi.length || gNo.length < eNo.length) regular.push(m)
    }
    assert.deepEqual(mal, [])
    const bien = examen.FRASES.length - regular.length
    assert.ok(bien >= BIEN[i], `${bien} understood, ${BIEN[i]} before:\n${regular.join('\n')}`)
  })
})

test('WF-D one random typing mistake in each message: under 1 in 200 recorded wrong, under 1 in 500 as "went out"', () => {
  let x = 20261225, total = 0, mal = 0, cobra = 0
  const azar = (n) => { x ^= x << 13; x ^= x >>> 17; x ^= x << 5; return (x >>> 0) % n }
  const vecina = (c) => { const f = ['qwertyuiop', 'asdfghjklñ', 'zxcvbnm'].find((r) => r.includes(c)) ?? c; return f[Math.max(0, Math.min(f.length - 1, f.indexOf(c) + (azar(2) || -1)))] }
  const dedazo = (w, i) => [w.slice(0, i) + (w[i + 1] ?? '') + w[i] + w.slice(i + 2), w.slice(0, i) + w.slice(i + 1), w.slice(0, i) + w[i] + w.slice(i), w.slice(0, i) + vecina(w[i].toLowerCase()) + w.slice(i + 1)][azar(4)]
  for (const examen of EXAMENES) for (const [m, si, no] of examen.FRASES) for (let v = 0; v < 3; v++) {
    const ws = [...m.matchAll(/\p{L}{2,}/gu)]
    if (!ws.length) continue
    const w = ws[azar(ws.length)], r = leer(m.slice(0, w.index) + dedazo(w[0], azar(w[0].length)) + m.slice(w.index + w[0].length), examen)
    const eSi = si.split(' '), eNo = no.split('; ').map((y) => y.split('=')[0]), sale = r?.si.some((y) => !eSi.includes(y.paseo.perro))
    total++
    if (sale) cobra++
    if (sale || r?.no.some((y) => !eNo.includes(y.paseo.perro))) mal++
  }
  assert.ok(mal < total / 200 && cobra < total / 500, `${mal} wrong and ${cobra} charged of ${total}`)
})

test('WF-P the days, times of day and hour a client asks for', () => {
  for (const [m, plan] of PLANES) {
    const p = parsePlan(m)
    assert.equal([...p.dias.map((d) => d.dia + d.franjas.join('')), ...(p.hora ? ['@' + p.hora] : [])].join(' '), plan, m)
  }
})

test('WF-C the key phrase of the business, in its many forms; denied, asked or conditional it does not count', () => {
  for (const m of CONFIRMA) assert.equal(esConfirmacion(m), true, m)
  for (const m of NO_CONFIRMA) assert.equal(esConfirmacion(m), false, m)
})
