/**
 * Runtime catalog and expression translator for the 3-letter Code space.
 *
 * Pure TypeScript with zero filesystem dependencies so it runs identically
 * in Node, browsers, and Cloudflare Workers.
 */

import {
  type Node,
  type Phrase,
  type Style,
  type Use,
  canonical,
  checkCode,
  checkName,
  checkTune,
  countScopes,
  isCanonical,
  mapLeaves,
  parse,
  readApplications,
  readPhraseDepth,
  readUses,
  serialize,
  showPhrase,
} from '#/code/join'
import {
  BLOCK_SIZE,
  CODE,
  WORD_SPACE,
  compareWord,
  isWord,
  readWordBlock,
  readWordShelf,
} from '#/code/word'

export type WordGroup = 'vibe' | 'category' | 'digit' | 'kind' | 'concept'

export type WordEntry = {
  code: string
  name: string
  group: WordGroup
  domain: string
  role: string
  note: string
  /** Optional aligned Tune spoken form. */
  tune?: string
}

export type KindEntry = {
  kind: string
  group: string
  makes: string
  applies: Array<string>
  gloss: string
  test: string
  examples: string
}

export type AliasEntry = {
  alias: string
  target: string
  code: string
  category: string
  note: string
}

export type CompoundEntry = {
  name: string
  expression: string
  code: string
  category: string
  note: string
}

export type ResolvedConcept =
  | { kind: 'base'; entry: WordEntry }
  | { kind: 'alias'; alias: AliasEntry; entry: WordEntry }
  | { kind: 'compound'; compound: CompoundEntry }

export type Surface = 'english' | 'code' | 'tune'

export type TranslateResult = {
  input: string
  from: Surface
  to: Surface
  style: Style
  canonicalInput: string
  output: string
  unknown: Array<string>
  phrase: Phrase
}

export type InspectLeaf = Use & {
  entry?: WordEntry
  kind?: KindEntry
}

export type InspectResult = {
  input: string
  surface: Surface
  canonical: string
  ascii: string
  analytical: string
  isCanonical: boolean
  isBase: boolean
  english: string
  code: string
  tune: string | null
  unknown: Array<string>
  depth: number
  scopes: number
  leaves: Array<InspectLeaf>
  applications: Array<{ base: Node; operator: Node }>
  phrase: Phrase
}

export type SearchFilter = {
  query?: string
  group?: WordGroup
  domain?: string
  block?: string
  shelf?: string
  limit?: number
}

export type CodeCatalog = {
  readonly words: ReadonlyArray<WordEntry>
  readonly kinds: ReadonlyArray<KindEntry>
  readonly aliases: ReadonlyArray<AliasEntry>
  readonly compounds: ReadonlyArray<CompoundEntry>
  readonly stats: {
    readonly allocated: number
    readonly capacity: number
    readonly free: number
    readonly byGroup: Record<string, number>
    readonly byBlock: Record<string, number>
    readonly domains: Array<{ domain: string; count: number }>
  }
  byCode(code: string): WordEntry | undefined
  byName(name: string): WordEntry | undefined
  byTune(tune: string): WordEntry | undefined
  byAlias(alias: string): AliasEntry | undefined
  byCompound(name: string): CompoundEntry | undefined
  resolve(name: string): ResolvedConcept | undefined
  kindByName(name: string): KindEntry | undefined
  byGroup(group: WordGroup): Array<WordEntry>
  byDomain(domain: string): Array<WordEntry>
  byBlock(block: string): Array<WordEntry>
  byShelf(shelf: string): Array<WordEntry>
  detectSurface(input: string): Surface
  translate(
    input: string,
    options: { from?: Surface | 'auto'; to: Surface; style?: Style },
  ): TranslateResult
  inspect(input: string): InspectResult
  search(filter?: SearchFilter): Array<WordEntry>
}

