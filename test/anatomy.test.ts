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

describe('anatomy and cell ontology tables', () => {
  test('anatomy.csv and cell.csv are 100% unique, seated, preposition-free, and code-valid', () => {
    const anatomy = readCsv('anatomy.csv')
    const cells = readCsv('cell.csv')
    expect(anatomy.length).toBeGreaterThanOrEqual(1500)
    expect(cells.length).toBeGreaterThanOrEqual(500)

    const seenExpr = new Set<string>()
    for (const [kind, rows] of [['anatomy', anatomy], ['cell', cells]] as const) {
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
          if (kind === 'cell') {
            expect(l, `artifact "cell" used instead of "cell_biology" in cell:${r.name}`).not.toBe('cell')
          }
        }
        parse(r.expression)
        const tr = catalog.translate(r.expression, { to: 'code' })
        expect(tr.unknown).toEqual([])
        expect(tr.output).toBe(r.code)
      }
    }

    const byAnat = new Map(anatomy.map(r => [r.name, r.expression]))
    const byCell = new Map(cells.map(r => [r.name, r.expression]))

    expect(byAnat.get('heart')).toBe('heart')
    expect(byAnat.get('liver')).toBe('liver')
    expect(byAnat.get('brain')).toBe('brain')
    expect(byAnat.get('aorta')).toBe('main-heart-vessel')
    expect(byAnat.get('esophagus')).toBe('food-tube')
    expect(byAnat.get('trachea')).toBe('breath-wind-pipe')
    expect(byAnat.get('diaphragm')).toBe('breath-dome-muscle')
    expect(byAnat.get('cerebellum')).toBe('back-balance-brain')
    expect(byAnat.get('hippocampus')).toBe('brain-memory-arch')
    expect(byAnat.get('cochlea')).toBe('ear-snail-spiral')
    expect(byAnat.get('femur')).toBe('thigh-bone')
    expect(byAnat.get('pancreas')).toBe('sugar-digest-gland')
    expect(byAnat.get('gallbladder')).toBe('liver-fluid-sac')

    expect(byCell.get('cell')).toBe('cell_biology')
    expect(byCell.get('neuron')).toBe('signal-nerve-cell_biology')
    expect(byCell.get('erythrocyte')).toBe('red-blood-cell_biology')
    expect(byCell.get('leukocyte')).toBe('white-blood-cell_biology')
    expect(byCell.get('macrophage')).toBe('large-eat-immune-cell_biology')
    expect(byCell.get('astrocyte')).toBe('star-brain-cell_biology')
    expect(byCell.get('cardiomyocyte')).toBe('heart-muscle-cell_biology')
    expect(byCell.get('hepatocyte')).toBe('liver-cell_biology')
    expect(byCell.get('osteoblast')).toBe('bone-build-cell_biology')
    expect(byCell.get('osteoclast')).toBe('bone-break-cell_biology')
    expect(byCell.get('podocyte')).toBe('kidney-foot-filter-cell_biology')
    expect(byCell.get('stem cell')).toBe('origin-grow-cell_biology')
    expect(byCell.get('T cell')).toBe('chest-immune-cell_biology')
    expect(byCell.get('B cell')).toBe('marrow-immune-cell_biology')
    expect(byCell.get('Purkinje cell')).toBe('back-brain-tree-cell_biology')
  })
})
