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

const EXPECTED_HEADER = ['name', 'chinese', 'russian', 'arabic', 'expression', 'code', 'source']

describe('nature domain tables (landform, weather, color, shape)', () => {
  test('all 4 nature CSVs are 100% unique across tables, seated, preposition-free, generic, and code-valid', () => {
    const landform = readCsv('landform.csv')
    const weather = readCsv('weather.csv')
    const color = readCsv('color.csv')
    const shape = readCsv('shape.csv')

    expect(landform.header).toEqual(EXPECTED_HEADER)
    expect(weather.header).toEqual(EXPECTED_HEADER)
    expect(color.header).toEqual(EXPECTED_HEADER)
    expect(shape.header).toEqual(EXPECTED_HEADER)

    expect(landform.rows.length).toBeGreaterThanOrEqual(500)
    expect(weather.rows.length).toBeGreaterThanOrEqual(180)
    expect(color.rows.length).toBeGreaterThanOrEqual(200)
    expect(shape.rows.length).toBeGreaterThanOrEqual(350)

    const seenExprGlobal = new Set<string>()
    for (const [kind, rows] of [
      ['landform', landform.rows],
      ['weather', weather.rows],
      ['color', color.rows],
      ['shape', shape.rows],
    ] as const) {
      const seenName = new Set<string>()
      for (const r of rows) {
        expect(r.name.length).toBeGreaterThan(0)
        expect(r.expression.length).toBeGreaterThan(0)
        expect(r.code.length).toBeGreaterThan(0)
        expect(r.source.length).toBeGreaterThan(0)

        // Strict generic-class hygiene: no digits, no capitalized proper nouns, no "in <Place>"
        expect(/\d/.test(r.name), `digits in ${kind}:${r.name}`).toBe(false)
        expect(/[A-Z]/.test(r.name), `capitalized proper noun in ${kind}:${r.name}`).toBe(false)
        expect(/\bin\b/.test(r.name), `"in" qualifier in ${kind}:${r.name}`).toBe(false)

        expect(seenName.has(r.name), `duplicate name ${r.name} in ${kind}`).toBe(false)
        seenName.add(r.name)

        expect(seenExprGlobal.has(r.expression), `duplicate expression ${r.expression} in ${kind}:${r.name}`).toBe(false)
        seenExprGlobal.add(r.expression)

        const leaves = r.expression.split('-')
        if (r.source === 'base-atom') {
          expect(leaves.length).toBe(1)
        } else {
          expect(leaves.length).toBeGreaterThanOrEqual(2)
          expect(leaves.length).toBeLessThanOrEqual(4)
        }

        for (const l of leaves) {
          expect(catalog.byName(l), `unseated leaf ${l} in ${kind}:${r.name}`).toBeDefined()
          expect(PREPS_AND_FUNC.has(l), `preposition ${l} in ${kind}:${r.name}`).toBe(false)
          expect(checkName(l), `checkName failed for ${l} in ${kind}:${r.name}`).toBeUndefined()
        }

        parse(r.expression)
        const tr = catalog.translate(r.expression, { to: 'code' })
        expect(tr.unknown).toEqual([])
        expect(tr.output).toBe(r.code)
      }
    }

    // Representative anchors across all 4 tables
    const byLand = new Map(landform.rows.map(r => [r.name, r.expression]))
    const byWeather = new Map(weather.rows.map(r => [r.name, r.expression]))
    const byColor = new Map(color.rows.map(r => [r.name, r.expression]))
    const byShape = new Map(shape.rows.map(r => [r.name, r.expression]))

    expect(byLand.get('mountain')).toBe('mountain')
    expect(byLand.get('spring')).toBe('spring_water')
    expect(byLand.get('fjord')).toBe('steep-glacier-bay')
    expect(byLand.get('atoll')).toBe('ring-coral-island')
    expect(byLand.get('mesa')).toBe('flat-top-mountain')
    expect(byLand.get('caldera')).toBe('wide-volcano-crater')
    expect(byLand.get('abyssal plain')).toBe('deep-ocean-plain')
    expect(byLand.get('mangrove')).toBe('salt-coast-forest')
    expect(byLand.get('rainforest')).toBe('wet-dense-forest')

    expect(byWeather.get('rain')).toBe('rain')
    expect(byWeather.get('tornado')).toBe('tornado')
    expect(byWeather.get('blizzard')).toBe('fierce-wind-snow')
    expect(byWeather.get('thunderstorm')).toBe('thunder-lightning-storm')
    expect(byWeather.get('monsoon')).toBe('season-rain-wind')
    expect(byWeather.get('jet stream')).toBe('fast-high-air-stream')
    expect(byWeather.get('cumulonimbus')).toBe('tall-thunder-storm-cloud')
    expect(byWeather.get('rainbow')).toBe('rain-bow')
    expect(byWeather.get('cold front')).toBe('cold-air-push-front')

    expect(byColor.get('blue')).toBe('blue')
    expect(byColor.get('crimson')).toBe('deep-blood-red')
    expect(byColor.get('turquoise')).toBe('bright-sea-blue-green')
    expect(byColor.get('indigo')).toBe('deep-purple-blue')
    expect(byColor.get('ivory')).toBe('warm-bone-white')
    expect(byColor.get('charcoal')).toBe('charcoal-dark-gray')
    expect(byColor.get('snow white')).toBe('snow-pure-white')

    expect(byShape.get('circle')).toBe('circle')
    expect(byShape.get('triangle')).toBe('triangle')
    expect(byShape.get('rhombus')).toBe('slant-equal-square')
    expect(byShape.get('hexagon')).toBe('six-side-shape')
    expect(byShape.get('torus')).toBe('hollow-ring-solid')
    expect(byShape.get('dodecahedron')).toBe('twelve-face-solid')
    expect(byShape.get('mobius strip')).toBe('one-side-twist-strip')
    expect(byShape.get('tesseract')).toBe('four-axis-cube')
    expect(byShape.get('honeycomb')).toBe('six-cell-grid')
    expect(byShape.get('pentagram')).toBe('five-point-star')
  })
})
