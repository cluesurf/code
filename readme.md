<br/>
<br/>
<br/>
<br/>
<br/>
<br/>

<p align='center'>
  <img src='https://github.com/cluesurf/code/blob/make/view/code.svg?raw=true' height='222'/>
</p>

<h3 align='center'>code</h3>
<p align='center'>
  <b>C</b>onceptual <b>O</b>ntology for <b>D</b>iscrete <b>E</b>ncoding
</p>

<br/>
<br/>
<br/>

## Introduction

**Code** (**C**onceptual **O**ntology for **D**iscrete **E**ncoding) is a notation for concepts. Not a language for speaking, which is what [Tune](https://github.com/cluesurf/tune) is for. Code is the layer underneath: a compact, uniform, machine-first way of naming a concept, which Tune is derived from and maps back onto.

A base concept in Code is **three letters**, always, drawn from an alphabet of **sixteen consonants**. That is the entire atomic format. There is no prefix, no suffix, no variable length, and no escape hatch.

```text
mmm   experience
mmc   link
mbm   act
mbr   agent
wbd   create
xmb   tree
```

The whole base space is `16^3`, which is **4,096 base concepts**, and there will never be a 4,097th. Everything beyond those 4,096 is built by composing bases head-final.

## A base is a vibe

**This is the central claim, and everything else follows from it.** A base is not a verb and not a noun. It is a generalized experience, and it is called a **vibe**.

English cannot write one down. Take `create`. That word arrives already shaped as a verb, with a doer, a thing made, and a tense. To get at the experience itself you have to strip all of that off, and English gives you nothing to write the remainder in.

```text
create       the verb
creation     the verb plus a noun ending
creator      the verb plus a person ending
```

In Code the bare experience is the base, and the formal category or derivation kind is a separate three-letter word placed after it as the head.

```text
wbd          create, the bare vibe, no category claimed
wbd-mnf      create-action
wbd-mnm      create-object
wbd-mbn      create-process
wbd-mbb      create-result
wbd-mbt      create-product
wbd-mbr      create-agent
```

Saying a category is optional. A base word alone names the concept with no claim made about its category, which is the normal case. Once the base is bare, "what kind of thing is the noun" becomes a real question with 134 explicit answers instead of an ambiguous English suffix.

Longer, in [note/vibe.md](note/vibe.md) and [note/category.md](note/category.md).

## Why three letters

The ceiling is the feature. Working languages converge in the same range: Chinese basic literacy runs around 3,500 characters and Semitic languages run on 2,000 to 3,500 three-consonant roots. A list of 4,096 has an end. Somebody can decide to learn it and one day be done.

Three base-16 letters give five properties a variable-length name cannot:

- **Uniform width.** Every base is three consonants (12 bits, `0..4095`), so no base is quietly longer or heavier than another.
- **Canonical order.** Every consonant maps to one hex digit (`0..15`), so `compareWord` orders the whole space canonically from `mmm` (`0`) to `rrr` (`4095`).
- **Block and shelf geometry.** The first letter cuts the space into 16 blocks of 256. The first two letters cut it into 256 shelves of 16.
- **Consonants only.** A base never collides with vowel-bearing natural-language words, and vowels stay free for Tune's spoken phonology.
- **Hard design pressure.** Deciding that a concept earns one of 4,096 slots forces derived words, subclasses, and compounds to compose instead of inflating the base vocabulary.

## The alphabet

```ts
export const CODE = 'mndbtkhsfvzxcwlr'
```

Sixteen consonants, in the order that gives each one its hex digit value:

```text
m  0    t  4    f  8    c  12
n  1    k  5    v  9    w  13
d  2    h  6    z  10   l  14
b  3    s  7    x  11   r  15
```

`mmm` is `0`, `nmm` is `256`, and `rrr` is `4095`. Note that canonical numeric order (`compareWord`) follows `CODE` index order rather than ASCII alphabetical order (`m` is `0` and `b` is `3`, so `mmm` sorts before `bbb`).

## The space

```text
4,096   bases in all (16^3)
  256   per block (first letter)
   16   per shelf (first two letters)
```

Block `m` (`mmm..mrr`, 256 slots) is the **structure block**, packed contiguously with zero holes:

```text
mm     13 vibes        ontology (`mmm` = experience)
mn     16 categories   4 binary axes crossed: object/action, independent/dependent,
                       universal/particular, unit/stuff
md     16 digits       base-16 numerals (`zero`..`fifteen`)
mb..  133 kinds        derivation heads (`manner` shares `mnc` with the category)
```

The remaining fifteen blocks (`n..r`, 3,840 slots) hold ordinary base concepts packed by semantic domain in descending domain size and usage frequency. Full layout in [note/space.md](note/space.md).

## Composition

Everything outside the 4,096 bases is a **head-final chain**. The last word is the head: `black-bird` is a kind of `bird`, `create-result` is a `result` of `create`.

Seven marks give unambiguous trees with no brackets needed for ordinary depth, and every mark has both a Unicode spelling and an ASCII alias:

```text
role            unicode   ascii   example
tight join         ·        .     a·b-c
medium join        ~        ~     small-bath~room
loose join         -        -     create-result
application        ∘        *     black-bird∘many
word boundary      +        +     black-bird+fly
open scope         ⟨        [     large-⟨black-bird∘many⟩-colony
close scope        ⟩        ]     large-[black-bird*many]-colony
```

An atom can also carry an inline sense context when a single English word labels distinct bases, such as `fire-(job)-agent`. The parser accepts both spellings and the serializer writes canonical minimal forms where every join uses the weakest level its tree position allows.

Full specification in [note/join.md](note/join.md) and [note/order.md](note/order.md).

## Runtime API

`@cluesurf/code` exports a pure TypeScript runtime with zero filesystem calls, suitable for Node, browsers, and edge workers:

```ts
import { catalog, parse, serialize, compareWord } from '@cluesurf/code'

catalog.byName('create')         // { code: 'wbd', name: 'create', group: 'concept', domain: 'creation', tune: 'bam', ... }
catalog.byCode('mmm')            // { code: 'mmm', name: 'experience', group: 'vibe', tune: 'zus', ... }
catalog.byTune('xez')            // { code: 'wsk', name: 'person', group: 'concept', tune: 'xez', ... }

catalog.translate('create-result', { to: 'code' }).output   // 'wbd-mbb'
catalog.translate('wbd-mbb', { to: 'english' }).output      // 'create-result'
catalog.translate('create-result', { to: 'tune' }).output   // 'bam-seq'

catalog.inspect('large-[black-bird*many]-colony')
// -> canonical Unicode, ASCII alias, Code chain, English chain, Tune chain,
//    analytical tree, depth, scope count, and per-leaf entries

serialize(parse('small-bath~room'), 'unicode')              // 'small-bath~room'
compareWord('mmm', 'bbb')                                   // negative (0 < 819)
```

Subpath exports are also available at `@cluesurf/code/word`, `@cluesurf/code/join`, `@cluesurf/code/catalog`, `@cluesurf/code/affix`, `@cluesurf/code/prefix`, `@cluesurf/code/base.json`, and `@cluesurf/code/kind.json`.

## Files

```text
code/word.ts         three-letter base-16 encoding, compareWord, block and shelf helpers
code/join.ts         tree parser, canonical serializer, inline context, ASCII/Unicode marks
code/catalog.ts      pure runtime catalog, surface detection, English/Code/Tune translator
code/affix.ts        English affix-to-operator table
code/prefix.ts       English prefix and comparison operator table
code/index.ts        preloaded runtime catalog and public exports

base/word/english    curated base word input list
base/word/kind       134 derivation kinds with makes and applies signatures
base/word/base       canonical 4,096 allocation (.csv, .txt, .json)
base/word/derive     derived English concepts, one row per join (.csv, .txt, .json)
base/word/affix      exported affix operator table (.csv, .txt)
base/word/fold       adjudicated derivation review verdicts (.csv, .txt)

make/word.ts         allocates base/word/base.{csv,txt,json} and kind.json
make/derive.ts       derives and type-checks base/word/derive.{csv,txt,json}
make/check-word.ts   verifies uniqueness, numeric order, category axes, and fold queue
```

Every table in `base/word/` is written as both `.csv` (source of truth) and column-aligned `.txt` (human-readable mirror), plus compact `.json` where consumed at runtime. Full data reference in [base/word/readme.md](base/word/readme.md).

## Checking

```bash
pnpm word         # rebuild base/word/base.{csv,txt,json} and kind.json
pnpm derive       # rebuild or re-verify base/word/derive.{csv,txt,json}
pnpm check:word   # verify 3-letter space integrity, ordering, signatures, and fold verdicts
pnpm test         # run the full test suite
```

## Relation to Tune

**Code is the notation. Tune is the spoken language.** Both share the same underlying 4,096-concept base space and translate directly between surfaces:

```text
english   create-result
code      wbd-mbb
tune      bam-seq
```

Tune optimizes for the mouth and ear (syllable shape, vowel inflections, acoustic separation). Code optimizes for uniformity, fixed width, and structural parsing.

## Notes

- [the sixteen categories](note/category.md)
- [composition, structure and application](note/join.md)
- [order, heads, and where context lives](note/order.md)
- [how specific a base is allowed to be](note/depth.md)
- [the four thousand stems](note/stem.md)
- [a base is a vibe](note/vibe.md)
- [two trees, universal and human](note/home.md)
- [the shape of the space](note/space.md)
- [why sixteen and three](note/size.md)
- [what goes in a base](note/base.md)
- [can a letter mean something](note/sound.md)

## License

Dual licensed, because the code and the data are different kinds of thing.

**The code is [MIT](license.md#code).** Use it in anything.

**The data is [CC BY 4.0](license.md#data).** Use it in anything, including commercially, and cite where it came from.

Full text in [license.md](license.md).

## ClueSurf

Made by [ClueSurf](https://clue.surf), meditating on the universe.
