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

function readCsv(file: string): { header: string[]; rows: Array<Record<string, string>> } {
  const lines = readFileSync(join(WORD, file), 'utf8').split('\n').filter(Boolean)
  const header = splitCsv(lines[0])
  const rows = lines.slice(1).map(l => {
    const cols = splitCsv(l)
    const row: Record<string, string> = {}
    header.forEach((h, i) => (row[h] = cols[i] ?? ''))
    return row
  })
  return { header, rows }
}

const PREPS_AND_FUNC = new Set([
  'on', 'in', 'up', 'down', 'to', 'at', 'by', 'of', 'for', 'from', 'with',
  'out', 'off', 'over', 'under', 'after', 'before', 'between', 'through',
  'about', 'across', 'around', 'along', 'against', 'among', 'above', 'below',
  'near', 'not', 'no', 'yes', 'or', 'and', 'but', 'if', 'so', 'then', 'than',
  'as', 'all', 'any', 'some', 'each', 'every', 'other', 'same', 'very', 'too',
  'more', 'most', 'less', 'also', 'still', 'just', 'only', 'even',
])

const ALLOWED_HEADS = new Set(['soil', 'clay', 'sand', 'mud', 'ash', 'peat', 'silt'])

describe('USDA Keys to Soil Taxonomy table', () => {
  test('soil.csv is 100% unique, seated, concrete-head-final, preposition-free, and code-valid', () => {
    const { header, rows } = readCsv('soil.csv')
    expect(header).toEqual([
      'name',
      'level',
      'soil_code',
      'chinese',
      'russian',
      'arabic',
      'expression',
      'code',
      'source',
    ])
    expect(rows.length).toBeGreaterThanOrEqual(1000)

    const byLevel: Record<string, number> = {}
    const seenName = new Set<string>()
    const seenExpr = new Set<string>()

    for (const r of rows) {
      expect(r.name.length).toBeGreaterThan(0)
      expect(r.level.length).toBeGreaterThan(0)
      expect(r.expression.length).toBeGreaterThan(0)

      expect(seenName.has(r.name), `duplicate name ${r.name}`).toBe(false)
      seenName.add(r.name)

      expect(seenExpr.has(r.expression), `duplicate expression ${r.expression} on ${r.name}`).toBe(false)
      seenExpr.add(r.expression)

      byLevel[r.level] = (byLevel[r.level] || 0) + 1

      const leaves = r.expression.split('-')
      expect(leaves.length).toBeGreaterThanOrEqual(leaves.length === 1 && catalog.byName(r.expression) ? 1 : 2)
      expect(leaves.length).toBeLessThanOrEqual(4)
      expect(ALLOWED_HEADS.has(leaves[leaves.length - 1]), `invalid head on ${r.name}: ${r.expression}`).toBe(true)

      for (const l of leaves) {
        expect(catalog.byName(l), `unseated leaf ${l} in ${r.name}`).toBeDefined()
        expect(PREPS_AND_FUNC.has(l), `preposition ${l} in ${r.name}`).toBe(false)
        expect(checkName(l), `checkName failed for ${l} in ${r.name}`).toBeUndefined()
      }

      parse(r.expression)
      const tr = catalog.translate(r.expression, { to: 'code' })
      expect(tr.unknown).toEqual([])
      expect(tr.output).toBe(r.code)
    }

    expect(byLevel.order).toBe(12)
    expect(byLevel.common).toBeGreaterThanOrEqual(17)
    expect(byLevel.suborder).toBe(68)
    expect(byLevel.greatgroup).toBe(337)
    expect(byLevel.subgroup).toBeGreaterThanOrEqual(2000)

    const byName = new Map(rows.map(r => [r.name, r]))

    // All 12 official USDA Soil Orders
    expect(byName.get('gelisols')?.expression).toBe('freeze-ice-soil')
    expect(byName.get('histosols')?.expression).toBe('deep-moss-soil')
    expect(byName.get('spodosols')?.expression).toBe('acid-ash-soil')
    expect(byName.get('andisols')?.expression).toBe('volcano-ash-soil')
    expect(byName.get('oxisols')?.expression).toBe('red-rust-soil')
    expect(byName.get('vertisols')?.expression).toBe('deep-crack-clay-soil')
    expect(byName.get('aridisols')?.expression).toBe('dry-desert-soil')
    expect(byName.get('ultisols')?.expression).toBe('old-red-clay-soil')
    expect(byName.get('mollisols')?.expression).toBe('rich-dark-grass-soil')
    expect(byName.get('alfisols')?.expression).toBe('forest-clay-soil')
    expect(byName.get('inceptisols')?.expression).toBe('young-layer-soil')
    expect(byName.get('entisols')?.expression).toBe('raw-new-soil')

    // Everyday and classic pedological soil types
    for (const everyday of [
      'loam', 'peat', 'humus', 'topsoil', 'subsoil', 'permafrost',
      'alluvium', 'loess', 'podzol', 'chernozem', 'rendzina', 'gley',
      'regolith', 'laterite', 'terracotta', 'marl', 'silt',
    ]) {
      expect(byName.get(everyday), `missing everyday soil ${everyday}`).toBeDefined()
    }
    expect(byName.get('loam')?.expression).toBe('mix-sand-clay-soil')
    expect(byName.get('peat')?.expression).toBe('peat')
    expect(byName.get('loess')?.expression).toBe('wind-dust-soil')
    expect(byName.get('chernozem')?.expression).toBe('deep-black-soil')
    expect(byName.get('laterite')?.expression).toBe('iron-brick-soil')

    // Compositional USDA suborders, greatgroups, and subgroups
    expect(byName.get('aqualfs')?.expression).toBe('wet-forest-clay')
    expect(byName.get('psamments')?.expression).toBe('raw-loose-sand')
    expect(byName.get('folistels')?.expression).toBe('leaf-moss-freeze-soil')
    expect(byName.get('lithic folistels')?.expression).toBe('rock-leaf-moss-soil')
    expect(byName.get('typic argiudolls')?.expression).toBe('true-clay-humid-soil')
    expect(byName.get('calcic haploxeralfs')?.expression).toBe('lime-dry-forest-clay')
    expect(byName.get('aquic paleudults')?.expression).toBe('wet-ancient-humid-clay')
    expect(byName.get('vertic endoaquepts')?.expression).toBe('crack-deep-young-soil')
    expect(byName.get('psammentic haplustalfs')?.expression).toBe('sand-warm-wood-clay')
  })
})
