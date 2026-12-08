/**
 * Every derived concept, from every base.
 *
 * Full rebuild (when MorphyNet and WordNet are present):
 *   MORPHY=<eng.derivational.v1.tsv> WORDNET=<english-wordnet.xml.gz> pnpm derive
 *
 * Offline re-check (when MorphyNet is not mounted, re-evaluates existing
 * `base/word/derive.csv` against updated `base.csv`, `kind.csv`, and `affix.ts`):
 *   pnpm derive
 */

import { createReadStream, existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createGunzip } from 'node:zlib'
import { AFFIX, readAffix } from '#/code/affix'
import { writeTable } from '#/code/table'

const HERE = new URL('..', import.meta.url).pathname
const WORD = join(HERE, 'base/word')
const DEPTH = Number(process.env.DEPTH ?? 4)

const CATEGORY: Record<string, string> = {
  N: 'thing',
  V: 'action',
  J: 'feature',
  R: 'manner',
}

const ROLE_CATEGORY: Record<string, string> = {
  noun: 'thing',
  verb: 'action',
  adjective: 'feature',
  adverb: 'manner',
}

type Step = {
  from: string
  to: string
  fromRole: string
  toRole: string
  affix: string
  side: string
}

type Row = {
  base: string
  code: string
  english: string
  from: string
  affix: string
  join: string
  mark: string
  head: string
  settled: string
  depth: number
  tier: number
  type: string
  variant: string
}

function readCsv(path: string): Array<Record<string, string>> {
  const lines = readFileSync(path, 'utf8').split('\n').filter(line => line.length)
  const head = splitCsv(lines[0])
  return lines.slice(1).map(line => {
    const bit = splitCsv(line)
    const row: Record<string, string> = {}
    head.forEach((name, n) => (row[name] = bit[n] ?? ''))
    return row
  })
}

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

async function readLemma(file: string): Promise<Set<string>> {
  const { default: sax } = await import('sax')
  const out = new Set<string>()
  await new Promise<void>((done, fail) => {
    const parser = sax.createStream(true, { trim: true })
    parser.on('opentag', node => {
      if (node.name !== 'Lemma') return
      const at = node.attributes as Record<string, string>
      if (at.writtenForm) out.add(at.writtenForm.toLowerCase())
    })
    parser.on('error', fail)
    parser.on('end', () => done())
    createReadStream(file).pipe(createGunzip()).pipe(parser)
  })
  return out
}

function otherSpelling(word: string): string | undefined {
  if (word.endsWith('ise')) return word.slice(0, -3) + 'ize'
  if (word.endsWith('ised')) return word.slice(0, -4) + 'ized'
  if (word.endsWith('ising')) return word.slice(0, -5) + 'izing'
  if (word.endsWith('isation')) return word.slice(0, -7) + 'ization'
  if (word.includes('our')) return word.replace('our', 'or')
  if (word.endsWith('ae')) return word.slice(0, -2) + 'a'
  return undefined
}

/** Obvious MorphyNet junk edges that should never enter the derivation table. */
function isNoiseEdge(from: string, to: string, affix: string): boolean {
  if (from.length <= 1) return true
  if (from === 'a' && to === 'an') return true
  if (!from || !to || from === to) return true
  if (affix.includes('#')) return true
  return false
}

