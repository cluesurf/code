/**
 * Compile pedologically accurate, preposition-clean, 100% UNIQUE
 * USDA Keys to Soil Taxonomy and everyday soil Code expressions
 * built strictly from `base/word/base.json`.
 *
 *   pnpm --dir /Users/lancepollard/base/crew/cluesurf/deck/code exec tsx make/soil.ts
 *
 * Reads `/Volumes/Data/datasets/terminology-normalized/domains/soils.json`
 * (`3,082` USDA Keys to Soil Taxonomy records across order, suborder,
 * greatgroup, and subgroup) and emits:
 *   - `base/word/soil.csv`
 *
 * Two synthesis tiers (fail-closed against `base.json`, 0 collisions, 0 prepositions):
 *   1. Curated 12 official USDA Soil Orders + 26 everyday/classic pedological soil types.
 *   2. Full USDA Soil Taxonomy formative-element morpheme decoder across all
 *      12 order suffixes, 68 suborders, 83 greatgroup prefixes (+ 5 histel stems),
 *      and all 163 subgroup adjectives.
 */

import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { WordEntry } from '#/code/catalog'
import { checkName, parse } from '#/code/join'

const HERE = new URL('..', import.meta.url).pathname
const WORD = join(HERE, 'base/word')
const NORM_DIR = process.env.TERMINOLOGY_DIR || '/Volumes/Data/datasets/terminology-normalized/domains'

type NormRecord = {
  id: string
  domain: string
  subdomain?: string
  names: { en?: string; la?: string; zh?: string; ru?: string; ar?: string; sa?: string }
  aliases?: Record<string, string[]>
  properties?: Record<string, any>
  source?: string[]
}

const PREPS_AND_FUNC = new Set([
  'on', 'in', 'up', 'down', 'to', 'at', 'by', 'of', 'for', 'from', 'with',
  'out', 'off', 'over', 'under', 'after', 'before', 'between', 'through',
  'about', 'across', 'around', 'along', 'against', 'among', 'above', 'below',
  'near', 'not', 'no', 'yes', 'or', 'and', 'but', 'if', 'so', 'then', 'than',
  'as', 'all', 'any', 'some', 'each', 'every', 'other', 'same', 'very', 'too',
  'more', 'most', 'less', 'also', 'still', 'just', 'only', 'even',
])

const ALLOWED_HEADS = new Set(['soil', 'clay', 'sand', 'mud', 'ash', 'peat', 'silt'])

// Tier 1A: All 12 official USDA Soil Orders (100% seated base atoms, 100% unique)
// Tuple: [name, expression, soilCodeFallback, zhFallback, ruFallback, arFallback]
const CURATED_ORDERS: Array<[string, string, string, string, string, string]> = [
  ['gelisols', 'freeze-ice-soil', 'A', '冻土', 'криосоли', ''],
  ['histosols', 'deep-moss-soil', 'B', '有机土', 'гистосоли', 'تربة نسيجية'],
  ['spodosols', 'acid-ash-soil', 'C', '灰土', 'сподосоли', 'ترب سبودية'],
  ['andisols', 'volcano-ash-soil', 'D', '火山灰土', 'андисоли', ''],
  ['oxisols', 'red-rust-soil', 'E', '氧化土', 'оксисоли', ''],
  ['vertisols', 'deep-crack-clay-soil', 'F', '变性土', 'вертисоли', 'فيرتيصول'],
  ['aridisols', 'dry-desert-soil', 'G', '旱境土', 'аридисоли', ''],
  ['ultisols', 'old-red-clay-soil', 'H', '老成土', 'ультисоли', ''],
  ['mollisols', 'rich-dark-grass-soil', 'I', '黑沃土', 'моллисоли', ''],
  ['alfisols', 'forest-clay-soil', 'J', '淋溶土', 'альфисоли', ''],
  ['inceptisols', 'young-layer-soil', 'K', '弱育土', 'инсептисоли', ''],
  ['entisols', 'raw-new-soil', 'L', '新成土', 'энтисоли', ''],
]

// Tier 1B: Everyday and classic pedological soil types (100% seated base atoms, 100% unique)
const CURATED_COMMON: Array<[string, string, string, string]> = [
  ['loam', 'mix-sand-clay-soil', '壤土', 'суглинок'],
  ['peat', 'peat', '泥炭', 'торф'],
  ['humus', 'dark-rot-soil', '腐殖质', 'гумус'],
  ['topsoil', 'top-rich-soil', '表土', 'верхний слой почвы'],
  ['subsoil', 'lower-layer-soil', '心土', 'подпочва'],
  ['permafrost', 'deep-freeze-soil', '永久冻土', 'вечная мерзлота'],
  ['alluvium', 'river-wash-soil', '冲积土', 'аллювий'],
  ['loess', 'wind-dust-soil', '黄土', 'лёсс'],
  ['podzol', 'pale-ash-soil', '灰化土', 'подзол'],
  ['chernozem', 'deep-black-soil', '黑钙土', 'чернозём'],
  ['rendzina', 'shallow-lime-soil', '黑色石灰土', 'рендзина'],
  ['gley', 'wet-gray-clay', '潜育土', 'глей'],
  ['regolith', 'loose-rock-soil', '风化层', 'реголит'],
  ['laterite', 'iron-brick-soil', '红土', 'латерит'],
  ['terracotta', 'bake-red-clay', '陶土', 'терракота'],
  ['marl', 'lime-mud-clay', '泥灰岩', 'мергель'],
  ['silt', 'silt', '粉砂', 'ил'],
  ['caliche', 'crust-lime-soil', '钙结层土', 'каличе'],
  ['hardpan', 'dense-crust-soil', '硬磐土', 'ортштейн'],
  ['adobe', 'sun-dry-clay', '土坯粘土', 'адоб'],
  ['muck', 'black-bog-mud', '腐泥土', 'перегнойная грязь'],
  ['solonetz', 'alkali-clay-soil', '碱土', 'солонец'],
  ['solonchak', 'white-salt-soil', '盐土', 'солончак'],
  ['colluvium', 'slope-slide-soil', '坡积土', 'коллювий'],
  ['saprolite', 'decay-rock-soil', '腐岩土', 'сапролит'],
  ['till', 'glacier-drift-soil', '冰碛土', 'морена'],
]

type OrderSpec = {
  suffix: string
  orderName: string
  trait: string
  altTrait: string
  heads: string[]
}

