import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, test } from 'vitest'
import { catalog } from '#/code/index'
import { parse } from '#/code/join'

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

const PREPS = new Set(['on', 'in', 'up', 'down', 'to', 'at', 'by', 'of', 'for', 'from', 'with', 'not', 'and', 'or'])

describe('mineral and rock geology tables', () => {
  test('mineral.csv and rock.csv are 100% unique, seated, preposition-free, and code-valid', () => {
    const minerals = readCsv('mineral.csv')
    const rocks = readCsv('rock.csv')
    expect(minerals.length).toBeGreaterThanOrEqual(150)
    expect(rocks.length).toBeGreaterThanOrEqual(100)

    const seenExpr = new Set<string>()
    for (const [kind, rows] of [['mineral', minerals], ['rock', rocks]] as const) {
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
        }
        parse(r.expression)
        const tr = catalog.translate(r.expression, { to: 'code' })
        expect(tr.unknown).toEqual([])
        expect(tr.output).toBe(r.code)
      }
    }

    const byMin = new Map(minerals.map(r => [r.name, r.expression]))
    const byRock = new Map(rocks.map(r => [r.name, r.expression]))
    expect(byMin.get('quartz')).toBe('quartz')
    expect(byMin.get('diamond')).toBe('hard-carbon-gem')
    expect(byMin.get('ruby')).toBe('red-hard-gem')
    expect(byMin.get('malachite')).toBe('green-copper-stone')
    expect(byRock.get('granite')).toBe('granite')
    expect(byRock.get('obsidian')).toBe('black-lava-glass')
    expect(byRock.get('basalt')).toBe('basalt')
    expect(byRock.get('limestone')).toBe('lime-shell-rock')
  })
})
