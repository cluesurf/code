import { describe, expect, test } from 'vitest'
import { AFFIX, readAffix } from '#/code/affix'
import { createCatalog } from '#/code/catalog'
import { catalog } from '#/code/index'
import { COMPARISON, PREFIX, readPrefix } from '#/code/prefix'
import { checkWordSpace } from '#/make/check-word'
import {
  BLOCK_SIZE,
  CODE,
  SHELF_SIZE,
  SIZE,
  WORD_FIRST,
  WORD_LAST,
  WORD_SPACE,
  WORD_WIDTH,
  blockStart,
  compareWord,
  eachWordInBlock,
  isWord,
  makeWord,
  readWord,
  readWordBlock,
  readWordShelf,
} from '#/code/word'

describe('three-letter word space', () => {
  test('dimensions and bounds are exact', () => {
    expect(SIZE).toBe(16)
    expect(WORD_WIDTH).toBe(3)
    expect(WORD_SPACE).toBe(4096)
    expect(BLOCK_SIZE).toBe(256)
    expect(SHELF_SIZE).toBe(16)
    expect(WORD_FIRST).toBe('mmm')
    expect(WORD_LAST).toBe('rrr')
    expect(readWord(WORD_FIRST)).toBe(0)
    expect(readWord(WORD_LAST)).toBe(4095)
  })

  test('round trips every single word in 0..4095', () => {
    for (let n = 0; n < WORD_SPACE; n++) {
      const w = makeWord(n)
      expect(isWord(w)).toBe(true)
      expect(readWord(w)).toBe(n)
    }
  })

  test('compareWord orders strictly by hex digit value, never ASCII order', () => {
    // `m` is 0 and `b` is 3, so `mmm` < `bbb` numerically even though 'b' < 'm' in ASCII.
    expect(compareWord('mmm', 'bbb')).toBeLessThan(0)
    expect(compareWord('bbb', 'mmm')).toBeGreaterThan(0)
    expect(compareWord('mnd', 'mnd')).toBe(0)

    const sample = ['rrr', 'bbb', 'nmm', 'mmm', 'mrr']
    sample.sort(compareWord)
    expect(sample).toEqual(['mmm', 'mrr', 'nmm', 'bbb', 'rrr'])
  })

  test('block helpers match code prefixes', () => {
    expect(blockStart('m')).toBe(0)
    expect(blockStart('n')).toBe(256)
    expect(blockStart('r')).toBe(15 * 256)
    expect(readWordBlock('lcw')).toBe('l')
    expect(readWordShelf('lcw')).toBe('lc')
    const mBlock = eachWordInBlock('m')
    expect(mBlock).toHaveLength(256)
    expect(mBlock[0]).toBe('mmm')
    expect(mBlock[255]).toBe('mrr')
  })

  test('rejects invalid three-letter words', () => {
    expect(isWord('mm')).toBe(false)
    expect(isWord('mmmm')).toBe(false)
    expect(isWord('mma')).toBe(false)
    expect(isWord('MMM')).toBe(false)
    expect(() => readWord('mma')).toThrow()
    expect(() => makeWord(-1)).toThrow()
    expect(() => makeWord(4096)).toThrow()
  })
})

describe('affix and prefix tables', () => {
  test('every prefix and comparison form is retrievable', () => {
    for (const p of [...PREFIX, ...COMPARISON]) {
      expect(readPrefix(p.form)?.take).toBe(p.take)
    }
    expect(readPrefix('meta-')?.take).toBe('meta')
  })

  test('role-specific affix overrides win over general entries', () => {
    expect(readAffix('-al', 'V', 'N')?.take).toEqual(['act'])
    expect(readAffix('-al', 'N', 'J')?.take).toEqual(['oriented'])
    expect(readAffix('-ing', 'V', 'N')?.take).toContain('act')
    expect(readAffix('-ing', 'V', 'J')?.take).toEqual(['progress'])
    expect(readAffix('un-', 'V', 'V')?.take).toEqual(['undo'])
    expect(readAffix('un-', 'J', 'J')?.take).toEqual(['not'])
    expect(readAffix('-phobia', 'N', 'N')?.take).toEqual(['aversion'])
    expect(readAffix('-philia', 'N', 'N')?.take).toEqual(['affinity'])
    expect(AFFIX.length).toBeGreaterThan(150)
  })
})