// All 12 USDA order suffixes, longest-first where needed
const ORDER_SPECS: OrderSpec[] = [
  { suffix: 'ists', orderName: 'histosols', trait: 'moss', altTrait: 'bog', heads: ['soil'] },
  { suffix: 'ands', orderName: 'andisols', trait: 'volcano', altTrait: 'lava', heads: ['ash', 'soil'] },
  { suffix: 'erts', orderName: 'vertisols', trait: 'crack', altTrait: 'swell', heads: ['clay', 'soil'] },
  { suffix: 'ults', orderName: 'ultisols', trait: 'old', altTrait: 'acid', heads: ['clay', 'soil'] },
  { suffix: 'olls', orderName: 'mollisols', trait: 'grass', altTrait: 'rich', heads: ['soil'] },
  { suffix: 'alfs', orderName: 'alfisols', trait: 'forest', altTrait: 'wood', heads: ['clay', 'soil'] },
  { suffix: 'epts', orderName: 'inceptisols', trait: 'young', altTrait: 'layer', heads: ['soil'] },
  { suffix: 'ents', orderName: 'entisols', trait: 'raw', altTrait: 'new', heads: ['soil'] },
  { suffix: 'els', orderName: 'gelisols', trait: 'freeze', altTrait: 'ice', heads: ['soil'] },
  { suffix: 'ods', orderName: 'spodosols', trait: 'ash', altTrait: 'acid', heads: ['soil', 'ash'] },
  { suffix: 'ids', orderName: 'aridisols', trait: 'desert', altTrait: 'arid', heads: ['soil'] },
  { suffix: 'ox', orderName: 'oxisols', trait: 'rust', altTrait: 'oxide', heads: ['soil', 'clay'] },
]

type SuborderSpec = {
  order: string
  expr: string
  trait: string
  altTrait?: string
  heads?: string[]
}

