/**
 * `@cluesurf/code`: three-letter base-16 concept notation, composition
 * grammar, derivation operators, and runtime catalog.
 *
 * Pure TypeScript with zero `node:fs` runtime calls so it runs identically
 * in Node, browsers, and Cloudflare Workers.
 */

import ALIAS_DATA from '#/base/word/alias.json' with { type: 'json' }
import BASE_DATA from '#/base/word/base.json' with { type: 'json' }
import COMPOUND_DATA from '#/base/word/compound.json' with { type: 'json' }
import KIND_DATA from '#/base/word/kind.json' with { type: 'json' }
import {
  type AliasEntry,
  type CodeCatalog,
  type CompoundEntry,
  type InspectLeaf,
  type InspectResult,
  type KindEntry,
  type ResolvedConcept,
  type SearchFilter,
  type Surface,
  type TranslateResult,
  type WordEntry,
  type WordGroup,
  createCatalog,
} from '#/code/catalog'

export {
  BLOCK_SIZE,
  CODE,
  SHELF_SIZE,
  SIZE,
  STRUCTURE,
  STRUCTURE_BLOCK,
  WORD_FIRST,
  WORD_LAST,
  WORD_SPACE,
  WORD_WIDTH,
  blockStart,
  compareWord,
  eachWordInBlock,
  findStrayLetters,
  isWord,
  makeWord,
  readWord,
  readWordBlock,
  readWordShelf,
} from '#/code/word'

export {
  APPLY,
  DEPTH,
  JOINERS,
  LEVELS,
  LEVEL_ROLE,
  LOOSE,
  MARKS,
  MEDIUM,
  OPEN,
  SHUT,
  STYLE,
  TIGHT,
  WORD,
  apply,
  canonical,
  checkCode,
  checkLegacyCode,
  checkName,
  checkTune,
  checkWord,
  countScopes,
  isCanonical,
  join,
  leaf,
  mapLeaves,
  parse,
  readApplications,
  readDepth,
  readPhraseDepth,
  readUses,
  same,
  samePhrase,
  serialize,
  show,
  showPhrase,
  type Check,
  type Level,
  type Node,
  type Phrase,
  type Role,
  type Style,
  type Use,
} from '#/code/join'

export {
  AFFIX,
  eachAffixForm,
  readAffix,
  type Affix,
  type Join,
} from '#/code/affix'

export {
  COMPARISON,
  PREFIX,
  readPrefix,
  type Family,
  type Prefix,
} from '#/code/prefix'

export {
  createCatalog,
  type AliasEntry,
  type CodeCatalog,
  type CompoundEntry,
  type InspectLeaf,
  type InspectResult,
  type KindEntry,
  type ResolvedConcept,
  type SearchFilter,
  type Surface,
  type TranslateResult,
  type WordEntry,
  type WordGroup,
}

/** Preloaded runtime catalog of the canonical 3-letter 4,096 Code space. */
export const catalog: CodeCatalog = createCatalog({
  words: BASE_DATA as ReadonlyArray<WordEntry>,
  kinds: KIND_DATA as ReadonlyArray<KindEntry>,
  aliases: ALIAS_DATA as ReadonlyArray<AliasEntry>,
  compounds: COMPOUND_DATA as ReadonlyArray<CompoundEntry>,
})