describe('runtime catalog and translator', () => {
  const mini = createCatalog({
    words: [
      { code: 'mmm', name: 'experience', group: 'vibe', domain: 'ontology', role: '', note: 'zero', tune: 'vab' },
      { code: 'mbm', name: 'agent', group: 'kind', domain: 'role', role: '', note: 'doer', tune: 'ker' },
      { code: 'nvt', name: 'black', group: 'concept', domain: 'quality', role: 'adjective', note: '', tune: 'bul' },
      { code: 'hrs', name: 'bird', group: 'concept', domain: 'animal', role: 'noun', note: '', tune: 'fax' },
      { code: 'dtm', name: 'many', group: 'concept', domain: 'quantity', role: 'adjective', note: '', tune: 'vet' },
      { code: 'lcw', name: 'create', group: 'concept', domain: 'creation', role: 'verb', note: '', tune: 'bam' },
      { code: 'hsv', name: 'fire', group: 'concept', domain: 'phenomenon', role: 'noun', note: '', tune: 'kal' },
      { code: 'tkn', name: 'job', group: 'concept', domain: 'act', role: 'noun', note: '', tune: 'jor' },
    ],
    kinds: [
      {
        kind: 'agent',
        group: 'role',
        makes: 'thing',
        applies: ['action', 'thing'],
        gloss: 'one who does it',
        test: 'the X did it',
        examples: 'painter',
      },
    ],
  })

  test('translates seamlessly across English, Code, and Tune', () => {
    expect(mini.translate('black-bird∘many', { to: 'code' }).output).toBe('nvt-hrs∘dtm')
    expect(mini.translate('black-bird*many', { to: 'tune' }).output).toBe('bul-fax∘vet')
    expect(mini.translate('nvt-hrs∘dtm', { to: 'english' }).output).toBe('black-bird∘many')
    expect(mini.translate('bul-fax∘vet', { to: 'code' }).output).toBe('nvt-hrs∘dtm')
    expect(mini.translate('black-bird∘many', { to: 'code', style: 'ascii' }).output).toBe('nvt-hrs*dtm')
  })

  test('inspects expressions with inline contexts and ASCII aliases', () => {
    const info = mini.inspect('fire-(job).agent')
    expect(info.canonical).toBe('fire-(job)-agent')
    expect(info.ascii).toBe('fire-(job)-agent')
    expect(info.code).toBe('hsv-mbm')
    expect(info.isCanonical).toBe(false)
    expect(info.isBase).toBe(false)
    expect(info.leaves).toHaveLength(2)
    expect(info.leaves[0].context).toBe('job')
    expect(info.leaves[1].kind?.group).toBe('role')
  })

  test('searches and slices cleanly by code, name, group, and block', () => {
    expect(mini.words[0].code).toBe('mmm')
    expect(mini.byCode('lcw')?.name).toBe('create')
    expect(mini.byName('create')?.code).toBe('lcw')
    expect(mini.byTune('bam')?.name).toBe('create')
    expect(mini.search({ query: 'bir' }).map(w => w.name)).toEqual(['bird'])
    expect(mini.search({ block: 'm' }).map(w => w.name)).toEqual(['experience', 'agent'])
    expect(mini.stats.allocated).toBe(8)
    expect(mini.stats.free).toBe(4088)
  })
})

