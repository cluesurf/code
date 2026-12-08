/**
 * Compile Chinese Han morphemes (`base/link/chinese.base.csv`) and Chinese
 * compounds (`base/link/chinese.link.csv`) into canonical 3-letter Code
 * expressions built strictly from the seated bases in `base/word/base.json`.
 *
 *   pnpm chinese
 *
 * Enforces compact meaningful terms:
 *   - Han morphemes: 1..3 base words (`base/word/chinese.base.csv`)
 *   - Chinese compounds: 2..4 base words (`base/word/chinese.csv`)
 */

import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createCatalog, type WordEntry } from '#/code/catalog'
import { checkName, parse, serialize } from '#/code/join'
import type { AliasRow, CompoundRow } from '#/make/compose'

const HERE = new URL('..', import.meta.url).pathname
const WORD = join(HERE, 'base/word')
const LINK = join(HERE, 'base/link')

const SKIP_STOP = new Set([
  'of', 'the', 'a', 'an', 'to', 'by', 'for', 'or', 'and', 'as', 'at', 'from',
  'in', 'on', 'with', 'be', 'is', 'are', 'was', 'were', 'been', 'being',
  'oneself', 'something', 'someone', 'etc', 'used', 'variant', 'archaic',
  'literary', 'dialect', 'surname', 'abbrev', 'abbr', 'cl', 'pr', 'fig',
])

function splitCsv(line: string): string[] {
  const out: string[] = []
  let cur = ''
  let q = false
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]
    if (ch === '"') {
      if (q && line[i + 1] === '"') { cur += '"'; i++ }
      else q = !q
    } else if (ch === ',' && !q) { out.push(cur); cur = '' }
    else cur += ch
  }
  out.push(cur)
  return out
}

