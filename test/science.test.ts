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

const PREPS = new Set([
  'on', 'in', 'up', 'down', 'to', 'at', 'by', 'of', 'for', 'from', 'with',
  'out', 'off', 'over', 'under', 'after', 'before', 'between', 'through',
  'about', 'across', 'around', 'along', 'against', 'among', 'above', 'below',
  'near', 'not', 'no', 'yes', 'or', 'and', 'but', 'if', 'so', 'then', 'than',
  'as', 'all', 'any', 'some', 'each', 'every', 'other', 'same', 'very', 'too',
  'more', 'most', 'less', 'also', 'still', 'just', 'only', 'even',
  'i', 'me', 'my', 'we', 'us', 'our', 'you', 'your', 'he', 'him', 'his',
  'she', 'her', 'it', 'its', 'they', 'them', 'their', 'this', 'that',
])

const FORBIDDEN_HOMONYMS = new Set([
  'cell', 'lead', 'rash', 'stick', 'shed', 'strain', 'right', 'lie',
  'media', 'iris', 'mast', 'ton', 'mat', 'pitch', 'bark_dog', 'organ_music',
  'mold_cast', 'lime_fruit', 'gum_mouth',
])

describe('biological process (Gene Ontology) and chemical (ChEBI) tables', () => {
  test('process.csv and chemical.csv are 100% unique, seated, preposition-free, and code-valid', () => {
    const proc = readCsv('process.csv')
    const chem = readCsv('chemical.csv')

    expect(proc.header).toEqual([
      'go_id', 'name', 'namespace', 'chinese', 'russian', 'arabic', 'expression', 'code', 'source',
    ])
    expect(chem.header).toEqual([
      'chebi_id', 'name', 'formula', 'chinese', 'russian', 'arabic', 'expression', 'code', 'source',
    ])

    expect(proc.rows.length).toBeGreaterThanOrEqual(1500)
    expect(chem.rows.length).toBeGreaterThanOrEqual(400)

    const seenExpr = new Set<string>()
    const seenGoId = new Set<string>()
    const seenChebiId = new Set<string>()

    for (const [kind, rows] of [['process', proc.rows], ['chemical', chem.rows]] as const) {
      for (const r of rows) {
        expect(r.name.length).toBeGreaterThan(0)
        expect(r.expression.length).toBeGreaterThan(0)
        expect(seenExpr.has(r.expression), `duplicate expression ${r.expression} in ${kind}:${r.name}`).toBe(false)
        seenExpr.add(r.expression)

        if (kind === 'process') {
          expect(r.namespace === 'biological_process' || r.namespace === 'cellular_component').toBe(true)
          if (r.go_id) {
            expect(seenGoId.has(r.go_id), `duplicate go_id ${r.go_id} on ${r.name}`).toBe(false)
            seenGoId.add(r.go_id)
          }
        } else if (r.chebi_id) {
          expect(seenChebiId.has(r.chebi_id), `duplicate chebi_id ${r.chebi_id} on ${r.name}`).toBe(false)
          seenChebiId.add(r.chebi_id)
        }

        const leaves = r.expression.split('-')
        expect(leaves.length).toBeGreaterThanOrEqual(1)
        expect(leaves.length).toBeLessThanOrEqual(4)
        if (leaves.length === 1) {
          expect(r.source, `unexpected 1w non-base-atom ${r.expression} in ${kind}:${r.name}`).toBe('base-atom')
        }
        for (const l of leaves) {
          expect(catalog.byName(l), `unseated leaf ${l} in ${kind}:${r.name}`).toBeDefined()
          expect(PREPS.has(l), `preposition/function word ${l} in ${kind}:${r.name}`).toBe(false)
          expect(FORBIDDEN_HOMONYMS.has(l), `wrong homonym "${l}" in ${kind}:${r.name}`).toBe(false)
          expect(checkName(l), `checkName failed for ${l} in ${kind}:${r.name}`).toBeUndefined()
        }
        parse(r.expression)
        const tr = catalog.translate(r.expression, { to: 'code' })
        expect(tr.unknown).toEqual([])
        expect(tr.output).toBe(r.code)
      }
    }

    const byProc = new Map(proc.rows.map(r => [r.name, r.expression]))
    const byChem = new Map(chem.rows.map(r => [r.name, r.expression]))

    // Curated biological process & cellular component spot-checks
    expect(byProc.get('metabolism')).toBe('metabolism')
    expect(byProc.get('inflammation')).toBe('inflammation')
    expect(byProc.get('nucleus')).toBe('nucleus')
    expect(byProc.get('mitochondrion')).toBe('mitochondrion')
    expect(byProc.get('chromosome')).toBe('chromosome')
    expect(byProc.get('photosynthesis')).toBe('light-plant-sugar-make')
    expect(byProc.get('cellular respiration')).toBe('cell_biology-oxygen-energy-breath')
    expect(byProc.get('mitosis')).toBe('equal-cell_biology-nucleus-divide')
    expect(byProc.get('meiosis')).toBe('half-gene-egg-divide')
    expect(byProc.get('apoptosis')).toBe('plan-self-cell_biology-death')
    expect(byProc.get('osmosis')).toBe('water-membrane-balance-flow')
    expect(byProc.get('transcription')).toBe('gene-code-strand-transcribe')
    expect(byProc.get('translation')).toBe('gene-code-protein-translate')
    expect(byProc.get('chloroplast')).toBe('green-light-sugar-organ')
    expect(byProc.get('ribosome')).toBe('protein-build-cell_biology-grain')
    expect(byProc.get('lysosome')).toBe('acid-waste-digest-sac')
    expect(byProc.get('synapse')).toBe('nerve-signal-bridge-gap')

    // Curated chemical & inorganic synthesis spot-checks (including newly seated elements!)
    expect(byChem.get('water')).toBe('water')
    expect(byChem.get('salt')).toBe('salt')
    expect(byChem.get('sugar')).toBe('sugar')
    expect(byChem.get('acid')).toBe('acid')
    expect(byChem.get('alkali')).toBe('alkali')
    expect(byChem.get('carbon dioxide')).toBe('carbon-two-oxide-gas')
    expect(byChem.get('methane')).toBe('one-carbon-fuel-gas')
    expect(byChem.get('ammonia')).toBe('nitrogen-three-hydrogen-gas')
    expect(byChem.get('calcium chloride')).toBe('calcium-chlorine-salt')
    expect(byChem.get('magnesium oxide')).toBe('magnesium-oxide')
    expect(byChem.get('zinc sulfide')).toBe('zinc-sulfur-salt')
    expect(byChem.get('sodium phosphate')).toBe('sodium-phosphorus-salt')
    expect(byChem.get('aluminum hydroxide')).toBe('aluminum-water-alkali')
    expect(byChem.get('sodium chloride')).toBe('sodium-chlorine-table-salt')
    expect(byChem.get('calcium carbonate')).toBe('calcium-carbon-chalk-salt')
    expect(byChem.get('chlorophyll')).toBe('green-magnesium-leaf-dye')
    expect(byChem.get('dna')).toBe('two-strand-gene-acid')
    expect(byChem.get('atp')).toBe('cell_biology-phosphorus-energy-fuel')
    expect(byChem.get('caffeine')).toBe('coffee-wake-bitter-drug')
    expect(byChem.get('penicillin')).toBe('mold-bacteria-kill-medicine')

    // Verify all 7 newly seated elements are actively used in chemical expressions
    const allChemLeaves = new Set(chem.rows.flatMap(r => r.expression.split('-')))
    for (const el of ['calcium', 'sodium', 'aluminum', 'magnesium', 'zinc', 'chlorine', 'phosphorus']) {
      expect(allChemLeaves.has(el), `expected seated element ${el} in chemical.csv`).toBe(true)
    }
  })
})