describe('canonical base/word integrity', () => {
  test('checkWordSpace passes with zero problems and zero blank fold verdicts', () => {
    const { problems, stats } = checkWordSpace()
    expect(problems).toEqual([])
    expect(stats.allocated).toBeGreaterThan(3000)
    expect(stats.allocated).toBeLessThanOrEqual(4096)
    expect(stats.foldBlank).toBe(0)
  })

  test('preloaded catalog indexes canonical structure and 4-language additions', () => {
    expect(catalog.byCode('mmm')?.name).toBe('experience')
    expect(catalog.byCode('mnm')?.name).toBe('object')
    expect(catalog.byCode('mnf')?.name).toBe('action')
    expect(catalog.byCode('mnc')?.name).toBe('manner')
    expect(catalog.byCode('mdm')?.name).toBe('zero')
    for (const word of ['create', 'tree', 'liver', 'play', 'volcano', 'logic', 'intelligence', 'motivation', 'meta', 'aversion', 'affinity']) {
      expect(catalog.byName(word)).toBeDefined()
    }
    const translated = catalog.translate('create-result', { to: 'code' })
    expect(translated.unknown).toEqual([])
    expect(catalog.translate(translated.output, { to: 'english' }).output).toBe('create-result')

    // Tune v24 spoken forms populate 1-to-1 for every Code base and preserve case (`C` = /ð/).
    expect(catalog.byName('mother')?.tune).toBe('mam')
    expect(catalog.byTune('mam')?.name).toBe('mother')
    expect(catalog.byName('father')?.tune).toBe('dad')
    expect(catalog.byName('their')?.tune).toBe('Ceft')
    expect(catalog.byTune('Ceft')?.name).toBe('their')
    expect(catalog.inspect('Ceft').english).toBe('their')
    expect(catalog.byName('doing')?.tune).toBe('reC')
    expect(catalog.byName('light_weight')?.tune).toBe('lait')
    expect(catalog.byName('right_side')?.tune).toBe('pob')
    expect(catalog.byName('trip_journey')?.tune).toBe('trip')
    expect(catalog.byName('object')?.tune).toBe('kaq')
    expect(catalog.inspect('run-vit').english).toBe('write-life')
    const personTune = catalog.byName('person')?.tune
    expect(personTune).toBeDefined()
    expect(catalog.byTune(personTune!)?.name).toBe('person')
    const toTune = catalog.translate('create-result', { to: 'tune' })
    expect(toTune.unknown).toEqual([])
    expect(catalog.translate(toTune.output, { to: 'english' }).output).toBe('create-result')

    // Non-base concepts resolve cleanly through aliases and canonical 2-4 word compounds.
    expect(catalog.resolve('cranium')).toMatchObject({ kind: 'alias', entry: { name: 'skull' } })
    expect(catalog.resolve('plait')).toMatchObject({ kind: 'alias', entry: { name: 'braid' } })
    expect(catalog.resolve('thus')).toMatchObject({ kind: 'alias', entry: { name: 'therefore' } })
    expect(catalog.resolve('eyelash')).toMatchObject({ kind: 'compound', compound: { expression: 'eye-hair' } })
    expect(catalog.resolve('oneness')).toMatchObject({ kind: 'compound', compound: { expression: 'one-nature' } })
    expect(catalog.resolve('sphincter')).toMatchObject({ kind: 'compound', compound: { expression: 'ring-muscle' } })
    expect(catalog.resolve('oak')).toMatchObject({ kind: 'base', entry: { name: 'oak' } })
    expect(catalog.resolve('acorn')).toMatchObject({ kind: 'compound', compound: { expression: 'oak-nut' } })
    expect(catalog.resolve('nonexistence')).toMatchObject({ kind: 'compound', compound: { expression: 'exist-absent' } })
    expect(catalog.resolve('being')).toMatchObject({ kind: 'compound', compound: { expression: 'exist-thing' } })
    expect(catalog.byName('bank_river')?.note).toContain('river')
    expect(catalog.byName('right_side')?.note).toContain('left')
    expect(catalog.byName('like_enjoy')?.note).toContain('pleasure')
  })
})
