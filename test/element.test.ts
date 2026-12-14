import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, test } from 'vitest'
import { catalog } from '#/code/index'
import { checkName, parse } from '#/code/join'

const WORD = join(new URL('..', import.meta.url).pathname, 'base/word')

function splitCsv(line: string): string[] {
  const out: string[] = []
  let cur = ''
  let q = false
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]
    if (ch === '"') {
      if (q && line[i + 1] === '"') { cur += '"'; i++ }
      else q = !q
    } else if (ch === ',' && !q) {
      out.push(cur)
      cur = ''
    } else {
      cur += ch
    }
  }
  out.push(cur)
  return out
}

function readCsv(file: string): Array<Record<string, string>> {
  const lines = readFileSync(join(WORD, file), 'utf8').split('\n').filter(Boolean)
  const head = splitCsv(lines[0])
  return lines.slice(1).map(l => {
    const cols = splitCsv(l)
    const row: Record<string, string> = {}
    head.forEach((h, i) => (row[h] = cols[i] ?? ''))
    return row
  })
}

const PREPS = new Set([
  'on', 'in', 'up', 'down', 'to', 'at', 'by', 'of', 'for', 'from', 'with',
  'out', 'off', 'over', 'under', 'after', 'before', 'between', 'through',
  'about', 'across', 'around', 'along', 'against', 'among', 'above', 'below',
  'near', 'not', 'no', 'yes', 'or', 'and', 'but', 'if', 'so', 'then', 'than',
  'as', 'all', 'any', 'some', 'each', 'every', 'other', 'same', 'very', 'too',
  'more', 'most', 'less', 'also', 'still', 'just', 'only', 'even',
])

const SEATED_BASE_ELEMENTS = new Set([
  'hydrogen', 'helium', 'carbon', 'nitrogen', 'oxygen', 'silicon', 'sulfur',
  'iron', 'copper', 'silver', 'tin', 'gold', 'mercury', 'lead', 'uranium',
  'sodium', 'magnesium', 'aluminum', 'phosphorus', 'chlorine', 'calcium', 'zinc',
])

describe('chemical element and alloy tables', () => {
  test('element.csv covers all 118 IUPAC elements and alloy.csv is 100% unique, seated, preposition-free, and code-valid', () => {
    const elements = readCsv('element.csv')
    const alloys = readCsv('alloy.csv')

    expect(elements.length).toBe(118)
    expect(alloys.length).toBeGreaterThanOrEqual(100)

    // Verify exact atomic numbers 1..118, unique symbols, single-character Chinese names
    const seenSymbols = new Set<string>()
    elements.forEach((r, idx) => {
      expect(Number(r.atomic_number)).toBe(idx + 1)
      expect(r.symbol.length).toBeGreaterThanOrEqual(1)
      expect(r.symbol.length).toBeLessThanOrEqual(2)
      expect(seenSymbols.has(r.symbol), `duplicate symbol ${r.symbol}`).toBe(false)
      seenSymbols.add(r.symbol)
      expect([...r.chinese].length, `expected 1-char Chinese name for ${r.name}: ${r.chinese}`).toBe(1)
      expect(r.russian.length, `missing Russian name for ${r.name}`).toBeGreaterThan(0)
      expect(r.arabic.length, `missing Arabic name for ${r.name}`).toBeGreaterThan(0)

      const leaves = r.expression.split('-')
      if (SEATED_BASE_ELEMENTS.has(r.name)) {
        expect(r.expression).toBe(r.name)
        expect(leaves.length).toBe(1)
      } else {
        expect(leaves.length, `expected 2..4 leaves for ${r.name}: ${r.expression}`).toBeGreaterThanOrEqual(2)
        expect(leaves.length, `expected 2..4 leaves for ${r.name}: ${r.expression}`).toBeLessThanOrEqual(4)
      }
    })

    // Cross-file fail-closed validation across BOTH element.csv and alloy.csv
    const seenExpr = new Set<string>()
    for (const [kind, rows] of [['element', elements], ['alloy', alloys]] as const) {
      for (const r of rows) {
        expect(r.name.length).toBeGreaterThan(0)
        expect(r.expression.length).toBeGreaterThan(0)
        expect(seenExpr.has(r.expression), `duplicate expression ${r.expression} in ${kind}:${r.name}`).toBe(false)
        seenExpr.add(r.expression)

        const leaves = r.expression.split('-')
        expect(leaves.length).toBeGreaterThanOrEqual(1)
        expect(leaves.length).toBeLessThanOrEqual(4)
        for (const l of leaves) {
          expect(catalog.byName(l), `unseated leaf ${l} in ${kind}:${r.name}`).toBeDefined()
          expect(PREPS.has(l), `preposition/function word ${l} in ${kind}:${r.name}`).toBe(false)
          expect(checkName(l), `checkName failed for ${l} in ${kind}:${r.name}`).toBeUndefined()
        }
        parse(r.expression)
        const tr = catalog.translate(r.expression, { to: 'code' })
        expect(tr.unknown).toEqual([])
        expect(tr.output).toBe(r.code)
      }
    }

    // Spot-check key elements, Chinese/Sanskrit coverage, and iconic alloys
    const elByName = new Map(elements.map(r => [r.name, r]))
    expect(elByName.get('hydrogen')?.chinese).toBe('氢')
    expect(elByName.get('helium')?.chinese).toBe('氦')
    expect(elByName.get('lithium')?.chinese).toBe('锂')
    expect(elByName.get('oganesson')?.atomic_number).toBe('118')
    expect(elByName.get('oganesson')?.symbol).toBe('Og')
    const devanagari = /[\u0900-\u097f]/
    for (const el of ['gold', 'silver', 'copper', 'iron', 'mercury', 'sulfur', 'tin', 'lead']) {
      expect(elByName.get(el)?.sanskrit, `missing Devanagari Sanskrit on ${el}`).toMatch(devanagari)
    }
    expect(elements.filter(r => devanagari.test(r.sanskrit)).length).toBeGreaterThanOrEqual(100)

    const alloyByName = new Map(alloys.map(r => [r.name, r]))
    expect(alloyByName.get('bronze')?.expression).toBe('bronze')
    for (const iconic of [
      'steel', 'brass', 'pewter', 'solder', 'amalgam', 'electrum',
      'sterling silver', 'white gold', 'rose gold', 'cast iron', 'wrought iron',
      'stainless steel', 'duralumin', 'nichrome', 'invar', 'cupronickel',
      'monel', 'alnico', 'babbitt', 'zamak', 'constantan', 'manganin',
      'billon', 'orichalcum', 'tumbaga', 'shakudo', 'shibuichi',
      'damascus steel', 'titanium alloy',
    ]) {
      expect(alloyByName.get(iconic), `missing curated alloy ${iconic}`).toBeDefined()
    }
    expect(alloys.some(r => r.source === 'parts-synth')).toBe(true)
  })
})
