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

const PREPS = new Set([
  'on', 'in', 'up', 'down', 'to', 'at', 'by', 'of', 'for', 'from', 'with',
  'out', 'off', 'over', 'under', 'after', 'before', 'between', 'through',
  'about', 'across', 'around', 'along', 'against', 'among', 'above', 'below',
  'near', 'not', 'no', 'yes', 'or', 'and', 'but', 'if', 'so', 'then', 'than',
  'as', 'all', 'any', 'some', 'each', 'every', 'other', 'same', 'very', 'too',
  'more', 'most', 'less', 'also', 'still', 'just', 'only', 'even',
])

describe('medicinal herb and food & drink tables', () => {
  test('herb.csv and food.csv are 100% unique, seated, preposition-free, and code-valid', () => {
    const herbFile = readCsv('herb.csv')
    const foodFile = readCsv('food.csv')

    expect(herbFile.head).toEqual(['name', 'latin', 'chinese', 'sanskrit', 'expression', 'code', 'source'])
    expect(foodFile.head).toEqual(['name', 'chinese', 'russian', 'arabic', 'subdomain', 'expression', 'code', 'source'])

    const herbs = herbFile.rows
    const foods = foodFile.rows
    expect(herbs.length).toBeGreaterThanOrEqual(250)
    expect(foods.length).toBeGreaterThanOrEqual(800)

    const seenExpr = new Set<string>()
    for (const [kind, rows] of [['herb', herbs], ['food', foods]] as const) {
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
          expect(PREPS.has(l), `preposition ${l} in ${kind}:${r.name}`).toBe(false)
          expect(checkName(l), `checkName failed for ${l} in ${kind}:${r.name}`).toBeUndefined()
        }
        parse(r.expression)
        const tr = catalog.translate(r.expression, { to: 'code' })
        expect(tr.unknown).toEqual([])
        expect(tr.output).toBe(r.code)
      }
    }

    const byHerb = new Map(herbs.map(r => [r.name, r]))
    const byFood = new Map(foods.map(r => [r.name, r]))

    // Curated medicinal herbs & botanicals spot checks
    expect(byHerb.get('holy basil')?.expression).toBe('holy-basil')
    expect(byHerb.get('holy basil')?.latin).toBe('Ocimum sanctum')
    expect(byHerb.get('holy basil')?.sanskrit).toBe('Tulsi')
    expect(byHerb.get('ashwagandha')?.expression).toBe('calm-vital-root')
    expect(byHerb.get('turmeric')?.expression).toBe('yellow-spice-root')
    expect(byHerb.get('ginger')?.expression).toBe('warm-spice-root')
    expect(byHerb.get('ginseng')?.expression).toBe('human-vital-root')
    expect(byHerb.get('cinnamon')?.expression).toBe('sweet-spice-bark')
    expect(byHerb.get('clove')?.expression).toBe('nail-spice-bud')
    expect(byHerb.get('saffron')?.expression).toBe('red-thread-spice')
    expect(byHerb.get('brahmi')?.latin).toBe('Bacopa monnieri')
    expect(byHerb.get('schisandra')?.expression).toBe('five-flavor-berry')
    expect(byHerb.get('cordyceps')?.expression).toBe('winter-bug-fungus')
    expect(byHerb.get('sage')?.expression).toBe('sage_herb')

    // Curated foods & drinks spot checks
    expect(byFood.get('bread')?.expression).toBe('bread')
    expect(byFood.get('milk')?.expression).toBe('milk')
    expect(byFood.get('cheese')?.expression).toBe('cheese')
    expect(byFood.get('jam')?.expression).toBe('jam_fruit')
    expect(byFood.get('orange')?.expression).toBe('sweet-orange-citrus')
    expect(byFood.get('pie')?.expression).toBe('bake-crust-dish')
    expect(byFood.get('yogurt')?.expression).toBe('sour-ferment-milk')
    expect(byFood.get('tofu')?.expression).toBe('press-bean-milk-block')
    expect(byFood.get('miso')?.expression).toBe('ferment-bean-paste')
    expect(byFood.get('soy sauce')?.expression).toBe('ferment-bean-sauce')
    expect(byFood.get('vinegar')?.expression).toBe('sour-ferment-wine')
    expect(byFood.get('ramen')?.expression).toBe('rich-broth-strip-soup')
    expect(byFood.get('pho')?.expression).toBe('herb-cow-broth-soup')
    expect(byFood.get('matcha')?.expression).toBe('stone-grind-green-tea')
    expect(byFood.get('kombucha')?.expression).toBe('fizz-ferment-tea')
    expect(byFood.get('whiskey')?.expression).toBe('barrel-grain-liquor')
    expect(byFood.get('sake')?.expression).toBe('ferment-rice-wine')
  })
})
