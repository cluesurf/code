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

const EXPECTED_HEAD = ['name', 'chinese', 'russian', 'arabic', 'expression', 'code', 'source']

describe('material, clothing, furniture, container, and building tables', () => {
  test('all 5 shelter CSVs are 100% unique across files, seated, preposition-free, clean, and code-valid', () => {
    const materialFile = readCsv('material.csv')
    const clothingFile = readCsv('clothing.csv')
    const furnitureFile = readCsv('furniture.csv')
    const containerFile = readCsv('container.csv')
    const buildingFile = readCsv('building.csv')

    for (const f of [materialFile, clothingFile, furnitureFile, containerFile, buildingFile]) {
      expect(f.head).toEqual(EXPECTED_HEAD)
    }

    expect(materialFile.rows.length).toBeGreaterThanOrEqual(200)
    expect(clothingFile.rows.length).toBeGreaterThanOrEqual(600)
    expect(furnitureFile.rows.length).toBeGreaterThanOrEqual(300)
    expect(containerFile.rows.length).toBeGreaterThanOrEqual(550)
    expect(buildingFile.rows.length).toBeGreaterThanOrEqual(900)

    const tables = [
      ['material', materialFile.rows],
      ['clothing', clothingFile.rows],
      ['furniture', furnitureFile.rows],
      ['container', containerFile.rows],
      ['building', buildingFile.rows],
    ] as const

    const seenExpr = new Set<string>()
    let total = 0

    for (const [kind, rows] of tables) {
      const seenName = new Set<string>()
      for (const r of rows) {
        total++
        expect(r.name.length).toBeGreaterThan(0)
        expect(r.expression.length).toBeGreaterThan(0)
        expect(seenName.has(r.name.toLowerCase()), `duplicate name ${r.name} in ${kind}`).toBe(false)
        seenName.add(r.name.toLowerCase())

        expect(seenExpr.has(r.expression), `duplicate expression ${r.expression} in ${kind}:${r.name}`).toBe(false)
        seenExpr.add(r.expression)

        if (r.source === 'wikidata-synth') {
          expect(/^[a-z][a-z\s\-]+$/.test(r.name), `noisy synth name "${r.name}" in ${kind}`).toBe(true)
        }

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

    expect(total).toBeGreaterThanOrEqual(2500)

    const byMat = new Map(materialFile.rows.map(r => [r.name, r]))
    const byCloth = new Map(clothingFile.rows.map(r => [r.name, r]))
    const byFurn = new Map(furnitureFile.rows.map(r => [r.name, r]))
    const byCont = new Map(containerFile.rows.map(r => [r.name, r]))
    const byBldg = new Map(buildingFile.rows.map(r => [r.name, r]))

    // Material spot checks
    expect(byMat.get('wood')?.expression).toBe('wood')
    expect(byMat.get('glass')?.expression).toBe('glass')
    expect(byMat.get('denim')?.expression).toBe('blue-tough-cotton-cloth')
    expect(byMat.get('porcelain')?.expression).toBe('fine-white-bake-ceramic')
    expect(byMat.get('felt')?.expression).toBe('press-wool-cloth')
    expect(byMat.get('nylon')?.expression).toBe('synthetic-fiber')
    expect(byMat.get('steel')?.expression).toBe('hard-iron')
    expect(byMat.get('brass')?.expression).toBe('yellow-copper')

    // Clothing spot checks + homonym-safe Chinese labels
    expect(byCloth.get('shirt')?.expression).toBe('shirt')
    expect(byCloth.get('cap')?.chinese).toBe('无檐帽')
    expect(byCloth.get('crown')?.chinese).toBe('王冠')
    expect(byCloth.get('glove')?.expression).toBe('hand-cover')
    expect(byCloth.get('helmet')?.expression).toBe('head-shield')
    expect(byCloth.get('boot')?.expression).toBe('tall-shoe')
    expect(byCloth.get('brooch')?.expression).toBe('pin-jewel')
    expect(byCloth.get('raincoat')?.expression).toBe('rain-coat')
    expect(byCloth.get('bathrobe')?.expression).toBe('bath-robe')
    expect(byCloth.get('kimono')?.expression).toBe('wide-sleeve-wrap-robe')

    // Furniture spot checks
    expect(byFurn.get('chair')?.expression).toBe('chair')
    expect(byFurn.get('couch')?.expression).toBe('long-chair')
    expect(byFurn.get('futon')?.expression).toBe('fold-floor-bed')
    expect(byFurn.get('bookcase')?.expression).toBe('book-case')
    expect(byFurn.get('bookshelf')?.expression).toBe('book-shelf')
    expect(byFurn.get('chandelier')?.expression).toBe('hang-branch-ceiling-lamp')
    expect(byFurn.get('sink')?.expression).toBe('sink_basin')

    // Container spot checks + noise exclusions
    expect(byCont.get('box')?.expression).toBe('box')
    expect(byCont.get('can')?.expression).toBe('can_container')
    expect(byCont.get('chest')?.expression).toBe('chest_box')
    expect(byCont.get('pan')?.chinese).toBe('平底锅')
    expect(byCont.get('bin')?.expression).toBe('store-box')
    expect(byCont.get('flask')?.expression).toBe('narrow-bottle')
    expect(byCont.get('vase')?.expression).toBe('flower-jar')
    expect(byCont.get('vial')?.expression).toBe('small-bottle')
    expect(byCont.get('keg')?.expression).toBe('wood-barrel')
    expect(byCont.get('teapot')?.expression).toBe('tea-pot')
    expect(byCont.get('tray')?.expression).toBe('flat-plate')
    expect(byCont.get('briefcase')?.expression).toBe('brief-case')
    expect(byCont.has('aerial bomb')).toBe(false)
    expect(byCont.has('acoustic torpedo')).toBe(false)

    // Building spot checks + noise exclusions
    expect(byBldg.get('house')?.expression).toBe('house')
    expect(byBldg.get('church')?.expression).toBe('worship-house')
    expect(byBldg.get('bakery')?.expression).toBe('oven-shop')
    expect(byBldg.get('hotel')?.expression).toBe('guest-house')
    expect(byBldg.get('inn')?.expression).toBe('road-house')
    expect(byBldg.get('barracks')?.expression).toBe('soldier-house')
    expect(byBldg.get('pagoda')?.expression).toBe('temple-tower')
    expect(byBldg.get('pavilion')?.expression).toBe('open-hall')
    expect(byBldg.get('courthouse')?.expression).toBe('court-house')
    expect(byBldg.get('courtyard')?.expression).toBe('wall-garden')
    expect(byBldg.get('university')?.expression).toBe('high-learn-school')
    expect(byBldg.get('bedroom')?.expression).toBe('bed-room')
    expect(byBldg.get('bathroom')?.expression).toBe('bath-room')
    expect(byBldg.get('lighthouse')?.expression).toBe('coast-light-signal-tower')
    expect(byBldg.get('igloo')?.expression).toBe('snow-block-dome-hut')
    expect(byBldg.has('blood bank')).toBe(false)
    expect(byBldg.has('sperm bank')).toBe(false)
  })
})