// Explicit pedological specs for all 68 official USDA Suborders
const SUBORDER_SPECS: Record<string, SuborderSpec> = {
  // Gelisols (-els)
  histels: { order: 'els', expr: 'moss-freeze-soil', trait: 'moss', altTrait: 'bog' },
  orthels: { order: 'els', expr: 'plain-freeze-soil', trait: 'plain', altTrait: 'tundra' },
  turbels: { order: 'els', expr: 'twist-freeze-soil', trait: 'twist', altTrait: 'turn' },

  // Histosols (-ists)
  fibrists: { order: 'ists', expr: 'fiber-moss-soil', trait: 'fiber', altTrait: 'plant' },
  folists: { order: 'ists', expr: 'leaf-moss-soil', trait: 'leaf', altTrait: 'wood' },
  hemists: { order: 'ists', expr: 'half-moss-soil', trait: 'half', altTrait: 'damp' },
  saprists: { order: 'ists', expr: 'rot-moss-soil', trait: 'rot', altTrait: 'decay', heads: ['soil', 'mud'] },
  wassists: { order: 'ists', expr: 'water-moss-mud', trait: 'water', altTrait: 'sink', heads: ['mud', 'soil'] },

  // Spodosols (-ods)
  aquods: { order: 'ods', expr: 'wet-ash-soil', trait: 'wet', altTrait: 'damp', heads: ['soil', 'ash'] },
  cryods: { order: 'ods', expr: 'cold-ash-soil', trait: 'cold', altTrait: 'cool', heads: ['soil', 'ash'] },
  gelods: { order: 'ods', expr: 'frost-ash-soil', trait: 'frost', altTrait: 'freeze', heads: ['soil', 'ash'] },
  humods: { order: 'ods', expr: 'dark-ash-soil', trait: 'dark', altTrait: 'rot', heads: ['soil', 'ash'] },
  orthods: { order: 'ods', expr: 'plain-ash-soil', trait: 'plain', altTrait: 'acid', heads: ['soil', 'ash'] },

  // Andisols (-ands)
  aquands: { order: 'ands', expr: 'wet-volcano-ash', trait: 'wet', altTrait: 'damp', heads: ['ash', 'soil'] },
  cryands: { order: 'ands', expr: 'cold-volcano-ash', trait: 'cold', altTrait: 'cool', heads: ['ash', 'soil'] },
  gelands: { order: 'ands', expr: 'frost-volcano-ash', trait: 'frost', altTrait: 'freeze', heads: ['ash', 'soil'] },
  torrands: { order: 'ands', expr: 'arid-volcano-ash', trait: 'arid', altTrait: 'desert', heads: ['ash', 'soil'] },
  udands: { order: 'ands', expr: 'humid-volcano-ash', trait: 'humid', altTrait: 'moist', heads: ['ash', 'soil'] },
  ustands: { order: 'ands', expr: 'warm-volcano-ash', trait: 'warm', altTrait: 'burn', heads: ['ash', 'soil'] },
  vitrands: { order: 'ands', expr: 'glass-volcano-ash', trait: 'glass', altTrait: 'lava', heads: ['ash', 'soil'] },
  xerands: { order: 'ands', expr: 'dry-volcano-ash', trait: 'dry', altTrait: 'drought', heads: ['ash', 'soil'] },

  // Oxisols (-ox)
  aquox: { order: 'ox', expr: 'wet-rust-soil', trait: 'wet', altTrait: 'damp', heads: ['soil', 'clay'] },
  perox: { order: 'ox', expr: 'rain-rust-soil', trait: 'rain', altTrait: 'flood', heads: ['soil', 'clay'] },
  torrox: { order: 'ox', expr: 'arid-rust-soil', trait: 'arid', altTrait: 'desert', heads: ['soil', 'clay'] },
  udox: { order: 'ox', expr: 'humid-rust-soil', trait: 'humid', altTrait: 'moist', heads: ['soil', 'clay'] },
  ustox: { order: 'ox', expr: 'warm-rust-soil', trait: 'warm', altTrait: 'dry', heads: ['soil', 'clay'] },

  // Vertisols (-erts)
  aquerts: { order: 'erts', expr: 'wet-crack-clay', trait: 'wet', altTrait: 'damp', heads: ['clay', 'soil'] },
  cryerts: { order: 'erts', expr: 'cold-crack-clay', trait: 'cold', altTrait: 'cool', heads: ['clay', 'soil'] },
  torrerts: { order: 'erts', expr: 'arid-crack-clay', trait: 'arid', altTrait: 'desert', heads: ['clay', 'soil'] },
  uderts: { order: 'erts', expr: 'humid-crack-clay', trait: 'humid', altTrait: 'moist', heads: ['clay', 'soil'] },
  usterts: { order: 'erts', expr: 'warm-crack-clay', trait: 'warm', altTrait: 'burn', heads: ['clay', 'soil'] },
  xererts: { order: 'erts', expr: 'dry-crack-clay', trait: 'dry', altTrait: 'drought', heads: ['clay', 'soil'] },

  // Aridisols (-ids)
  argids: { order: 'ids', expr: 'arid-clay-soil', trait: 'clay', altTrait: 'layer', heads: ['soil', 'clay'] },
  calcids: { order: 'ids', expr: 'lime-desert-soil', trait: 'lime', altTrait: 'white' },
  cambids: { order: 'ids', expr: 'change-desert-soil', trait: 'change', altTrait: 'shift' },
  cryids: { order: 'ids', expr: 'cold-desert-soil', trait: 'cold', altTrait: 'cool' },
  durids: { order: 'ids', expr: 'hard-desert-soil', trait: 'hard', altTrait: 'crust' },
  gypsids: { order: 'ids', expr: 'chalk-desert-soil', trait: 'chalk', altTrait: 'pale' },
  salids: { order: 'ids', expr: 'salt-desert-soil', trait: 'salt', altTrait: 'alkali' },

  // Ultisols (-ults)
  aquults: { order: 'ults', expr: 'wet-old-clay', trait: 'wet', altTrait: 'damp', heads: ['clay', 'soil'] },
  humults: { order: 'ults', expr: 'dark-old-clay', trait: 'dark', altTrait: 'rot', heads: ['clay', 'soil'] },
  udults: { order: 'ults', expr: 'humid-old-clay', trait: 'humid', altTrait: 'moist', heads: ['clay', 'soil'] },
  ustults: { order: 'ults', expr: 'warm-old-clay', trait: 'warm', altTrait: 'burn', heads: ['clay', 'soil'] },
  xerults: { order: 'ults', expr: 'dry-old-clay', trait: 'dry', altTrait: 'drought', heads: ['clay', 'soil'] },

  // Mollisols (-olls)
  albolls: { order: 'olls', expr: 'pale-grass-soil', trait: 'pale', altTrait: 'white' },
  aquolls: { order: 'olls', expr: 'wet-grass-soil', trait: 'wet', altTrait: 'marsh' },
  cryolls: { order: 'olls', expr: 'cold-grass-soil', trait: 'cold', altTrait: 'cool' },
  gelolls: { order: 'olls', expr: 'frost-grass-soil', trait: 'frost', altTrait: 'freeze' },
  rendolls: { order: 'olls', expr: 'lime-grass-soil', trait: 'lime', altTrait: 'chalk' },
  udolls: { order: 'olls', expr: 'humid-grass-soil', trait: 'humid', altTrait: 'moist' },
  ustolls: { order: 'olls', expr: 'warm-grass-soil', trait: 'warm', altTrait: 'meadow' },
  xerolls: { order: 'olls', expr: 'dry-grass-soil', trait: 'dry', altTrait: 'drought' },

  // Alfisols (-alfs)
  aqualfs: { order: 'alfs', expr: 'wet-forest-clay', trait: 'wet', altTrait: 'damp', heads: ['clay', 'soil'] },
  cryalfs: { order: 'alfs', expr: 'cold-forest-clay', trait: 'cold', altTrait: 'cool', heads: ['clay', 'soil'] },
  udalfs: { order: 'alfs', expr: 'humid-forest-clay', trait: 'humid', altTrait: 'moist', heads: ['clay', 'soil'] },
  ustalfs: { order: 'alfs', expr: 'warm-forest-clay', trait: 'warm', altTrait: 'burn', heads: ['clay', 'soil'] },
  xeralfs: { order: 'alfs', expr: 'dry-forest-clay', trait: 'dry', altTrait: 'drought', heads: ['clay', 'soil'] },

  // Inceptisols (-epts)
  aquepts: { order: 'epts', expr: 'wet-young-soil', trait: 'wet', altTrait: 'damp', heads: ['soil', 'mud'] },
  cryepts: { order: 'epts', expr: 'cold-young-soil', trait: 'cold', altTrait: 'cool' },
  gelepts: { order: 'epts', expr: 'frost-young-soil', trait: 'frost', altTrait: 'freeze' },
  udepts: { order: 'epts', expr: 'humid-young-soil', trait: 'humid', altTrait: 'moist' },
  ustepts: { order: 'epts', expr: 'warm-young-soil', trait: 'warm', altTrait: 'burn' },
  xerepts: { order: 'epts', expr: 'dry-young-soil', trait: 'dry', altTrait: 'drought' },

  // Entisols (-ents)
  aquents: { order: 'ents', expr: 'wet-raw-mud', trait: 'wet', altTrait: 'marsh', heads: ['mud', 'soil'] },
  fluvents: { order: 'ents', expr: 'flood-river-mud', trait: 'river', altTrait: 'flood', heads: ['mud', 'soil'] },
  orthents: { order: 'ents', expr: 'plain-raw-soil', trait: 'plain', altTrait: 'new' },
  psamments: { order: 'ents', expr: 'raw-loose-sand', trait: 'loose', altTrait: 'grain', heads: ['sand', 'soil'] },
  wassents: { order: 'ents', expr: 'deep-water-mud', trait: 'water', altTrait: 'sink', heads: ['mud', 'soil'] },
}

