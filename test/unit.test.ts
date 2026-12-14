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
      if (q && line[i + 1] === '"') {
        cur += '"'
        i++
      } else {
        q = !q
      }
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

function readCsv(file: string): { head: string[]; rows: Array<Record<string, string>> } {
  const lines = readFileSync(join(WORD, file), 'utf8').split('\n').filter(Boolean)
  const head = splitCsv(lines[0])
  const rows = lines.slice(1).map(l => {
    const cols = splitCsv(l)
    const row: Record<string, string> = {}
    head.forEach((h, i) => (row[h] = cols[i] ?? ''))
    return row
  })
  return { head, rows }
}

const PREPS_AND_FUNC = new Set([
  'on', 'in', 'up', 'down', 'to', 'at', 'by', 'of', 'for', 'from', 'with',
  'out', 'off', 'over', 'under', 'after', 'before', 'between', 'through',
  'about', 'across', 'around', 'along', 'against', 'among', 'above', 'below',
  'near', 'not', 'no', 'yes', 'or', 'and', 'but', 'if', 'so', 'then', 'than',
  'as', 'all', 'any', 'some', 'each', 'every', 'other', 'same', 'very', 'too',
  'more', 'most', 'less', 'also', 'still', 'just', 'only', 'even',
])

const EXPECTED_UNIT_HEADER = ['id', 'name', 'symbol', 'chinese', 'russian', 'arabic', 'expression', 'code', 'source']
const EXPECTED_MATH_HEADER = ['id', 'name', 'glyph', 'math_class', 'expression', 'code', 'source']

