/**
 * Allocate the 4,096 three-letter base concepts.
 *
 *   pnpm word
 *   WORDNET=<english-wordnet-2024.xml.gz> MORPHY=<eng.derivational.tsv> pnpm word
 *   TUNE=<tune-form.csv> pnpm word
 *
 * Writes `base/word/base.csv`, `base/word/base.txt`, `base/word/base.json`,
 * `base/word/kind.json`, and preserves or refreshes `base/word/fold.csv`.
 *
 * THE SHAPE OF THE SPACE. Block `m` (256 slots) holds structure:
 *   mm   15 ontology vibes (`mmm` = experience)
 *   mn   16 formal categories (4 binary axes: object/action, independent/dependent,
 *        universal/particular, unit/stuff)
 *   md   16 hex digits (`zero`..`fifteen`)
 *   mb.. 133+ derivation kinds packed contiguously without holes
 * The remaining fifteen blocks (`n..r`) hold ordinary base concepts packed
 * by domain in descending domain size and usage frequency.
 *
 * All output tables are sorted strictly in canonical numeric order
 * (`compareWord`: `mmm`..`rrr`), never ASCII lexicographic order.
 */

import {
  createReadStream,
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from 'node:fs'
import { join } from 'node:path'
import { createGunzip } from 'node:zlib'
import { writeTable } from '#/code/table'
import {
  BLOCK_SIZE,
  CODE,
  STRUCTURE,
  STRUCTURE_BLOCK,
  WORD_SPACE,
  blockStart,
  compareWord,
  makeWord,
  readWordBlock,
} from '#/code/word'

const HERE = new URL('..', import.meta.url).pathname
const WORD = join(HERE, 'base/word')

export type Word = {
  code: string
  name: string
  /** vibe | category | digit | kind | concept */
  group: string
  /** The shelf its neighbors share: a kind group, or a semantic domain. */
  domain: string
  role: string
  note: string
  tune?: string
}

function readCsv(path: string): Array<Record<string, string>> {
  if (!existsSync(path)) return []
  const lines = readFileSync(path, 'utf8').split('\n').filter(line => line.length)
  if (!lines.length) return []
  const head = splitCsv(lines[0])
  return lines.slice(1).map(line => {
    const bit = splitCsv(line)
    const row: Record<string, string> = {}
    head.forEach((name, n) => (row[name] = bit[n] ?? ''))
    return row
  })
}

/** Enough CSV to read our own files, which quote only where they must. */
function splitCsv(line: string): Array<string> {
  const out: Array<string> = []
  let at = ''
  let inside = false
  for (let n = 0; n < line.length; n++) {
    const letter = line[n]
    if (letter === '"') {
      if (inside && line[n + 1] === '"') {
        at += '"'
        n++
      } else inside = !inside
    } else if (letter === ',' && !inside) {
      out.push(at)
      at = ''
    } else at += letter
  }
  out.push(at)
  return out
}

/**
 * The sixteen formal categories, named systematically from their four bits:
 *   bit 3: object (0) / action (1)
 *   bit 2: independent (0) / dependent (1)
 *   bit 1: universal (0) / particular (1)
 *   bit 0: unit (0) / stuff (1)
 */
function everyCategory(): Array<{ name: string; note: string }> {
  const base = ['object', 'feature', 'action', 'manner']
  const out: Array<{ name: string; note: string }> = []
  for (let n = 0; n < 16; n++) {
    const isAction = (n & 8) !== 0
    const isDependent = (n & 4) !== 0
    const isParticular = (n & 2) !== 0
    const isStuff = (n & 1) !== 0
    const stem = base[(isAction ? 2 : 0) + (isDependent ? 1 : 0)]
    const tail = [isParticular ? 'particular' : '', isStuff ? 'stuff' : '']
      .filter(Boolean)
      .join('_')
    out.push({
      name: tail ? `${stem}_${tail}` : stem,
      note: [
        isAction ? 'action' : 'object',
        isDependent ? 'dependent' : 'independent',
        isParticular ? 'particular' : 'universal',
        isStuff ? 'stuff' : 'unit',
      ].join(' · '),
    })
  }
  return out
}

/**
 * The sixteen digits (`0`..`15`), matching base sixteen.
 */
const DIGIT = [
  'zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven',
  'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen',
]

/**
 * Words added directly to the Code base list beyond `english.csv`.
 */
const ADD: Array<{ name: string; role: string; domain: string; why: string }> = [
  {
    name: 'meta',
    role: 'adjective',
    domain: 'cognition',
    why: 'about a thing rather than of it. The one prefix operator no base word or kind already carries',
  },
]

const DOMAIN_NAME: Record<string, string> = {
  'adj.all': 'quality',
  'adj.pert': 'relating',
  'adj.ppl': 'participle',
  'adv.all': 'manner',
  'noun.Tops': 'top',
}

/** WordNet's 45-way classification, loaded lazily when WORDNET is present. */
async function readDomain(
  file: string,
): Promise<Map<string, { domain: string; role: string }>> {
  const { default: sax } = await import('sax')
  const out = new Map<string, { domain: string; role: string }>()
  const lexfile = new Map<string, string>()
  const pending: Array<{ word: string; synset: string; role: string; proper: boolean }> = []

  await new Promise<void>((done, fail) => {
    const parser = sax.createStream(true, { trim: true })
    let word = ''
    let role = ''
    let proper = false
    parser.on('opentag', node => {
      const at = node.attributes as Record<string, string>
      if (node.name === 'Lemma') {
        const written = at.writtenForm ?? ''
        word = written.toLowerCase()
        proper = written.length > 0 && written[0] !== word[0]
        role = at.partOfSpeech ?? ''
      } else if (node.name === 'Sense' && word) {
        pending.push({ word, synset: at.synset ?? '', role, proper })
      } else if (node.name === 'Synset') {
        lexfile.set(at.id ?? '', at.lexfile ?? '')
      }
    })
    parser.on('error', fail)
    parser.on('end', () => done())
    createReadStream(file).pipe(createGunzip()).pipe(parser)
  })

  for (const proper of [false, true]) {
    for (const one of pending) {
      if (one.proper !== proper || out.has(one.word)) continue
      const fileKey = lexfile.get(one.synset)
      if (!fileKey) continue
      const domain = DOMAIN_NAME[fileKey] ?? fileKey.replace(/^(noun|verb|adj|adv)\./, '')
      out.set(one.word, { domain, role: one.role })
    }
  }
  return out
}

// Explicit Tune v24 concept -> Code base name mappings where Tune uses a
// spaced category label or pins a secondary sense of an English homonym.
const TUNE_TO_CODE: Record<string, string> = {
  'object type': 'object',
  'object instance': 'object_particular',
  'feature type': 'feature',
  'feature instance': 'feature_particular',
  'action type': 'action',
  'action instance': 'action_particular',
  // Tune v24 `lait` is low mass (`light_weight`), not illumination (`light`).
  light: 'light_weight',
  // Tune v24 `pob` mirrors `bep` (`left`), so it is directional `right_side`, not `[kind]` `right`.
  right: 'right_side',
  // Tune v24 `trip` is journey (`trip_journey`), not stumble (`trip`).
  trip: 'trip_journey',
}

function readTuneMap(): Map<string, string> {
  const file = process.env.TUNE
  if (!file || !existsSync(file)) return new Map()
  const rawMap = new Map<string, string>()
  for (const row of readCsv(file)) {
    const raw = (row.concept ?? row.english ?? row.name ?? '').trim().toLowerCase()
    // Preserve case in Tune forms (`C` is /ð/, distinct from `c` = /θ/).
    const form = (row.form ?? row.tune ?? '').trim()
    if (raw && form && !rawMap.has(raw)) {
      rawMap.set(raw, form)
    }
  }
  const out = new Map<string, string>()
  for (const [raw, form] of rawMap) {
    // When Tune `form.csv` already holds the split Code key (e.g. both
    // `light` and `light_weight`), map each key 1-to-1 without redirecting.
    const mapped = TUNE_TO_CODE[raw]
    const target = mapped && !rawMap.has(mapped) ? mapped : raw
    if (target && form && !out.has(target)) {
      out.set(target, form)
    }
  }
  return out
}

async function main() {
  mkdirSync(WORD, { recursive: true })

  // Preserve previous WordNet domain assignments when regenerating offline.
  const prevDomain = new Map<string, string>()
  const prevBasePath = join(WORD, 'base.csv')
  for (const row of readCsv(prevBasePath)) {
    if (row.name && row.domain && row.group === 'concept') {
      prevDomain.set(row.name, row.domain)
    }
  }

  // ---- the structure block ------------------------------------------
  const kinds = readCsv(join(WORD, 'kind.csv'))
  // `oneness` (`one-nature`) and `tuning` (`tune-process`) compose cleanly from seated bases.
  const derivedVibes = new Set(['oneness', 'tuning'])
  const vibes = readCsv(join(HERE, 'base/base.csv')).filter(
    r => r.layer === 'vibe' && !derivedVibes.has(r.name),
  )
  const categories = everyCategory()
  const tuneMap = readTuneMap()

  const held = new Map<string, Word>()
  const claimed = new Map<string, Word>()
  const share: Array<string> = []
  const twice: Array<string> = []
  let trouble = 0

  function place(at: number, word: Omit<Word, 'code'>): boolean {
    const code = makeWord(at)
    if (held.has(code)) {
      console.log(`  CLASH ${code} ${held.get(code)!.name} / ${word.name}`)
      trouble++
      return false
    }
    const already = claimed.get(word.name)
    if (already) {
      const line = `${word.name} (${word.group}) shares ${already.code} with the ${already.group}`
      if (already.group === word.group) twice.push(`${word.name} in ${word.group}`)
      else share.push(line)
      return false
    }
    const tune = tuneMap.get(word.name)
    const seated: Word = tune ? { code, ...word, tune } : { code, ...word }
    held.set(code, seated)
    claimed.set(word.name, seated)
    return true
  }

  const room = new Map(STRUCTURE.map(one => [one.group, one]))
  function shelfStart(group: string): number {
    const one = room.get(group)
    if (!one) throw new Error(`no shelf for ${group}`)
    const [block, shelf] = one.shelf
    return CODE.indexOf(block) * BLOCK_SIZE + CODE.indexOf(shelf) * 16
  }

  let vibeAt = shelfStart('vibe')
  for (const row of vibes) {
    if (
      place(vibeAt, {
        name: row.name,
        group: 'vibe',
        domain: 'ontology',
        role: '',
        note: row.note,
      })
    ) {
      vibeAt++
    }
  }

  let catAt = shelfStart('category')
  for (const one of categories) {
    if (
      place(catAt, {
        name: one.name,
        group: 'category',
        domain: 'category',
        role: '',
        note: one.note,
      })
    ) {
      catAt++
    }
  }

  let digitAt = shelfStart('digit')
  for (let n = 0; n < DIGIT.length; n++) {
    if (
      place(digitAt, {
        name: DIGIT[n],
        group: 'digit',
        domain: 'number',
        role: 'value',
        note: `the digit ${n}`,
      })
    ) {
      digitAt++
    }
  }

  // Kinds pack contiguously starting at shelf `mb`. Shared names (such as
  // `manner`, already seated as a category) do not advance the cursor so no
  // empty slot is left behind.
  const kindStart = shelfStart('kind')
  const kindLimit = kindStart + (room.get('kind')?.room ?? 144)
  let kindAt = kindStart
  for (const row of kinds) {
    if (kindAt >= kindLimit) {
      console.log(`  OVERFLOW in kind shelf at ${row.kind}`)
      trouble++
      break
    }
    const spent = place(kindAt, {
      name: row.kind,
      group: 'kind',
      domain: row.group,
      role: '',
      note: `${row.gloss}. makes a ${row.makes} out of ${row.applies}`,
    })
    if (spent) kindAt++
  }

  // ---- the concepts -------------------------------------------------
  const structureNames = new Set(claimed.keys())
  const englishRaw = readCsv(join(WORD, 'english.csv'))
  const seenEnglish = new Set<string>()
  const english = englishRaw.filter(row => {
    const key = row.english.trim()
    if (!key || seenEnglish.has(key)) return false
    seenEnglish.add(key)
    return true
  })

  const home = readCsv(join(HERE, 'base/home/base.csv'))
  const homeDomain = new Map<string, string>()
  for (const row of home) if (!homeDomain.has(row.name)) homeDomain.set(row.name, row.domain)

  const wordnet = process.env.WORDNET ?? join(HERE, 'data/english-wordnet.xml.gz')
  const netDomain = existsSync(wordnet) ? await readDomain(wordnet) : new Map()
  if (!netDomain.size) {
    console.log(
      `no WordNet at ${wordnet}, preserving domains from base.csv (${prevDomain.size}) and home fallback`,
    )
  }

  // Read fold.csv verdicts: any word explicitly marked `fold` is skipped as a
  // derived form rather than seated as a base atom.
  const foldExisting = readCsv(join(WORD, 'fold.csv'))
  const foldVerdicts = new Map<string, { verdict: string; why: string }>()
  for (const row of foldExisting) {
    if (row.name && (row.verdict || row.why)) {
      foldVerdicts.set(row.name, { verdict: row.verdict.trim(), why: row.why.trim() })
    }
  }

  type Seat = {
    name: string
    role: string
    domain: string
    uses: number
    head: number
    note: string
  }
  const seats: Array<Seat> = []
  let already = 0
  let foldedOut = 0
  for (const row of english) {
    if (structureNames.has(row.english)) {
      already++
      continue
    }
    if (foldVerdicts.get(row.english)?.verdict === 'fold') {
      foldedOut++
      continue
    }
    const domain =
      netDomain.get(row.english)?.domain ||
      (row.domain ?? '').trim() ||
      prevDomain.get(row.english) ||
      homeDomain.get(row.english) ||
      'other'
    seats.push({
      name: row.english,
      role: row.role,
      domain: domain || 'other',
      uses: Number(row.uses) || 0,
      head: Number(row.head) || 0,
      note: (row.note ?? '').trim(),
    })
  }

  for (const one of ADD) {
    if (structureNames.has(one.name) || seats.some(s => s.name === one.name)) continue
    seats.push({ name: one.name, role: one.role, domain: one.domain, uses: 0, head: 0, note: one.why })
    console.log(`added ${one.name}: ${one.why}`)
  }

  const bySize = new Map<string, number>()
  for (const seat of seats) bySize.set(seat.domain, (bySize.get(seat.domain) ?? 0) + 1)
  seats.sort((a, b) => {
    const size = (bySize.get(b.domain) ?? 0) - (bySize.get(a.domain) ?? 0)
    if (size) return size
    if (a.domain !== b.domain) return a.domain < b.domain ? -1 : 1
    return b.head - a.head || (a.name < b.name ? -1 : 1)
  })

  const start = blockStart(CODE[CODE.indexOf(STRUCTURE_BLOCK) + 1])
  let at = start
  for (const seat of seats) {
    if (at >= WORD_SPACE) {
      console.log(`  OVERFLOW at ${seat.name}, the space is full`)
      trouble++
      break
    }
    const spent = place(at, {
      name: seat.name,
      group: 'concept',
      domain: seat.domain,
      role: seat.role,
      note: seat.note,
    })
    if (spent) at++
  }

  // ---- the fold queue, preserving any adjudicated verdicts ----------
  const morphyFold = readFold(new Set(english.map(r => r.english)))
  const foldRows = morphyFold.length
    ? morphyFold.map(f => {
        const prev = foldVerdicts.get(f.name)
        return [f.name, f.from, f.affix, prev?.verdict ?? '', prev?.why ?? '']
      })
    : foldExisting.map(r => [r.name, r.from, r.affix, r.verdict, r.why])

  // ---- write strictly in canonical numeric order (`mmm`..`rrr`) ------
  const rows = [...held.values()].sort((a, b) => compareWord(a.code, b.code))
  writeTable(
    WORD,
    'base',
    ['code', 'name', 'group', 'domain', 'role', 'note'],
    rows.map(r => [r.code, r.name, r.group, r.domain, r.role, r.note]),
  )

  writeFileSync(
    join(WORD, 'base.json'),
    JSON.stringify(rows, null, 0) + '\n',
    'utf8',
  )

  const kindJson = kinds.map(k => ({
    kind: k.kind,
    group: k.group,
    makes: k.makes,
    applies: k.applies.split(' ').filter(Boolean),
    gloss: k.gloss,
    test: k.test,
    examples: k.examples,
  }))
  writeFileSync(
    join(WORD, 'kind.json'),
    JSON.stringify(kindJson, null, 0) + '\n',
    'utf8',
  )

  if (foldRows.length) {
    writeTable(WORD, 'fold', ['name', 'from', 'affix', 'verdict', 'why'], foldRows)
  }

  // ---- budget report ------------------------------------------------
  console.log(`\nallocated   ${rows.length} of ${WORD_SPACE}`)
  console.log(`free        ${WORD_SPACE - rows.length}`)
  console.log(`folded out  ${foldedOut}`)
  console.log(`\nby group`)
  const byGroup = new Map<string, number>()
  for (const row of rows) byGroup.set(row.group, (byGroup.get(row.group) ?? 0) + 1)
  for (const [group, n] of [...byGroup.entries()].sort((a, b) => b[1] - a[1])) {
    console.log(`  ${group.padEnd(10)} ${String(n).padStart(5)}`)
  }
  console.log(`\nby block`)
  const byBlock = new Map<string, number>()
  for (const row of rows) {
    const block = readWordBlock(row.code)
    byBlock.set(block, (byBlock.get(block) ?? 0) + 1)
  }
  for (const letter of CODE) {
    const n = byBlock.get(letter) ?? 0
    console.log(`  ${letter}   ${String(n).padStart(3)} of ${BLOCK_SIZE}`)
  }
  console.log(
    `\n${already} english.csv words are already a vibe, category, digit or kind`,
  )
  if (share.length) {
    console.log(`\n${share.length} names seated once and read two ways`)
    for (const line of share) console.log(`  ${line}`)
  }
  if (twice.length) {
    console.log(`\n${twice.length} names listed twice INSIDE one group, which is a defect`)
    for (const line of twice) console.log(`  ${line}`)
  }
  if (trouble) {
    console.log(`\n${trouble} problems. Nothing here is safe to use yet.`)
    process.exit(1)
  } else {
    console.log('\nno code is used twice')
  }
}

function readFold(
  names: Set<string>,
): Array<{ name: string; from: string; affix: string }> {
  const file = process.env.MORPHY ?? join(HERE, 'data/eng.derivational.tsv')
  if (!existsSync(file)) {
    return []
  }
  const seen = new Set<string>()
  const out: Array<{ name: string; from: string; affix: string }> = []
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    if (!line) continue
    const [from, to, , , affix, side] = line.split('\t')
    if (!to || from === to) continue
    if (!names.has(to) || !names.has(from)) continue
    if (seen.has(to)) continue
    seen.add(to)
    out.push({ name: to, from, affix: side === 'prefix' ? `${affix}-` : `-${affix}` })
  }
  return out.sort((a, b) => (a.name < b.name ? -1 : 1))
}

await main()
