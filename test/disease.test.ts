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

const FORBIDDEN_HOMONYMS = new Set([
  'cell', 'rash', 'gum', 'right', 'lead', 'iris', 'mast', 'media', 'lie', 'ton', 'mat',
])

describe('human disease and clinical symptom ontology tables', () => {
  test('disease.csv and symptom.csv are 100% unique, seated, preposition-free, and code-valid', () => {
    const diseases = readCsv('disease.csv')
    const symptoms = readCsv('symptom.csv')
    expect(diseases.length).toBeGreaterThanOrEqual(1500)
    expect(symptoms.length).toBeGreaterThanOrEqual(350)

    const seenExpr = new Set<string>()
    for (const [kind, rows] of [['disease', diseases], ['symptom', symptoms]] as const) {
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
          expect(FORBIDDEN_HOMONYMS.has(l), `wrong homonym "${l}" in ${kind}:${r.name}`).toBe(false)
          expect(checkName(l), `checkName failed for ${l} in ${kind}:${r.name}`).toBeUndefined()
        }
        parse(r.expression)
        const tr = catalog.translate(r.expression, { to: 'code' })
        expect(tr.unknown).toEqual([])
        expect(tr.output).toBe(r.code)
      }
    }

    const byDisease = new Map(diseases.map(r => [r.name, r.expression]))
    const bySymptom = new Map(symptoms.map(r => [r.name, r.expression]))

    // Curated disease spot-checks
    expect(byDisease.get('cancer')).toBe('cancer')
    expect(byDisease.get('stroke')).toBe('stroke')
    expect(byDisease.get('allergy')).toBe('allergy')
    expect(byDisease.get('pneumonia')).toBe('lung-air-sac-inflammation')
    expect(byDisease.get('tuberculosis')).toBe('chronic-lung-bacteria-disease')
    expect(byDisease.get('hepatitis')).toBe('liver-inflammation')
    expect(byDisease.get('nephritis')).toBe('kidney-inflammation')
    expect(byDisease.get('diabetes')).toBe('high-blood-sugar-disease')
    expect(byDisease.get('hypertension')).toBe('high-blood-vessel-press')
    expect(byDisease.get('epilepsy')).toBe('repeat-brain-seize-disease')
    expect(byDisease.get('meningitis')).toBe('brain-cover-membrane-inflammation')
    expect(byDisease.get('cataract')).toBe('cloud-eye-lens-disease')
    expect(byDisease.get('glaucoma')).toBe('high-eye-press-disease')
    expect(byDisease.get('malaria')).toBe('mosquito-blood-parasite-disease')
    expect(byDisease.get('asthma')).toBe('tight-breath-air-disease')
    expect(byDisease.get('melanoma')).toBe('dark-skin-cell_biology-cancer')

    // Curated symptom spot-checks
    expect(bySymptom.get('pain')).toBe('pain')
    expect(bySymptom.get('fever')).toBe('fever')
    expect(bySymptom.get('cough')).toBe('cough')
    expect(bySymptom.get('rash')).toBe('rash_skin')
    expect(bySymptom.get('headache')).toBe('head-ache')
    expect(bySymptom.get('backache')).toBe('back-ache')
    expect(bySymptom.get('toothache')).toBe('tooth-ache')
    expect(bySymptom.get('earache')).toBe('ear-ache')
    expect(bySymptom.get('chest pain')).toBe('chest-pain')
    expect(bySymptom.get('jaundice')).toBe('yellow-skin-liver-fluid')
    expect(bySymptom.get('tinnitus')).toBe('ear-ring_sound-buzz')
    expect(bySymptom.get('nosebleed')).toBe('nose-blood-leak')
    expect(bySymptom.get('vertigo')).toBe('spin-balance-dizzy')
    expect(bySymptom.get('nausea')).toBe('stomach-vomit-urge')
    expect(bySymptom.get('diarrhea')).toBe('water-loose-stool-flow')
    expect(bySymptom.get('insomnia')).toBe('night-sleep-lack-symptom')
  })
})