describe('units of measurement and mathematical symbols tables', () => {
  test('unit.csv and math.csv are 100% unique across tables, seated, preposition-free, noise-free, and code-valid', () => {
    const unitFile = readCsv('unit.csv')
    const mathFile = readCsv('math.csv')

    expect(unitFile.head).toEqual(EXPECTED_UNIT_HEADER)
    expect(mathFile.head).toEqual(EXPECTED_MATH_HEADER)

    const units = unitFile.rows
    const maths = mathFile.rows

    expect(units.length).toBeGreaterThanOrEqual(450)
    expect(maths.length).toBeGreaterThanOrEqual(500)

    const seenExpr = new Set<string>()
    const tables: Array<['unit' | 'math', Array<Record<string, string>>]> = [
      ['unit', units],
      ['math', maths],
    ]

    for (const [kind, rows] of tables) {
      const seenName = new Set<string>()
      const seenId = new Set<string>()
      let curatedCount = 0
      let synthCount = 0

      for (const r of rows) {
        expect(r.id.length, `missing id in ${kind}:${r.name}`).toBeGreaterThan(0)
        expect(r.name.length).toBeGreaterThan(0)
        expect(r.expression.length).toBeGreaterThan(0)
        expect(r.name, `HTML entity leak in ${kind}:${r.name}`).not.toMatch(/&#\d+;/)

        expect(seenId.has(r.id), `duplicate id ${r.id} in ${kind}`).toBe(false)
        seenId.add(r.id)

        expect(seenName.has(r.name.toLowerCase()), `duplicate name ${r.name} in ${kind}`).toBe(false)
        seenName.add(r.name.toLowerCase())

        expect(seenExpr.has(r.expression), `duplicate expression ${r.expression} in ${kind}:${r.name}`).toBe(false)
        seenExpr.add(r.expression)

        if (r.source === 'curated') {
          curatedCount++
        } else if (kind === 'unit' && r.source === 'unit-synth') {
          synthCount++
          expect(r.name, `meta based-unit leak in ${r.name}`).not.toMatch(/based unit$/i)
          expect(r.name, `homeopathic noise in ${r.name}`).not.toMatch(/homeopathic/i)
        } else if (kind === 'math' && r.source === 'unicode-synth') {
          synthCount++
          expect(r.glyph.length, `missing glyph in math:${r.name}`).toBeGreaterThan(0)
          expect(r.math_class.length, `missing math_class in math:${r.name}`).toBeGreaterThan(0)
          expect(r.name, `styled alphabet variant leaked in math:${r.name}`).not.toMatch(
            /^mathematical (bold|italic|script|fraktur|double-struck|sans-serif|monospace)/i,
          )
        } else {
          throw new Error(`Unexpected source "${r.source}" in ${kind}:${r.name}`)
        }

        const leaves = r.expression.split('-')
        expect(leaves.length).toBeGreaterThanOrEqual(r.source === 'curated' ? 1 : 2)
        expect(leaves.length).toBeLessThanOrEqual(4)

        for (const l of leaves) {
          expect(catalog.byName(l), `unseated leaf ${l} in ${kind}:${r.name}`).toBeDefined()
          expect(PREPS_AND_FUNC.has(l), `preposition/function word ${l} in ${kind}:${r.name}`).toBe(false)
          expect(checkName(l), `checkName failed for ${l} in ${kind}:${r.name}`).toBeUndefined()
        }

        parse(r.expression)
        const tr = catalog.translate(r.expression, { to: 'code' })
        expect(tr.unknown).toEqual([])
        expect(tr.output).toBe(r.code)
      }

      expect(curatedCount, `expected >= 75 curated entries in ${kind}`).toBeGreaterThanOrEqual(75)
      expect(synthCount, `expected >= 350 synthesized entries in ${kind}`).toBeGreaterThanOrEqual(350)
    }

    // Spot checks: Units of Measurement
    const byUnit = new Map(units.map(r => [r.name, r.expression]))
    expect(byUnit.get('meter')).toBe('meter')
    expect(byUnit.get('kilometer')).toBe('thousand-meter')
    expect(byUnit.get('millimeter')).toBe('thousand-fraction-meter')
    expect(byUnit.get('nanometer')).toBe('billion-fraction-meter')
    expect(byUnit.get('kilogram')).toBe('thousand-mass-unit')
    expect(byUnit.get('second')).toBe('second')
    expect(byUnit.get('minute')).toBe('minute_time')
    expect(byUnit.get('hour')).toBe('hour')
    expect(byUnit.get('joule')).toBe('work-energy-unit')
    expect(byUnit.get('watt')).toBe('energy-power-unit')
    expect(byUnit.get('newton')).toBe('mass-force-unit')
    expect(byUnit.get('pascal')).toBe('force-area-press-unit')
    expect(byUnit.get('hertz')).toBe('cycle-second-frequency-unit')
    expect(byUnit.get('ampere')).toBe('electric-current_flow-unit')
    expect(byUnit.get('volt')).toBe('electric-push-unit')
    expect(byUnit.get('ohm')).toBe('electric-resist-unit')
    expect(byUnit.get('tesla')).toBe('magnet-field-dense-unit')
    expect(byUnit.get('mole')).toBe('molecule-count-unit')
    expect(byUnit.get('radian')).toBe('arc-angle-unit')
    expect(byUnit.get('byte')).toBe('byte')
    expect(byUnit.get('gigabyte')).toBe('billion-byte')
    expect(byUnit.get('light year')).toBe('light-year-distance-unit')

    // Spot checks: Mathematical Symbols
    const byMath = new Map(maths.map(r => [r.name, r.expression]))
    expect(byMath.get('plus')).toBe('plus')
    expect(byMath.get('minus')).toBe('subtract-sign')
    expect(byMath.get('times')).toBe('multiply-sign')
    expect(byMath.get('divide')).toBe('divide')
    expect(byMath.get('equals')).toBe('equal')
    expect(byMath.get('not equal')).toBe('differ-equal-sign')
    expect(byMath.get('less than')).toBe('small-order-sign')
    expect(byMath.get('greater than')).toBe('great-order-sign')
    expect(byMath.get('infinity')).toBe('infinite')
    expect(byMath.get('sum')).toBe('sum')
    expect(byMath.get('product')).toBe('product')
    expect(byMath.get('integral')).toBe('curve-area-sum-sign')
    expect(byMath.get('partial derivative')).toBe('part-slope-change-sign')
    expect(byMath.get('nabla')).toBe('vector-slope-triangle')
    expect(byMath.get('square root')).toBe('square-root-sign')
    expect(byMath.get('element of')).toBe('set-member-sign')
    expect(byMath.get('subset')).toBe('part-set-sign')
    expect(byMath.get('union')).toBe('union')
    expect(byMath.get('intersection')).toBe('intersection')
    expect(byMath.get('empty set')).toBe('empty-set-sign')
    expect(byMath.get('for all')).toBe('whole-logic-sign')
    expect(byMath.get('there exists')).toBe('exist-logic-sign')
    expect(byMath.get('implies')).toBe('imply')
    expect(byMath.get('therefore')).toBe('therefore')
    expect(byMath.get('perpendicular')).toBe('perpendicular')
    expect(byMath.get('parallel')).toBe('parallel')
    expect(byMath.get('maps to')).toBe('bar-right_side-map-arrow')
    expect(byMath.get('pi')).toBe('circle-diameter-ratio')
  })
})
