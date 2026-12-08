/**
 * Compile biological taxonomy (genera and species) from Tune v24's decomposed
 * Catalogue of Life table (`SPECIES=.../species.csv`) into canonical 3-letter
 * Code expressions built strictly from `base/word/base.json`.
 *
 *   SPECIES=/abs/path/to/species.csv pnpm taxonomy
 *
 * Enforces compact meaningful terms:
 *   - Genera (`base/word/taxonomy.genus.csv`): 1..3 base words
 *   - Species (`base/word/taxonomy.species.tsv.gz`): 2..4 base words
 */

import { createReadStream, createWriteStream, existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { createGzip } from 'node:zlib'
import { createCatalog, type WordEntry } from '#/code/catalog'
import { checkName, parse, serialize } from '#/code/join'
import type { AliasRow, CompoundRow } from '#/make/compose'

const HERE = new URL('..', import.meta.url).pathname
const WORD = join(HERE, 'base/word')

const SKIP_META = new Set([
  'suffix', 'prefix', 's', 'verbal', 'adjective', 'adjectival', 'pertaining',
  'diminutive', 'praenomen', 'forms', 'instrument', 'nouns', 'noun', 'verb',
  'of', 'the', 'a', 'an', 'in', 'on', 'with', 'from', 'to', 'by', 'for', 'or',
  'and', 'having', 'bearing', 'forming', 'denoting', 'like', 'one', 'who',
  'that', 'which', 'belonging', 'resembling', 'shaped',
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
  const dedup: string[] = []
  for (const leaf of leaves) {
    if (dedup[dedup.length - 1] !== leaf) dedup.push(leaf)
  }
  if (dedup.length <= maxLen) return dedup
  return [...dedup.slice(0, maxLen - 1), dedup[dedup.length - 1]]
}

async function main() {
  const speciesPath = process.env.SPECIES
  if (!speciesPath || !existsSync(speciesPath)) {
    console.log('SPECIES env var not set or file missing; pass SPECIES=/abs/path/to/species.csv')
    process.exit(1)
  }

  const words = JSON.parse(readFileSync(join(WORD, 'base.json'), 'utf8')) as WordEntry[]
  const aliases = JSON.parse(readFileSync(join(WORD, 'alias.json'), 'utf8')) as AliasRow[]
  const compounds = JSON.parse(readFileSync(join(WORD, 'compound.json'), 'utf8')) as CompoundRow[]

  const catalog = createCatalog({ words })
  const seated = new Set(words.map(w => w.name))
  const codeByName = new Map(words.map(w => [w.name, w.code]))
  const aliasMap = new Map(aliases.map(a => [a.alias, a.target]))
  const compMap = new Map(compounds.map(c => [c.name, c.expression.split('-')]))
  const deriveMap = loadDeriveMap(seated)
  const tokenCache = new Map<string, string[] | null>()

  function resolveToken(raw: string): string[] | null {
    const cached = tokenCache.get(raw)
    if (cached !== undefined) return cached

    const w = raw.trim().toLowerCase().replace(/^to\s+/, '').replace(/[^a-z0-9\s-]/g, ' ').trim()
    let result: string[] | null = null
    if (!w || SKIP_META.has(w)) {
      result = []
    } else if (seated.has(w)) {
      result = [w]
    } else if (aliasMap.has(w)) {
      result = [aliasMap.get(w)!]
    } else if (compMap.has(w)) {
      result = compMap.get(w)!
    } else if (deriveMap.has(w)) {
      result = deriveMap.get(w)!
    } else if (w.endsWith('ies') && w.length > 4 && seated.has(w.slice(0, -3) + 'y')) {
      result = [w.slice(0, -3) + 'y']
    } else if (w.endsWith('es') && w.length > 3 && seated.has(w.slice(0, -2))) {
      result = [w.slice(0, -2)]
    } else if (w.endsWith('s') && w.length > 3 && seated.has(w.slice(0, -1))) {
      result = [w.slice(0, -1)]
    } else if (w.endsWith('ed') && w.length > 4) {
      for (const s of [w.slice(0, -2), w.slice(0, -1), w.slice(0, -3)]) {
        if (seated.has(s)) { result = [s]; break }
      }
    } else if (w.endsWith('ing') && w.length > 5) {
      for (const s of [w.slice(0, -3), w.slice(0, -3) + 'e']) {
        if (seated.has(s)) { result = [s]; break }
      }
    } else if (w.endsWith('y') && w.length > 4) {
      for (const s of [w.slice(0, -1), w.slice(0, -1) + 'e', w.slice(0, -2)]) {
        if (seated.has(s)) { result = [s, 'full']; break }
      }
    } else if (w.endsWith('ly') && w.length > 4 && seated.has(w.slice(0, -2))) {
      result = [w.slice(0, -2)]
    } else if (w.endsWith('ness') && w.length > 6 && seated.has(w.slice(0, -4))) {
      result = [w.slice(0, -4)]
    } else if (w.endsWith('er') && w.length > 4) {
      for (const s of [w.slice(0, -2), w.slice(0, -1)]) {
        if (seated.has(s)) { result = [s, 'agent']; break }
      }
    } else if (w.endsWith('en') && w.length > 4 && seated.has(w.slice(0, -2))) {
      result = [w.slice(0, -2)]
    }

    if (result === null && /[\s-]/.test(w)) {
      const parts = w.split(/[\s-]+/).filter(p => p && !SKIP_META.has(p))
      if (parts.length && parts.length <= 3) {
        const acc: string[] = []
        let ok = true
        for (const p of parts) {
          const sub = resolveToken(p)
          if (!sub) { ok = false; break }
          acc.push(...sub)
        }
        if (ok) result = acc
      }
    }

    tokenCache.set(raw, result)
    return result
  }

  function resolveSegment(seg: string, maxLen: number): string[] | null {
    const toks = seg.split('+').map(s => s.trim()).filter(Boolean)
    const acc: string[] = []
    for (const t of toks) {
      const r = resolveToken(t)
      if (r === null) return null
      acc.push(...r)
    }
    if (!acc.length) return null
    return collapseLeaves(acc, maxLen)
  }

  const genera = new Map<string, { chinese: string; expression: string; code: string; count: number }>()
  const gz = createGzip({ level: 6 })
  const outStream = createWriteStream(join(WORD, 'taxonomy.species.tsv.gz'))
  gz.pipe(outStream)
  gz.write('name_code\tlatin\tchinese\texpression\tcode\n')

  const rl = createInterface({
    input: createReadStream(speciesPath),
    crlfDelay: Infinity,
  })

  let total = 0
  let withLiteral = 0
  let speciesResolved = 0
  const byLen: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0 }
  let header = true

  for await (const line of rl) {
    if (header) { header = false; continue }
    total++
    const cols = splitCsv(line)
    const nameCode = cols[0] || ''
    const latin = cols[1] || ''
    const chinese = cols[2] || ''
    const literal = cols[4] || ''
    if (!literal || !latin) continue
    withLiteral++

    const genusName = latin.split(' ')[0]
    const segs = literal.split('|').map(s => s.trim()).filter(Boolean)
    const genusLeaves = resolveSegment(segs[0] ?? '', 3)
    if (!genusLeaves || !genusLeaves.length) continue

    const genusExpr = genusLeaves.join('-')
    const genusCode = genusLeaves.map(l => codeByName.get(l)!).join('-')
    const prevGenus = genera.get(genusName)
    if (prevGenus) {
      prevGenus.count++
    } else {
      const zhGenus = chinese.includes('属') ? chinese.slice(0, chinese.indexOf('属') + 1) : ''
      genera.set(genusName, { chinese: zhGenus, expression: genusExpr, code: genusCode, count: 1 })
    }

    // Species expression: modifier(1..2) + genus(1..3), capped tightly at 2..4 base words.
    let speciesLeaves: string[] | null = null
    if (segs.length >= 2) {
      const epLeaves = resolveSegment(segs[1], 2)
      if (epLeaves && epLeaves.length) {
        // Head-final: epithet modifies genus; keep <= 4 leaves total.
        const maxGenus = Math.max(1, 4 - epLeaves.length)
        const trimmedGenus = collapseLeaves(genusLeaves, maxGenus)
        speciesLeaves = collapseLeaves([...epLeaves, ...trimmedGenus], 4)
      }
    } else if (genusLeaves.length >= 2) {
      speciesLeaves = genusLeaves
    }

    if (!speciesLeaves || speciesLeaves.length < 2 || speciesLeaves.length > 4) continue
    const expr = speciesLeaves.join('-')
    const code = speciesLeaves.map(l => codeByName.get(l)!).join('-')
    speciesResolved++
    byLen[speciesLeaves.length] = (byLen[speciesLeaves.length] || 0) + 1
    gz.write(`${nameCode}\t${latin}\t${chinese}\t${expr}\t${code}\n`)
  }

  await new Promise<void>((resolve, reject) => {
    outStream.on('finish', resolve)
    outStream.on('error', reject)
    gz.end()
  })

  // Validate a sample of emitted expressions through the strict join.ts parser
  const genusRows = [...genera.entries()].sort((a, b) => b[1].count - a[1].count || (a[0] < b[0] ? -1 : 1))
  const genusCsv: string[] = ['genus,chinese,expression,code,species_count']
  for (const [g, info] of genusRows) {
    const canon = serialize(parse(info.expression, checkName), 'unicode')
    if (canon !== info.expression) throw new Error(`non-canonical genus ${g}: ${info.expression}`)
    genusCsv.push([g, info.chinese, info.expression, info.code, String(info.count)].map(csvCell).join(','))
  }
  writeFileSync(join(WORD, 'taxonomy.genus.csv'), genusCsv.join('\n') + '\n', 'utf8')

  console.log(`taxonomy.genus.csv       ${genusRows.length} unique genera resolved`)
  console.log(`taxonomy.species.tsv.gz  ${speciesResolved} / ${withLiteral} with-literal (${((speciesResolved / Math.max(1, withLiteral)) * 100).toFixed(1)}%) of ${total} total [2w=${byLen[2]}, 3w=${byLen[3]}, 4w=${byLen[4]}]`)
}

main()