// All 83 greatgroup prefix spellings (+ 5 histels fused prefixes) -> [primaryAtom, secondaryAtom, optionalHead]
const GREATGROUP_PREFIX: Record<string, [string, string, string?]> = {
  acr: ['extreme', 'barren'],
  acro: ['extreme', 'barren'],
  al: ['acid', 'sour'],
  alb: ['white', 'pale'],
  anhy: ['arid', 'dry'],
  aqu: ['wet', 'damp'],
  aqui: ['wet', 'damp'],
  argi: ['clay', 'dense', 'clay'],
  calci: ['lime', 'chalk'],
  cry: ['cold', 'cool'],
  cryo: ['cold', 'cool'],
  dur: ['hard', 'crust'],
  duri: ['hard', 'crust'],
  dystr: ['poor', 'lean'],
  dystro: ['poor', 'lean'],
  endo: ['deep', 'inner'],
  epi: ['upper', 'top'],
  eutr: ['fertile', 'rich'],
  eutro: ['fertile', 'rich'],
  ferr: ['iron', 'rust'],
  fluv: ['river', 'flood', 'mud'],
  fluvi: ['river', 'flood', 'mud'],
  fragi: ['brittle', 'fragile'],
  fragloss: ['brittle', 'tongue'],
  frasi: ['fresh', 'sweet'],
  fulv: ['brown', 'yellow'],
  fulvi: ['brown', 'yellow'],
  gel: ['frost', 'ice'],
  geli: ['frost', 'ice'],
  gloss: ['tongue', 'pale'],
  glosso: ['tongue', 'pale'],
  gypsi: ['chalk', 'soft'],
  hal: ['salt', 'sea'],
  hap: ['simple', 'common'],
  hapl: ['simple', 'common'],
  haplo: ['simple', 'common'],
  hist: ['moss', 'bog'],
  histo: ['moss', 'bog'],
  hum: ['dark', 'rot'],
  humi: ['dark', 'rot'],
  hydr: ['water', 'sponge'],
  hydro: ['water', 'sponge'],
  kandi: ['lean', 'fine', 'clay'],
  kanhapl: ['thin', 'lean', 'clay'],
  kanhaplo: ['thin', 'lean', 'clay'],
  luvi: ['wash', 'drain'],
  melan: ['black', 'soot'],
  melano: ['black', 'soot'],
  moll: ['soft', 'rich'],
  molli: ['soft', 'rich'],
  natr: ['alkali', 'salt'],
  natri: ['alkali', 'salt'],
  pale: ['ancient', 'old'],
  petr: ['stone', 'rock'],
  petro: ['stone', 'rock'],
  plac: ['plate', 'pan'],
  placo: ['plate', 'pan'],
  plinth: ['brick', 'iron'],
  plintho: ['brick', 'iron'],
  psamm: ['sand', 'coarse', 'sand'],
  psammo: ['sand', 'coarse', 'sand'],
  quartzi: ['silicon', 'crystal', 'sand'],
  rhod: ['red', 'rust'],
  rhodo: ['red', 'rust'],
  sal: ['salt', 'white'],
  sali: ['salt', 'white'],
  sombri: ['shade', 'shadow'],
  sphagno: ['bog', 'moss'],
  sulf: ['sulfur', 'acid'],
  sulfi: ['sulfur', 'acid'],
  sulfo: ['sulfur', 'acid'],
  torri: ['arid', 'desert'],
  ud: ['humid', 'moist'],
  udi: ['humid', 'moist'],
  umbr: ['shadow', 'dull'],
  umbri: ['shadow', 'dull'],
  ust: ['warm', 'burn'],
  usti: ['warm', 'burn'],
  verm: ['worm', 'mix'],
  vitr: ['glass', 'spark', 'ash'],
  vitri: ['glass', 'spark', 'ash'],
  xer: ['dry', 'drought'],
  xero: ['dry', 'drought'],
  // Fused histel greatgroups (fibristels, folistels, glacistels, hemistels, sapristels)
  fibr: ['fiber', 'plant'],
  fol: ['leaf', 'wood'],
  glac: ['glacier', 'ice'],
  hem: ['half', 'damp'],
  sapr: ['rot', 'decay'],
}

// Tuple: [primaryAtom, secondaryAtom, compoundPair (true when both atoms are distinct diagnostic traits), optionalHead]
type AdjSpec = [string, string, boolean, string?]

