/**
 * Verify the 3-letter 4,096 word space (`base/word/*`).
 *
 *   pnpm check:word
 *
 * Fails with exit 1 on any malformed code, duplicate code, duplicate name,
 * non-numeric sort order, empty hole inside a structure shelf, missing kind
 * or base operator in `code/affix.ts`, CSV/JSON parity drift, or broken
 * base pointer in `derive.csv`.
 */

import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { AFFIX } from '#/code/affix'
import { canonical, checkCode, checkName, parse, readUses, serialize } from '#/code/join'
import {
  BLOCK_SIZE,
  CODE,
  STRUCTURE,
  STRUCTURE_BLOCK,
  WORD_SPACE,
  blockStart,
  compareWord,
  findStrayLetters,
  isWord,
  readWord,
} from '#/code/word'

const HERE = new URL('..', import.meta.url).pathname
const WORD = join(HERE, 'base/word')

export type WordProblem = {
  file: string
  line: number
  code: string
  says: string
}

function splitCsv(line: string): Array<string> {
  const out: Array<string> = []
  let at = ''
  let inside = false
  for (let n = 0; n < line.length; n++) {
    const ch = line[n]
    if (ch === '"') {
      if (inside && line[n + 1] === '"') {
        at += '"'
        n++
      } else inside = !inside
    } else if (ch === ',' && !inside) {
      out.push(at)
      at = ''
    } else at += ch
  }
  out.push(at)
  return out
}

function readCsv(path: string): Array<Record<string, string>> {
  const lines = readFileSync(path, 'utf8').split('\n').filter(l => l.length)
  const head = splitCsv(lines[0])
  return lines.slice(1).map(line => {
    const bits = splitCsv(line)
    const row: Record<string, string> = {}
    head.forEach((k, i) => (row[k] = bits[i] ?? ''))
    return row
  })
}

