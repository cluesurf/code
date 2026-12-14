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

const EXPECTED_HEADER = ['name', 'chinese', 'russian', 'arabic', 'expression', 'code', 'source']

describe('culture domain tables (occupation, law, religion, sport)', () => {
  test('all four CSVs are 100% unique across tables, seated, preposition-free, noise-free, and code-valid', () => {
    const occFile = readCsv('occupation.csv')
    const lawFile = readCsv('law.csv')
    const relFile = readCsv('religion.csv')
    const sptFile = readCsv('sport.csv')

    expect(occFile.head).toEqual(EXPECTED_HEADER)
    expect(lawFile.head).toEqual(EXPECTED_HEADER)
    expect(relFile.head).toEqual(EXPECTED_HEADER)
    expect(sptFile.head).toEqual(EXPECTED_HEADER)

    const occupations = occFile.rows
    const laws = lawFile.rows
    const religions = relFile.rows
    const sports = sptFile.rows

    expect(occupations.length).toBeGreaterThanOrEqual(800)
    expect(laws.length).toBeGreaterThanOrEqual(350)
    expect(religions.length).toBeGreaterThanOrEqual(180)
    expect(sports.length).toBeGreaterThanOrEqual(500)

    const seenExpr = new Set<string>()
    const tables: Array<['occupation' | 'law' | 'religion' | 'sport', Array<Record<string, string>>]> = [
      ['occupation', occupations],
      ['law', laws],
      ['religion', religions],
      ['sport', sports],
    ]

    for (const [kind, rows] of tables) {
      const seenName = new Set<string>()
      let curatedCount = 0
      let synthCount = 0

      for (const r of rows) {
        expect(r.name.length).toBeGreaterThan(0)
        expect(r.expression.length).toBeGreaterThan(0)
        expect(seenName.has(r.name.toLowerCase()), `duplicate name ${r.name} in ${kind}`).toBe(false)
        seenName.add(r.name.toLowerCase())

        expect(seenExpr.has(r.expression), `duplicate expression ${r.expression} in ${kind}:${r.name}`).toBe(false)
        seenExpr.add(r.expression)

        if (r.source === 'curated') {
          curatedCount++
        } else if (r.source === 'wikidata-synth') {
          synthCount++
          // Strict noise filter invariant on Tier 2 synthesized records
          expect(r.name, `digits in synthesized ${kind}:${r.name}`).not.toMatch(/\d/)
          expect(r.name, `uppercase proper noun in synthesized ${kind}:${r.name}`).not.toMatch(/[A-Z]/)
          expect(r.chinese, `wiki list title in zh ${kind}:${r.name}`).not.toMatch(/列表|模板|Category:/)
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

      expect(curatedCount, `expected >= 60 curated entries in ${kind}`).toBeGreaterThanOrEqual(60)
      expect(synthCount, `expected wikidata-synth entries in ${kind}`).toBeGreaterThan(0)
    }

    // Spot checks across all four domains
    const byOcc = new Map(occupations.map(r => [r.name, r.expression]))
    const byLaw = new Map(laws.map(r => [r.name, r.expression]))
    const byRel = new Map(religions.map(r => [r.name, r.expression]))
    const bySpt = new Map(sports.map(r => [r.name, r.expression]))

    // Occupation spot checks
    expect(byOcc.get('doctor')).toBe('doctor')
    expect(byOcc.get('judge')).toBe('judge')
    expect(byOcc.get('priest')).toBe('priest')
    expect(byOcc.get('teacher')).toBe('teach-agent')
    expect(byOcc.get('lawyer')).toBe('law-defend-agent')
    expect(byOcc.get('blacksmith')).toBe('iron-forge-agent')
    expect(byOcc.get('architect')).toBe('structure-design-agent')
    expect(byOcc.get('astronaut')).toBe('space-ship-pilot')
    expect(byOcc.get('dentist')).toBe('tooth-doctor')
    expect(byOcc.get('agricultural engineer')).toBe('farm-machine-design-agent')

    // Law & finance spot checks
    expect(byLaw.get('law')).toBe('law')
    expect(byLaw.get('fine')).toBe('fine_fee')
    expect(byLaw.get('suit')).toBe('suit_law')
    expect(byLaw.get('mint')).toBe('mint_coin')
    expect(byLaw.get('stock')).toBe('stock_share')
    expect(byLaw.get('constitution')).toBe('base-state_polity-law')
    expect(byLaw.get('patent')).toBe('invent-right')
    expect(byLaw.get('copyright')).toBe('copy-right')
    expect(byLaw.get('tariff')).toBe('border-goods-tax')
    expect(byLaw.get('criminal law')).toBe('crime-law')

    // Religion & spirit spot checks
    expect(byRel.get('god')).toBe('god')
    expect(byRel.get('spirit')).toBe('spirit')
    expect(byRel.get('spell')).toBe('spell_magic')
    expect(byRel.get('fast')).toBe('fast_abstain')
    expect(byRel.get('mass')).toBe('mass_ritual')
    expect(byRel.get('meditation')).toBe('calm-mind-focus')
    expect(byRel.get('pilgrimage')).toBe('sacred-place-journey')
    expect(byRel.get('phoenix')).toBe('fire-ash-bird')
    expect(byRel.get('unicorn')).toBe('one-horn-horse')
    expect(byRel.get('solar deity')).toBe('sun-god')
    expect(byRel.get('light deity')).toBe('light-god')

    // Sport & game spot checks
    expect(bySpt.get('sport')).toBe('sport')
    expect(bySpt.get('match')).toBe('match_game')
    expect(bySpt.get('tie')).toBe('tie_draw')
    expect(bySpt.get('bat')).toBe('bat_club')
    expect(bySpt.get('row')).toBe('row_oar')
    expect(bySpt.get('vault')).toBe('vault_leap')
    expect(bySpt.get('pitch')).toBe('pitch_throw')
    expect(bySpt.get('archery')).toBe('bow-arrow-target-sport')
    expect(bySpt.get('fencing')).toBe('foil-sword-sport')
    expect(bySpt.get('marathon')).toBe('long-road-run-race')
    expect(bySpt.get('chess')).toBe('chess')
    expect(bySpt.get('go')).toBe('black-white-stone-game')
    expect(bySpt.get('alpine skiing')).toBe('mountain-snow-glide-sport')
  })
})