function csvCell(v: string): string {
  return /[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v
}

function loadDeriveMap(seated: Set<string>): Map<string, string[]> {
  const map = new Map<string, string[]>()
  const p = join(WORD, 'derive.csv')
  if (!existsSync(p)) return map
  for (const l of readFileSync(p, 'utf8').trim().split('\n').slice(1)) {
    const c = l.split(',')
    const eng = c[2]
    const mark = c[6]
    const headRaw = c[7]
    const settled = c[8]
    if (!eng) continue
    const head = (settled || headRaw.split('|')[0] || '').trim()
    if (!seated.has(mark) || !seated.has(head)) continue
    if (!map.has(eng) || settled) {
      map.set(eng, [mark, head])
    }
  }
  return map
}

function collapseLeaves(leaves: string[], maxLen: number): string[] {
  // Remove consecutive duplicates (e.g. `sun-sun` -> `sun`).
  const dedup: string[] = []
  for (const leaf of leaves) {
    if (dedup[dedup.length - 1] !== leaf) dedup.push(leaf)
  }
  if (dedup.length <= maxLen) return dedup
  // Keep head-final structure: preserve first (maxLen - 1) modifiers + final head.
  return [...dedup.slice(0, maxLen - 1), dedup[dedup.length - 1]]
}

function main() {
  const words = JSON.parse(readFileSync(join(WORD, 'base.json'), 'utf8')) as WordEntry[]
  const aliases = JSON.parse(readFileSync(join(WORD, 'alias.json'), 'utf8')) as AliasRow[]
  const compounds = JSON.parse(readFileSync(join(WORD, 'compound.json'), 'utf8')) as CompoundRow[]

  const catalog = createCatalog({ words })
  const seated = new Set(words.map(w => w.name))
  const aliasMap = new Map(aliases.map(a => [a.alias, a.target]))
  const compMap = new Map(compounds.map(c => [c.name, c.expression.split('-')]))
  const deriveMap = loadDeriveMap(seated)

  function resolveSingle(raw: string): string[] | null {
    const w = raw.trim().toLowerCase().replace(/^to\s+/, '').replace(/[^a-z0-9\s-]/g, ' ').trim()
    if (!w) return null
    if (seated.has(w)) return [w]
    if (aliasMap.has(w)) return [aliasMap.get(w)!]
    if (compMap.has(w)) return compMap.get(w)!
    if (deriveMap.has(w)) return deriveMap.get(w)!

    // Inflection / derivational suffix fallback
    if (w.endsWith('ies') && w.length > 4) {
      const s = w.slice(0, -3) + 'y'
      if (seated.has(s)) return [s]
    }
    if (w.endsWith('es') && w.length > 3) {
      const s = w.slice(0, -2)
      if (seated.has(s)) return [s]
    }
    if (w.endsWith('s') && w.length > 3) {
      const s = w.slice(0, -1)
      if (seated.has(s)) return [s]
    }
    if (w.endsWith('ed') && w.length > 4) {
      for (const s of [w.slice(0, -2), w.slice(0, -1), w.slice(0, -3)]) {
        if (seated.has(s)) return [s]
      }
    }
    if (w.endsWith('ing') && w.length > 5) {
      for (const s of [w.slice(0, -3), w.slice(0, -3) + 'e']) {
        if (seated.has(s)) return [s]
      }
    }
    if (w.endsWith('ness') && w.length > 6) {
      const s = w.slice(0, -4)
      if (seated.has(s)) return [s, 'nature']
    }
    if (w.endsWith('ful') && w.length > 5) {
      const s = w.slice(0, -3)
      if (seated.has(s)) return [s, 'full']
    }
    if (w.endsWith('less') && w.length > 6) {
      const s = w.slice(0, -4)
      if (seated.has(s)) return [s, 'less']
    }
    if (w.endsWith('ly') && w.length > 4) {
      const s = w.slice(0, -2)
      if (seated.has(s)) return [s, 'manner']
    }

    // Short multi-word gloss (up to 3 content tokens)
    const parts = w.split(/[\s-]+/).filter(p => p && !SKIP_STOP.has(p))
    if (parts.length > 1 && parts.length <= 3) {
      const out: string[] = []
      for (const p of parts) {
        const sub = resolveSingle(p)
        if (!sub) return null
        out.push(...sub)
      }
      return out
    }
    return null
  }

  function resolveGloss(gloss: string, maxLen: number): string[] | null {
    // Try comma/semicolon-separated senses in order, picking the shortest clean one.
    const senses = gloss.split(/[;,/]/).map(s => s.trim()).filter(Boolean)
    for (const sense of senses) {
      const leaves = resolveSingle(sense)
      if (leaves && leaves.length >= 1) {
        return collapseLeaves(leaves, maxLen)
      }
    }
    return null
  }

  // 1. Compile Han morphemes (`chinese.base.csv`)
  const zhBaseIn = join(LINK, 'chinese.base.csv')
  const charMap = new Map<string, string[]>()
  const baseOut: string[] = ['character,pinyin,english,expression,code,hsk']
  let baseTotal = 0
  let baseResolved = 0

  if (existsSync(zhBaseIn)) {
    const seenChar = new Set<string>()
    for (const line of readFileSync(zhBaseIn, 'utf8').trim().split('\n').slice(1)) {
      const [, ch, pinyin, english, , hsk] = splitCsv(line)
      if (!ch || seenChar.has(ch)) continue
      seenChar.add(ch)
      baseTotal++
      const leaves = resolveGloss(english, 3)
      if (!leaves || !leaves.length) continue
      const expr = serialize(parse(leaves.join('-'), checkName), 'unicode')
      const tr = catalog.translate(expr, { from: 'english', to: 'code' })
      if (tr.unknown.length) continue
      charMap.set(ch, leaves)
      baseResolved++
      baseOut.push(
        [ch, pinyin, english, expr, tr.output, hsk ?? ''].map(csvCell).join(','),
      )
    }
    writeFileSync(join(WORD, 'chinese.base.csv'), baseOut.join('\n') + '\n', 'utf8')
  }

  // 2. Compile Chinese compounds (`chinese.csv`, strictly 2..4 base words)
  const zhLinkIn = join(LINK, 'chinese.link.csv')
  const linkOut: string[] = ['chinese,pinyin,english,expression,code,hsk']
  let linkTotal = 0
  let linkResolved = 0
  let byLen: Record<number, number> = { 2: 0, 3: 0, 4: 0 }

  if (existsSync(zhLinkIn)) {
    const seenZh = new Set<string>()
    for (const line of readFileSync(zhLinkIn, 'utf8').trim().split('\n').slice(1)) {
      const [zh, , english, parts, literal, hsk] = splitCsv(line)
      if (!zh || seenZh.has(zh)) continue
      seenZh.add(zh)
      linkTotal++

      // Prefer literal morpheme breakdown (`一 + 半` -> `one + incomplete`) when
      // every morpheme resolves cleanly; fall back to character map or English gloss.
      let rawLeaves: string[] | null = null
      if (literal) {
        const toks = literal.split('+').map(s => s.trim()).filter(Boolean)
        const acc: string[] = []
        let ok = toks.length >= 1
        for (const t of toks) {
          const r = resolveSingle(t)
          if (!r) { ok = false; break }
          // Keep each morpheme contribution compact (at most 2 leaves per char)
          acc.push(...r.slice(0, 2))
        }
        if (ok) rawLeaves = acc
      }
      if (!rawLeaves && parts) {
        const chars = parts.split('+').map(s => s.trim()).filter(Boolean)
        const acc: string[] = []
        let ok = chars.length >= 2
        for (const c of chars) {
          const r = charMap.get(c)
          if (!r) { ok = false; break }
          acc.push(...r.slice(0, 2))
        }
        if (ok) rawLeaves = acc
      }
      if (!rawLeaves && english) {
        rawLeaves = resolveGloss(english, 4)
      }
      if (!rawLeaves) continue

      const leaves = collapseLeaves(rawLeaves, 4)
      if (leaves.length < 2 || leaves.length > 4) continue
      const expr = serialize(parse(leaves.join('-'), checkName), 'unicode')
      const tr = catalog.translate(expr, { from: 'english', to: 'code' })
      if (tr.unknown.length) continue

      linkResolved++
      byLen[leaves.length] = (byLen[leaves.length] || 0) + 1
      linkOut.push([zh, '', english, expr, tr.output, hsk ?? ''].map(csvCell).join(','))
    }
    writeFileSync(join(WORD, 'chinese.csv'), linkOut.join('\n') + '\n', 'utf8')
  }

  console.log(`chinese.base.csv  ${baseResolved} / ${baseTotal} (${((baseResolved / Math.max(1, baseTotal)) * 100).toFixed(1)}%)`)
  console.log(`chinese.csv       ${linkResolved} / ${linkTotal} (${((linkResolved / Math.max(1, linkTotal)) * 100).toFixed(1)}%) [2w=${byLen[2]}, 3w=${byLen[3]}, 4w=${byLen[4]}]`)
}

main()