export function checkWordSpace(dir = WORD): {
  problems: Array<WordProblem>
  stats: {
    allocated: number
    free: number
    kinds: number
    derived: number
    foldBlank: number
    aliases: number
    compounds: number
  }
} {
  const problems: Array<WordProblem> = []
  const basePath = join(dir, 'base.csv')
  const kindPath = join(dir, 'kind.csv')
  const derivePath = join(dir, 'derive.csv')
  const foldPath = join(dir, 'fold.csv')
  const baseJsonPath = join(dir, 'base.json')
  const kindJsonPath = join(dir, 'kind.json')

  const baseRows = readCsv(basePath)
  const kindRows = readCsv(kindPath)

  const seenCode = new Map<string, number>()
  const seenName = new Map<string, number>()
  let prevNum = -1

  if (baseRows.length > WORD_SPACE) {
    problems.push({
      file: 'base.csv',
      line: 1,
      code: '',
      says: `${baseRows.length} rows exceeds ${WORD_SPACE} capacity`,
    })
  }

  for (let i = 0; i < baseRows.length; i++) {
    const row = baseRows[i]
    const line = i + 2
    const code = row.code.trim()
    const name = row.name.trim()

    if (!isWord(code)) {
      const stray = findStrayLetters(code)
      problems.push({
        file: 'base.csv',
        line,
        code,
        says: stray.length
          ? `letters not in alphabet: ${stray.join('')}`
          : `length ${code.length}, expected 3`,
      })
      continue
    }

    const num = readWord(code)
    if (num <= prevNum) {
      problems.push({
        file: 'base.csv',
        line,
        code,
        says: `not strictly sorted in canonical numeric order (readWord=${num} <= prev=${prevNum})`,
      })
    }
    prevNum = num

    const prevCodeLine = seenCode.get(code)
    if (prevCodeLine !== undefined) {
      problems.push({
        file: 'base.csv',
        line,
        code,
        says: `duplicate code, already used on line ${prevCodeLine}`,
      })
    } else {
      seenCode.set(code, line)
    }

    if (!name) {
      problems.push({ file: 'base.csv', line, code, says: 'empty name' })
    } else {
      const bad = checkName(name)
      if (bad) {
        problems.push({ file: 'base.csv', line, code, says: bad })
      }
      const prevNameLine = seenName.get(name)
      if (prevNameLine !== undefined) {
        problems.push({
          file: 'base.csv',
          line,
          code,
          says: `duplicate name "${name}", already on line ${prevNameLine}`,
        })
      } else {
        seenName.set(name, line)
      }
    }
  }

  // Contiguity check inside each structure shelf and the concept region.
  for (const spec of STRUCTURE) {
    const start =
      CODE.indexOf(spec.shelf[0]) * BLOCK_SIZE + CODE.indexOf(spec.shelf[1]) * 16
    const entries = baseRows.filter(r => r.group === spec.group)
    entries.forEach((entry, idx) => {
      const expected = start + idx
      if (isWord(entry.code) && readWord(entry.code) !== expected) {
        problems.push({
          file: 'base.csv',
          line: seenCode.get(entry.code) ?? 0,
          code: entry.code,
          says: `hole in ${spec.group} shelf: expected offset ${expected}, got ${readWord(entry.code)}`,
        })
      }
    })
  }

  const conceptStart = blockStart(CODE[CODE.indexOf(STRUCTURE_BLOCK) + 1])
  const conceptRows = baseRows.filter(r => r.group === 'concept')
  conceptRows.forEach((entry, idx) => {
    const expected = conceptStart + idx
    if (isWord(entry.code) && readWord(entry.code) !== expected) {
      problems.push({
        file: 'base.csv',
        line: seenCode.get(entry.code) ?? 0,
        code: entry.code,
        says: `hole in concept range: expected ${expected}, got ${readWord(entry.code)}`,
      })
    }
  })

  // Check kind.csv integrity and affix operator references.
  const kindSet = new Set(kindRows.map(k => k.kind))
  for (const row of kindRows) {
    if (!seenName.has(row.kind)) {
      problems.push({
        file: 'kind.csv',
        line: 0,
        code: '',
        says: `kind "${row.kind}" is not seated in base.csv`,
      })
    }
  }

  for (const entry of AFFIX) {
    for (const take of entry.take) {
      if (entry.join === 'kind' && !kindSet.has(take)) {
        problems.push({
          file: 'code/affix.ts',
          line: 0,
          code: '',
          says: `affix ${entry.form} references unknown kind "${take}"`,
        })
      }
      if (entry.join === 'compound' && !seenName.has(take)) {
        problems.push({
          file: 'code/affix.ts',
          line: 0,
          code: '',
          says: `affix ${entry.form} references unknown base "${take}"`,
        })
      }
    }
  }

  // Verify JSON mirrors match CSV counts and order.
  if (!existsSync(baseJsonPath)) {
    problems.push({ file: 'base.json', line: 0, code: '', says: 'missing base.json' })
  } else {
    const parsed = JSON.parse(readFileSync(baseJsonPath, 'utf8')) as Array<{ code: string; name: string }>
    if (parsed.length !== baseRows.length) {
      problems.push({
        file: 'base.json',
        line: 0,
        code: '',
        says: `row count ${parsed.length} disagrees with base.csv (${baseRows.length})`,
      })
    }
    for (let i = 0; i < Math.min(parsed.length, baseRows.length); i++) {
      if (parsed[i].code !== baseRows[i].code || parsed[i].name !== baseRows[i].name) {
        problems.push({
          file: 'base.json',
          line: i + 1,
          code: parsed[i].code,
          says: `mismatch vs base.csv (${baseRows[i].code} ${baseRows[i].name})`,
        })
        break
      }
    }
  }

  if (!existsSync(kindJsonPath)) {
    problems.push({ file: 'kind.json', line: 0, code: '', says: 'missing kind.json' })
  }

  // Verify derive.csv pointers + code round-trip.
  let derivedCount = 0
  if (existsSync(derivePath)) {
    const codeByName = new Map(baseRows.map(r => [r.name, r.code]))
    const deriveRows = readCsv(derivePath)
    derivedCount = deriveRows.length
    for (let i = 0; i < deriveRows.length; i++) {
      const r = deriveRows[i]
      const expected = codeByName.get(r.base)
      if (!expected) {
        problems.push({
          file: 'derive.csv',
          line: i + 2,
          code: r.code,
          says: `base "${r.base}" is not in base.csv`,
        })
        if (problems.length > 50) break
      } else if (expected !== r.code) {
        problems.push({
          file: 'derive.csv',
          line: i + 2,
          code: r.code,
          says: `stale code for "${r.base}": got ${r.code}, expected ${expected}`,
        })
        if (problems.length > 50) break
      }
      if (r.settled && codeByName.has(r.settled)) {
        const pairCode = `${expected}-${codeByName.get(r.settled)}`
        if (canonical(pairCode, { check: checkCode }) !== pairCode) {
          problems.push({
            file: 'derive.csv',
            line: i + 2,
            code: pairCode,
            says: `join code "${pairCode}" failed canonical check`,
          })
        }
      }
    }
  }

  let foldBlank = 0
  if (existsSync(foldPath)) {
    for (const r of readCsv(foldPath)) {
      if (!r.verdict.trim()) foldBlank++
    }
  }

  // Verify alias.csv and compound.csv if present.
  const codeByNameAll = new Map(baseRows.map(r => [r.name, r.code]))
  const aliasPath = join(dir, 'alias.csv')
  const compoundPath = join(dir, 'compound.csv')
  let aliasCount = 0
  let compoundCount = 0

  if (existsSync(aliasPath)) {
    const seenAlias = new Set<string>()
    const rows = readCsv(aliasPath)
    aliasCount = rows.length
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i]
      if (seenAlias.has(r.alias)) {
        problems.push({ file: 'alias.csv', line: i + 2, code: r.code, says: `duplicate alias "${r.alias}"` })
      }
      seenAlias.add(r.alias)
      if (codeByNameAll.has(r.alias)) {
        problems.push({ file: 'alias.csv', line: i + 2, code: r.code, says: `alias "${r.alias}" is already a seated base` })
      }
      const targetCode = codeByNameAll.get(r.target)
      if (!targetCode) {
        problems.push({ file: 'alias.csv', line: i + 2, code: r.code, says: `alias "${r.alias}" target "${r.target}" not in base.csv` })
      } else if (targetCode !== r.code) {
        problems.push({ file: 'alias.csv', line: i + 2, code: r.code, says: `stale code for "${r.alias}": got ${r.code}, expected ${targetCode}` })
      }
    }
  }

  if (existsSync(compoundPath)) {
    const seenComp = new Set<string>()
    const rows = readCsv(compoundPath)
    compoundCount = rows.length
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i]
      if (seenComp.has(r.name)) {
        problems.push({ file: 'compound.csv', line: i + 2, code: r.code, says: `duplicate compound "${r.name}"` })
      }
      seenComp.add(r.name)
      if (codeByNameAll.has(r.name)) {
        problems.push({ file: 'compound.csv', line: i + 2, code: r.code, says: `compound "${r.name}" is already a seated base` })
      }
      try {
        const phrase = parse(r.expression, checkName)
        const canon = serialize(phrase, 'unicode')
        if (canon !== r.expression) {
          problems.push({ file: 'compound.csv', line: i + 2, code: r.code, says: `non-canonical expression "${r.expression}"` })
        }
        const leaves = readUses(phrase)
        if (leaves.length < 2 || leaves.length > 4) {
          problems.push({ file: 'compound.csv', line: i + 2, code: r.code, says: `"${r.name}" has ${leaves.length} leaves (expected 2..4)` })
        }
        for (const leaf of leaves) {
          if (!codeByNameAll.has(leaf.name)) {
            problems.push({ file: 'compound.csv', line: i + 2, code: r.code, says: `"${r.name}" leaf "${leaf.name}" not in base.csv` })
          }
        }
      } catch (e) {
        problems.push({ file: 'compound.csv', line: i + 2, code: r.code, says: `parse error in "${r.expression}": ${String(e)}` })
      }
    }
  }

  return {
    problems,
    stats: {
      allocated: baseRows.length,
      free: WORD_SPACE - baseRows.length,
      kinds: kindRows.length,
      derived: derivedCount,
      foldBlank,
      aliases: aliasCount,
      compounds: compoundCount,
    },
  }
}

if (process.argv[1] && process.argv[1].endsWith('check-word.ts')) {
  const { problems, stats } = checkWordSpace()
  console.log(`allocated   ${stats.allocated} of ${WORD_SPACE} (${stats.free} free)`)
  console.log(`kinds       ${stats.kinds}`)
  console.log(`aliases     ${stats.aliases}`)
  console.log(`compounds   ${stats.compounds}`)
  console.log(`derived     ${stats.derived}`)
  console.log(`fold blank  ${stats.foldBlank}`)
  if (problems.length) {
    console.log('')
    for (const p of problems.slice(0, 30)) {
      console.log(`  ${p.file}:${p.line} ${p.code} ${p.says}`)
    }
    console.log(`\n${problems.length} problems in base/word/`)
    process.exit(1)
  }
  console.log('\nbase/word is clean (0 problems)')
}

export { compareWord }
