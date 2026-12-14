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

const PREPS_AND_FUNC = new Set([
  'on', 'in', 'up', 'down', 'to', 'at', 'by', 'of', 'for', 'from', 'with',
  'out', 'off', 'over', 'under', 'after', 'before', 'between', 'through',
  'about', 'across', 'around', 'along', 'against', 'among', 'above', 'below',
  'near', 'not', 'no', 'yes', 'or', 'and', 'but', 'if', 'so', 'then', 'than',
  'as', 'all', 'any', 'some', 'each', 'every', 'other', 'same', 'very', 'too',
  'more', 'most', 'less', 'also', 'still', 'just', 'only', 'even',
])

describe('astronomy constellation and star tables', () => {
  test('constellation.csv (88 IAU) and star.csv are 100% unique, seated, preposition-free, and code-valid', () => {
    const constellations = readCsv('constellation.csv')
    const stars = readCsv('star.csv')

    expect(constellations.length).toBe(88)
    expect(stars.length).toBeGreaterThanOrEqual(450)

    const seenIau = new Set<string>()
    for (const c of constellations) {
      expect(c.iau_code.length).toBe(3)
      expect(seenIau.has(c.iau_code), `duplicate IAU code ${c.iau_code}`).toBe(false)
      seenIau.add(c.iau_code)
      expect(c.latin.length).toBeGreaterThan(0)
      expect(c.english.length).toBeGreaterThan(0)
      expect(c.chinese.length).toBeGreaterThan(0)
      expect(c.russian.length).toBeGreaterThan(0)
      expect(c.arabic.length).toBeGreaterThan(0)
      expect(c.expression.endsWith('-star-group'), `constellation ${c.iau_code} should end with -star-group`).toBe(true)
    }

    const seenExpr = new Set<string>()
    const allSets: Array<['constellation' | 'star', Array<Record<string, string>>]> = [
      ['constellation', constellations],
      ['star', stars],
    ]

    for (const [kind, rows] of allSets) {
      for (const r of rows) {
        const label = kind === 'constellation' ? `${r.iau_code}:${r.latin}` : r.name
        expect(label.length).toBeGreaterThan(0)
        expect(r.expression.length).toBeGreaterThan(0)
        expect(seenExpr.has(r.expression), `duplicate expression ${r.expression} in ${kind}:${label}`).toBe(false)
        seenExpr.add(r.expression)

        const leaves = r.expression.split('-')
        const minLen = kind === 'star' && r.name === 'Sol' ? 1 : 2
        expect(leaves.length).toBeGreaterThanOrEqual(minLen)
        expect(leaves.length).toBeLessThanOrEqual(4)
        for (const l of leaves) {
          expect(catalog.byName(l), `unseated leaf ${l} in ${kind}:${label}`).toBeDefined()
          expect(PREPS_AND_FUNC.has(l), `preposition/function word ${l} in ${kind}:${label}`).toBe(false)
          expect(checkName(l), `checkName failed for ${l} in ${kind}:${label}`).toBeUndefined()
        }
        parse(r.expression)
        const tr = catalog.translate(r.expression, { to: 'code' })
        expect(tr.unknown).toEqual([])
        expect(tr.output).toBe(r.code)
      }
    }

    const byIau = new Map(constellations.map(r => [r.iau_code, r]))
    expect(byIau.get('And')?.expression).toBe('chain-woman-star-group')
    expect(byIau.get('And')?.chinese).toBe('仙女座')
    expect(byIau.get('Ori')?.expression).toBe('hunt-man-star-group')
    expect(byIau.get('Ori')?.chinese).toBe('猎户座')
    expect(byIau.get('UMa')?.expression).toBe('big-bear-star-group')
    expect(byIau.get('UMi')?.expression).toBe('small-bear-star-group')
    expect(byIau.get('Dra')?.expression).toBe('dragon-star-group')
    expect(byIau.get('Cyg')?.expression).toBe('swan-star-group')
    expect(byIau.get('Sco')?.expression).toBe('scorpion-star-group')
    expect(byIau.get('Aql')?.expression).toBe('eagle-star-group')
    expect(byIau.get('Leo')?.expression).toBe('lion-star-group')
    expect(byIau.get('Tau')?.expression).toBe('bull-star-group')
    expect(byIau.get('Lyr')?.expression).toBe('harp-star-group')
    expect(byIau.get('Cru')?.expression).toBe('south-cross-star-group')
    expect(byIau.get('Crv')?.expression).toBe('crow-star-group')
    expect(byIau.get('Vul')?.expression).toBe('fox-star-group')

    const byStar = new Map(stars.map(r => [r.name, r.expression]))
    expect(byStar.get('Sol')).toBe('sun')
    expect(byStar.get('Sirius')).toBe('bright-dog-star')
    expect(byStar.get('Canopus')).toBe('bright-hull-star')
    expect(byStar.get('Arcturus')).toBe('bright-orange-herd-star')
    expect(byStar.get('Vega')).toBe('bright-harp-star')
    expect(byStar.get('Rigel')).toBe('blue-giant-hunt-star')
    expect(byStar.get('Betelgeuse')).toBe('red-giant-hunt-star')
    expect(byStar.get('Antares')).toBe('red-heart-scorpion-star')
    expect(byStar.get('Polaris')).toBe('north-pole-star')
    expect(byStar.get('Proxima Centauri')).toBe('close-red-dwarf-star')
    expect(byStar.get("Barnard's Star")).toBe('fast-red-dwarf-star')
    expect(byStar.get('Algol')).toBe('blink-demon-star')
    expect(byStar.get('Mira')).toBe('pulse-red-whale-star')
    expect(byStar.get('Albireo')).toBe('gold-blue-swan-star')
  })
})