// All 163 USDA subgroup adjectives
const SUBGROUP_ADJ: Record<string, AdjSpec> = {
  abruptic: ['sharp', 'sudden', false],
  acraquoxic: ['extreme', 'wet', true],
  acrudoxic: ['extreme', 'humid', true],
  acrustoxic: ['extreme', 'warm', true],
  aeric: ['air', 'breath', false],
  albaquic: ['white', 'wet', true],
  albaquultic: ['white', 'old', true],
  albic: ['white', 'pale', false],
  alfic: ['forest', 'wood', false, 'clay'],
  alic: ['acid', 'sour', false],
  andic: ['volcano', 'lava', false, 'ash'],
  anhydritic: ['arid', 'dry', false],
  anionic: ['charge', 'metal', false],
  anthraltic: ['dig', 'mine', false],
  anthraquic: ['farm', 'flood', true],
  anthrodensic: ['dense', 'human', true],
  anthropic: ['human', 'man', false],
  anthroportic: ['carry', 'fill', true],
  aqualfic: ['wet', 'forest', true],
  aquandic: ['wet', 'volcano', true],
  aquentic: ['wet', 'raw', true],
  aqueptic: ['wet', 'young', true],
  aquertic: ['wet', 'crack', true],
  aquic: ['wet', 'damp', false],
  aquicambidic: ['wet', 'change', true],
  aquodic: ['wet', 'ash', true],
  aquollic: ['wet', 'grass', true],
  aquultic: ['wet', 'old', true],
  arenic: ['sand', 'grain', false, 'sand'],
  argiaquic: ['clay', 'wet', true],
  argic: ['clay', 'layer', false, 'clay'],
  argidic: ['clay', 'arid', true],
  argiduridic: ['clay', 'hard', true],
  aridic: ['arid', 'desert', false],
  calciargidic: ['lime', 'clay', true],
  calcic: ['lime', 'chalk', false],
  calcidic: ['lime', 'arid', true],
  cambidic: ['change', 'arid', true],
  chromic: ['bright', 'color', false],
  cumulic: ['stack', 'pile', false],
  duric: ['hard', 'crust', false],
  duridic: ['hard', 'arid', true],
  durinodic: ['lump', 'hard', true],
  dystric: ['poor', 'lean', false],
  entic: ['raw', 'new', false],
  eutric: ['fertile', 'rich', false],
  fibric: ['fiber', 'plant', false],
  fluvaquentic: ['river', 'wet', true, 'mud'],
  fluventic: ['river', 'flood', false, 'mud'],
  folistic: ['leaf', 'wood', false],
  fragiaquic: ['brittle', 'wet', true],
  fragic: ['brittle', 'fragile', false],
  glacic: ['glacier', 'ice', false],
  glossaquic: ['tongue', 'wet', true],
  glossic: ['tongue', 'pale', false],
  grossarenic: ['thick', 'sand', true, 'sand'],
  grossic: ['coarse', 'thick', false],
  gypsic: ['chalk', 'soft', false],
  halic: ['salt', 'sea', false],
  haplargidic: ['simple', 'clay', true],
  haplic: ['simple', 'common', false],
  haplocalcidic: ['simple', 'lime', true],
  haploduridic: ['simple', 'hard', true],
  haploplaggic: ['plow', 'farm', false],
  haplustandic: ['warm', 'volcano', true],
  haploxeralfic: ['dry', 'forest', true],
  haploxerandic: ['dry', 'volcano', true],
  haploxerollic: ['dry', 'grass', true],
  hemic: ['half', 'damp', false],
  histic: ['moss', 'bog', false],
  humaqueptic: ['dark', 'wet', true],
  humic: ['dark', 'rot', false],
  hydraquentic: ['water', 'raw', true, 'mud'],
  hydric: ['water', 'sponge', false],
  inceptic: ['young', 'layer', false],
  kandic: ['lean', 'fine', false, 'clay'],
  kandiudalfic: ['lean', 'humid', true],
  kandiustalfic: ['lean', 'warm', true],
  kanhaplic: ['thin', 'lean', false],
  lamellic: ['band', 'stripe', false],
  leptic: ['shallow', 'thin', false],
  limnic: ['lake', 'pond', false, 'mud'],
  lithic: ['rock', 'stone', false],
  'lithic-ruptic-entic': ['rock', 'split', true],
  mollic: ['soft', 'rich', false],
  natrargidic: ['alkali', 'clay', true],
  natric: ['alkali', 'salt', false],
  natrixeralfic: ['alkali', 'dry', true],
  nitric: ['nitrogen', 'salt', true],
  ombroaquic: ['rain', 'wet', true],
  oxic: ['rust', 'oxide', false],
  oxyaquic: ['oxygen', 'wet', true],
  pachic: ['thick', 'deep', false],
  paleargidic: ['ancient', 'clay', true],
  palexerollic: ['ancient', 'dry', true],
  petrocalcic: ['stone', 'lime', true],
  petrocalcidic: ['stone', 'arid', true],
  petroferric: ['iron', 'stone', true],
  petrogypsic: ['stone', 'chalk', true],
  petronodic: ['block', 'stone', true],
  placic: ['plate', 'pan', false],
  plinthaquic: ['brick', 'wet', true],
  plinthic: ['brick', 'iron', true],
  psammentic: ['sand', 'loose', false, 'sand'],
  rendollic: ['lime', 'grass', true],
  rhodic: ['red', 'rust', false],
  ruptic: ['split', 'break', false],
  'ruptic-alfic': ['split', 'forest', true],
  'ruptic-entic': ['split', 'raw', true],
  'ruptic-histic': ['split', 'moss', true],
  'ruptic-inceptic': ['split', 'young', true],
  'ruptic-lithic': ['split', 'rock', true],
  'ruptic-ultic': ['split', 'old', true],
  salic: ['salt', 'white', false],
  salidic: ['salt', 'arid', true],
  sapric: ['rot', 'decay', false],
  sodic: ['alkali', 'bitter', false],
  sombric: ['shade', 'shadow', false],
  sphagnic: ['bog', 'moss', false],
  spodic: ['ash', 'acid', false, 'ash'],
  sulfaqueptic: ['sulfur', 'wet', true],
  sulfic: ['sulfur', 'sour', false],
  sulfuric: ['sulfur', 'acid', true],
  terric: ['earth', 'ground', false],
  thaptic: ['bury', 'cover', false],
  'thapto-histic': ['bury', 'moss', true],
  torrertic: ['arid', 'crack', true],
  torrifluventic: ['arid', 'river', true],
  torriorthentic: ['arid', 'raw', true],
  torripsammentic: ['arid', 'sand', true, 'sand'],
  torroxic: ['arid', 'rust', true],
  turbic: ['twist', 'turn', false],
  typic: ['true', 'main', false],
  udandic: ['humid', 'volcano', true],
  udertic: ['humid', 'crack', true],
  udic: ['humid', 'moist', false],
  udifluventic: ['humid', 'river', true],
  udollic: ['humid', 'grass', true],
  udorthentic: ['humid', 'raw', true],
  udoxic: ['humid', 'rust', true],
  ultic: ['old', 'acid', false, 'clay'],
  umbric: ['shadow', 'dull', false],
  ustalfic: ['warm', 'forest', true],
  ustandic: ['warm', 'volcano', true],
  ustertic: ['warm', 'crack', true],
  ustic: ['warm', 'burn', false],
  ustifluventic: ['warm', 'river', true],
  ustivitrandic: ['warm', 'glass', true],
  ustollic: ['warm', 'grass', true],
  ustoxic: ['warm', 'rust', true],
  vermic: ['worm', 'mix', false],
  vertic: ['crack', 'swell', false, 'clay'],
  vitrandic: ['glass', 'volcano', true, 'ash'],
  vitric: ['glass', 'spark', false, 'ash'],
  vitritorrandic: ['glass', 'arid', true],
  vitrixerandic: ['glass', 'dry', true],
  xanthic: ['yellow', 'gold', false],
  xeralfic: ['dry', 'forest', true],
  xereptic: ['dry', 'young', true],
  xerertic: ['dry', 'crack', true],
  xeric: ['dry', 'drought', false],
  xerofluventic: ['dry', 'river', true],
  xerollic: ['dry', 'grass', true],
}

