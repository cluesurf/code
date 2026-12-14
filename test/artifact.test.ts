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

describe('tool, machine, vehicle, weapon, and music instrument tables', () => {
  test('all 5 artifact CSVs are 100% unique across domains, seated, preposition-free, noise-free, and code-valid', () => {
    const toolFile = readCsv('tool.csv')
    const machineFile = readCsv('machine.csv')
    const vehicleFile = readCsv('vehicle.csv')
    const weaponFile = readCsv('weapon.csv')
    const musicFile = readCsv('music.csv')

    const tables = [
      ['tool', toolFile, 400],
      ['machine', machineFile, 300],
      ['vehicle', vehicleFile, 400],
      ['weapon', weaponFile, 250],
      ['music', musicFile, 250],
    ] as const

    const seenExpr = new Set<string>()
    for (const [kind, file, minCount] of tables) {
      expect(file.head).toEqual(EXPECTED_HEAD)
      expect(file.rows.length).toBeGreaterThanOrEqual(minCount)

      const seenName = new Set<string>()
      for (const r of file.rows) {
        expect(r.name.length).toBeGreaterThan(0)
        expect(/[0-9A-Z]/.test(r.name), `brand/model/digit noise "${r.name}" in ${kind}`).toBe(false)
        expect(seenName.has(r.name), `duplicate name "${r.name}" in ${kind}`).toBe(false)
        seenName.add(r.name)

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

    const byTool = new Map(toolFile.rows.map(r => [r.name, r.expression]))
    const byMachine = new Map(machineFile.rows.map(r => [r.name, r.expression]))
    const byVehicle = new Map(vehicleFile.rows.map(r => [r.name, r.expression]))
    const byWeapon = new Map(weaponFile.rows.map(r => [r.name, r.expression]))
    const byMusic = new Map(musicFile.rows.map(r => [r.name, r.expression]))

    // Tool spot checks
    expect(byTool.get('hammer')).toBe('hammer')
    expect(byTool.get('nail')).toBe('nail_pin')
    expect(byTool.get('bolt')).toBe('bolt_fastener')
    expect(byTool.get('scale')).toBe('scale_measure')
    expect(byTool.get('wrench')).toBe('turn-bolt_fastener-tool')
    expect(byTool.get('scissors')).toBe('twin-blade-cut-tool')
    expect(byTool.get('abacus')).toBe('bead-frame-count-tool')
    expect(byTool.get('adjustable wrench')).toBe('adjust-turn-tool')

    // Machine spot checks
    expect(byMachine.get('engine')).toBe('engine')
    expect(byMachine.get('crane')).toBe('crane_machine')
    expect(byMachine.get('spring')).toBe('spring_coil')
    expect(byMachine.get('turbine')).toBe('flow-spin-wheel')
    expect(byMachine.get('telescope')).toBe('far-star-lens-tube')
    expect(byMachine.get('microscope')).toBe('tiny-cell-lens-tube')
    expect(byMachine.get('alarm clock')).toBe('alarm-clock')

    // Vehicle spot checks
    expect(byVehicle.get('car')).toBe('car')
    expect(byVehicle.get('plane')).toBe('plane_aircraft')
    expect(byVehicle.get('submarine')).toBe('deep-dive-sea-ship')
    expect(byVehicle.get('helicopter')).toBe('top-spin-wing-vehicle')
    expect(byVehicle.get('bicycle')).toBe('pedal-chain-vehicle')
    expect(byVehicle.get('amphibious vehicle')).toBe('land-water-vehicle')

    // Weapon spot checks
    expect(byWeapon.get('sword')).toBe('sword')
    expect(byWeapon.get('mine')).toBe('mine_bomb')
    expect(byWeapon.get('katana')).toBe('curve-single-edge-sword')
    expect(byWeapon.get('crossbow')).toBe('trigger-frame-bow')
    expect(byWeapon.get('torpedo')).toBe('deep-water-self-missile')
    expect(byWeapon.get('ballistic missile')).toBe('high-arc-space-missile')

    // Music spot checks
    expect(byMusic.get('drum')).toBe('drum')
    expect(byMusic.get('horn')).toBe('horn_music')
    expect(byMusic.get('organ')).toBe('organ_music')
    expect(byMusic.get('guitar')).toBe('guitar')
    expect(byMusic.get('piano')).toBe('piano')
    expect(byMusic.get('saxophone')).toBe('curve-metal-reed-horn_music')
    expect(byMusic.get('electric guitar')).toBe('electric-pluck-string')
  })
})