export function createCatalog(input: {
  words: ReadonlyArray<WordEntry>
  kinds?: ReadonlyArray<KindEntry>
  aliases?: ReadonlyArray<AliasEntry>
  compounds?: ReadonlyArray<CompoundEntry>
}): CodeCatalog {
  const words = [...input.words].sort((a, b) => compareWord(a.code, b.code))
  const kinds = [...(input.kinds ?? [])]
  const aliases = [...(input.aliases ?? [])]
  const compounds = [...(input.compounds ?? [])]

  const codeMap = new Map<string, WordEntry>()
  const nameMap = new Map<string, WordEntry>()
  const tuneMap = new Map<string, WordEntry>()
  const kindMap = new Map<string, KindEntry>()
  const aliasMap = new Map<string, AliasEntry>()
  const compoundMap = new Map<string, CompoundEntry>()

  const byGroupMap = new Map<string, Array<WordEntry>>()
  const byDomainMap = new Map<string, Array<WordEntry>>()
  const byBlockMap = new Map<string, Array<WordEntry>>()
  const byShelfMap = new Map<string, Array<WordEntry>>()

  for (const entry of words) {
    codeMap.set(entry.code, entry)
    nameMap.set(entry.name, entry)
    if (entry.tune) tuneMap.set(entry.tune, entry)

    const groupList = byGroupMap.get(entry.group)
    if (groupList) groupList.push(entry)
    else byGroupMap.set(entry.group, [entry])

    const domainList = byDomainMap.get(entry.domain)
    if (domainList) domainList.push(entry)
    else byDomainMap.set(entry.domain, [entry])

    const block = readWordBlock(entry.code)
    const blockList = byBlockMap.get(block)
    if (blockList) blockList.push(entry)
    else byBlockMap.set(block, [entry])

    const shelf = readWordShelf(entry.code)
    const shelfList = byShelfMap.get(shelf)
    if (shelfList) shelfList.push(entry)
    else byShelfMap.set(shelf, [entry])
  }

  for (const entry of kinds) {
    kindMap.set(entry.kind, entry)
  }
  for (const entry of aliases) {
    aliasMap.set(entry.alias, entry)
  }
  for (const entry of compounds) {
    compoundMap.set(entry.name, entry)
  }

  const byGroupCounts: Record<string, number> = {}
  for (const [group, list] of byGroupMap.entries()) {
    byGroupCounts[group] = list.length
  }

  const byBlockCounts: Record<string, number> = {}
  for (const letter of CODE) {
    byBlockCounts[letter] = byBlockMap.get(letter)?.length ?? 0
  }

  const domains = [...byDomainMap.entries()]
    .map(([domain, list]) => ({ domain, count: list.length }))
    .sort((a, b) => b.count - a.count || (a.domain < b.domain ? -1 : 1))

  function resolveLeaf(name: string, surface: Surface): WordEntry | undefined {
    if (surface === 'code') return codeMap.get(name)
    if (surface === 'tune') return tuneMap.get(name)
    return nameMap.get(name)
  }

  function detectSurface(raw: string): Surface {
    const phrase = parse(raw)
    const uses = readUses(phrase)
    if (uses.length && uses.every(u => !u.context && isWord(u.name) && codeMap.has(u.name))) {
      return 'code'
    }
    if (
      tuneMap.size > 0 &&
      uses.length &&
      uses.every(u => !u.context && tuneMap.has(u.name)) &&
      uses.some(u => !nameMap.has(u.name))
    ) {
      return 'tune'
    }
    return 'english'
  }

  function translate(
    raw: string,
    options: { from?: Surface | 'auto'; to: Surface; style?: Style },
  ): TranslateResult {
    const from: Surface =
      !options.from || options.from === 'auto' ? detectSurface(raw) : options.from
    const style = options.style ?? 'unicode'
    const checker =
      from === 'code' ? checkCode : from === 'tune' ? checkTune : checkName
    const phrase = parse(raw, checker)
    const canonicalInput = serialize(phrase, 'unicode')
    const unknown: Array<string> = []

    const mapped = mapLeaves(phrase, (name, context) => {
      const entry = resolveLeaf(name, from)
      const ctxEntry = context ? resolveLeaf(context, from) : undefined

      let nextName = name
      if (!entry) {
        unknown.push(name)
      } else if (options.to === 'code') {
        nextName = entry.code
      } else if (options.to === 'english') {
        nextName = entry.name
      } else if (options.to === 'tune') {
        if (entry.tune) nextName = entry.tune
        else unknown.push(name)
      }

      let nextContext = context
      if (context) {
        if (!ctxEntry) {
          unknown.push(context)
        } else if (options.to === 'code') {
          nextContext = undefined
        } else if (options.to === 'english') {
          nextContext = ctxEntry.name
        } else if (options.to === 'tune') {
          nextContext = ctxEntry.tune ?? context
        }
      }

      return { name: nextName, context: nextContext }
    })

    return {
      input: raw,
      from,
      to: options.to,
      style,
      canonicalInput,
      output: serialize(mapped, style),
      unknown: [...new Set(unknown)],
      phrase: mapped,
    }
  }

  function inspect(raw: string): InspectResult {
    const surface = detectSurface(raw)
    const checker =
      surface === 'code' ? checkCode : surface === 'tune' ? checkTune : checkName
    const phrase = parse(raw, checker)
    const canon = serialize(phrase, 'unicode')
    const ascii = serialize(phrase, 'ascii')
    const uses = readUses(phrase)

    const leaves: Array<InspectLeaf> = uses.map(u => {
      const entry = resolveLeaf(u.name, surface)
      const kind = entry ? kindMap.get(entry.name) : kindMap.get(u.name)
      return {
        ...u,
        ...(entry ? { entry } : {}),
        ...(kind ? { kind } : {}),
      }
    })

    const toEnglish = translate(raw, { from: surface, to: 'english' })
    const toCode = translate(raw, { from: surface, to: 'code' })
    const toTune = tuneMap.size ? translate(raw, { from: surface, to: 'tune' }) : null

    const isBase =
      phrase.length === 1 &&
      phrase[0].form === 'leaf' &&
      !phrase[0].context &&
      leaves.length === 1 &&
      leaves[0].entry !== undefined

    return {
      input: raw,
      surface,
      canonical: canon,
      ascii,
      analytical: showPhrase(phrase),
      isCanonical: isCanonical(raw, checker),
      isBase,
      english: toEnglish.output,
      code: toCode.output,
      tune: toTune && toTune.unknown.length === 0 ? toTune.output : null,
      unknown: toCode.unknown,
      depth: readPhraseDepth(phrase),
      scopes: countScopes(phrase),
      leaves,
      applications: readApplications(phrase),
      phrase,
    }
  }

  function search(filter: SearchFilter = {}): Array<WordEntry> {
    const q = filter.query?.trim().toLowerCase() ?? ''
    const limit = filter.limit ?? 200
    let pool: ReadonlyArray<WordEntry> = words

    if (filter.shelf) {
      pool = byShelfMap.get(filter.shelf) ?? []
    } else if (filter.block) {
      pool = byBlockMap.get(filter.block) ?? []
    } else if (filter.group) {
      pool = byGroupMap.get(filter.group) ?? []
    } else if (filter.domain) {
      pool = byDomainMap.get(filter.domain) ?? []
    }

    const out: Array<WordEntry> = []
    for (const entry of pool) {
      if (filter.group && entry.group !== filter.group) continue
      if (filter.domain && entry.domain !== filter.domain) continue
      if (filter.block && readWordBlock(entry.code) !== filter.block) continue
      if (filter.shelf && readWordShelf(entry.code) !== filter.shelf) continue
      if (q) {
        const hit =
          entry.code.includes(q) ||
          entry.name.toLowerCase().includes(q) ||
          entry.domain.toLowerCase().includes(q) ||
          (entry.tune?.toLowerCase().includes(q) ?? false) ||
          entry.note.toLowerCase().includes(q)
        if (!hit) continue
      }
      out.push(entry)
      if (out.length >= limit) break
    }
    return out
  }

  return {
    words,
    kinds,
    aliases,
    compounds,
    stats: {
      allocated: words.length,
      capacity: WORD_SPACE,
      free: WORD_SPACE - words.length,
      byGroup: byGroupCounts,
      byBlock: byBlockCounts,
      domains,
    },
    byCode: code => codeMap.get(code),
    byName: name => nameMap.get(name),
    byTune: tune => tuneMap.get(tune),
    byAlias: alias => aliasMap.get(alias),
    byCompound: name => compoundMap.get(name),
    resolve(name) {
      const key = name.trim().toLowerCase()
      const base = nameMap.get(key)
      if (base) return { kind: 'base', entry: base }
      const alias = aliasMap.get(key)
      if (alias) {
        const target = nameMap.get(alias.target)
        if (target) return { kind: 'alias', alias, entry: target }
      }
      const compound = compoundMap.get(key)
      if (compound) return { kind: 'compound', compound }
      return undefined
    },
    kindByName: name => kindMap.get(name),
    byGroup: group => byGroupMap.get(group) ?? [],
    byDomain: domain => byDomainMap.get(domain) ?? [],
    byBlock: block => byBlockMap.get(block) ?? [],
    byShelf: shelf => byShelfMap.get(shelf) ?? [],
    detectSurface,
    translate,
    inspect,
    search,
  }
}

export { BLOCK_SIZE, canonical }