function csvCell(s: string): string {
  const v = s ?? ''
  if (v.includes(',') || v.includes('"') || v.includes('\n')) {
    return '"' + v.replace(/"/g, '""') + '"'
  }
  return v
}

function cleanArabic(raw?: string, fallback?: string): string {
  const v = (raw || '').trim()
  // Ignore raw English placeholders in upstream Arabic field
  if (v && /[\u0600-\u06FF]/.test(v)) return v
  return fallback || ''
}

function collapseLeaves(raw: string[], maxLen = 4): string[] {
  const out: string[] = []
  for (const w of raw) {
    if (!w || PREPS_AND_FUNC.has(w)) continue
    if (out.includes(w)) continue
    out.push(w)
  }
  if (out.length <= maxLen) return out
  // Preserve concrete head at the end and first (maxLen - 1) modifiers
  return [...out.slice(0, maxLen - 1), out[out.length - 1]]
}

type DecodedGreatgroup = {
  ggName: string
  ggPrefix: string
  ggAtom: string
  ggAlt: string
  ggHead?: string
  suborderName: string
  suborder: SuborderSpec
  order: OrderSpec
}

const ORDER_BY_SUFFIX = new Map(ORDER_SPECS.map(o => [o.suffix, o]))
const SORTED_SUBORDERS = Object.keys(SUBORDER_SPECS).sort((a, b) => b.length - a.length)

function decodeGreatgroup(ggName: string): DecodedGreatgroup | null {
  // Handle the 5 fused histels greatgroups (fibristels, folistels, glacistels, hemistels, sapristels)
  if (ggName.endsWith('istels') && ggName !== 'histels') {
    const stem = ggName.slice(0, ggName.length - 'istels'.length)
    const gp = GREATGROUP_PREFIX[stem]
    if (!gp) return null
    const suborder = SUBORDER_SPECS.histels
    const order = ORDER_BY_SUFFIX.get('els')!
    return {
      ggName,
      ggPrefix: stem,
      ggAtom: gp[0],
      ggAlt: gp[1],
      ggHead: gp[2],
      suborderName: 'histels',
      suborder,
      order,
    }
  }

  for (const soName of SORTED_SUBORDERS) {
    if (ggName.endsWith(soName) && ggName.length > soName.length) {
      const prefix = ggName.slice(0, ggName.length - soName.length)
      const gp = GREATGROUP_PREFIX[prefix]
      if (!gp) return null
      const suborder = SUBORDER_SPECS[soName]
      const order = ORDER_BY_SUFFIX.get(suborder.order)!
      return {
        ggName,
        ggPrefix: prefix,
        ggAtom: gp[0],
        ggAlt: gp[1],
        ggHead: gp[2],
        suborderName: soName,
        suborder,
        order,
      }
    }
  }
  return null
}

function allowedHeadsFor(dec: DecodedGreatgroup, extraHeads: Array<string | undefined>): string[] {
  const out: string[] = []
  const push = (h?: string) => {
    if (h && ALLOWED_HEADS.has(h) && !out.includes(h)) out.push(h)
  }
  // Keep the soil's own suborder and order concrete head first so intergrades stay faithful
  if (dec.suborder.heads) {
    for (const h of dec.suborder.heads) push(h)
  }
  for (const h of dec.order.heads) push(h)
  if (dec.ggHead) push(dec.ggHead)
  for (const h of extraHeads) push(h)
  push('soil')
  return out
}

function pickCandidate(
  candidates: string[][],
  heads: string[],
  seated: Set<string>,
  claimed: Set<string>,
): string[] | null {
  for (const h of heads) {
    for (const mods of candidates) {
      const leaves = collapseLeaves([...mods, h], 4)
      if (leaves.length < 2 || leaves.length > 4) continue
      if (!ALLOWED_HEADS.has(leaves[leaves.length - 1])) continue
      if (leaves.some(l => !seated.has(l) || PREPS_AND_FUNC.has(l))) continue
      const expr = leaves.join('-')
      if (!claimed.has(expr)) return leaves
    }
  }
  return null
}

function synthesizeGreatgroup(
  ggName: string,
  seated: Set<string>,
  claimed: Set<string>,
): string[] | null {
  const dec = decodeGreatgroup(ggName)
  if (!dec) return null

  const g1 = dec.ggAtom
  const g2 = dec.ggAlt
  const s1 = dec.suborder.trait
  const s2 = dec.suborder.altTrait || s1
  const o1 = dec.order.trait
  const o2 = dec.order.altTrait
  const heads = allowedHeadsFor(dec, [])

  const candidates: string[][] = [
    // Primary 3-modifier (4w): greatgroup + suborder + order
    [g1, s1, o1],
    // Concise 2-modifier (3w) when head carries order identity
    [g1, s1],
    [g1, o1],
    // Pedological facet alternatives on collision
    [g1, s1, o2],
    [g1, s2, o1],
    [g2, s1, o1],
    [g1, s2, o2],
    [g2, s2, o1],
    [g2, s1, o2],
    [g2, s2, o2],
  ]

  return pickCandidate(candidates, heads, seated, claimed)
}

function synthesizeSubgroup(
  fullName: string,
  seated: Set<string>,
  claimed: Set<string>,
): string[] | null {
  const parts = fullName.trim().toLowerCase().split(/\s+/).filter(Boolean)
  if (parts.length < 2) return null

  const ggName = parts[parts.length - 1]
  const dec = decodeGreatgroup(ggName)
  if (!dec) return null

  const adjTokens = parts.slice(0, -1)
  const decodedAdjs: AdjSpec[] = []
  for (const tok of adjTokens) {
    const hit = SUBGROUP_ADJ[tok]
    if (!hit) return null
    decodedAdjs.push(hit)
  }

  const [a1, a1Alt, a1Compound] = decodedAdjs[0]
  const a2 = decodedAdjs[1]?.[0] || ''
  const a2Alt = decodedAdjs[1]?.[1] || ''
  const a3 = decodedAdjs[2]?.[0] || ''

  const g1 = dec.ggAtom
  const g2 = dec.ggAlt
  const s1 = dec.suborder.trait
  const s2 = dec.suborder.altTrait || s1
  const o1 = dec.order.trait
  const o2 = dec.order.altTrait
  const isHaplo = g1 === 'simple'

  const extraHeads = decodedAdjs.map(a => a[3])
  const heads = allowedHeadsFor(dec, extraHeads)

  const candidates: string[][] = []
  if (a3) {
    // 3-adjective subgroup: preserve all 3 subgroup modifiers first
    candidates.push(
      [a1, a2, a3],
      [a1, a2, g1],
      [a1, a3, o1],
      [a1Alt, a2, a3],
      [a1, a2Alt, a3],
    )
  } else if (a2) {
    // 2-adjective subgroup: both subgroup modifiers + diagnostic taxon anchor
    if (isHaplo) {
      candidates.push(
        [a1, a2, s1],
        [a1, a2, o1],
        [a1, a2, o2],
        [a1, a2, s2],
        [a1, a2, g1],
      )
    } else {
      candidates.push(
        [a1, a2, g1],
        [a1, a2, s1],
        [a1, a2, o1],
        [a1, a2, o2],
        [a1, a2, s2],
        [a1, a2, g2],
      )
    }
    candidates.push(
      [a1Alt, a2, g1],
      [a1Alt, a2, s1],
      [a1Alt, a2, o1],
      [a1, a2Alt, g1],
      [a1, a2Alt, s1],
      [a1, a2Alt, o1],
      [a1Alt, a2Alt, o1],
      [a1Alt, a2Alt, s1],
      [a1Alt, a2Alt, g1],
      [a1, a2],
    )
  } else {
    // 1-adjective subgroup
    if (a1Compound) {
      // Compound intergrade (e.g. petrocalcic = stone+lime, aquertic = wet+crack): keep both traits first!
      if (isHaplo) {
        candidates.push(
          [a1, a1Alt, o1],
          [a1, a1Alt, s1],
          [a1, a1Alt, o2],
          [a1, a1Alt, s2],
          [a1, s1, o1],
          [a1, a1Alt, g1],
        )
      } else {
        candidates.push(
          [a1, a1Alt, g1],
          [a1, a1Alt, o1],
          [a1, a1Alt, s1],
          [a1, a1Alt, o2],
          [a1, a1Alt, s2],
          [a1, a1Alt, g2],
        )
      }
    }
    if (isHaplo) {
      // Deprioritize filler `simple` (hapl-) in favor of suborder + order diagnostic traits
      candidates.push(
        [a1, s1, o1],
        [a1, s1, o2],
        [a1, s2, o1],
        [a1, s2, o2],
        [a1, g1, s1],
        [a1, g1, o1],
        [a1, g1, o2],
        [a1, g1, s2],
        [a1Alt, s1, o1],
        [a1Alt, s1, o2],
        [a1Alt, s2, o1],
        [a1Alt, g1, s1],
        [a1Alt, g1, o1],
        [a1Alt, g1, o2],
        [a1Alt, g2, s1],
        [a1Alt, g2, o1],
        [a1, g2, s1],
        [a1, g2, o1],
        [a1, g2, o2],
        [a1Alt, s2, o2],
        [a1Alt, g2, s2],
        [a1Alt, g2, o2],
      )
    } else {
      candidates.push(
        [a1, g1, s1],
        [a1, g1, o1],
        [a1, s1, o1],
        [a1, g1, o2],
        [a1, s1, o2],
        [a1, g1, s2],
        [a1, s2, o1],
        [a1, g2, s1],
        [a1, g2, o1],
        [a1Alt, g1, s1],
        [a1Alt, g1, o1],
        [a1Alt, s1, o1],
        [a1, g2, o2],
        [a1, s2, o2],
        [a1Alt, g1, o2],
        [a1Alt, s1, o2],
        [a1Alt, g2, o1],
        [a1Alt, s2, o1],
        [a1Alt, g2, s1],
        [a1Alt, g2, s2],
        [a1Alt, s2, o2],
        [a1Alt, g2, o2],
      )
    }
  }

  return pickCandidate(candidates, heads, seated, claimed)
}

function main() {
  const baseJson: WordEntry[] = JSON.parse(readFileSync(join(WORD, 'base.json'), 'utf8'))
  const seated = new Set(baseJson.map(e => e.name))
  const codeByName = new Map(baseJson.map(e => [e.name, e.code]))

  // Fail-closed validation of every lookup table leaf before processing records
  for (const o of ORDER_SPECS) {
    for (const atom of [o.trait, o.altTrait, ...o.heads]) {
      if (!seated.has(atom)) throw new Error(`Unseated atom "${atom}" in ORDER_SPECS:${o.orderName}`)
      if (PREPS_AND_FUNC.has(atom)) throw new Error(`Preposition "${atom}" in ORDER_SPECS:${o.orderName}`)
    }
  }
  for (const [k, s] of Object.entries(SUBORDER_SPECS)) {
    for (const atom of [s.trait, s.altTrait, ...(s.heads || [])]) {
      if (!atom) continue
      if (!seated.has(atom)) throw new Error(`Unseated atom "${atom}" in SUBORDER_SPECS:${k}`)
      if (PREPS_AND_FUNC.has(atom)) throw new Error(`Preposition "${atom}" in SUBORDER_SPECS:${k}`)
    }
  }
  for (const [k, [a, b, h]] of Object.entries(GREATGROUP_PREFIX)) {
    for (const atom of [a, b, h]) {
      if (!atom) continue
      if (!seated.has(atom)) throw new Error(`Unseated atom "${atom}" in GREATGROUP_PREFIX:${k}`)
      if (PREPS_AND_FUNC.has(atom)) throw new Error(`Preposition "${atom}" in GREATGROUP_PREFIX:${k}`)
    }
  }
  for (const [k, [a, b, _cmp, h]] of Object.entries(SUBGROUP_ADJ)) {
    for (const atom of [a, b, h]) {
      if (!atom) continue
      if (!seated.has(atom)) throw new Error(`Unseated atom "${atom}" in SUBGROUP_ADJ:${k}`)
      if (PREPS_AND_FUNC.has(atom)) throw new Error(`Preposition "${atom}" in SUBGROUP_ADJ:${k}`)
    }
  }

  const claimed = new Set<string>()
  const validateExpr = (label: string, expr: string): string[] => {
    const leaves = expr.split('-')
    const minLen = leaves.length === 1 && seated.has(expr) ? 1 : 2
    if (leaves.length < minLen || leaves.length > 4) {
      throw new Error(`Invalid length for ${label}: ${expr}`)
    }
    const head = leaves[leaves.length - 1]
    if (!ALLOWED_HEADS.has(head)) {
      throw new Error(`Invalid head "${head}" for ${label}: ${expr}`)
    }
    for (const l of leaves) {
      if (!seated.has(l)) throw new Error(`Unseated leaf "${l}" in ${label}: ${expr}`)
      if (PREPS_AND_FUNC.has(l)) throw new Error(`Preposition/function word "${l}" in ${label}: ${expr}`)
      const err = checkName(l)
      if (err) throw new Error(`checkName failed for ${label} leaf "${l}": ${err}`)
    }
    parse(expr)
    if (claimed.has(expr)) throw new Error(`Duplicate expression "${expr}" on ${label}`)
    return leaves
  }

  const soilsPath = join(NORM_DIR, 'soils.json')
  const normSoils: NormRecord[] = existsSync(soilsPath) ? JSON.parse(readFileSync(soilsPath, 'utf8')) : []

  const normByEn = new Map<string, NormRecord>()
  for (const r of normSoils) {
    const k = (r.names?.en || '').toLowerCase().trim()
    if (k && !normByEn.has(k)) normByEn.set(k, r)
  }

  type SoilOut = {
    name: string
    level: string
    soilCode: string
    chinese: string
    russian: string
    arabic: string
    expression: string
    code: string
    source: string
  }

  const rows: SoilOut[] = []
  const seenName = new Set<string>()

  const pushRow = (row: Omit<SoilOut, 'code'>, leaves: string[]) => {
    const expr = leaves.join('-')
    validateExpr(row.name, expr)
    claimed.add(expr)
    seenName.add(row.name.toLowerCase())
    rows.push({
      ...row,
      expression: expr,
      code: leaves.map(l => codeByName.get(l)!).join('-'),
    })
  }

  // ---- Tier 1A: All 12 official USDA Soil Orders ----
  for (const [name, expr, codeFallback, zhFallback, ruFallback, arFallback] of CURATED_ORDERS) {
    const leaves = expr.split('-')
    const hit = normByEn.get(name.toLowerCase())
    pushRow(
      {
        name,
        level: 'order',
        soilCode: hit?.properties?.soil_code || codeFallback,
        chinese: hit?.names?.zh || zhFallback,
        russian: hit?.names?.ru || ruFallback,
        arabic: cleanArabic(hit?.names?.ar, arFallback),
        expression: expr,
        source: 'curated-order',
      },
      leaves,
    )
  }

  // ---- Tier 1B: Everyday and classic soil types ----
  for (const [name, expr, zhFallback, ruFallback] of CURATED_COMMON) {
    const leaves = expr.split('-')
    const hit = normByEn.get(name.toLowerCase())
    pushRow(
      {
        name,
        level: 'common',
        soilCode: hit?.properties?.soil_code || '',
        chinese: hit?.names?.zh || zhFallback,
        russian: hit?.names?.ru || ruFallback,
        arabic: cleanArabic(hit?.names?.ar, ''),
        expression: expr,
        source: 'curated-common',
      },
      leaves,
    )
  }

  // ---- Tier 2A: All 68 USDA Suborders ----
  const suborderRecs = normSoils
    .filter(r => r.subdomain === 'suborder')
    .sort((a, b) => (a.properties?.soil_code || '').localeCompare(b.properties?.soil_code || '') || (a.names?.en || '').localeCompare(b.names?.en || ''))

  for (const rec of suborderRecs) {
    const name = (rec.names?.en || '').trim().toLowerCase()
    if (!name || seenName.has(name)) continue
    const spec = SUBORDER_SPECS[name]
    if (!spec) throw new Error(`Missing SUBORDER_SPECS entry for ${name}`)
    const leaves = spec.expr.split('-')
    pushRow(
      {
        name,
        level: 'suborder',
        soilCode: rec.properties?.soil_code || '',
        chinese: rec.names?.zh || '',
        russian: rec.names?.ru || '',
        arabic: cleanArabic(rec.names?.ar, ''),
        expression: spec.expr,
        source: 'usda-suborder',
      },
      leaves,
    )
  }

  // ---- Tier 2B: All 337 USDA Greatgroups ----
  const greatgroupRecs = normSoils
    .filter(r => r.subdomain === 'greatgroup')
    .sort((a, b) => (a.properties?.soil_code || '').localeCompare(b.properties?.soil_code || '') || (a.names?.en || '').localeCompare(b.names?.en || ''))

  let ggSkipped = 0
  for (const rec of greatgroupRecs) {
    const name = (rec.names?.en || '').trim().toLowerCase()
    if (!name || seenName.has(name)) continue
    const leaves = synthesizeGreatgroup(name, seated, claimed)
    if (!leaves) {
      ggSkipped++
      continue
    }
    pushRow(
      {
        name,
        level: 'greatgroup',
        soilCode: rec.properties?.soil_code || '',
        chinese: rec.names?.zh || '',
        russian: rec.names?.ru || '',
        arabic: cleanArabic(rec.names?.ar, ''),
        expression: leaves.join('-'),
        source: 'usda-greatgroup',
      },
      leaves,
    )
  }

  // ---- Tier 2C: USDA Subgroups (2,665) ----
  // Prioritize 1-adjective diagnostic subgroups, then typic, then 2-adjective, then 3-adjective
  const subgroupRecs = normSoils
    .filter(r => r.subdomain === 'subgroup')
    .sort((a, b) => {
      const an = (a.names?.en || '').trim().toLowerCase()
      const bn = (b.names?.en || '').trim().toLowerCase()
      const ap = an.split(/\s+/)
      const bp = bn.split(/\s+/)
      const aTypic = ap[0] === 'typic' ? 1 : 0
      const bTypic = bp[0] === 'typic' ? 1 : 0
      if (ap.length !== bp.length) return ap.length - bp.length
      if (aTypic !== bTypic) return aTypic - bTypic
      return (a.properties?.soil_code || '').localeCompare(b.properties?.soil_code || '') || an.localeCompare(bn)
    })

  let sgSkipped = 0
  for (const rec of subgroupRecs) {
    const name = (rec.names?.en || '').trim().toLowerCase()
    if (!name || seenName.has(name)) continue
    const leaves = synthesizeSubgroup(name, seated, claimed)
    if (!leaves) {
      sgSkipped++
      continue
    }
    pushRow(
      {
        name,
        level: 'subgroup',
        soilCode: rec.properties?.soil_code || '',
        chinese: rec.names?.zh || '',
        russian: rec.names?.ru || '',
        arabic: cleanArabic(rec.names?.ar, ''),
        expression: leaves.join('-'),
        source: 'usda-subgroup',
      },
      leaves,
    )
  }

  // Write base/word/soil.csv
  const csvLines = ['name,level,soil_code,chinese,russian,arabic,expression,code,source']
  for (const r of rows) {
    csvLines.push(
      [r.name, r.level, r.soilCode, r.chinese, r.russian, r.arabic, r.expression, r.code, r.source]
        .map(csvCell)
        .join(','),
    )
  }
  writeFileSync(join(WORD, 'soil.csv'), csvLines.join('\n') + '\n', 'utf8')

  const byLevel: Record<string, number> = {}
  const bySource: Record<string, number> = {}
  for (const r of rows) {
    byLevel[r.level] = (byLevel[r.level] || 0) + 1
    bySource[r.source] = (bySource[r.source] || 0) + 1
  }

  console.log(`soil.csv     ${rows.length} unique soil classes`, byLevel)
  console.log(`sources     `, bySource)
  console.log(`skipped      greatgroup=${ggSkipped}, subgroup=${sgSkipped}`)
  console.log(`TOTAL        ${claimed.size} 100% unique, 0-collision, 0-preposition soil expressions`)
}

main()