async function main() {
  const base = readCsv(join(WORD, 'base.csv'))
  const kinds = readCsv(join(WORD, 'kind.csv'))

  const codeOf = new Map<string, string>()
  const groupOf = new Map<string, string>()
  const roleOf = new Map<string, string>()
  for (const row of base) {
    codeOf.set(row.name, row.code)
    groupOf.set(row.name, row.group)
    roleOf.set(row.name, row.role)
  }

  const kindMakes = new Map<string, string>()
  const kindApplies = new Map<string, Array<string>>()
  for (const row of kinds) {
    kindMakes.set(row.kind, row.makes)
    kindApplies.set(row.kind, row.applies.split(' ').filter(Boolean))
  }

  // Every operator named in the affix table must exist.
  const missing = new Set<string>()
  for (const one of AFFIX) {
    for (const take of one.take) {
      if (one.join === 'kind' && !kindMakes.has(take)) missing.add(`kind ${take}`)
      if (one.join === 'compound' && !codeOf.has(take)) missing.add(`base ${take}`)
    }
  }
  if (missing.size) {
    console.log('the affix table names operators that do not exist:')
    for (const one of [...missing].sort()) console.log(`  ${one}`)
    throw new Error(`${missing.size} unknown operators in code/affix.ts`)
  }

  const morphy = process.env.MORPHY ?? join(HERE, 'data/eng.derivational.tsv')
  const wordnet = process.env.WORDNET ?? join(HERE, 'data/english-wordnet.xml.gz')
  const existingDerivePath = join(WORD, 'derive.csv')

  const rows: Array<Row> = []
  const tally = {
    unknownAffix: new Map<string, number>(),
    illBy: new Map<string, number>(),
    multiword: 0,
    isBase: 0,
    ill: 0,
    ok: 0,
    untyped: 0,
    variant: 0,
    dropped: 0,
  }

  if (existsSync(morphy) && existsSync(wordnet)) {
    const steps: Array<Step> = []
    for (const line of readFileSync(morphy, 'utf8').split('\n')) {
      if (!line) continue
      const [from, to, fromRole, toRole, affix, side] = line.split('\t')
      if (!to || !side || from === to) continue
      if (isNoiseEdge(from, to, affix)) continue
      steps.push({ from, to, fromRole, toRole, affix, side })
    }
    const out = new Map<string, Array<Step>>()
    for (const step of steps) {
      const at = out.get(step.from)
      if (at) at.push(step)
      else out.set(step.from, [step])
    }

    const lemma = await readLemma(wordnet)
    const attested = new Set<string>()
    for (const step of steps) attested.add(step.to)

    for (const row of base) {
      if (row.group !== 'concept' && row.group !== 'kind') continue
      const root = row.name
      if (!out.has(root)) continue

      const seen = new Map<string, { depth: number; category: string }>()
      const startCategory =
        row.group === 'kind' ? (kindMakes.get(root) ?? '') : (ROLE_CATEGORY[row.role] ?? '')
      let edge = [{ word: root, depth: 0, category: startCategory }]

      while (edge.length) {
        const next: typeof edge = []
        for (const at of edge) {
          for (const step of out.get(at.word) ?? []) {
            const word = step.to
            if (word === root || seen.has(word)) continue

            const tier = lemma.has(word) ? 3 : attested.has(word) ? 2 : 0
            if (!tier) continue

            if (/[^a-z-]/.test(word)) {
              tally.multiword++
              continue
            }

            const form = step.side === 'prefix' ? `${step.affix}-` : `-${step.affix}`
            const hit = readAffix(form, step.fromRole, step.toRole)
            if (!hit) {
              const bare = form.replace(/-/g, '')
              if (codeOf.has(bare)) {
                const front = step.side === 'prefix'
                seen.set(word, { depth: at.depth + 1, category: CATEGORY[step.toRole] ?? '' })
                rows.push({
                  base: root,
                  code: row.code,
                  english: word,
                  from: at.word,
                  affix: form,
                  join: 'compound',
                  mark: front ? bare : at.word,
                  head: front ? at.word : bare,
                  settled: bare,
                  depth: at.depth + 1,
                  tier,
                  type: 'ok',
                  variant: '',
                })
                if (at.depth + 1 < DEPTH) {
                  next.push({ word, depth: at.depth + 1, category: CATEGORY[step.toRole] ?? '' })
                }
              } else {
                tally.unknownAffix.set(form, (tally.unknownAffix.get(form) ?? 0) + 1)
              }
              continue
            }

            let type = 'untyped'
            if (hit.join === 'kind' && at.category) {
              const fits = hit.take.some(take =>
                (kindApplies.get(take) ?? []).includes(at.category),
              )
              type = fits ? 'ok' : 'ill'
            } else if (hit.join === 'compound') {
              type = 'ok'
            }
            if (type === 'ok') tally.ok++
            else if (type === 'ill') {
              tally.ill++
              const key = `${hit.take.join('|')} <- ${at.category}`
              tally.illBy.set(key, (tally.illBy.get(key) ?? 0) + 1)
            } else tally.untyped++

            const after =
              hit.join === 'kind' && hit.take.length === 1
                ? (kindMakes.get(hit.take[0]) ?? CATEGORY[step.toRole] ?? '')
                : (CATEGORY[step.toRole] ?? '')

            const other = otherSpelling(word)
            const variant = other && other !== word && attested.has(other) ? other : ''
            if (variant) tally.variant++
            if (codeOf.has(word)) tally.isBase++

            const front = step.side === 'prefix'
            const operator = hit.take.join(' ')
            rows.push({
              base: root,
              code: row.code,
              english: word,
              from: at.word,
              affix: form,
              join: hit.join,
              mark: front ? operator : at.word,
              head: front ? at.word : operator,
              settled: hit.take.length === 1 ? hit.take[0] : '',
              depth: at.depth + 1,
              tier,
              type,
              variant,
            })
            seen.set(word, { depth: at.depth + 1, category: after })
            if (at.depth + 1 < DEPTH) {
              next.push({ word, depth: at.depth + 1, category: after })
            }
          }
        }
        edge = next
      }
    }
  } else if (existsSync(existingDerivePath)) {
    console.log(
      'MORPHY/WORDNET not mounted: re-evaluating existing base/word/derive.csv against updated base.csv and kind.csv',
    )
    const prevRows = readCsv(existingDerivePath)

    // Track derived word categories per base as we walk by depth so multi-step
    // chains re-evaluate accurately offline.
    const byBase = new Map<string, Array<Record<string, string>>>()
    for (const r of prevRows) {
      const list = byBase.get(r.base)
      if (list) list.push(r)
      else byBase.set(r.base, [r])
    }

    for (const [root, groupRows] of byBase.entries()) {
      const newCode = codeOf.get(root)
      if (!newCode) {
        tally.dropped += groupRows.length
        continue
      }
      const rootGroup = groupOf.get(root)
      const rootRole = roleOf.get(root) ?? ''
      const wordCategory = new Map<string, string>()
      wordCategory.set(
        root,
        rootGroup === 'kind' ? (kindMakes.get(root) ?? '') : (ROLE_CATEGORY[rootRole] ?? ''),
      )

      groupRows.sort((a, b) => Number(a.depth) - Number(b.depth))
      for (const r of groupRows) {
        if (isNoiseEdge(r.from, r.english, r.affix)) {
          tally.dropped++
          continue
        }
        const fromCat = wordCategory.get(r.from) ?? ''
        const isPrefix = r.affix.endsWith('-')
        const operators = (isPrefix ? r.mark : r.head).split(' ').filter(Boolean)
        let type = 'untyped'
        if (r.join === 'compound') {
          type = 'ok'
        } else if (r.join === 'kind' && fromCat) {
          const fits = operators.some(op => (kindApplies.get(op) ?? []).includes(fromCat))
          type = fits ? 'ok' : 'ill'
        }

        if (type === 'ok') tally.ok++
        else if (type === 'ill') {
          tally.ill++
          const key = `${operators.join('|')} <- ${fromCat}`
          tally.illBy.set(key, (tally.illBy.get(key) ?? 0) + 1)
        } else tally.untyped++

        if (r.variant) tally.variant++
        if (codeOf.has(r.english)) tally.isBase++

        const after =
          r.join === 'kind' && operators.length === 1
            ? (kindMakes.get(operators[0]) ?? fromCat)
            : fromCat
        if (after) wordCategory.set(r.english, after)

        rows.push({
          base: root,
          code: newCode,
          english: r.english,
          from: r.from,
          affix: r.affix,
          join: r.join,
          mark: r.mark,
          head: r.head,
          settled: r.settled,
          depth: Number(r.depth) || 1,
          tier: Number(r.tier) || 2,
          type,
          variant: r.variant,
        })
      }
    }
  } else {
    throw new Error(`no derivation table at ${morphy} and no existing ${existingDerivePath}. Set MORPHY and WORDNET.`)
  }

  rows.sort((a, b) =>
    a.base !== b.base
      ? a.base < b.base
        ? -1
        : 1
      : a.depth - b.depth || (a.english < b.english ? -1 : 1),
  )

  writeTable(
    WORD,
    'derive',
    ['base', 'code', 'english', 'from', 'affix', 'join', 'mark', 'head', 'settled', 'depth', 'tier', 'type', 'variant'],
    rows.map(r => [
      r.base, r.code, r.english, r.from, r.affix, r.join, r.mark, r.head, r.settled,
      String(r.depth), String(r.tier), r.type, r.variant,
    ]),
  )

  const tree = new Map<string, Array<Row>>()
  for (const row of rows) {
    const at = tree.get(row.base)
    if (at) at.push(row)
    else tree.set(row.base, [row])
  }

  const lines = [...tree.entries()].map(([name, every]) =>
    JSON.stringify({
      base: name,
      code: codeOf.get(name) ?? '',
      derive: every.map(r => ({
        english: r.english,
        from: r.from,
        affix: r.affix,
        join: r.join,
        mark: r.mark.split(' '),
        head: r.head.split(' '),
        settled: r.settled || null,
        depth: r.depth,
        tier: r.tier,
        type: r.type,
        variant: r.variant || null,
      })),
    }),
  )
  writeFileSync(join(WORD, 'derive.json'), `[\n${lines.join(',\n')}\n]\n`, 'utf8')

  writeTable(
    WORD,
    'affix',
    ['form', 'join', 'head', 'role', 'show'],
    AFFIX.map(one => [
      one.form,
      one.join,
      one.take.join(' '),
      one.role?.join(' ') ?? '',
      one.show,
    ]),
  )

  const bases = tree.size
  console.log(`\nderived     ${rows.length} concepts from ${bases} bases (dropped ${tally.dropped})`)
  console.log(`settled     ${rows.filter(r => r.settled).length}`)
  console.log(`unsettled   ${rows.filter(r => !r.settled).length}`)
  console.log(`\nsignature`)
  console.log(`  ok        ${tally.ok}`)
  const checked = tally.ill + tally.ok
  const pct = checked ? ((tally.ill / checked) * 100).toFixed(1) : '0.0'
  console.log(`  ill typed ${tally.ill} (${pct}%)`)
  console.log(`  untyped   ${tally.untyped}`)
  console.log(`\ntop ill-typed pairs:`)
  for (const [key, n] of [...tally.illBy.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12)) {
    console.log(`  ${String(n).padStart(5)}  ${key}`)
  }
}

await main()
