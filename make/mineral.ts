/**
 * Compile standout, geologically accurate, preposition-clean, 100% UNIQUE
 * mineral, gemstone, and rock Code expressions built strictly from
 * `base/word/base.json`.
 *
 *   pnpm mineral
 *
 * Reads `/Volumes/Data/datasets/terminology-normalized/domains/{minerals,rocks}.json`
 * and emits:
 *   - `base/word/mineral.csv`
 *   - `base/word/rock.csv`
 *
 * Three synthesis tiers (fail-closed against `base.json`, 0 collisions, 0 prepositions):
 *   1. Curated iconic gems, minerals, ores, and rocks (hand-verified physical traits).
 *   2. Property-driven mineral synthesis from IMA chemical formula, color, hardness,
 *      crystal system, Strunz class, and aligned Chinese mineral morphology.
 *   3. Compositional petrological synthesis across BGS Rock Classification (`3,677` codes)
 *      and CGI GeoSciML Simple Lithology (`en`/`zh`/`ru`).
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

// Tier 1: Iconic minerals, gemstones, and ores (100% seated base atoms, 100% unique)
const CURATED_MINERALS: Array<[string, string, string?, string?]> = [
  // Already-seated native archetypes (1w allowed ONLY for seated base atoms)
  ['amber', 'amber', '琥珀', 'C10H16O'],
  ['pearl', 'pearl', '珍珠', 'CaCO3'],
  ['sulfur', 'sulfur', '硫', 'S'],
  ['gold', 'gold', '自然金', 'Au'],
  ['silver', 'silver', '自然银', 'Ag'],
  ['copper', 'copper', '自然铜', 'Cu'],
  ['iron', 'iron', '自然铁', 'Fe'],
  ['mercury', 'mercury', '自然汞', 'Hg'],
  ['tin', 'tin', '自然锡', 'Sn'],
  ['lead', 'lead', '自然铅', 'Pb'],

  // Iconic gemstones & silica group
  ['diamond', 'hard-carbon-gem', '金刚石', 'C'],
  ['quartz', 'quartz', '石英', 'SiO2'],
  ['amethyst', 'purple-quartz', '紫水晶', 'SiO2'],
  ['citrine', 'yellow-quartz', '黄水晶', 'SiO2'],
  ['rose quartz', 'rose-quartz', '粉水晶', 'SiO2'],
  ['smoky quartz', 'smoke-quartz', '烟晶', 'SiO2'],
  ['chalcedony', 'wax-quartz', '玉髓', 'SiO2'],
  ['agate', 'stripe-quartz', '玛瑙', 'SiO2'],
  ['onyx', 'black-band-stone', '缟玛瑙', 'SiO2'],
  ['jasper', 'opaque-red-stone', '碧玉', 'SiO2'],
  ['carnelian', 'orange-quartz-gem', '红玉髓', 'SiO2'],
  ['opal', 'rain-bow-water-gem', '蛋白石', 'SiO2·nH2O'],
  ['ruby', 'red-hard-gem', '红宝石', 'Al2O3'],
  ['sapphire', 'blue-hard-gem', '蓝宝石', 'Al2O3'],
  ['corundum', 'hard-oxide-crystal', '刚玉', 'Al2O3'],
  ['emerald', 'green-clear-gem', '祖母绿', 'Be3Al2Si6O18'],
  ['aquamarine', 'sea-blue-gem', '海蓝宝石', 'Be3Al2Si6O18'],
  ['morganite', 'pink-clear-gem', '摩根石', 'Be3Al2Si6O18'],
  ['beryl', 'column-gem-crystal', '绿柱石', 'Be3Al2Si6O18'],
  ['topaz', 'gold-clear-gem', '黄玉', 'Al2SiO4(F,OH)2'],
  ['garnet', 'dark-red-gem', '石榴石', 'X3Y2(SiO4)3'],
  ['almandine', 'deep-red-iron-gem', '铁铝榴石', 'Fe3Al2(SiO4)3'],
  ['pyrope', 'fire-red-gem', '镁铝榴石', 'Mg3Al2(SiO4)3'],
  ['peridot', 'olive-green-gem', '橄榄宝石', '(Mg,Fe)2SiO4'],
  ['olivine', 'olive-lava-crystal', '橄榄石', '(Mg,Fe)2SiO4'],
  ['jade', 'tough-green-stone', '玉', ''],
  ['jadeite', 'hard-green-gem-stone', '翡翠', 'NaAlSi2O6'],
  ['nephrite', 'fiber-green-stone', '软玉', 'Ca2(Mg,Fe)5Si8O22(OH)2'],
  ['turquoise', 'sky-copper-gem', '绿松石', 'CuAl6(PO4)4(OH)8·4H2O'],
  ['lapis lazuli', 'deep-blue-stone', '青金石', ''],
  ['lazurite', 'blue-sulfur-mineral', '天蓝石', '(Na,Ca)8(AlSiO4)6(SO4,S,Cl)2'],
  ['spinel', 'bright-red-crystal', '尖晶石', 'MgAl2O4'],
  ['zircon', 'bright-heavy-gem', '锆石', 'ZrSiO4'],
  ['tourmaline', 'electric-prism-gem', '电气石', ''],
  ['alexandrite', 'shift-color-gem', '变石', 'BeAl2O4'],
  ['chrysoberyl', 'yellow-hard-gem', '金绿宝石', 'BeAl2O4'],
  ['tanzanite', 'blue-purple-gem', '坦桑石', 'Ca2Al3(SiO4)3(OH)'],
  ['kunzite', 'pale-pink-gem', '紫锂辉石', 'LiAlSi2O6'],
  ['moonstone', 'moon-glow-stone', '月光石', 'KAlSi3O8'],
  ['sunstone', 'sun-spark-stone', '日光石', ''],
  ['labradorite', 'flash-blue-stone', '拉长石', '(Ca,Na)(Al,Si)4O8'],
  ['amazonite', 'green-crust-stone', '天河石', 'KAlSi3O8'],
  ['malachite', 'green-copper-stone', '孔雀石', 'Cu2CO3(OH)2'],
  ['azurite', 'blue-copper-stone', '蓝铜矿', 'Cu3(CO3)2(OH)2'],
  ['chrysocolla', 'sea-copper-mineral', '硅孔雀石', 'Cu2H2Si2O5(OH)4'],
  ['rhodochrosite', 'rose-band-crystal', '菱锰矿', 'MnCO3'],
  ['rhodonite', 'pink-vein-stone', '蔷薇辉石', 'MnSiO3'],
  ['sodalite', 'dark-blue-mineral', '方钠石', 'Na8(Al6Si6O24)Cl2'],
  ['sugilite', 'deep-purple-stone', '舒俱来石', ''],
  ['charoite', 'swirl-purple-stone', '查罗石', ''],
  ['jet', 'black-wood-gem', '煤玉', 'C'],

  // Major rock-forming silicates & clays
  ['feldspar', 'pale-crust-mineral', '长石', ''],
  ['orthoclase', 'pink-crust-mineral', '正长石', 'KAlSi3O8'],
  ['plagioclase', 'white-crust-mineral', '斜长石', ''],
  ['albite', 'white-salt-crust-mineral', '钠长石', 'NaAlSi3O8'],
  ['anorthite', 'lime-crust-mineral', '钙长石', 'CaAl2Si2O8'],
  ['microcline', 'grid-pale-mineral', '微斜长石', 'KAlSi3O8'],
  ['mica', 'thin-sheet-mineral', '云母', ''],
  ['muscovite', 'clear-sheet-mineral', '白云母', 'KAl2(AlSi3O10)(OH)2'],
  ['biotite', 'black-sheet-mineral', '黑云母', ''],
  ['lepidolite', 'purple-sheet-mineral', '锂云母', ''],
  ['talc', 'soft-grease-mineral', '滑石', 'Mg3Si4O10(OH)2'],
  ['pyroxene', 'dark-prism-mineral', '辉石', ''],
  ['augite', 'black-lava-crystal', '普通辉石', ''],
  ['amphibole', 'dark-needle-mineral', '角闪石', ''],
  ['hornblende', 'black-needle-mineral', '普通角闪石', ''],
  ['serpentine', 'snake-skin-stone', '蛇纹石', ''],
  ['chrysotile', 'white-fiber-mineral', '温石棉', 'Mg3(Si2O5)(OH)4'],
  ['asbestos', 'fire-fiber-mineral', '石棉', ''],
  ['chlorite', 'green-flake-mineral', '绿泥石', ''],
  ['epidote', 'moss-green-crystal', '绿帘石', ''],
  ['kyanite', 'blue-blade-crystal', '蓝晶石', 'Al2SiO5'],
  ['andalusite', 'cross-prism-crystal', '红柱石', 'Al2SiO5'],
  ['sillimanite', 'white-needle-crystal', '夕线石', 'Al2SiO5'],
  ['staurolite', 'cross-brown-crystal', '十字石', ''],
  ['kaolinite', 'white-clay-mineral', '高岭石', 'Al2Si2O5(OH)4'],
  ['montmorillonite', 'swell-clay-mineral', '蒙脱石', ''],
  ['illite', 'gray-clay-mineral', '伊利石', ''],
  ['vermiculite', 'expand-flake-mineral', '蛭石', ''],
  ['zeolite', 'boil-cage-mineral', '沸石', ''],
  ['spodumene', 'pale-blade-mineral', '锂辉石', 'LiAlSi2O6'],
  ['titanite', 'wedge-brown-crystal', '榍石', 'CaTiSiO5'],
  ['wollastonite', 'white-fiber-lime-mineral', '硅灰石', 'CaSiO3'],

  // Carbonates, halides, sulfates, phosphates, borates
  ['calcite', 'clear-lime-crystal', '方解石', 'CaCO3'],
  ['aragonite', 'shell-lime-crystal', '文石', 'CaCO3'],
  ['dolomite', 'pale-lime-mineral', '白云石', 'CaMg(CO3)2'],
  ['magnesite', 'chalk-white-mineral', '菱镁矿', 'MgCO3'],
  ['siderite', 'brown-iron-lime-mineral', '菱铁矿', 'FeCO3'],
  ['smithsonite', 'crust-green-mineral', '菱锌矿', 'ZnCO3'],
  ['cerussite', 'heavy-white-lead-crystal', '白铅矿', 'PbCO3'],
  ['halite', 'rock-salt-crystal', '石盐', 'NaCl'],
  ['sylvite', 'bitter-salt-crystal', '钾盐', 'KCl'],
  ['fluorite', 'glow-color-crystal', '萤石', 'CaF2'],
  ['cryolite', 'ice-white-mineral', '冰晶石', 'Na3AlF6'],
  ['gypsum', 'soft-lime-crystal', '石膏', 'CaSO4·2H2O'],
  ['selenite', 'moon-clear-crystal', '透石膏', 'CaSO4·2H2O'],
  ['alabaster', 'white-carve-stone', '雪花石膏', 'CaSO4·2H2O'],
  ['anhydrite', 'dry-lime-crystal', '硬石膏', 'CaSO4'],
  ['barite', 'heavy-white-crystal', '重晶石', 'BaSO4'],
  ['celestine', 'pale-sky-crystal', '天青石', 'SrSO4'],
  ['anglesite', 'bright-lead-crystal', '硫酸铅矿', 'PbSO4'],
  ['apatite', 'bone-green-crystal', '磷灰石', 'Ca5(PO4)3(F,Cl,OH)'],
  ['monazite', 'brown-heavy-sand-mineral', '独居石', '(Ce,La,Nd,Th)PO4'],
  ['borax', 'white-soap-salt-crystal', '硼砂', 'Na2B4O7·10H2O'],
  ['ulexite', 'lens-fiber-crystal', '钠硼解石', 'NaCaB5O6(OH)6·5H2O'],

  // Major metal ores, oxides, sulfides, native carbon
  ['graphite', 'black-soft-carbon', '石墨', 'C'],
  ['pyrite', 'false-gold-ore', '黄铁矿', 'FeS2'],
  ['marcasite', 'pale-iron-sulfur-ore', '白铁矿', 'FeS2'],
  ['pyrrhotite', 'bronze-magnet-ore', '磁黄铁矿', 'Fe1-xS'],
  ['hematite', 'blood-iron-ore', '赤铁矿', 'Fe2O3'],
  ['magnetite', 'magnet-iron-ore', '磁铁矿', 'Fe3O4'],
  ['goethite', 'rust-brown-ore', '针铁矿', 'FeO(OH)'],
  ['limonite', 'yellow-rust-ore', '褐铁矿', ''],
  ['ilmenite', 'black-iron-sand-ore', '钛铁矿', 'FeTiO3'],
  ['chromite', 'black-hard-iron-ore', '铬铁矿', 'FeCr2O4'],
  ['galena', 'heavy-lead-ore', '方铅矿', 'PbS'],
  ['sphalerite', 'resin-sulfur-ore', '闪锌矿', 'ZnS'],
  ['cinnabar', 'red-mercury-ore', '辰砂', 'HgS'],
  ['chalcopyrite', 'yellow-copper-ore', '黄铜矿', 'CuFeS2'],
  ['bornite', 'purple-copper-ore', '斑铜矿', 'Cu5FeS4'],
  ['chalcocite', 'dark-gray-copper-ore', '辉铜矿', 'Cu2S'],
  ['covellite', 'deep-blue-copper-ore', '铜蓝', 'CuS'],
  ['cuprite', 'red-copper-ore', '赤铜矿', 'Cu2O'],
  ['cassiterite', 'black-tin-ore', '锡石', 'SnO2'],
  ['rutile', 'red-needle-oxide-crystal', '金红石', 'TiO2'],
  ['anatase', 'dark-prism-oxide-crystal', '锐钛矿', 'TiO2'],
  ['pyrolusite', 'black-soot-oxide-ore', '软锰矿', 'MnO2'],
  ['molybdenite', 'lead-gray-flake-ore', '辉钼矿', 'MoS2'],
  ['stibnite', 'blade-silver-ore', '辉锑矿', 'Sb2S3'],
  ['realgar', 'orange-poison-crystal', '雄黄', 'As4S4'],
  ['orpiment', 'yellow-poison-crystal', '雌黄', 'As2S3'],
  ['arsenopyrite', 'silver-poison-iron-ore', '毒砂', 'FeAsS'],
  ['cobaltite', 'silver-red-metal-ore', '辉钴矿', 'CoAsS'],
  ['pentlandite', 'bronze-iron-metal-ore', '镍黄铁矿', '(Fe,Ni)9S8'],
  ['wolframite', 'black-heavy-metal-ore', '黑钨矿', '(Fe,Mn)WO4'],
  ['scheelite', 'glow-heavy-white-ore', '白钨矿', 'CaWO4'],
  ['bauxite', 'red-clay-ore', '铝土矿', ''],
  ['uraninite', 'black-uranium-ore', '晶质铀矿', 'UO2'],
  ['carnotite', 'yellow-uranium-ore', '钾钒铀矿', ''],
  ['autunite', 'green-glow-uranium-crystal', '钙铀云母', ''],
  ['electrum', 'pale-gold-silver-ore', '琥珀金', 'AuAg'],
  ['platinum', 'heavy-white-rare-metal', '自然铂', 'Pt'],
  ['bismuth', 'step-prism-metal', '自然铋', 'Bi'],
  ['kamacite', 'star-iron-metal', '锥纹石', 'Fe,Ni'],
  ['taenite', 'bright-star-iron-metal', '镍纹石', 'Fe,Ni'],
]

// Tier 1: Iconic rocks & lithologies (100% seated base atoms, 100% unique)
const CURATED_ROCKS: Array<[string, string, string?]> = [
  // Already-seated rock archetypes
  ['basalt', 'basalt', '玄武岩'],
  ['coal', 'coal', '煤'],
  ['chalk', 'chalk', '白垩'],

  // Igneous rocks
  ['granite', 'granite', '花岗岩'],
  ['obsidian', 'black-lava-glass', '黑曜岩'],
  ['pumice', 'light-foam-rock', '浮石'],
  ['scoria', 'dark-bubble-rock', '火山渣'],
  ['gabbro', 'dark-coarse-rock', '辉长岩'],
  ['diorite', 'spot-gray-rock', '闪长岩'],
  ['granodiorite', 'pale-spot-crust-rock', '花岗闪长岩'],
  ['rhyolite', 'pale-lava-rock', '流纹岩'],
  ['andesite', 'gray-volcano-rock', '安山岩'],
  ['dacite', 'pale-gray-lava-rock', '英安岩'],
  ['peridotite', 'green-deep-rock', '橄榄岩'],
  ['dunite', 'pure-olive-deep-rock', '纯橄榄岩'],
  ['komatiite', 'hot-old-lava-rock', '科马提岩'],
  ['pegmatite', 'giant-crystal-rock', '伟晶岩'],
  ['aplite', 'fine-white-vein-rock', '细晶岩'],
  ['kimberlite', 'deep-pipe-rock', '金伯利岩'],
  ['syenite', 'pink-grain-rock', '正长岩'],
  ['trachyte', 'rough-pale-rock', '粗面岩'],
  ['phonolite', 'ring-sound-rock', '响岩'],
  ['anorthosite', 'white-moon-rock', '斜长岩'],
  ['diabase', 'dark-wall-lava-rock', '辉绿岩'],
  ['dolerite', 'medium-dark-lava-rock', '粗玄岩'],
  ['carbonatite', 'lime-lava-rock', '碳酸岩'],
  ['lamprophyre', 'dark-flake-vein-rock', '煌斑岩'],
  ['porphyry', 'crystal-spot-lava-rock', '斑岩'],
  ['tuff', 'volcano-ash-rock', '凝灰岩'],
  ['ignimbrite', 'weld-ash-rock', '熔结凝灰岩'],
  ['tephra', 'loose-volcano-ash', '火山碎屑'],
  ['lapilli', 'small-lava-stone', '火山砾'],
  ['volcanic bomb', 'melt-lava-stone', '火山弹'],
  ['pitchstone', 'pitch-lava-glass', '松脂岩'],
  ['perlite', 'pearl-lava-glass', '珍珠岩'],
  ['pyroclastic rock', 'fire-ash-piece-rock', '火山碎屑岩'],
  ['igneous rock', 'melt-fire-rock', '火成岩'],
  ['volcanic rock', 'volcano-lava-rock', '火山岩'],
  ['plutonic rock', 'deep-melt-rock', '深成岩'],

  // Sedimentary rocks
  ['sandstone', 'sand-layer-rock', '砂岩'],
  ['limestone', 'lime-shell-rock', '石灰岩'],
  ['shale', 'thin-mud-rock', '页岩'],
  ['mudstone', 'dense-mud-rock', '泥岩'],
  ['siltstone', 'silt-layer-rock', '粉砂岩'],
  ['claystone', 'hard-clay-rock', '粘土岩'],
  ['dolostone', 'lime-crust-rock', '白云岩'],
  ['dolomite rock', 'pale-lime-layer-rock', '白云质灰岩'],
  ['flint', 'spark-dark-stone', '燧石'],
  ['chert', 'dense-silicon-rock', '硅质岩'],
  ['conglomerate', 'round-stone-rock', '砾岩'],
  ['breccia', 'sharp-piece-rock', '角砾岩'],
  ['arkose', 'red-coarse-sand-rock', '长石砂岩'],
  ['greywacke', 'dark-mud-sand-rock', '杂砂岩'],
  ['graywacke', 'dark-grain-sand-rock', '硬砂岩'],
  ['oolite', 'egg-grain-rock', '鲕粒灰岩'],
  ['coquina', 'loose-shell-rock', '贝壳灰岩'],
  ['marl', 'lime-clay-rock', '泥灰岩'],
  ['travertine', 'spring-lime-rock', '石灰华'],
  ['tufa', 'porous-spring-lime-rock', '钙华'],
  ['evaporite', 'dry-salt-rock', '蒸发岩'],
  ['rock salt', 'salt-layer-rock', '岩盐'],
  ['ironstone', 'red-iron-rock', '铁质岩'],
  ['banded iron formation', 'stripe-iron-layer-rock', '条带状铁建'],
  ['phosphorite', 'bone-layer-rock', '磷块岩'],
  ['oil shale', 'oil-mud-rock', '油页岩'],
  ['anthracite', 'hard-shine-coal', '无烟煤'],
  ['bituminous coal', 'tar-black-coal', '烟煤'],
  ['lignite', 'brown-soft-coal', '褐煤'],
  ['peat', 'peat', '泥炭'],
  ['laterite', 'iron-crust-rock', '红土'],
  ['diatomite', 'white-shell-dust-rock', '硅藻土'],
  ['radiolarite', 'deep-sea-silicon-rock', '放射虫岩'],
  ['sedimentary rock', 'layer-grain-rock', '沉积岩'],
  ['carbonate rock', 'lime-carbon-rock', '碳酸盐岩'],
  ['clastic rock', 'break-grain-layer-rock', '碎屑岩'],

  // Metamorphic & impact rocks
  ['slate', 'flat-split-rock', '板岩'],
  ['phyllite', 'silk-sheet-rock', '千枚岩'],
  ['schist', 'flake-shine-rock', '片岩'],
  ['gneiss', 'band-hard-rock', '片麻岩'],
  ['marble', 'shine-lime-rock', '大理岩'],
  ['quartzite', 'hard-sand-rock', '石英岩'],
  ['hornfels', 'bake-hard-rock', '角岩'],
  ['amphibolite', 'black-needle-rock', '角闪岩'],
  ['eclogite', 'red-green-deep-rock', '榴辉岩'],
  ['granulite', 'hot-grain-rock', '麻粒岩'],
  ['migmatite', 'melt-band-rock', '混合岩'],
  ['serpentinite', 'green-wax-rock', '蛇纹岩'],
  ['soapstone', 'soft-wax-rock', '皂石'],
  ['steatite', 'dense-grease-rock', '块滑石'],
  ['greenstone', 'dark-green-rock', '绿岩'],
  ['greenschist', 'green-flake-rock', '绿片岩'],
  ['blueschist', 'blue-flake-rock', '蓝片岩'],
  ['skarn', 'heat-lime-rock', '矽卡岩'],
  ['mylonite', 'crush-band-rock', '糜棱岩'],
  ['cataclasite', 'break-grain-rock', '碎裂岩'],
  ['metaconglomerate', 'stretch-stone-rock', '变质砾岩'],
  ['metamorphic rock', 'heat-press-rock', '变质岩'],
  ['meteorite', 'fall-star-stone', '陨石'],
  ['chondrite', 'grain-star-stone', '球粒陨石'],
  ['iron meteorite', 'iron-star-stone', '铁陨石'],
  ['tektite', 'impact-black-glass', '玻璃陨石'],
  ['impactite', 'impact-melt-rock', '撞击岩'],
]

// Formula element -> seated base atom (ordered by diagnostic visual/chemical salience)
const FORMULA_ELEMENTS: Array<[RegExp, string]> = [
  [/\bAu(?![a-z])/, 'gold'],
  [/\bAg(?![a-z])/, 'silver'],
  [/\bHg(?![a-z])/, 'mercury'],
  [/\bU(?![a-z])/, 'uranium'],
  [/\bCu(?![a-z])/, 'copper'],
  [/\bPb(?![a-z])/, 'lead'],
  [/\bSn(?![a-z])/, 'tin'],
  [/\bZn(?![a-z])/, 'zinc'],
  [/\bFe(?![a-z])/, 'iron'],
  [/\bAl(?![a-z])/, 'aluminum'],
  [/\bMg(?![a-z])/, 'magnesium'],
  [/\bCa(?![a-z])/, 'calcium'],
  [/\bNa(?![a-z])/, 'sodium'],
  [/\bP(?![a-z])/, 'phosphorus'],
  [/\bCl(?![a-z])/, 'chlorine'],
  [/\bAs(?![a-z])/, 'poison'],
  [/\bSi(?![a-z])/, 'silicon'],
  [/\bS(?![a-z])/, 'sulfur'],
  [/\bC(?![a-z])/, 'carbon'],
  [/\bO(?![a-z])/, 'oxide'],
]

// Color label -> seated base atom
const COLOR_MAP: Record<string, string> = {
  red: 'red', crimson: 'red', scarlet: 'red', ruby: 'red', maroon: 'red', vermilion: 'red',
  orange: 'orange', amber: 'orange', peach: 'orange',
  yellow: 'yellow', golden: 'gold', gold: 'gold', lemon: 'yellow', honey: 'honey',
  green: 'green', emerald: 'green', olive: 'olive', lime: 'green', turquoise: 'green',
  blue: 'blue', azure: 'blue', cyan: 'blue', indigo: 'blue', navy: 'blue', sky: 'sky',
  purple: 'purple', violet: 'purple', lilac: 'purple', magenta: 'purple',
  pink: 'pink', rose: 'rose',
  brown: 'brown', tan: 'brown', bronze: 'bronze', copper: 'copper',
  black: 'black', dark: 'dark',
  white: 'white', milky: 'milk', ivory: 'white', cream: 'cream',
  gray: 'gray', grey: 'gray', silver: 'silver', silvery: 'silver', metallic: 'metal',
  colorless: 'clear', colourless: 'clear', transparent: 'clear',
}

// Crystal system -> seated base shape atom
const SYSTEM_MAP: Record<string, string> = {
  cubic: 'cube',
  isometric: 'cube',
  hexagonal: 'six',
  trigonal: 'three',
  tetragonal: 'four',
  orthorhombic: 'box',
  monoclinic: 'slant',
  triclinic: 'tilt',
  amorphous: 'raw',
}

// Strunz top-level class -> head noun
function strunzHead(strunz: string, isGem: boolean): string {
  if (isGem) return 'gem'
  const c = (strunz || '').trim().slice(0, 2)
  if (c === '01') return 'metal'
  if (c === '02') return 'ore'
  if (c === '03') return 'salt'
  if (c === '04') return 'oxide'
  if (c === '05') return 'stone'
  if (c === '06' || c === '07' || c === '08') return 'crystal'
  if (c === '09') return 'mineral'
  if (c === '10') return 'resin'
  return 'mineral'
}

// Chinese mineral character modifiers (concrete, strictly seated)
const ZH_MINERAL_CHAR: Record<string, string> = {
  红: 'red', 赤: 'red', 朱: 'red', 丹: 'red', 绯: 'red',
  黄: 'yellow', 金: 'gold', 琥: 'amber',
  绿: 'green', 翠: 'green', 碧: 'green', 青: 'blue',
  蓝: 'blue', 靛: 'blue', 天: 'sky', 海: 'sea',
  紫: 'purple', 粉: 'pink', 玫: 'rose',
  白: 'white', 雪: 'snow', 银: 'silver', 冰: 'ice', 奶: 'milk',
  黑: 'black', 墨: 'black', 乌: 'black', 玄: 'dark', 暗: 'dark', 烟: 'smoke',
  灰: 'gray', 褐: 'brown', 棕: 'brown',
  铁: 'iron', 铜: 'copper', 铅: 'lead', 锡: 'tin', 汞: 'mercury', 硫: 'sulfur',
  碳: 'carbon', 硅: 'silicon', 铀: 'uranium', 盐: 'salt', 碱: 'alkali', 钙: 'lime',
  毒: 'poison', 磁: 'magnet', 电: 'electric', 火: 'fire', 水: 'water', 气: 'gas',
  光: 'light', 辉: 'shine', 闪: 'spark', 萤: 'glow', 透: 'clear', 彩: 'color',
  硬: 'hard', 软: 'soft', 重: 'heavy', 轻: 'light', 脆: 'brittle', 滑: 'smooth',
  针: 'needle', 柱: 'column', 板: 'plate', 片: 'flake', 纤维: 'fiber', 粒: 'grain',
  方: 'cube', 菱: 'prism', 星: 'star', 月: 'moon', 日: 'sun', 蛇: 'snake',
  孔: 'hollow', 斑: 'spot', 纹: 'stripe', 带: 'band', 层: 'layer', 壳: 'shell',
  泥: 'mud', 砂: 'sand', 土: 'soil', 粘: 'clay', 煤: 'coal', 油: 'oil', 蜡: 'wax',
  云: 'cloud', 丝: 'silk', 毛: 'hair', 骨: 'bone', 血: 'blood', 蜜: 'honey',
  玉: 'gem', 宝: 'gem', 晶: 'crystal', 矿: 'ore', 石: 'stone', 岩: 'rock',
}

// Petrological modifiers for compositional BGS/CGI rock classification
const PETRO_MOD: Record<string, string> = {
  igneous: 'melt', volcanic: 'volcano', plutonic: 'deep', intrusive: 'deep', extrusive: 'lava',
  metamorphic: 'heat', sedimentary: 'layer', pyroclastic: 'ash', volcaniclastic: 'ash',
  calcareous: 'lime', carbonate: 'lime', dolomitic: 'lime', calcitic: 'lime',
  siliceous: 'silicon', quartzose: 'silicon', quartz: 'silicon', silicified: 'silicon',
  ferruginous: 'iron', iron: 'iron', hematitic: 'iron', magnetitic: 'magnet',
  carbonaceous: 'carbon', graphitic: 'carbon', coaly: 'coal', bituminous: 'tar',
  argillaceous: 'clay', clayey: 'clay', muddy: 'mud', pelitic: 'mud',
  arenaceous: 'sand', sandy: 'sand', psammitic: 'sand',
  rudaceous: 'stone', gravelly: 'stone', pebbly: 'stone', conglomeratic: 'round', brecciated: 'sharp',
  crystalline: 'crystal', glassy: 'glass', vitreous: 'glass', amorphous: 'raw',
  porphyritic: 'spot', spotted: 'spot', oolitic: 'egg',
  foliated: 'sheet', banded: 'band', laminated: 'layer', bedded: 'layer', striped: 'stripe',
  vesicular: 'bubble', amygdaloidal: 'bubble', porous: 'hollow', cellular: 'hollow',
  coarse: 'coarse', medium: 'medium', fine: 'fine', dense: 'dense', massive: 'solid',
  clastic: 'piece', fragmental: 'piece', skeletal: 'bone', shelly: 'shell', fossiliferous: 'fossil',
  biogenic: 'life', organic: 'life', algal: 'algae', coral: 'coral', reef: 'reef',
  mafic: 'dark', ultramafic: 'deep', felsic: 'pale', acidic: 'pale', basic: 'dark', ultrabasic: 'black',
  alkali: 'alkali', alkaline: 'alkali', sodic: 'salt', potassic: 'pink',
  micaceous: 'flake', muscovite: 'white', biotite: 'black', chlorite: 'green', chloritic: 'green',
  garnet: 'red', garnetiferous: 'red', olivine: 'olive', pyroxene: 'dark',
  hornblende: 'black', amphibole: 'needle', feldspar: 'pale', feldspathic: 'pale',
  pyritic: 'sulfur', sulfidic: 'sulfur', gypsiferous: 'soft', saline: 'salt',
  talc: 'soft', serpentine: 'wax', serpentinised: 'wax', serpentinized: 'wax',
  weathered: 'old', altered: 'change', sheared: 'cut', crushed: 'crush', fractured: 'crack',
  welded: 'weld', baked: 'bake', fused: 'melt', cemented: 'solid',
  dark: 'dark', pale: 'pale', light: 'light', black: 'black', white: 'white',
  red: 'red', green: 'green', blue: 'blue', gray: 'gray', grey: 'gray',
  brown: 'brown', yellow: 'yellow', pink: 'pink', purple: 'purple', orange: 'orange',
  cherty: 'hard', flinty: 'spark', chalky: 'chalk', marly: 'clay', shaly: 'thin', slaty: 'flat',
  schistose: 'flake', gneissic: 'band', granitic: 'grain', basaltic: 'basalt',
  tuffaceous: 'ash', pumiceous: 'foam', scoriaceous: 'bubble',
  marine: 'sea', fluvial: 'river', lacustrine: 'lake', glacial: 'ice', aeolian: 'wind',
  vein: 'vein', dike: 'wall', dyke: 'wall', sill: 'sheet', fault: 'crack', impact: 'impact',
}

// Rock heads recognized at the end of BGS / CGI rock names
const ROCK_HEAD: Record<string, string[]> = {
  basalt: ['basalt'],
  coal: ['coal'],
  chalk: ['chalk'],
  granite: ['grain', 'rock'],
  sandstone: ['sand', 'rock'],
  limestone: ['lime', 'rock'],
  mudstone: ['mud', 'rock'],
  siltstone: ['fine', 'mud', 'rock'],
  claystone: ['clay', 'rock'],
  shale: ['thin', 'mud', 'rock'],
  slate: ['flat', 'rock'],
  schist: ['flake', 'rock'],
  gneiss: ['band', 'rock'],
  marble: ['shine', 'lime', 'rock'],
  quartzite: ['silicon', 'rock'],
  gabbro: ['coarse', 'dark', 'rock'],
  diorite: ['gray', 'grain', 'rock'],
  rhyolite: ['pale', 'lava', 'rock'],
  andesite: ['volcano', 'rock'],
  peridotite: ['olive', 'deep', 'rock'],
  conglomerate: ['round', 'stone', 'rock'],
  breccia: ['sharp', 'piece', 'rock'],
  tuff: ['ash', 'rock'],
  dolostone: ['lime', 'crust', 'rock'],
  dolomite: ['lime', 'crust', 'rock'],
  chert: ['dense', 'silicon', 'rock'],
  flint: ['spark', 'stone'],
  marl: ['lime', 'clay', 'rock'],
  amphibolite: ['needle', 'rock'],
  hornfels: ['bake', 'rock'],
  phyllite: ['silk', 'rock'],
  migmatite: ['melt', 'band', 'rock'],
  pegmatite: ['crystal', 'rock'],
  syenite: ['pink', 'rock'],
  trachyte: ['rough', 'rock'],
  dacite: ['lava', 'rock'],
  obsidian: ['lava', 'glass'],
  pumice: ['foam', 'rock'],
  scoria: ['bubble', 'rock'],
  ironstone: ['iron', 'rock'],
  serpentinite: ['wax', 'rock'],
  mylonite: ['crush', 'rock'],
  skarn: ['heat', 'lime', 'rock'],
  evaporite: ['salt', 'rock'],
  phosphorite: ['bone', 'rock'],
  diatomite: ['shell', 'dust', 'rock'],
  peat: ['moss', 'soil'],
  laterite: ['rust', 'soil'],
  ash: ['volcano', 'ash'],
  glass: ['lava', 'glass'],
  stone: ['stone'],
  rock: ['rock'],
  sediment: ['layer', 'soil'],
  sand: ['sand'],
  mud: ['mud'],
  clay: ['clay'],
  soil: ['soil'],
  ore: ['ore'],
}

function csvCell(s: string): string {
  const v = s ?? ''
  if (v.includes(',') || v.includes('"') || v.includes('\n')) {
    return '"' + v.replace(/"/g, '""') + '"'
  }
  return v
}

function collapseLeaves(raw: string[], maxLen = 4): string[] {
  const out: string[] = []
  for (const w of raw) {
    if (!w || PREPS_AND_FUNC.has(w)) continue
    if (out[out.length - 1] === w) continue
    if (out.includes(w)) continue
    out.push(w)
  }
  if (out.length <= maxLen) return out
  // Keep concrete head at end, keep first (maxLen - 1) modifiers
  return [...out.slice(0, maxLen - 1), out[out.length - 1]]
}

function synthesizeMineral(rec: NormRecord, seated: Set<string>, claimed: Set<string>): { leaves: string[]; source: string } | null {
  const props = rec.properties || {}
  const isGem = rec.subdomain === 'gemstone'
  const head = strunzHead(props.strunz || '', isGem)

  // Candidate 1: Chinese mineral morphology (when crisp 2..4 concrete chars ending in 石/矿/晶/玉/岩)
  const zh = rec.names?.zh || ''
  if (zh && zh.length >= 2 && zh.length <= 5) {
    const chars = [...zh]
    const last = chars[chars.length - 1]
    if (last === '石' || last === '矿' || last === '晶' || last === '玉' || last === '岩' || last === '砂') {
      const mapped = chars.map(c => ZH_MINERAL_CHAR[c]).filter((x): x is string => Boolean(x && seated.has(x)))
      if (mapped.length === chars.length) {
        const leaves = collapseLeaves(mapped, 4)
        if (leaves.length >= 2 && leaves.length <= 4 && !claimed.has(leaves.join('-'))) {
          return { leaves, source: 'zh-mineral' }
        }
      }
    }
  }

  // Candidate 2: Physical properties (color + element + crystal system / hardness + head)
  const colors: string[] = []
  for (const c of (props.color || [])) {
    for (const tok of String(c).toLowerCase().split(/[\s\-/,]+/)) {
      const m = COLOR_MAP[tok]
      if (m && seated.has(m) && !colors.includes(m)) colors.push(m)
    }
  }
  const streakColors: string[] = []
  for (const c of (props.streak || [])) {
    for (const tok of String(c).toLowerCase().split(/[\s\-/,]+/)) {
      const m = COLOR_MAP[tok]
      if (m && seated.has(m) && !streakColors.includes(m)) streakColors.push(m)
    }
  }

  const elements: string[] = []
  const formula = String(props.formula || '')
  if (formula) {
    for (const [re, atom] of FORMULA_ELEMENTS) {
      if (re.test(formula) && seated.has(atom) && !elements.includes(atom)) {
        elements.push(atom)
        if (elements.length >= 2) break
      }
    }
  }

  let sysAtom = ''
  for (const s of (props.system || [])) {
    for (const tok of String(s).toLowerCase().split(/[\s\-/,]+/)) {
      if (SYSTEM_MAP[tok] && seated.has(SYSTEM_MAP[tok])) { sysAtom = SYSTEM_MAP[tok]; break }
    }
    if (sysAtom) break
  }

  let hardAtom = ''
  const hNum = parseFloat(String(props.hardness || ''))
  if (!Number.isNaN(hNum)) {
    if (hNum >= 7) hardAtom = 'hard'
    else if (hNum <= 2.5) hardAtom = 'soft'
  }

  let denseAtom = ''
  const dNum = parseFloat(String(props.density || ''))
  if (!Number.isNaN(dNum)) {
    // Handle both g/cm3 (e.g. 5.5) and kg/m3 (e.g. 5500)
    const gcm3 = dNum > 50 ? dNum / 1000 : dNum
    if (gcm3 >= 5.0) denseAtom = 'heavy'
    else if (gcm3 > 0 && gcm3 <= 2.2) denseAtom = 'light'
  }

  // Require at least 2 real physical signals so we never emit vague filler
  const signals = (colors.length ? 1 : 0) + (elements.length ? 1 : 0) + (sysAtom ? 1 : 0) + (hardAtom ? 1 : 0) + (denseAtom ? 1 : 0)
  if (signals < 2) return null

  const c1 = colors[0] || ''
  const c2 = colors[1] || streakColors[0] || ''
  const e1 = elements[0] || ''
  const e2 = elements[1] || ''
  const heads = [head, 'crystal', 'mineral', 'stone', 'ore'].filter((h, i, a) => seated.has(h) && a.indexOf(h) === i)

  const candidates: string[][] = []
  if (c1 && e1) candidates.push([c1, e1, head])
  if (c1 && e1 && sysAtom) candidates.push([c1, e1, sysAtom, head])
  if (c1 && e1 && hardAtom) candidates.push([hardAtom, c1, e1, head])
  if (c1 && e1 && denseAtom) candidates.push([denseAtom, c1, e1, head])
  if (c1 && e1 && e2) candidates.push([c1, e1, e2, head])
  if (e1 && e2 && sysAtom) candidates.push([e1, e2, sysAtom, head])
  if (c1 && c2 && e1) candidates.push([c1, c2, e1, head])
  if (c1 && sysAtom && hardAtom) candidates.push([hardAtom, c1, sysAtom, head])
  if (c1 && sysAtom && denseAtom) candidates.push([denseAtom, c1, sysAtom, head])
  if (e1 && sysAtom && hardAtom) candidates.push([hardAtom, e1, sysAtom, head])
  if (e1 && sysAtom && denseAtom) candidates.push([denseAtom, e1, sysAtom, head])
  if (c1 && sysAtom) candidates.push([c1, sysAtom, head])
  if (e1 && sysAtom) candidates.push([e1, sysAtom, head])
  if (c1 && hardAtom) candidates.push([hardAtom, c1, head])
  if (e1 && hardAtom) candidates.push([hardAtom, e1, head])
  if (e1 && denseAtom) candidates.push([denseAtom, e1, head])

  // Try preferred head first, then alternate crystal/mineral/stone heads on collision
  for (const h of heads) {
    for (const cand of candidates) {
      const replaced = [...cand.slice(0, -1), h]
      const leaves = collapseLeaves(replaced, 4)
      if (leaves.length < 2 || leaves.length > 4) continue
      if (leaves.some(l => !seated.has(l) || PREPS_AND_FUNC.has(l))) continue
      const expr = leaves.join('-')
      if (!claimed.has(expr)) return { leaves, source: 'property-synth' }
    }
  }
  return null
}

function synthesizeRock(rec: NormRecord, seated: Set<string>, claimed: Set<string>): { leaves: string[]; source: string } | null {
  const en = (rec.names?.en || '').toLowerCase()
  if (!en || en.includes('undifferentiated') || en.includes('unnamed') || en.includes('unknown')) return null

  const clean = en.replace(/\([^)]*\)/g, ' ').replace(/[^a-z\s\-]/g, ' ').trim()
  const toks = clean.split(/[\s\-]+/).filter(Boolean)
  if (toks.length < 2 || toks.length > 7) return null

  // Find rock head from right to left
  let headIdx = -1
  let headLeaves: string[] | null = null
  for (let i = toks.length - 1; i >= 0; i--) {
    if (ROCK_HEAD[toks[i]]) {
      headIdx = i
      headLeaves = ROCK_HEAD[toks[i]]
      break
    }
  }
  if (!headLeaves) return null

  const modLeaves: string[] = []
  let unknownMods = 0
  for (let i = 0; i < toks.length; i++) {
    if (i === headIdx) continue
    const t = toks[i]
    if (t === 'and' || t === 'or' || t === 'with' || t === 'of' || t === 'rich' || t === 'bearing' || t === 'type' || t === 'grade' || t === 'grained') continue
    if (PETRO_MOD[t] && seated.has(PETRO_MOD[t])) {
      modLeaves.push(PETRO_MOD[t])
    } else if (seated.has(t) && !PREPS_AND_FUNC.has(t)) {
      modLeaves.push(t)
    } else {
      unknownMods++
    }
  }
  // Require every substantive modifier to decode cleanly (zero lossy drops of unknown mineral names!)
  if (!modLeaves.length || unknownMods > 0) return null

  const leaves = collapseLeaves([...modLeaves, ...headLeaves], 4)
  if (leaves.length < 2 || leaves.length > 4) return null
  if (leaves.some(l => !seated.has(l) || PREPS_AND_FUNC.has(l))) return null
  const expr = leaves.join('-')
  if (claimed.has(expr)) return null
  return { leaves, source: 'petro-synth' }
}

function main() {
  const baseJson: WordEntry[] = JSON.parse(readFileSync(join(WORD, 'base.json'), 'utf8'))
  const seated = new Set(baseJson.map(e => e.name))
  const codeByName = new Map(baseJson.map(e => [e.name, e.code]))

  // Fail-closed validation of curated expressions before touching anything
  const claimed = new Set<string>()
  const validateExpr = (label: string, expr: string, allowSingle = false): string[] => {
    const leaves = expr.split('-')
    if (leaves.length < (allowSingle ? 1 : 2) || leaves.length > 4) {
      throw new Error(`Invalid length for ${label}: ${expr}`)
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

  // Load normalized NAS JSONs if available
  const mineralsPath = join(NORM_DIR, 'minerals.json')
  const rocksPath = join(NORM_DIR, 'rocks.json')
  const normMinerals: NormRecord[] = existsSync(mineralsPath) ? JSON.parse(readFileSync(mineralsPath, 'utf8')) : []
  const normRocks: NormRecord[] = existsSync(rocksPath) ? JSON.parse(readFileSync(rocksPath, 'utf8')) : []

  const normMinByEn = new Map<string, NormRecord>()
  for (const r of normMinerals) {
    const k = (r.names?.en || '').toLowerCase().trim()
    if (k && !normMinByEn.has(k)) normMinByEn.set(k, r)
  }
  const normRockByEn = new Map<string, NormRecord>()
  for (const r of normRocks) {
    const k = (r.names?.en || '').toLowerCase().trim()
    if (k && !normRockByEn.has(k)) normRockByEn.set(k, r)
  }

  // ---- 1. Compile Minerals ----
  type MineralOut = {
    name: string; chinese: string; russian: string; arabic: string
    formula: string; expression: string; code: string; source: string
  }
  const mineralRows: MineralOut[] = []
  const seenMineral = new Set<string>()

  // Tier 1: Curated minerals & gems
  for (const [name, expr, zhFallback, formulaFallback] of CURATED_MINERALS) {
    const allow1 = expr.split('-').length === 1 && seated.has(expr)
    const leaves = validateExpr(name, expr, allow1)
    claimed.add(expr)
    const k = name.toLowerCase()
    seenMineral.add(k)
    const hit = normMinByEn.get(k)
    mineralRows.push({
      name,
      chinese: hit?.names?.zh || zhFallback || '',
      russian: hit?.names?.ru || '',
      arabic: hit?.names?.ar || '',
      formula: hit?.properties?.formula || formulaFallback || '',
      expression: expr,
      code: leaves.map(l => codeByName.get(l)!).join('-'),
      source: 'curated',
    })
  }

  // Tier 2: Property-driven & Chinese mineral synthesis across normalized IMA/Wikidata minerals
  // Prioritize minerals with Chinese names + richer physical properties first
  const sortedMin = [...normMinerals].sort((a, b) => {
    const sa = (a.names?.zh ? 10 : 0) + (a.properties?.formula ? 4 : 0) + (a.properties?.color?.length ? 2 : 0) + (a.properties?.system?.length ? 1 : 0)
    const sb = (b.names?.zh ? 10 : 0) + (b.properties?.formula ? 4 : 0) + (b.properties?.color?.length ? 2 : 0) + (b.properties?.system?.length ? 1 : 0)
    return sb - sa || (a.names?.en || '').localeCompare(b.names?.en || '')
  })

  for (const rec of sortedMin) {
    const name = (rec.names?.en || '').trim()
    const k = name.toLowerCase()
    if (!name || seenMineral.has(k) || name.length > 48) continue
    // If the mineral name is already a seated base atom (e.g. ice, salt, chalk, water), keep it as its direct base atom
    if (seated.has(k)) {
      if (!claimed.has(k)) {
        validateExpr(name, k, true)
        claimed.add(k)
        seenMineral.add(k)
        mineralRows.push({
          name,
          chinese: rec.names?.zh || '',
          russian: rec.names?.ru || '',
          arabic: rec.names?.ar || '',
          formula: rec.properties?.formula || '',
          expression: k,
          code: codeByName.get(k)!,
          source: 'base-atom',
        })
      }
      continue
    }
    const syn = synthesizeMineral(rec, seated, claimed)
    if (!syn) continue
    const expr = syn.leaves.join('-')
    validateExpr(name, expr, false)
    claimed.add(expr)
    seenMineral.add(k)
    mineralRows.push({
      name,
      chinese: rec.names?.zh || '',
      russian: rec.names?.ru || '',
      arabic: rec.names?.ar || '',
      formula: rec.properties?.formula || '',
      expression: expr,
      code: syn.leaves.map(l => codeByName.get(l)!).join('-'),
      source: syn.source,
    })
  }

  // ---- 2. Compile Rocks ----
  type RockOut = {
    name: string; chinese: string; russian: string; arabic: string
    bgs_code: string; expression: string; code: string; source: string
  }
  const rockRows: RockOut[] = []
  const seenRock = new Set<string>()

  // Tier 1: Curated rocks
  for (const [name, expr, zhFallback] of CURATED_ROCKS) {
    const allow1 = expr.split('-').length === 1 && seated.has(expr)
    const leaves = validateExpr(name, expr, allow1)
    claimed.add(expr)
    const k = name.toLowerCase()
    seenRock.add(k)
    const hit = normRockByEn.get(k)
    rockRows.push({
      name,
      chinese: hit?.names?.zh || zhFallback || '',
      russian: hit?.names?.ru || '',
      arabic: hit?.names?.ar || '',
      bgs_code: hit?.properties?.bgs_code || '',
      expression: expr,
      code: leaves.map(l => codeByName.get(l)!).join('-'),
      source: 'curated',
    })
  }

  // Tier 2: Compositional petrological synthesis across BGS + CGI + Wikipedia rocks
  const sortedRocks = [...normRocks].sort((a, b) => {
    const sa = (a.names?.zh ? 10 : 0) + (a.names?.ru ? 5 : 0) + (a.properties?.bgs_code ? 2 : 0)
    const sb = (b.names?.zh ? 10 : 0) + (b.names?.ru ? 5 : 0) + (b.properties?.bgs_code ? 2 : 0)
    return sb - sa || (a.names?.en || '').localeCompare(b.names?.en || '')
  })

  for (const rec of sortedRocks) {
    const name = (rec.names?.en || '').trim()
    const k = name.toLowerCase()
    if (!name || seenRock.has(k) || name.length > 65) continue
    const syn = synthesizeRock(rec, seated, claimed)
    if (!syn) continue
    const expr = syn.leaves.join('-')
    validateExpr(name, expr, false)
    claimed.add(expr)
    seenRock.add(k)
    rockRows.push({
      name,
      chinese: rec.names?.zh || '',
      russian: rec.names?.ru || '',
      arabic: rec.names?.ar || '',
      bgs_code: rec.properties?.bgs_code || '',
      expression: expr,
      code: syn.leaves.map(l => codeByName.get(l)!).join('-'),
      source: syn.source,
    })
  }

  // Write mineral.csv and rock.csv
  const minCsv = ['name,chinese,russian,arabic,formula,expression,code,source']
  for (const r of mineralRows) {
    minCsv.push([r.name, r.chinese, r.russian, r.arabic, r.formula, r.expression, r.code, r.source].map(csvCell).join(','))
  }
  writeFileSync(join(WORD, 'mineral.csv'), minCsv.join('\n') + '\n', 'utf8')

  const rockCsv = ['name,chinese,russian,arabic,bgs_code,expression,code,source']
  for (const r of rockRows) {
    rockCsv.push([r.name, r.chinese, r.russian, r.arabic, r.bgs_code, r.expression, r.code, r.source].map(csvCell).join(','))
  }
  writeFileSync(join(WORD, 'rock.csv'), rockCsv.join('\n') + '\n', 'utf8')

  const minBySrc: Record<string, number> = {}
  for (const r of mineralRows) minBySrc[r.source] = (minBySrc[r.source] || 0) + 1
  const rockBySrc: Record<string, number> = {}
  for (const r of rockRows) rockBySrc[r.source] = (rockBySrc[r.source] || 0) + 1

  console.log(`mineral.csv  ${mineralRows.length} unique minerals & gems`, minBySrc)
  console.log(`rock.csv     ${rockRows.length} unique rocks & lithologies`, rockBySrc)
  console.log(`TOTAL        ${claimed.size} 100% unique, 0-collision, 0-preposition geology expressions`)
}

main()
