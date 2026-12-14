/**
 * Compile standout, accurate, preposition-clean, 100% UNIQUE
 * Material, Clothing, Furniture, Container, and Building Code expressions
 * built strictly from `base/word/base.json`.
 *
 *   pnpm exec tsx make/shelter.ts
 *
 * Reads `/Volumes/Data/datasets/terminology-normalized/domains/wikidata-concrete.json`
 * (subdomains: `material`, `clothing`, `furniture`, `container`, `building`)
 * and emits:
 *   - `base/word/material.csv`
 *   - `base/word/clothing.csv`
 *   - `base/word/furniture.csv`
 *   - `base/word/container.csv`
 *   - `base/word/building.csv`
 *
 * Two synthesis tiers (fail-closed against `base.json`, 0 collisions across ALL 5 files,
 * 0 prepositions/function words, 1w ONLY for seated base atoms):
 *   1. Curated iconic generic concepts (~85–155 per domain) with verified traits and
 *      consistent alignment to `base/word/compound.json`.
 *   2. Strict lossless compositional synthesis over clean lowercase generic Wikidata
 *      classes in each subdomain (zero proper names, brands, addresses, weapons/reactors,
 *      or dropped unknown tokens).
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
  properties?: Record<string, unknown>
  source?: string[]
}

type AliasEntry = {
  alias: string
  target: string
}

type ShelterOut = {
  name: string
  chinese: string
  russian: string
  arabic: string
  expression: string
  code: string
  source: string
}

type DomainKey = 'material' | 'clothing' | 'furniture' | 'container' | 'building'

const PREPS_AND_FUNC = new Set([
  'on', 'in', 'up', 'down', 'to', 'at', 'by', 'of', 'for', 'from', 'with',
  'out', 'off', 'over', 'under', 'after', 'before', 'between', 'through',
  'about', 'across', 'around', 'along', 'against', 'among', 'above', 'below',
  'near', 'not', 'no', 'yes', 'or', 'and', 'but', 'if', 'so', 'then', 'than',
  'as', 'all', 'any', 'some', 'each', 'every', 'other', 'same', 'very', 'too',
  'more', 'most', 'less', 'also', 'still', 'just', 'only', 'even',
])

// Ambiguous English words whose disambiguated seated base atom should be used in noun compounds
const HOMONYM_SAFE: Record<string, string> = {
  can: 'can_container',
  chest: 'chest_box',
  store: 'store_shop',
  sink: 'sink_basin',
  stage: 'stage_theater',
  watch: 'watch_clock',
  board: 'board_plank',
  stable: 'stable_barn',
  pitch: 'pitch_tar',
  hide: 'hide_skin',
  lead: 'lead_metal',
  square: 'square_plaza',
  club: 'club_group',
  pen: 'pen_enclosure',
  mold: 'mold_cast',
  nail: 'nail_pin',
  bolt: 'bolt_fastener',
  tap: 'tap_valve',
  bow: 'bow_knot',
  plane: 'plane_aircraft',
  story: 'story_floor',
  spring: 'spring_coil',
}

// ============================================================================
// TIER 1: CURATED ICONIC GENERIC CONCEPTS
// Tuple: [name, expression, chineseFallback, russianFallback?, arabicFallback?]
// ============================================================================

const CURATED_MATERIALS: Array<[string, string, string, string?, string?]> = [
  // Seated 1w base atoms
  ['wood', 'wood', '木材', 'древесина', 'خشب'],
  ['glass', 'glass', '玻璃', 'стекло', 'زجاج'],
  ['cloth', 'cloth', '布', 'ткань', 'قماش'],
  ['silk', 'silk', '丝绸', 'шёлк', 'حرير'],
  ['wool', 'wool', '羊毛', 'шерсть', 'صوف'],
  ['cotton', 'cotton', '棉', 'хлопок', 'قطن'],
  ['flax', 'flax', '亚麻', 'лён', 'كتان'],
  ['linen', 'linen', '亚麻布', 'льняная ткань', 'كتان منسوج'],
  ['velvet', 'velvet', '天鹅绒', 'бархат', 'مخمل'],
  ['canvas', 'canvas', '帆布', 'холст', 'قماش قنب'],
  ['leather', 'leather', '皮革', 'кожа', 'جلد مدبوغ'],
  ['paper', 'paper', '纸', 'бумага', 'ورق'],
  ['brick', 'brick', '砖', 'кирпич', 'طوب'],
  ['rubber', 'rubber', '橡胶', 'резина', 'مطاط'],
  ['plastic', 'plastic', '塑料', 'пластик', 'بلاستيك'],
  ['wax', 'wax', '蜡', 'воск', 'شمع'],
  ['resin', 'resin', '树脂', 'смола', 'راتنج'],
  ['oil', 'oil', '油', 'масло', 'زيت'],
  ['clay', 'clay', '粘土', 'глина', 'طين'],
  ['stone', 'stone', '石材', 'камень', 'حجر'],
  ['metal', 'metal', '金属', 'металл', 'معدن'],
  ['bone', 'bone', '骨料', 'кость', 'عظم'],
  ['horn', 'horn', '角质', 'рог', 'قرن'],
  ['shell', 'shell', '贝壳', 'раковина', 'صدف'],
  ['ceramic', 'ceramic', '陶瓷', 'керамика', 'خزف'],
  ['concrete', 'concrete', '混凝土', 'бетон', 'خرسانة'],
  ['cement', 'cement', '水泥', 'цемент', 'أسمنت'],
  ['mortar', 'mortar', '砂浆', 'строительный раствор', 'ملاط'],
  ['foam', 'foam', '泡沫', 'пена', 'رغوة'],
  ['sponge', 'sponge', '海绵', 'губка', 'إسفنج'],
  ['cork', 'cork', '软木', 'пробка', 'فلين'],
  ['straw', 'straw', '稻草', 'солома', 'قش'],
  ['bamboo', 'bamboo', '竹材', 'бамбук', 'خيزران'],
  ['reed', 'reed', '芦苇', 'тростник', 'قصب'],
  ['tar', 'tar', '焦油', 'дёготь', 'قطران'],
  ['pitch', 'pitch_tar', '沥青', 'смола', 'زفت'],
  ['glue', 'glue', '胶水', 'клей', 'غراء'],
  ['paste', 'paste', '浆糊', 'паста', 'عجينة لاصقة'],
  ['ink', 'ink', '墨水', 'чернила', 'حبر'],
  ['dye', 'dye', '染料', 'краситель', 'صبغة'],
  ['paint', 'paint', '油漆', 'краска', 'طلاء'],
  ['chalk', 'chalk', '白垩', 'мел', 'طباشير'],
  ['coal', 'coal', '煤', 'уголь', 'فحم'],
  ['ash', 'ash', '灰烬', 'зола', 'رماد'],
  ['lime', 'lime', '石灰', 'известь', 'جير'],
  ['sand', 'sand', '沙子', 'песок', 'رمل'],
  ['mud', 'mud', '泥巴', 'грязь', 'وحل'],
  ['bronze', 'bronze', '青铜', 'бронза', 'برونز'],
  ['fur', 'fur', '毛皮', 'мех', 'فراء'],
  ['hide', 'hide_skin', '兽皮', 'шкура', 'جلد خام'],
  ['bark', 'bark', '树皮', 'кора', 'لحاء'],
  ['amber', 'amber', '琥珀', 'янтарь', 'كهرمان'],
  ['pearl', 'pearl', '珍珠', 'жемчуг', 'لؤلؤ'],
  ['gel', 'gel', '凝胶', 'гель', 'هلام'],
  ['grease', 'grease', '润滑脂', 'смазка', 'شحم'],
  ['fiber', 'fiber', '纤维', 'волокно', 'ليف'],
  ['thread', 'thread', '线', 'нить', 'خيط'],
  ['yarn', 'yarn', '纱线', 'пряжа', 'غزل'],
  ['cord', 'cord', '细绳', 'шнур', 'حبل رفيع'],
  ['rope', 'rope', '绳索', 'верёвка', 'حبل'],
  ['wire', 'wire', '金属丝', 'проволока', 'سلك'],
  ['mesh', 'mesh', '网眼材料', 'сетка', 'شبكة'],
  ['foil', 'foil', '金属箔', 'фольга', 'رقاقة معدنية'],
  ['tile', 'tile', '瓷砖', 'плитка', 'بلاط'],
  ['timber', 'timber', '原木料', 'лесоматериал', 'أخشاب بناء'],
  ['plank', 'plank', '厚木板', 'доска', 'لوح خشبي'],

  // Textiles, weaves, hides, and natural fibers
  ['denim', 'blue-tough-cotton-cloth', '牛仔布', 'деним', 'دنيم'],
  ['satin', 'smooth-shine-silk-cloth', '缎子', 'атлас', 'ساتان'],
  ['tweed', 'rough-weave-wool-cloth', '粗花呢', 'твид', 'تويد'],
  ['lace', 'open-net-thread-cloth', '蕾丝', 'кружево', 'دانتيل'],
  ['suede', 'soft-rough-leather', '麂皮', 'замша', 'شامواه'],
  ['felt', 'press-wool-cloth', '毛毡', 'войлок', 'لباد'],
  ['fleece', 'warm-soft-wool-cloth', '抓绒', 'флис', 'صوف ناعم'],
  ['flannel', 'soft-brush-wool-cloth', '法兰绒', 'фланель', 'فلانيل'],
  ['corduroy', 'ridge-velvet-cotton-cloth', '灯芯绒', 'вельвет', 'قماش مضلع'],
  ['chiffon', 'thin-clear-silk-cloth', '雪纺', 'шифон', 'شيفون'],
  ['organza', 'stiff-clear-silk-cloth', '欧根纱', 'органза', 'أورجانزا'],
  ['taffeta', 'crisp-shine-silk-cloth', '塔夫绸', 'тафта', 'تفتا'],
  ['brocade', 'rich-pattern-silk-cloth', '织锦', 'парча', 'بروكار'],
  ['damask', 'weave-pattern-linen-cloth', '锦缎', 'дамаст', 'دمقس'],
  ['muslin', 'plain-light-cotton-cloth', '细平布', 'муслин', 'موسلين'],
  ['burlap', 'coarse-bag-fiber-cloth', '粗麻布', 'мешковина', 'خيش'],
  ['hemp', 'strong-stem-fiber', '大麻纤维', 'пенька', 'قنب'],
  ['jute', 'coarse-brown-plant-fiber', '黄麻', 'джут', 'جوت'],
  ['sisal', 'stiff-leaf-rope-fiber', '剑麻', 'сизаль', 'سيزال'],
  ['cashmere', 'fine-goat-wool-cloth', '羊绒', 'кашемир', 'كشمير'],
  ['mohair', 'shine-goat-hair-yarn', '马海毛', 'мохер', 'موهير'],
  ['tulle', 'fine-stiff-net-cloth', '薄纱网', 'тюль', 'تول'],
  ['gauze', 'loose-thin-cotton-cloth', '纱布', 'марля', 'شاش'],
  ['terry cloth', 'loop-water-cotton-cloth', '毛巾布', 'махровая ткань', 'قماش مناشف'],
  ['oilcloth', 'oil-coat-water-cloth', '油布', 'клеёнка', 'قماش مشمع'],
  ['tarpaulin', 'heavy-rain-canvas-sheet', '防水油布', 'брезент', 'قماش مشمع ثقيل'],
  ['chamois', 'soft-oil-skin-leather', '羚羊皮', 'замша для полировки', 'جلد شامواه'],
  ['buckskin', 'soft-deer-hide_skin', '鹿皮', 'оленья кожа', 'جلد الغزال'],
  ['rawhide', 'dry-raw-hide_skin', '生皮', 'сыромятная кожа', 'جلد غير مدبوغ'],
  ['sheepskin', 'wool-coat-sheep-skin', '羊皮', 'овчина', 'جلد الخروف'],
  ['down', 'soft-bird-feather', '羽绒', 'пух', 'زغب'],
  ['kapok', 'light-tree-pod-fiber', '木棉', 'капок', 'كابوك'],
  ['catgut', 'twist-gut-cord', '肠线', 'кетгут', 'أوتار معوية'],
  ['sinew', 'tough-muscle-cord', '筋腱纤维', 'сухожилие', 'وتر ليفي'],

  // Paper, wood, and plant craft materials
  ['parchment', 'thin-animal-write-skin', '羊皮纸', 'пергамент', 'رق'],
  ['vellum', 'fine-young-write-skin', '牛皮纸', 'велень', 'ورق رقي فاخر'],
  ['papyrus', 'press-reed-write-sheet', '莎草纸', 'папирус', 'بردي'],
  ['cardboard', 'thick-layer-paper', '纸板', 'картон', 'ورق مقوى'],
  ['paperboard', 'stiff-flat-paper-sheet', '硬纸板', 'тонкий картон', 'كرتون'],
  ['tissue paper', 'fine-thin-soft-paper', '薄纸', 'папиросная бумага', 'ورق مناديل'],
  ['sandpaper', 'sand-coat-rough-paper', '砂纸', 'наждачная бумага', 'ورق صنفرة'],
  ['wax paper', 'wax-coat-smooth-paper', '蜡纸', 'вощёная бумага', 'ورق مشمع'],
  ['tracing paper', 'clear-thin-draw-paper', '硫酸纸', 'калька', 'ورق شفاف'],
  ['plywood', 'glue-layer-wood-sheet', '胶合板', 'фанера', 'خشب رقائقي'],
  ['veneer', 'thin-surface-wood-sheet', '木皮', 'шпон', 'قشرة خشبية'],
  ['particleboard', 'press-wood-chip-board_plank', '刨花板', 'древесно-стружечная плита', 'لوح خشب مضغوط'],
  ['fiberboard', 'press-wood-fiber-sheet', '纤维板', 'древесноволокнистая плита', 'لوح ليفي'],
  ['lumber', 'saw-build-wood-plank', '成材木材', 'пиломатериал', 'أخشاب منشورة'],
  ['balsa', 'light_weight-soft-carve-wood', '轻木', 'бальса', 'خشب البلسا'],
  ['ebony', 'dense-black-hard-wood', '乌木', 'эбеновое дерево', 'أبنوس'],
  ['mahogany', 'red-brown-hard-wood', '桃花心木', 'красное дерево', 'ماهوجني'],
  ['teak', 'oil-rich-water-wood', '柚木', 'тик', 'خشب الساج'],
  ['rosewood', 'sweet-dark-red-wood', '紫檀木', 'палисандр', 'خشب الورد'],
  ['sandalwood', 'scent-pale-carve-wood', '檀香木', 'сандаловое дерево', 'خشب الصندل'],
  ['wicker', 'weave-thin-branch-material', '柳条编织料', 'плетёнка', 'خيزران مضفور'],
  ['rattan', 'bend-palm_tree-vine-stem', '藤条', 'ротанг', 'رتان'],
  ['raffia', 'strip-palm_tree-leaf-fiber', '拉菲草', 'рафия', 'رافية'],
  ['tapa', 'beat-bark-cloth', '树皮布', 'тапа', 'قماش اللحاء'],

  // Ceramics, stone, masonry, and glass
  ['plaster', 'soft-lime-wall-paste', '石膏灰泥', 'штукатурка', 'جص'],
  ['stucco', 'rough-outer-wall-paste', '外墙灰泥', 'стукко', 'جص خارجي'],
  ['grout', 'thin-tile-gap-mortar', '填缝剂', 'затирка', 'ملاط فواصل'],
  ['putty', 'soft-mold_cast-seal-paste', '腻子', 'замазка', 'معجون'],
  ['caulk', 'flex-gap-seal-paste', '填缝膏', 'герметик', 'مادة سادة'],
  ['porcelain', 'fine-white-bake-ceramic', '瓷器', 'фарфор', 'خزف صيني'],
  ['earthenware', 'low-heat-clay-ceramic', '陶器', 'фаянс', 'فخار'],
  ['stoneware', 'dense-hard-clay-ceramic', '炻器', 'каменная керамика', 'خزف حجري'],
  ['terracotta', 'red-brown-bake-clay', '赤陶', 'терракота', 'تراكوتا'],
  ['adobe', 'sun-dry-straw-brick', '土坯', 'саман', 'طوب لبن'],
  ['enamel', 'fuse-glass-coat-layer', '珐琅', 'эмаль', 'مينا'],
  ['glaze', 'melt-shine-ceramic-coat', '釉', 'глазурь', 'طلاء زجاجي'],
  ['clinker', 'hard-fuse-cement-lump', '熟料', 'клинкер', 'كلنكر'],
  ['asphalt', 'black-tar-stone-mix', '沥青混凝土', 'асфальт', 'أسفلت'],
  ['bitumen', 'thick-black-oil-tar', '天然沥青', 'битум', 'قار'],
  ['terrazzo', 'stone-chip-cement-floor', '水磨石', 'терраццо', 'تيرازو'],
  ['mosaic', 'small-tile-pattern-surface', '马赛克', 'мозаика', 'فسيفساء'],
  ['stained glass', 'color-light-window-glass', '彩色玻璃', 'витражное стекло', 'زجاج ملون'],
  ['frosted glass', 'rough-opaque-light-glass', '磨砂玻璃', 'матовое стекло', 'زجاج مصنفر'],
  ['tempered glass', 'heat-strong-safe-glass', '钢化玻璃', 'закалённое стекло', 'زجاج مقسى'],
  ['crystal glass', 'clear-lead_metal-shine-glass', '水晶玻璃', 'хрусталь', 'زجاج كريستال'],
  ['fiberglass', 'fine-glass-fiber-cloth', '玻璃纤维', 'стекловолокно', 'ألياف زجاجية'],

  // Polymers, synthetics, and composites
  ['nylon', 'synthetic-fiber', '尼龙', 'нейлон', 'نايلون'],
  ['polyester', 'synthetic-strong-cloth-fiber', '涤纶', 'полиэстер', 'بوليستر'],
  ['acrylic', 'clear-hard-plastic-sheet', '亚克力', 'акрил', 'أكريليك'],
  ['rayon', 'wood-pulp-silk-fiber', '人造丝', 'вискозный шёлк', 'رايون'],
  ['spandex', 'stretch-elastic-cloth-fiber', '氨纶', 'спандекс', 'إيلاستين'],
  ['latex', 'raw-milk-tree-rubber', '乳胶', 'латекс', 'لاتكس'],
  ['silicone', 'heat-safe-silicon-rubber', '硅胶', 'силикон', 'سيليكون'],
  ['vinyl', 'bend-tough-plastic-sheet', '乙烯基塑料', 'винил', 'فينيل'],
  ['polyethylene', 'light_weight-wax-plastic-sheet', '聚乙烯', 'полиэтилен', 'بولي إيثيلين'],
  ['polystyrene', 'light_weight-foam-plastic-block', '聚苯乙烯', 'полистирол', 'بوليسترين'],
  ['polyurethane', 'tough-foam-coat-plastic', '聚氨酯', 'полиуретан', 'بولي يوريثان'],
  ['epoxy', 'two-part-hard-resin', '环氧树脂', 'эпоксидная смола', 'إيبوكسي'],
  ['neoprene', 'water-tight-foam-rubber', '氯丁橡胶', 'неопрен', 'نيوبرين'],
  ['cellophane', 'clear-thin-plant-sheet', '玻璃纸', 'целлофан', 'سيلوفان'],
  ['aramid', 'heat-tough-synthetic-fiber', '芳纶', 'арамид', 'أراميد'],
  ['carbon fiber', 'light_weight-strong-carbon-fiber', '碳纤维', 'углеродное волокно', 'ألياف الكربون'],
  ['linoleum', 'flax-oil-cork-sheet', '油毡地板', 'линолеум', 'مشمع أرضيات'],

  // Organic shells, coatings, pigments, adhesives, fuels, and structural metals
  ['ivory', 'hard-white-tooth-bone', '象牙', 'слоновая кость', 'عاج'],
  ['mother of pearl', 'shine-color-inner-shell', '珍珠母', 'перламутр', 'عرق اللؤلؤ'],
  ['tortoiseshell', 'spot-brown-turtle-shell', '玳瑁', 'черепаховый панцирь', 'درق السلحفاة'],
  ['lacquer', 'hard-shine-tree-resin', '漆', 'лак', 'ورنيش صيني'],
  ['varnish', 'clear-hard-wood-coat', '清漆', 'олифа', 'ورنيش'],
  ['shellac', 'insect-resin-wood-coat', '虫胶', 'шеллак', 'شيلاك'],
  ['primer', 'base-coat-surface-paint', '底漆', 'грунтовка', 'طلاء تمهيدي'],
  ['sealant', 'gap-tight-water-paste', '密封胶', 'герметизирующая паста', 'مادة عازلة'],
  ['beeswax', 'bee-hive-yellow-wax', '蜂蜡', 'пчелиный воск', 'شمع العسل'],
  ['paraffin', 'white-oil-candle-wax', '石蜡', 'парафин', 'بارافين'],
  ['tallow', 'solid-animal-candle-fat', '牛脂', 'сало', 'شحم حيواني'],
  ['rosin', 'pine-amber-solid-resin', '松香', 'канифоль', 'قلفونية'],
  ['charcoal', 'burn-wood-black-carbon', '木炭', 'древесный уголь', 'فحم نباتي'],
  ['coke', 'heat-coal-fuel-carbon', '焦炭', 'кокс', 'فحم الكوك'],
  ['soot', 'fine-black-smoke-powder', '煤烟', 'сажа', 'سخام'],
  ['ochre', 'yellow-brown-earth-dye', '赭石颜料', 'охра', 'مغرة'],
  ['indigo', 'deep-blue-plant-dye', '靛蓝', 'индиго', 'نيلة'],
  ['steel', 'hard-iron', '钢', 'сталь', 'فولاذ'],
  ['brass', 'yellow-copper', '黄铜', 'латунь', 'نحاس أصفر'],
  ['aluminum', 'light-silver-metal', '铝', 'алюминий', 'ألمنيوم'],
  ['cast iron', 'mold_cast-hard-iron-metal', '铸铁', 'чугун', 'حديد زهر'],
  ['wrought iron', 'forge-tough-iron-metal', '熟铁', 'кованое железо', 'حديد مطاوع'],
  ['stainless steel', 'rust-free-shine-iron', '不锈钢', 'нержавеющая сталь', 'فولاذ مقاوم للصدأ'],
  ['pewter', 'soft-gray-tin-metal', '白镴', 'пьютер', 'بيوتر'],
  ['solder', 'low-melt-join-metal', '焊料', 'припой', 'سبيكة لحام'],
  ['sheet metal', 'thin-flat-metal-sheet', '金属薄板', 'листовой металл', 'صفائح معدنية'],
  ['tinplate', 'tin-coat-iron-sheet', '马口铁', 'белая жесть', 'صفيح مقصدر'],
  ['barbed wire', 'sharp-thorn-fence-wire', '带刺铁丝', 'колючая проволока', 'أسلاك شائكة'],
]

const CURATED_CLOTHING: Array<[string, string, string, string?, string?]> = [
  // Seated 1w base atoms
  ['garment', 'garment', '服装', 'одежда', 'ملبس'],
  ['shirt', 'shirt', '衬衫', 'рубашка', 'قميص'],
  ['coat', 'coat', '外套', 'пальто', 'معطف'],
  ['jacket', 'jacket', '夹克', 'куртка', 'سترة'],
  ['hat', 'hat', '帽子', 'шляпа', 'قبعة'],
  ['cap', 'cap', '无檐帽', 'кепка', 'طاقية'],
  ['crown', 'crown', '王冠', 'корона', 'تاج'],
  ['shoe', 'shoe', '鞋', 'туфля', 'حذاء'],
  ['sandal', 'sandal', '凉鞋', 'сандалия', 'صندل'],
  ['belt', 'belt', '腰带', 'ремень', 'حزام'],
  ['dress', 'dress', '连衣裙', 'платье', 'فستان'],
  ['skirt', 'skirt', '半身裙', 'юбка', 'تنورة'],
  ['pants', 'pants', '长裤', 'брюки', 'بنطال'],
  ['robe', 'robe', '长袍', 'халат', 'رداء'],
  ['cloak', 'cloak', '斗篷', 'плащ', 'عباءة'],
  ['hood', 'hood', '风帽', 'капюшон', 'غطاء رأس'],
  ['scarf', 'scarf', '围巾', 'шарф', 'وشاح'],
  ['collar', 'collar', '衣领', 'воротник', 'ياقة'],
  ['sleeve', 'sleeve', '袖子', 'рукав', 'كم'],
  ['pocket', 'pocket', '口袋', 'карман', 'جيب'],
  ['button', 'button', '纽扣', 'пуговица', 'زر'],
  ['suit', 'suit', '西装', 'костюм', 'بدلة'],
  ['uniform', 'uniform', '制服', 'униформа', 'زي رسمي'],
  ['veil', 'veil', '面纱', 'вуаль', 'حجاب شفاف'],
  ['mask', 'mask', '面具', 'маска', 'قناع'],
  ['buckle', 'buckle', '皮带扣', 'пряжка', 'إبزيم'],
  ['clasp', 'clasp', '扣环', 'застёжка', 'مشبك'],

  // Tops, trousers, outerwear, and everyday wear
  ['glove', 'hand-cover', '手套', 'перчатка', 'قفاز'],
  ['sock', 'soft-foot-sleeve', '袜子', 'носок', 'جورب'],
  ['apron', 'front-work-cloth', '围裙', 'фартук', 'مريلة'],
  ['zipper', 'tooth-slide-clasp', '拉链', 'молния', 'سحاب'],
  ['trousers', 'formal-long-pants', '西裤', 'брюки классические', 'سروال'],
  ['jeans', 'blue-cotton-work-pants', '牛仔裤', 'джинсы', 'جينز'],
  ['shorts', 'short-knee-pants', '短裤', 'шорты', 'سروال قصير'],
  ['leggings', 'tight-stretch-leg-pants', '打底裤', 'леггинсы', 'بنطال ضيق'],
  ['breeches', 'knee-tie-ride-pants', '马裤', 'бриджи', 'سروال ركوب'],
  ['overalls', 'chest-strap-work-pants', '背带工装裤', 'комбинезон', 'أفرول'],
  ['jumpsuit', 'one-piece-body-suit', '连体服', 'комбинезон цельный', 'بدلة قطعة واحدة'],
  ['sweater', 'warm-knit-wool-shirt', '毛衣', 'свитер', 'سترة صوفية'],
  ['jersey', 'knit-shirt', '针织衫', 'джерси', 'قميص محبوك'],
  ['cardigan', 'front-open-knit-jacket', '开衫', 'кардиган', 'سترة صوفية مفتوحة'],
  ['sweatshirt', 'thick-cotton-sport-shirt', '卫衣', 'свитшот', 'كنزة رياضية'],
  ['hoodie', 'hood-warm-cotton-shirt', '连帽衫', 'худи', 'كنزة بغطاء رأس'],
  ['blouse', 'soft-loose-woman-shirt', '女式衬衫', 'блузка', 'بلوزة'],
  ['tunic', 'long-loose-hip-shirt', '束腰外衣', 'туника', 'سترة طويلة'],
  ['vest', 'arm-bare-chest-jacket', '背心', 'жилет', 'صديرية'],
  ['waistcoat', 'formal-button-suit-jacket', '西装马甲', 'жилет классический', 'صدرية رسمية'],
  ['blazer', 'formal-collar-cloth-jacket', '西装外套', 'блейзер', 'سترة بليزر'],
  ['overcoat', 'heavy-long-winter-coat', '大衣', 'пальто длинное', 'معطف ثقيل'],
  ['raincoat', 'rain-coat', '雨衣', 'дождевик', 'معطف مطر'],
  ['trench coat', 'belt-two-row-coat', '风衣', 'тренчкот', 'معطف ترنش'],
  ['parka', 'fur-hood-winter-coat', '派克大衣', 'парка', 'معطف باركا'],
  ['anorak', 'wind-hood-pull-jacket', '防风衣', 'анорак', 'سترة واقية من الريح'],
  ['windbreaker', 'thin-wind-block-jacket', '防风夹克', 'ветровка', 'سترة ضد الريح'],
  ['poncho', 'head-hole-blanket-cloak', '披风', 'пончо', 'بونشو'],
  ['cape', 'shoulder-hang-short-cloak', '短斗篷', 'накидка', 'كاب'],
  ['shawl', 'wide-shoulder-wrap-scarf', '披肩', 'шаль', 'شال'],
  ['stole', 'long-formal-shoulder-scarf', '长披肩', 'палантин', 'وشاح كتف'],

  // Traditional & global garments
  ['kimono', 'wide-sleeve-wrap-robe', '和服', 'кимоно', 'كيمونو'],
  ['yukata', 'light-cotton-summer-robe', '浴衣', 'юката', 'يوكاتا'],
  ['sari', 'long-wrap-silk-dress', '纱丽', 'сари', 'ساري'],
  ['sarong', 'wrap-waist-cloth-skirt', '纱笼', 'саронг', 'سارونج'],
  ['kaftan', 'loose-long-belt-robe', '卡夫坦长袍', 'кафтан', 'قفطان'],
  ['toga', 'wrap-shoulder-wool-robe', '托加袍', 'тога', 'توجا'],
  ['kilt', 'fold-stripe-wool-skirt', '苏格兰裙', 'килт', 'كيلت'],
  ['cheongsam', 'high-collar-tight-dress', '旗袍', 'ципао', 'تشيونغسام'],
  ['hanbok', 'short-jacket-wide-skirt', '韩服', 'ханбок', 'هانبوك'],
  ['djellaba', 'hood-long-loose-robe', '杰拉巴袍', 'джеллаба', 'جلابية'],
  ['abaya', 'black-full-cover-cloak', '阿巴亚长袍', 'абая', 'عباءة سوداء'],
  ['hijab', 'head-neck-cloth-veil', '希贾布头巾', 'хиджаб', 'حجاب'],
  ['burqa', 'full-body-eye-veil', '罩袍', 'бурка', 'برقع'],

  // Formal, inner, sleep, swim, and protective wear
  ['gown', 'long-formal-ceremony-dress', '礼服长裙', 'вечернее платье', 'ثوب سهرة'],
  ['tuxedo', 'black-formal-evening-suit', '无尾礼服', 'смокинг', 'بدلة سهرة'],
  ['corset', 'tight-cord-waist-garment', '紧身胸衣', 'корсет', 'مشد خصر'],
  ['bodice', 'tight-upper-dress-garment', '紧身马甲', 'лиф', 'صدر الفستان'],
  ['petticoat', 'inner-skirt-layer-garment', '衬裙', 'нижняя юбка', 'تنورة داخلية'],
  ['undershirt', 'inner-skin-cotton-shirt', '汗衫', 'майка', 'قميص داخلي'],
  ['underpants', 'inner-hip-cotton-garment', '内裤', 'трусы', 'سروال داخلي'],
  ['bra', 'chest-support-inner-garment', '胸罩', 'бюстгальтер', 'حمالة صدر'],
  ['pajamas', 'soft-sleep-shirt-pants', '睡衣', 'пижама', 'بيجاما'],
  ['nightgown', 'loose-sleep-long-dress', '睡裙', 'ночная рубашка', 'قميص نوم'],
  ['bathrobe', 'bath-robe', '浴袍', 'банный халат', 'روب حمام'],
  ['swimsuit', 'tight-water-swim-garment', '泳衣', 'купальник', 'لباس سباحة'],
  ['bikini', 'two-piece-swim-garment', '比基尼', 'бикини', 'بيكيني'],
  ['wetsuit', 'warm-rubber-dive-suit', '潜水服', 'гидрокостюм', 'بدلة غوص'],
  ['leotard', 'tight-stretch-dance-garment', '紧身练功服', 'трико', 'بدلة رقص ضيقة'],
  ['tracksuit', 'loose-run-sport-suit', '运动服', 'спортивный костюм', 'بدلة رياضية'],
  ['spacesuit', 'air-seal-space-suit', '宇航服', 'скафандр', 'بدلة فضاء'],
  ['armor', 'metal-protect-body-coat', '盔甲', 'доспехи', 'درع'],
  ['chainmail', 'metal-ring-mesh-shirt', '锁子甲', 'кольчуга', 'درع حلقات'],
  ['cuirass', 'hard-plate-chest-shield', '胸甲', 'кираса', 'درع صدر'],
  ['gauntlet', 'metal-battle-hand-cover', '铁手套', 'латная рукавица', 'قفاز مدرع'],
  ['costume', 'role-garment', '戏服', 'костюм театральный', 'زي تنكري'],
  ['cassock', 'long-black-priest-robe', '教士长袍', 'ряса', 'ثوب كهنوتي'],
  ['diaper', 'soft-baby-waste-cloth', '尿布', 'подгузник', 'حفاض'],
  ['bib', 'neck-tie-eat-cloth', '围兜', 'слюнявчик', 'مريلة أطفال'],

  // Headwear, eyewear, footwear, and accessories
  ['helmet', 'head-shield', '头盔', 'шлем', 'خوذة'],
  ['tiara', 'half-ring-jewel-crown', '冠冕', 'тиара', 'تاج صغير'],
  ['turban', 'long-wrap-cloth-hat', '头巾帽', 'тюрбан', 'عمامة'],
  ['fez', 'red-cylinder-wool-hat', '土耳其毡帽', 'феска', 'طربوش'],
  ['beret', 'flat-round-wool-cap', '贝雷帽', 'берет', 'بيريه'],
  ['fedora', 'soft-dent-brim-hat', '软呢帽', 'федора', 'قبعة فيدورا'],
  ['sombrero', 'wide-sun-shade-hat', '墨西哥宽边帽', 'сомбреро', 'سومبريرو'],
  ['top hat', 'tall-cylinder-formal-hat', '高顶礼帽', 'цилиндр', 'قبعة عالية'],
  ['bonnet', 'chin-tie-cloth-hat', '系带软帽', 'чепец', 'قبعة برباط'],
  ['beanie', 'tight-knit-warm-cap', '针织冷帽', 'шапка-бини', 'قبعة صوفية'],
  ['straw hat', 'weave-straw-sun-hat', '草帽', 'соломенная шляпа', 'قبعة قش'],
  ['bandana', 'square-fold-head-scarf', '印花方巾', 'бандана', 'منديل رأس'],
  ['headband', 'stretch-brow-cloth-band', '发带', 'повязка на голову', 'عصابة رأس'],
  ['visor', 'front-eye-shade-cap', '遮阳帽檐', 'козырёк', 'واقية شمس للرأس'],
  ['earmuffs', 'warm-fur-ear-cover', '耳罩', 'наушники от холода', 'أغطية أذن دافئة'],
  ['goggles', 'tight-eye-shield-glass', '护目镜', 'защитные очки', 'نظارات واقية'],
  ['eyeglasses', 'twin-lens-frame-glass', '眼镜', 'очки', 'نظارات طبية'],
  ['sunglasses', 'dark-sun-lens-glass', '太阳镜', 'солнцезащитные очки', 'نظارات شمسية'],
  ['boot', 'tall-shoe', '靴子', 'сапог', 'حذاء طويل'],
  ['slipper', 'soft-inside-house-shoe', '拖鞋', 'тапочка', 'شبشب'],
  ['moccasin', 'soft-stitch-leather-shoe', '莫卡辛鞋', 'мокасин', 'حذاء موكاسين'],
  ['clog', 'solid-wood-base-shoe', '木屐', 'сабо', 'قبقاب'],
  ['sneaker', 'rubber-base-sport-shoe', '运动鞋', 'кроссовок', 'حذاء رياضي'],
  ['loafer', 'slip-smooth-leather-shoe', '乐福鞋', 'лофер', 'حذاء بدون رباط'],
  ['stocking', 'long-thin-leg-sleeve', '长筒袜', 'чулок', 'جورب طويل'],
  ['tights', 'waist-foot-stretch-pants', '连裤袜', 'колготки', 'جورب كامل'],
  ['mitten', 'thumb-split-warm-cover', '连指手套', 'варежка', 'قفاز بإبهام'],
  ['necktie', 'long-knot-collar-band', '领带', 'галстук', 'ربطة عنق'],
  ['bowtie', 'bow_knot-collar-cloth-band', '领结', 'галстук-бабочка', 'ربطة عنق فراشة'],
  ['suspenders', 'shoulder-clip-pants-strap', '背带', 'подтяжки', 'حمالات بنطال'],
  ['sash', 'wide-cloth-waist-band', '腰带饰带', 'кушак', 'وشاح خصر'],
  ['brooch', 'pin-jewel', '胸针', 'брошь', 'بروش'],
  ['bracelet', 'wrist-metal-jewel-ring', '手镯', 'браслет', 'سوار'],
  ['necklace', 'neck-chain-jewel-cord', '项链', 'ожерелье', 'عقد'],
  ['pendant', 'hang-neck-chain-jewel', '吊坠', 'кулон', 'قلادة'],
  ['locket', 'open-small-neck-case', '纪念盒吊坠', 'медальон', 'قلادة حافظة'],
  ['earring', 'ear-ring', '耳环', 'серьга', 'قرط'],
  ['anklet', 'ankle-chain-jewel-ring', '脚链', 'браслет на щиколотку', 'خلخال'],
  ['cufflink', 'sleeve-edge-metal-button', '袖扣', 'запонка', 'زر كم'],
  ['wrist watch', 'wrist-strap-watch_clock', '手表', 'наручные часы', 'ساعة يد'],
]

const CURATED_FURNITURE: Array<[string, string, string, string?, string?]> = [
  // Seated 1w base atoms
  ['chair', 'chair', '椅子', 'стул', 'كرسي'],
  ['table', 'table', '桌子', 'стол', 'طاولة'],
  ['bed', 'bed', '床', 'кровать', 'سرير'],
  ['bench', 'bench', '长凳', 'скамья', 'مقعد طويل'],
  ['stool', 'stool', '凳子', 'табурет', 'كرسي بلا مسند'],
  ['desk', 'desk', '书桌', 'письменный стол', 'مكتب'],
  ['shelf', 'shelf', '架子', 'полка', 'رف'],
  ['cabinet', 'cabinet', '柜子', 'шкаф', 'خزانة'],
  ['mirror', 'mirror', '镜子', 'зеркало', 'مرآة'],
  ['lamp', 'lamp', '灯', 'лампа', 'مصباح'],
  ['rug', 'rug', '小地毯', 'коврик', 'سجادة صغيرة'],
  ['carpet', 'carpet', '地毯', 'ковёр', 'سجاد'],
  ['curtain', 'curtain', '窗帘', 'штора', 'ستارة'],
  ['pillow', 'pillow', '枕头', 'подушка', 'وسادة'],
  ['blanket', 'blanket', '毯子', 'одеяло', 'بطانية'],
  ['cushion', 'cushion', '坐垫', 'подушка диванная', 'مسند ناعم'],
  ['mat', 'mat', '垫子', 'циновка', 'حصيرة'],
  ['cradle', 'cradle', '摇篮', 'колыбель', 'مهد'],
  ['throne', 'throne', '王座', 'трон', 'عرش'],
  ['quilt', 'quilt', '被子', 'стёганое одеяло', 'لحاف'],
  ['screen', 'screen', '屏风', 'ширма', 'حاجز'],
  ['rack', 'rack', '置物架', 'стеллаж', 'حامل رفوف'],
  ['stand', 'stand', '支架', 'подставка', 'مسند'],
  ['altar', 'altar', '祭坛', 'алтарь', 'مذبح'],
  ['oven', 'oven', '烤炉', 'печь', 'فرن'],
  ['sink', 'sink_basin', '水槽', 'раковина', 'حوض غسيل'],
  ['toilet', 'toilet', '马桶', 'унитаз', 'مرحاض'],
  ['clock', 'clock', '时钟', 'часы', 'ساعة حائط'],
  ['candle', 'candle', '蜡烛', 'свеча', 'شمعة'],
  ['lantern', 'lantern', '灯笼', 'фонарь', 'فانوس'],

  // Seating
  ['couch', 'long-chair', '长沙发', 'диван', 'أريكة'],
  ['sofa', 'soft-cushion-long-bench', '软沙发', 'софа', 'كنبة'],
  ['loveseat', 'two-person-soft-bench', '双人沙发', 'двухместный диван', 'أريكة لشخصين'],
  ['divan', 'low-pillow-wall-bench', '无靠背沙发', 'диван без спинки', 'ديوان'],
  ['armchair', 'arm-rest-soft-chair', '扶手椅', 'кресло', 'كرسي بذراعين'],
  ['rocking chair', 'curve-base-rock_sway-chair', '摇椅', 'кресло-качалка', 'كرسي هزاز'],
  ['recliner', 'tilt-back-rest-chair', '躺椅', 'кресло-реклайнер', 'كرسي استرخاء'],
  ['folding chair', 'hinge-fold-flat-chair', '折叠椅', 'складной стул', 'كرسي قابل للطي'],
  ['swivel chair', 'spin-post-office-chair', '旋转椅', 'вращающийся стул', 'كرسي دوار'],
  ['high chair', 'tall-leg-baby-chair', '儿童高脚椅', 'детский стульчик', 'كرسي أطفال عال'],
  ['wheelchair', 'twin-wheel-sit-chair', '轮椅', 'инвалидная коляска', 'كرسي متحرك'],
  ['deck chair', 'canvas-fold-sun-chair', '甲板躺椅', 'шезлонг', 'كرسي شاطئ'],
  ['barstool', 'tall-foot-rest-stool', '吧台凳', 'барный стул', 'كرسي بار عال'],
  ['footstool', 'low-foot-rest-stool', '脚凳', 'скамеечка для ног', 'مسند قدمين'],
  ['ottoman', 'soft-cushion-foot-bench', '软脚凳', 'пуф', 'مقعد عثماني'],
  ['pew', 'long-worship-hall-bench', '教堂长椅', 'церковная скамья', 'مقعد كنيسة'],
  ['banquette', 'wall-build-cushion-bench', '靠墙长椅', 'банкетка', 'أريكة جدارية'],

  // Sleeping & bedding
  ['hammock', 'hang-rope-net-bed', '吊床', 'гамак', 'أرجوحة شبكية'],
  ['crib', 'young-bed', '婴儿床', 'детская кроватка', 'سرير رضيع'],
  ['bassinet', 'basket-baby-sleep-cradle', '摇篮床', 'люлька', 'سلة مهد'],
  ['cot', 'light_weight-fold-camp-bed', '折叠行军床', 'раскладушка', 'سرير مخيم'],
  ['bunk bed', 'two-level-stack-bed', '上下铺', 'двухъярусная кровать', 'سرير بطابقين'],
  ['canopy bed', 'four-post-curtain-bed', '四柱帐床', 'кровать с балдахином', 'سرير بمظلة'],
  ['daybed', 'bench-form-rest-bed', '坐卧两用床', 'кушетка', 'سرير نهاري'],
  ['waterbed', 'water-bag-fill-bed', '水床', 'водяная кровать', 'سرير مائي'],
  ['mattress', 'thick-soft-sleep-cushion', '床垫', 'матрас', 'مرتبة'],
  ['air mattress', 'air-fill-sleep-cushion', '充气床垫', 'надувной матрас', 'مرتبة هوائية'],
  ['futon', 'fold-floor-bed', '日式床垫', 'футон', 'فوتون'],
  ['headboard', 'bed-head-wall-board_plank', '床头板', 'изголовье кровати', 'لوح رأس السرير'],
  ['bedsheet', 'bed-cloth', '床单', 'простыня', 'ملاءة سرير'],
  ['duvet', 'feather-fill-soft-blanket', '羽绒被', 'пуховое одеяло', 'لحاف ريش'],
  ['bedspread', 'top-cover-bed-cloth', '床罩', 'покрывало', 'غطاء سرير'],
  ['pillowcase', 'cloth-cover-pillow-bag', '枕套', 'наволочка', 'كيس وسادة'],
  ['bolster', 'long-cylinder-bed-pillow', '长圆枕', 'валик', 'وسادة أسطوانية'],

  // Storage, tables, and surfaces
  ['drawer', 'slide-pull-cabinet-box', '抽屉', 'выдвижной ящик', 'درج'],
  ['wardrobe', 'tall-garment-hang-cabinet', '衣柜', 'гардероб', 'خزانة ملابس'],
  ['closet', 'wall-build-garment-room', '壁橱', 'стенной шкаф', 'خزانة حائط'],
  ['dresser', 'wide-mirror-slide-cabinet', '梳妆柜', 'комод с зеркалом', 'خزانة بمرآة'],
  ['chest of drawers', 'stack-slide-garment-cabinet', '五斗柜', 'комод', 'خزانة أدراج'],
  ['bookcase', 'book-case', '书柜', 'книжный шкаф', 'خزانة كتب'],
  ['bookshelf', 'book-shelf', '书架', 'книжная полка', 'رف كتب'],
  ['cupboard', 'dish-store-door-cabinet', '碗柜', 'буфет', 'خزانة أطباق'],
  ['sideboard', 'low-long-dish-cabinet', '餐边柜', 'сервант', 'بوفيه جانبي'],
  ['credenza', 'long-low-office-cabinet', '矮柜', 'креденца', 'خزانة منخفضة'],
  ['medicine cabinet', 'wall-mirror-medicine-cabinet', '药箱柜', 'аптечный шкафчик', 'خزانة أدوية'],
  ['filing cabinet', 'metal-paper-record-cabinet', '文件柜', 'картотечный шкаф', 'خزانة ملفات'],
  ['locker', 'narrow-metal-lock-cabinet', '储物柜', 'шкафчик с замком', 'خزانة مقفلة'],
  ['nightstand', 'small-bed-side-table', '床头柜', 'тумбочка', 'طاولة سرير جانبية'],
  ['coffee table', 'low-front-bench-table', '茶几', 'журнальный столик', 'طاولة قهوة'],
  ['dining table', 'large-meal-eat-table', '餐桌', 'обеденный стол', 'طاولة طعام'],
  ['side table', 'small-chair-side-table', '边桌', 'приставной столик', 'طاولة جانبية'],
  ['console table', 'narrow-wall-hall-table', '玄关桌', 'консольный столик', 'طاولة حائط'],
  ['folding table', 'hinge-fold-leg-table', '折叠桌', 'складной стол', 'طاولة قابلة للطي'],
  ['picnic table', 'bench-join-park-table', '野餐桌', 'стол для пикника', 'طاولة نزهة'],
  ['drafting table', 'tilt-top-draw-desk', '绘图桌', 'чертёжный стол', 'طاولة رسم'],
  ['vanity', 'mirror-beauty-sit-table', '梳妆台', 'туалетный столик', 'طاولة زينة'],
  ['washstand', 'water-basin-wash-table', '洗脸台', 'умывальник', 'منضدة غسيل'],
  ['counter', 'long-flat-work-table', '柜台', 'прилавок', 'منضدة عرض'],
  ['bar counter', 'tall-drink-serve-table', '吧台', 'барная стойка', 'منضدة مشروبات'],
  ['podium', 'raise-speak-platform-stand', '讲台', 'подиум', 'منصة خطابة'],
  ['lectern', 'slant-book-read-stand', '讲经台', 'пюпитр', 'حامل قراءة'],
  ['pulpit', 'raise-priest-speak-stand', '布道坛', 'кафедра проповедника', 'منبر'],
  ['easel', 'three-leg-paint-stand', '画架', 'мольберт', 'حامل لوحات'],
  ['workbench', 'heavy-wood-craft-table', '工作台', 'верстак', 'طاولة عمل'],
  ['ironing board', 'narrow-cloth-press-board_plank', '熨衣板', 'гладильная доска', 'لوح كي'],
  ['coat rack', 'hook-post-coat-stand', '衣帽架', 'вешалка-стойка', 'علاقة معاطف'],
  ['wine rack', 'grid-bottle-hold-rack', '酒架', 'винная полка', 'رف نبيذ'],
  ['shoe rack', 'low-shelf-shoe-rack', '鞋架', 'полка для обуви', 'رف أحذية'],

  // Lighting, textiles, and fixtures
  ['chandelier', 'hang-branch-ceiling-lamp', '吊灯', 'люстра', 'ثريا'],
  ['sconce', 'wall-mount-shade-lamp', '壁灯', 'бра', 'مصباح جداري'],
  ['floor lamp', 'tall-floor-stand-lamp', '落地灯', 'торшер', 'مصباح أرضي'],
  ['table lamp', 'small-shade-table-lamp', '台灯', 'настольная лампа', 'مصباح طاولة'],
  ['desk lamp', 'bend-arm-desk-lamp', '书桌灯', 'лампа для письменного стола', 'مصباح مكتب'],
  ['candlestick', 'tall-candle-cup-stand', '烛台', 'подсвечник', 'شمعدان'],
  ['candelabra', 'branch-many-candle-stand', '枝形烛台', 'канделябр', 'شمعدان متفرع'],
  ['folding screen', 'hinge-panel-room-screen', '折叠屏风', 'складная ширма', 'حاجز مطوي'],
  ['tapestry', 'weave-picture-wall-cloth', '挂毯', 'гобелен', 'نسيج جداري'],
  ['drape', 'heavy-fold-window-curtain', '厚窗帘', 'портьера', 'ستارة ثقيلة'],
  ['window blind', 'strip-tilt-window-shade', '百叶窗帘', 'жалюзи', 'ستارة شرائح'],
  ['shutter', 'hinge-wood-window-cover', '百叶窗板', 'ставень', 'مصراع نافذة'],
  ['tablecloth', 'flat-cover-table-cloth', '桌布', 'скатерть', 'مفرش طاولة'],
  ['doormat', 'rough-door-wipe-mat', '门垫', 'придверный коврик', 'دواسة باب'],
  ['fireplace', 'brick-wall-fire-oven', '壁炉', 'камин', 'مدفأة'],
  ['wood stove', 'iron-box-wood-oven', '柴火炉', 'дровяная печь', 'موقد حطب'],
  ['bathtub', 'deep-body-bath-tub', '浴缸', 'ванна', 'حوض استحمام'],
  ['grandfather clock', 'tall-wood-case-clock', '落地摆钟', 'напольные часы', 'ساعة أرضية طويلة'],
]

const CURATED_CONTAINERS: Array<[string, string, string, string?, string?]> = [
  // Seated 1w base atoms
  ['box', 'box', '盒子', 'коробка', 'صندوق'],
  ['bag', 'bag', '袋子', 'сумка', 'حقيبة'],
  ['cup', 'cup', '杯子', 'чашка', 'كوب'],
  ['mug', 'mug', '马克杯', 'кружка', 'قدح'],
  ['bowl', 'bowl', '碗', 'миска', 'وعاء'],
  ['pot', 'pot', '锅', 'горшок', 'قدر'],
  ['pan', 'pan', '平底锅', 'сковорода', 'مقلاة'],
  ['jar', 'jar', '罐子', 'банка', 'جرة'],
  ['bottle', 'bottle', '瓶子', 'бутылка', 'زجاجة'],
  ['jug', 'jug', '大壶', 'кувшин', 'إبريق'],
  ['bucket', 'bucket', '水桶', 'ведро', 'دلو'],
  ['basket', 'basket', '篮子', 'корзина', 'سلة'],
  ['barrel', 'barrel', '木桶', 'бочка', 'برميل'],
  ['plate', 'plate', '盘子', 'тарелка', 'طبق'],
  ['dish', 'dish', '浅碟', 'блюдо', 'صحن'],
  ['trough', 'trough', '长槽', 'корыто', 'معلف'],
  ['basin', 'basin', '面盆', 'таз', 'طشت'],
  ['tub', 'tub', '大盆', 'кадка', 'حوض'],
  ['envelope', 'envelope', '信封', 'конверт', 'مظروف'],
  ['sheath', 'sheath', '刀鞘', 'ножны', 'غمد'],
  ['quiver', 'quiver', '箭袋', 'колчан', 'جعبة سهام'],
  ['pack', 'pack', '背包', 'ранец', 'حزمة حمل'],
  ['vessel', 'vessel', '器皿', 'сосуд', 'إناء'],
  ['can', 'can_container', '罐头', 'жестяная банка', 'علبة معدنية'],
  ['chest', 'chest_box', '大箱子', 'сундук', 'صندوق كبير'],

  // Drinking & pouring vessels
  ['amphora', 'two-handle-clay-jar', '双耳陶罐', 'амфора', 'أمفورة'],
  ['chalice', 'stem-ritual-metal-cup', '圣杯', 'чаша потир', 'كأس طقسي'],
  ['goblet', 'tall-stem-drink-cup', '高脚杯', 'кубок', 'كأس بساق'],
  ['tumbler', 'flat-base-glass-cup', '平底玻璃杯', 'стакан', 'كوب زجاجي'],
  ['wineglass', 'thin-stem-wine-cup', '红酒杯', 'бокал', 'كأس نبيذ'],
  ['tankard', 'tall-lid-beer-mug', '带盖啤酒杯', 'пивная кружка', 'قدح بغطاء'],
  ['pitcher', 'spout-handle-pour-jug', '冷水壶', 'кувшин с носиком', 'إبريق صب'],
  ['carafe', 'wide-base-glass-jug', '玻璃水瓶', 'графин', 'دورق زجاجي'],
  ['decanter', 'stop-neck-wine-bottle', '醒酒器', 'декантер', 'دورق نبيذ'],
  ['flagon', 'large-lid-wine-jug', '大酒壶', 'фляга столовая', 'إبريق كبير'],
  ['flask', 'narrow-bottle', '细颈瓶', 'фляжка', 'قارورة'],
  ['canteen', 'flat-strap-water-bottle', '水壶', 'фляга походная', 'زمزمية'],
  ['thermos', 'heat-seal-drink-bottle', '保温瓶', 'термос', 'ترمس'],
  ['kettle', 'spout-boil-water-pot', '烧水壶', 'чайник', 'غلاية'],
  ['teapot', 'tea-pot', '茶壶', 'заварочный чайник', 'إبريق شاي'],
  ['coffeepot', 'tall-brew-coffee-pot', '咖啡壶', 'кофейник', 'إبريق قهوة'],
  ['samovar', 'fire-tube-tea-pot', '俄式茶炊', 'самовар', 'سماور'],

  // Cooking & dining vessels
  ['cauldron', 'large-iron-fire-pot', '大铁锅', 'котёл', 'مرجل'],
  ['wok', 'round-deep-fry-pan', '炒锅', 'вок', 'مقلاة ووك'],
  ['skillet', 'heavy-handle-fry-pan', '铸铁煎锅', 'чугунная сковорода', 'مقلاة ثقيلة'],
  ['saucepan', 'deep-long-handle-pot', '长柄煮锅', 'сотейник', 'قدر بيد طويلة'],
  ['stockpot', 'tall-two-handle-pot', '高汤锅', 'кастрюля для бульона', 'قدر حساء عميق'],
  ['colander', 'hole-drain-wash-bowl', '滤盆', 'дуршлаг', 'مصفاة عميقة'],
  ['strainer', 'fine-mesh-drain-bowl', '滤网', 'сито с ручкой', 'مصفاة شبكية'],
  ['tray', 'flat-plate', '托盘', 'поднос', 'صينية'],
  ['platter', 'large-oval-serve-plate', '大菜盘', 'большое блюдо', 'طبق تقديم كبير'],
  ['saucer', 'small-cup-base-plate', '茶托', 'блюдце', 'صحن فنجان'],
  ['tureen', 'deep-lid-soup-bowl', '汤盆', 'супница', 'وعاء حساء بغطاء'],
  ['ramekin', 'small-bake-ceramic-bowl', '烤盅', 'рамекин', 'وعاء خبز صغير'],
  ['cruet', 'small-spout-oil-bottle', '调味瓶', 'графинчик для масла', 'قارورة زيت صغيرة'],
  ['lunchbox', 'carry-lid-meal-box', '饭盒', 'ланч-бокс', 'صندوق غداء'],
  ['breadbox', 'lid-table-bread-box', '面包箱', 'хлебница', 'صندوق خبز'],

  // Bulk storage, casks, crates, and industrial containers
  ['sack', 'large-coarse-cloth-bag', '麻袋', 'мешок', 'كيس خيش'],
  ['pouch', 'small-soft-draw-bag', '小袋', 'кисет', 'جراب صغير'],
  ['crate', 'wood-strip-ship-box', '板条箱', 'решётчатый ящик', 'صندوق خشبي مفرغ'],
  ['bin', 'store-box', '储物箱', 'контейнер для хранения', 'صندوق تخزين'],
  ['vat', 'giant-open-liquid-tub', '大桶', 'чан', 'حوض تخمير كبير'],
  ['cask', 'tight-plank-wine-barrel', '酒桶', 'бочонок', 'برميل نبيذ'],
  ['keg', 'wood-barrel', '小木桶', 'кег', 'برميل صغير'],
  ['cistern', 'water-store-wall-basin', '蓄水池', 'цистерна', 'صهريج مياه'],
  ['tank', 'large-seal-fluid-vessel', '储罐', 'резервуар', 'خزان'],
  ['silo', 'tall-cylinder-grain-tower', '筒仓', 'силос', 'صومعة حبوب'],
  ['hamper', 'large-lid-weave-basket', '大藤篮', 'бельевая корзина', 'سلة بغطاء'],
  ['hopper', 'funnel-pour-grain-box', '料斗', 'бункер', 'قادوس'],
  ['pallet', 'flat-wood-lift-frame', '托盘架', 'поддон', 'منصة نقالة'],
  ['shipping container', 'large-iron-goods-box', '集装箱', 'грузовой контейнер', 'حاوية شحن'],
  ['carton', 'fold-paper-ship-box', '纸箱', 'картонная коробка', 'علبة كرتون'],
  ['canister', 'tight-lid-metal-jar', '密封罐', 'жестяная банка с крышкой', 'علبة محكمة'],
  ['jerrycan', 'flat-handle-fuel-can_container', '油桶', 'канистра', 'جالون وقود'],
  ['watering can', 'long-spout-plant-jug', '浇水壶', 'лейка', 'إبريق سقي'],

  // Bags, luggage, cases, and personal holders
  ['travel trunk', 'large-lock-travel-chest_box', '旅行大箱', 'дорожный сундук', 'صندوق سفر'],
  ['satchel', 'shoulder-strap-flap-bag', '斜挎书包', 'сумка через плечо', 'حقيبة كتف'],
  ['knapsack', 'canvas-strap-back-bag', '帆布背包', 'вещевой мешок', 'حقيبة ظهر قماشية'],
  ['backpack', 'back-bag', '双肩包', 'рюкзак', 'حقيبة ظهر'],
  ['duffel bag', 'long-cylinder-cloth-bag', '旅行筒包', 'спортивная сумка', 'حقيبة أسطوانية'],
  ['tote bag', 'open-two-handle-bag', '托特包', 'сумка-тоут', 'حقيبة يد مفتوحة'],
  ['handbag', 'carry-handle-hand-bag', '手提包', 'дамская сумочка', 'حقيبة يد'],
  ['saddlebag', 'horse-side-pair-bag', '马鞍袋', 'перемётная сума', 'خرج السرج'],
  ['suitcase', 'flat-hinge-travel-box', '手提箱', 'чемодан', 'حقيبة سفر'],
  ['briefcase', 'brief-case', '公文包', 'портфель', 'حقيبة مستندات'],
  ['wallet', 'flat-fold-money-case', '钱包', 'кошелёк', 'محفظة'],
  ['purse', 'small-clasp-coin-bag', '零钱包', 'кошелёчек', 'كيس نقود'],
  ['scabbard', 'rigid-long-sword-sheath', '剑鞘', 'ножны для меча', 'غمد سيف'],
  ['holster', 'belt-leather-gun-sheath', '枪套', 'кобура', 'جراب مسدس'],
  ['creel', 'weave-fish-carry-basket', '鱼篓', 'рыболовная корзина', 'سلة صيد سمك'],

  // Decorative, ritual, laboratory, and office containers
  ['vase', 'flower-jar', '花瓶', 'ваза', 'مزهرية'],
  ['urn', 'tall-foot-ash-jar', '骨灰瓮', 'урна', 'جرة رماد'],
  ['casket', 'small-jewel-lid-box', '首饰盒', 'шкатулка', 'صندوق مجوهرات'],
  ['coffin', 'long-wood-death-box', '棺材', 'гроб', 'تابوت'],
  ['sarcophagus', 'carve-stone-death-box', '石棺', 'саркофаг', 'تابوت حجري'],
  ['reliquary', 'sacred-bone-shrine-box', '圣骨盒', 'реликварий', 'صندوق ذخائر مقدسة'],
  ['capsule', 'small-seal-medicine-shell', '胶囊', 'капсула', 'كبسولة'],
  ['vial', 'small-bottle', '小药瓶', 'флакон', 'قنينة صغيرة'],
  ['ampoule', 'heat-seal-glass-bottle', '安瓿瓶', 'ампула', 'أمبولة'],
  ['beaker', 'spout-cylinder-glass-cup', '烧杯', 'лабораторный стакан', 'كأس مختبر'],
  ['test tube', 'narrow-round-glass-tube', '试管', 'пробирка', 'أنبوب اختبار'],
  ['petri dish', 'shallow-lid-glass-dish', '培养皿', 'чашка Петри', 'طبق بتري'],
  ['crucible', 'heat-melt-metal-pot', '坩埚', 'тигель', 'بوتقة'],
  ['mortar bowl', 'thick-stone-grind-bowl', '研钵', 'ступка', 'هاون طحن'],
  ['alembic', 'boil-dome-tube-vessel', '蒸馏器', 'перегонный куб', 'إنبيق'],
  ['folder', 'fold-card-paper-cover', '文件夹', 'папка', 'ملف أوراق'],
  ['binder', 'ring-clip-paper-cover', '活页夹', 'скоросшиватель', 'مجلد حلقات'],
  ['flowerpot', 'drain-hole-plant-pot', '花盆', 'цветочный горшок', 'أصيص زهور'],
  ['birdcage', 'wire-bar-bird-cage', '鸟笼', 'птичья клетка', 'قفص طيور'],
  ['inkwell', 'small-desk-ink-jar', '墨水瓶', 'чернильница', 'محبرة'],
  ['toolbox', 'handle-metal-tool-box', '工具箱', 'ящик для инструментов', 'صندوق أدوات'],
  ['strongbox', 'heavy-iron-lock-box', '保险箱', 'сейф-шкатулка', 'صندوق حديدي مقفل'],
  ['mailbox', 'post-slot-mail-box', '信箱', 'почтовый ящик', 'صندوق بريد'],
  ['ballot box', 'slot-seal-vote-box', '投票箱', 'урна для голосования', 'صندوق اقتراع'],
  ['wineskin', 'sew-leather-wine-bag', '皮酒袋', 'бурдюк', 'قربة نبيذ'],
  ['gourd bottle', 'dry-fruit-shell-bottle', '葫芦瓶', 'тыква-горлянка', 'قارورة قرع'],
  ['food storage box', 'seal-lid-food-box', '保鲜盒', 'пищевой контейнер', 'علبة حفظ طعام'],
  ['eye-cup', 'eye-wash-cup', '洗眼杯', 'глазная ванночка', 'كأس غسل العين'],
]

const CURATED_BUILDINGS: Array<[string, string, string, string?, string?]> = [
  // Seated 1w base atoms
  ['house', 'house', '房屋', 'дом', 'بيت'],
  ['hut', 'hut', '小屋', 'хижина', 'كوخ'],
  ['tent', 'tent', '帐篷', 'палатка', 'خيمة'],
  ['barn', 'barn', '谷仓', 'амбар', 'حظيرة'],
  ['shed', 'shed', '棚屋', 'сарай', 'سقيفة'],
  ['tower', 'tower', '塔', 'башня', 'برج'],
  ['castle', 'castle', '城堡', 'замок', 'قلعة'],
  ['palace', 'palace', '宫殿', 'дворец', 'قصر'],
  ['temple', 'temple', '神庙', 'храм', 'معبد'],
  ['shrine', 'shrine', '神龛', 'святилище', 'ضريح'],
  ['bridge', 'bridge', '桥', 'мост', 'جسر'],
  ['wall', 'wall', '墙', 'стена', 'جدار'],
  ['gate', 'gate', '大门', 'ворота', 'بوابة'],
  ['arch', 'arch', '拱门', 'арка', 'قوس'],
  ['dome', 'dome', '穹顶', 'купол', 'قبة'],
  ['roof', 'roof', '屋顶', 'крыша', 'سقف'],
  ['floor', 'floor', '地板', 'пол', 'أرضية'],
  ['ceiling', 'ceiling', '天花板', 'потолок', 'سقف داخلي'],
  ['room', 'room', '房间', 'комната', 'غرفة'],
  ['hall', 'hall', '大厅', 'зал', 'قاعة'],
  ['porch', 'porch', '门廊', 'крыльцо', 'شرفة مدخل'],
  ['loft', 'loft', '阁楼', 'чердачное помещение', 'علية'],
  ['school', 'school', '学校', 'школа', 'مدرسة'],
  ['shop', 'shop', '商店', 'магазин', 'دكان'],
  ['market', 'market', '市场', 'рынок', 'سوق'],
  ['bank', 'bank', '银行', 'банк', 'مصرف'],
  ['prison', 'prison', '监狱', 'тюрьма', 'سجن'],
  ['jail', 'jail', '看守所', 'арестный дом', 'حبس'],
  ['factory', 'factory', '工厂', 'завод', 'مصنع'],
  ['farm', 'farm', '农场', 'ферма', 'مزرعة'],
  ['port', 'port', '港口', 'порт', 'ميناء'],
  ['dock', 'dock', '码头', 'док', 'رصيف سفن'],
  ['harbor', 'harbor', '海港', 'гавань', 'مرفأ'],
  ['station', 'station', '车站', 'станция', 'محطة'],
  ['theater', 'theater', '剧院', 'театр', 'مسرح'],
  ['arena', 'arena', '竞技场', 'арена', 'حلبة'],
  ['hospital', 'hospital', '医院', 'больница', 'مستشفى'],
  ['library', 'library', '图书馆', 'библиотека', 'مكتبة'],
  ['museum', 'museum', '博物馆', 'музей', 'متحف'],
  ['office', 'office', '办公室', 'офис', 'مكتب عمل'],
  ['fort', 'fort', '堡垒', 'форт', 'حصن'],
  ['tomb', 'tomb', '坟墓', 'гробница', 'قبر'],
  ['vault', 'vault', '拱顶库房', 'свод', 'قبو'],
  ['monument', 'monument', '纪念碑', 'памятник', 'نصب تذكاري'],
  ['shelter', 'shelter', '避难所', 'укрытие', 'مأوى'],
  ['dam', 'dam', '大坝', 'плотина', 'سد'],
  ['canal', 'canal', '运河', 'канал', 'قناة مائية'],
  ['forge', 'forge', '铁匠铺', 'кузница', 'محددة'],
  ['stable', 'stable_barn', '马厩', 'конюшня', 'إسطبل'],
  ['store', 'store_shop', '百货店', 'лавка', 'متجر'],
  ['stage', 'stage_theater', '舞台', 'сцена', 'خشبة مسرح'],
  ['plaza', 'square_plaza', '广场', 'площадь', 'ساحة'],
  ['yard', 'yard', '院子', 'двор', 'فناء'],
  ['garden', 'garden', '花园', 'сад', 'حديقة'],

  // Vernacular, residential, and multi-unit dwellings
  ['igloo', 'snow-block-dome-hut', '冰屋', 'иглу', 'كوخ جليدي'],
  ['yurt', 'round-wool-frame-tent', '蒙古包', 'юрта', 'يورت'],
  ['tipi', 'cone-pole-skin-tent', '圆锥帐篷', 'типи', 'خيمة مخروطية'],
  ['wigwam', 'dome-bark-frame-hut', '圆顶小屋', 'вигвам', 'كوخ لحاء مقبب'],
  ['longhouse', 'long-timber-clan-house', '长屋', 'длинный дом', 'بيت طويل'],
  ['cabin', 'log-wood-forest-house', '木屋', 'изба', 'كوخ خشبي'],
  ['chalet', 'steep-roof-mountain-house', '木屋别墅', 'шале', 'شاليه'],
  ['villa', 'garden-country-large-house', '乡村别墅', 'вилла', 'فيلا'],
  ['mansion', 'great-many-room-house', '豪宅', 'особняк', 'قصر سكني'],
  ['manor', 'noble-great-land-house', '庄园宅邸', 'усадьба', 'عزبة'],
  ['cottage', 'small-village-garden-house', '农舍', 'коттедж', 'كوخ ريفي'],
  ['bungalow', 'one-story_floor-porch-house', '平房', 'бунгало', 'بيت بطابق واحد'],
  ['apartment', 'single-rent-dwell-room', '公寓套间', 'квартира', 'شقة'],
  ['apartment building', 'many-unit-dwell-house', '公寓楼', 'многоквартирный дом', 'عمارة سكنية'],
  ['tenement', 'dense-city-rent-house', '廉租公寓楼', 'доходный дом', 'مبنى سكني مكتظ'],
  ['dormitory', 'student-sleep-hall-house', '宿舍楼', 'общежитие', 'سكن طلابي'],
  ['skyscraper', 'giant-tall-city-tower', '摩天大楼', 'небоскрёб', 'ناطحة سحاب'],
  ['stilt house', 'post-raise-water-house', '吊脚楼', 'дом на сваях', 'بيت على ركائز'],
  ['treehouse', 'tree-branch-wood-hut', '树屋', 'домик на дереве', 'بيت شجرة'],

  // Sacred, memorial, and monumental architecture
  ['church', 'worship-house', '教堂', 'церковь', 'كنيسة'],
  ['cathedral', 'chief-great-worship-house', '大教堂', 'собор', 'كاتدرائية'],
  ['chapel', 'small-pray-worship-room', '小礼拜堂', 'часовня', 'كنيسة صغيرة'],
  ['monastery', 'priest-dwell-sacred-house', '修道院', 'монастырь', 'دير'],
  ['abbey', 'large-priest-complex-house', '大修道院', 'аббатство', 'دير كبير'],
  ['mosque', 'dome-pray-worship-hall', '清真寺', 'мечеть', 'مسجد'],
  ['minaret', 'tall-call-pray-tower', '宣礼塔', 'минарет', 'مئذنة'],
  ['synagogue', 'law-scroll-worship-house', '犹太会堂', 'синагога', 'كنيس'],
  ['pagoda', 'temple-tower', '宝塔', 'пагода', 'معبد باغودا'],
  ['stupa', 'dome-sacred-bone-mound', '佛塔', 'ступа', 'ستوبا'],
  ['pyramid', 'square-base-stone-cone', '金字塔', 'пирамида', 'هرم'],
  ['ziggurat', 'step-layer-temple-tower', '金字形神塔', 'зиккурат', 'زقورة'],
  ['obelisk', 'tall-four-side-pillar', '方尖碑', 'обелиск', 'مسلة'],
  ['mausoleum', 'great-stone-tomb-house', '陵墓', 'мавзолей', 'ضريح ملكي'],
  ['crypt', 'deep-floor-stone-vault', '地下墓室', 'крипта', 'سرداب موتى'],
  ['catacomb', 'deep-earth-tomb-tunnel', '地下墓穴', 'катакомбы', 'سراديب موتى'],

  // Towers, mills, industrial, and agricultural buildings
  ['lighthouse', 'coast-light-signal-tower', '灯塔', 'маяк', 'منارة'],
  ['bell tower', 'tall-bell-hang-tower', '钟楼', 'колокольня', 'برج جرس'],
  ['clock tower', 'tall-face-clock-tower', '钟塔', 'часовая башня', 'برج ساعة'],
  ['watchtower', 'high-guard-look-tower', '瞭望塔', 'сторожевая башня', 'برج مراقبة'],
  ['water tower', 'high-water-store-tower', '水塔', 'водонапорная башня', 'برج مياه'],
  ['mill', 'grain-grind-work-house', '磨坊', 'мельница', 'طاحونة'],
  ['windmill', 'wind-sail-grind-tower', '风车磨坊', 'ветряная мельница', 'طاحونة هوائية'],
  ['watermill', 'river-wheel-grind-house', '水磨坊', 'водяная мельница', 'طاحونة مائية'],
  ['sawmill', 'log-cut-plank-factory', '锯木厂', 'лесопилка', 'منشرة أخشاب'],
  ['greenhouse', 'glass-roof-plant-house', '温室', 'теплица', 'بيت زجاجي'],
  ['conservatory', 'glass-rare-garden-hall', '植物温室厅', 'оранжерея', 'دفيئة نباتات'],
  ['observatory', 'dome-star-watch-tower', '天文台', 'обсерватория', 'مرصد فلكي'],
  ['planetarium', 'star-sky-dome-theater', '天文馆', 'планетарий', 'قبة سماوية'],
  ['aquarium', 'glass-basin-fish-hall', '水族馆', 'океанариум', 'حوض أحياء مائية'],
  ['hangar', 'wide-plane_aircraft-shelter-hall', '机库', 'ангар', 'حظيرة طائرات'],
  ['garage', 'car-park-shelter-room', '车库', 'гараж', 'مرآب'],
  ['boathouse', 'water-edge-boat-shed', '船屋', 'эллинг', 'مأوى قوارب'],
  ['warehouse', 'large-goods-store-hall', '仓库', 'склад', 'مستودع'],
  ['depot', 'goods-train-store-station', '转运站仓库', 'депо', 'مستودع نقل'],
  ['granary', 'dry-grain-store-barn', '粮仓', 'зернохранилище', 'مخزن حبوب'],
  ['foundry', 'melt-metal-cast-factory', '铸造厂', 'литейный цех', 'مسبك'],
  ['kiln', 'high-heat-brick-oven', '窑炉', 'печь для обжига', 'قمين'],
  ['bakery', 'oven-shop', '面包房', 'пекарня', 'مخبز'],
  ['brewery', 'grain-beer-brew-factory', '啤酒厂', 'пивоварня', 'مصنع جعة'],
  ['winery', 'grape-wine-press-house', '酒庄', 'винодельня', 'معصرة نبيذ'],
  ['tannery', 'hide_skin-cure-leather-factory', '制革厂', 'кожевенный завод', 'مدبغة'],
  ['dairy', 'milk-cheese-farm-house', '乳品厂', 'молочная ферма', 'معمل ألبان'],
  ['slaughterhouse', 'animal-meat-butcher-hall', '屠宰场', 'бойня', 'مسلخ'],
  ['smokehouse', 'smoke-cure-meat-shed', '熏肉房', 'коптильня', 'بيت تدخين'],
  ['icehouse', 'deep-cold-ice-room', '冰窖', 'ледник', 'بيت ثلج'],
  ['bathhouse', 'public-warm-bath-house', '公共浴场', 'баня', 'حمام عام'],
  ['sauna', 'wood-dry-steam-room', '桑拿房', 'сауна', 'ساونا'],

  // Civic, commercial, hospitality, cultural, and military buildings
  ['hotel', 'guest-house', '酒店', 'гостиница', 'فندق'],
  ['inn', 'road-house', '客栈', 'постоялый двор', 'خان'],
  ['hostel', 'low-cost-travel-house', '青年旅社', 'хостел', 'نزل شباب'],
  ['tavern', 'drink-meal-public-house', '酒馆', 'таверна', 'حانة'],
  ['cafe', 'small-coffee-sit-shop', '咖啡馆', 'кафе', 'مقهى'],
  ['restaurant', 'cook-meal-serve-house', '餐厅', 'ресторан', 'مطعم'],
  ['clinic', 'small-local-heal-house', '诊所', 'клиника', 'عيادة'],
  ['pharmacy', 'medicine-mix-sell-shop', '药房', 'аптека', 'صيدلية'],
  ['studio', 'art-work-create-room', '工作室', 'студия', 'استوديو'],
  ['laboratory', 'science-test-study-room', '实验室', 'лаборатория', 'مختبر'],
  ['workshop', 'hand-tool-craft-room', '作坊', 'мастерская', 'ورشة عمل'],
  ['university', 'high-learn-school', '大学', 'университет', 'جامعة'],
  ['stadium', 'step-row-sport-arena', '体育场', 'стадион', 'ملعب'],
  ['cinema', 'picture-screen-show-theater', '电影院', 'кинотеатр', 'سينما'],
  ['opera house', 'sing-drama-great-theater', '歌剧院', 'оперный театр', 'دار أوبرا'],
  ['concert hall', 'music-play-great-hall', '音乐厅', 'концертный зал', 'قاعة حفلات'],
  ['amphitheater', 'open-ring-step-theater', '圆形剧场', 'амфитеатр', 'مدرج مفتوح'],
  ['gymnasium', 'inside-body-sport-hall', '体育馆', 'спортивный зал', 'صالة رياضية'],
  ['courthouse', 'court-house', '法院大楼', 'здание суда', 'دار محكمة'],
  ['town hall', 'city-council-office-hall', '市政厅', 'ратуша', 'مبنى البلدية'],
  ['capitol', 'law-council-dome-hall', '议会大厦', 'капитолий', 'مبنى البرلمان'],
  ['embassy', 'foreign-nation-office-house', '大使馆', 'посольство', 'سفارة'],
  ['post office', 'mail-sort-send-office', '邮局', 'почтовое отделение', 'مكتب بريد'],
  ['police station', 'law-guard-force-station', '警察局', 'полицейский участок', 'مركز شرطة'],
  ['fire station', 'fire-fight-engine-station', '消防站', 'пожарная часть', 'محطة إطفاء'],
  ['train station', 'rail-train-stop-station', '火车站', 'железнодорожный вокзал', 'محطة قطار'],
  ['airport', 'plane_aircraft-land-fly-port', '机场', 'аэропорт', 'مطار'],
  ['bunker', 'thick-concrete-earth-fort', '地堡', 'бункер', 'مخبأ محصن'],
  ['fortress', 'large-wall-war-castle', '要塞', 'крепость', 'حصن منيع'],
  ['citadel', 'high-city-center-fort', '内城城堡', 'цитадель', 'قلعة عالية'],
  ['barracks', 'soldier-house', '兵营', 'казарма', 'ثكنة عسكرية'],
  ['armory', 'weapon-shield-store-hall', '军械库', 'оружейная палата', 'ترسانة سلاح'],
  ['gatehouse', 'fort-enter-guard-tower', '门楼', 'надвратная башня', 'برج بوابة'],

  // Bridges, hydraulic works, garden structures, and architectural spaces
  ['aqueduct', 'arch-bridge-water-canal', '渡槽', 'акведук', 'قناة مائية محمولة'],
  ['viaduct', 'long-arch-valley-bridge', '高架桥', 'виадук', 'جسر مرتفع'],
  ['drawbridge', 'lift-chain-ditch-bridge', '吊桥', 'разводной мост', 'جسر متحرك'],
  ['suspension bridge', 'cable-hang-long-bridge', '悬索桥', 'висячий мост', 'جسر معلق'],
  ['pier', 'post-wood-sea-dock', '栈桥码头', 'пирс', 'رصيف بحري'],
  ['wharf', 'ship-load-shore-dock', '货运码头', 'причал', 'مرسى شحن'],
  ['gazebo', 'open-roof-garden-shelter', '凉亭', 'беседка', 'جوسق حديقة'],
  ['pavilion', 'open-hall', '亭阁', 'павильон', 'جناح مفتوح'],
  ['pergola', 'beam-vine-shade-arch', '藤架长廊', 'пергола', 'عريشة'],
  ['kiosk', 'small-street-sell-stall', '售货亭', 'киоск', 'كشك'],
  ['veranda', 'roof-side-house-porch', '游廊', 'веранда', 'شرفة مسقوفة'],
  ['balcony', 'upper-wall-rail-platform', '阳台', 'балкон', 'شرفة علوية'],
  ['terrace', 'flat-stone-open-deck', '露台', 'терраса', 'شرفة أرضية'],
  ['courtyard', 'wall-garden', '庭院', 'внутренний двор', 'فناء داخلي'],
  ['cloister', 'roof-walk-court-passage', '回廊', 'клуатр', 'رواق دير'],
  ['atrium', 'sky-light-center-hall', '中庭', 'атриум', 'بهو مركزي'],
  ['lobby', 'front-enter-wait-hall', '大堂', 'вестибюль', 'ردهة استقبال'],
  ['corridor', 'long-narrow-room-passage', '走廊', 'коридор', 'ممر'],
  ['cellar', 'deep-house-store-room', '地窖', 'погреб', 'قبو تخزين'],
  ['basement', 'low-ground-house-floor', '地下室', 'подвал', 'طابق سفلي'],
  ['attic', 'top-roof-loft-room', '顶层阁楼', 'чердак', 'غرفة السطح'],
  ['kitchen', 'food-cook-prepare-room', '厨房', 'кухня', 'مطبخ'],
  ['pantry', 'cool-food-store-room', '食品储藏室', 'кладовая', 'مخزن مؤن'],
  ['bedroom', 'bed-room', '卧室', 'спальня', 'غرفة نوم'],
  ['bathroom', 'bath-room', '浴室', 'ванная комната', 'حمام'],
  ['classroom', 'student-teach-study-room', '教室', 'классная комната', 'فصل دراسي'],
  ['kennel', 'small-dog-shelter-hut', '狗舍', 'конура', 'بيت كلب'],
  ['coop', 'wire-chicken-shelter-cage', '鸡舍', 'курятник', 'قن دجاج'],
]

// ============================================================================
// DOMAIN HEAD MAPS & MODIFIER DICTIONARIES FOR TIER 2 WIKIDATA SYNTHESIS
// ============================================================================

const MATERIAL_HEADS: Record<string, string[]> = {
  material: ['substance'],
  materials: ['substance'],
  substance: ['substance'],
  matter: ['substance'],
  medium: ['substance'],
  media: ['substance'],
  cloth: ['cloth'],
  fabric: ['cloth'],
  textile: ['cloth'],
  silk: ['silk'],
  wool: ['wool'],
  cotton: ['cotton'],
  linen: ['linen'],
  velvet: ['velvet'],
  canvas: ['canvas'],
  leather: ['leather'],
  paper: ['paper'],
  wood: ['wood'],
  timber: ['timber'],
  glass: ['glass'],
  ceramic: ['ceramic'],
  clay: ['clay'],
  plastic: ['plastic'],
  rubber: ['rubber'],
  resin: ['resin'],
  wax: ['wax'],
  mortar: ['mortar'],
  concrete: ['concrete'],
  cement: ['cement'],
  brick: ['brick'],
  tile: ['tile'],
  foil: ['foil'],
  fiber: ['fiber'],
  fibre: ['fiber'],
  yarn: ['yarn'],
  thread: ['thread'],
  paint: ['paint'],
  dye: ['dye'],
  ink: ['ink'],
  glue: ['glue'],
  foam: ['foam'],
  sponge: ['sponge'],
  tar: ['tar'],
  asphalt: ['tar', 'stone'],
  steel: ['hard', 'iron'],
  iron: ['iron'],
  metal: ['metal'],
  carbon: ['carbon'],
  sheet: ['sheet'],
  sheeting: ['sheet'],
  surface: ['surface'],
  coating: ['coat', 'layer'],
  board: ['board_plank'],
  boards: ['board_plank'],
  flint: ['spark', 'stone'],
  weave: ['weave', 'cloth'],
  gel: ['gel'],
  paste: ['paste'],
  powder: ['powder'],
  mesh: ['mesh'],
  wire: ['wire'],
  plaster: ['lime', 'paste'],
  felt: ['press', 'wool'],
  lace: ['net', 'thread'],
}

const CLOTHING_HEADS: Record<string, string[]> = {
  clothing: ['garment'],
  garment: ['garment'],
  wear: ['garment'],
  attire: ['garment'],
  apparel: ['garment'],
  costume: ['role', 'garment'],
  outfit: ['garment'],
  dress: ['dress'],
  gown: ['long', 'dress'],
  shirt: ['shirt'],
  blouse: ['soft', 'shirt'],
  jersey: ['knit', 'shirt'],
  sweater: ['wool', 'shirt'],
  tunic: ['long', 'shirt'],
  coat: ['coat'],
  overcoat: ['long', 'coat'],
  raincoat: ['rain', 'coat'],
  jacket: ['jacket'],
  vest: ['chest', 'jacket'],
  blazer: ['formal', 'jacket'],
  cloak: ['cloak'],
  cape: ['short', 'cloak'],
  robe: ['robe'],
  pants: ['pants'],
  pant: ['pants'],
  trousers: ['long', 'pants'],
  jeans: ['cotton', 'pants'],
  shorts: ['short', 'pants'],
  skirt: ['skirt'],
  kilt: ['fold', 'skirt'],
  suit: ['suit'],
  uniform: ['uniform'],
  hat: ['hat'],
  cap: ['cap'],
  beret: ['flat', 'cap'],
  bonnet: ['tie', 'hat'],
  hood: ['hood'],
  helmet: ['head', 'shield'],
  crown: ['crown'],
  headgear: ['head', 'garment'],
  headdress: ['head', 'garment'],
  veil: ['veil'],
  mask: ['mask'],
  scarf: ['scarf'],
  shawl: ['wide', 'scarf'],
  collar: ['collar'],
  sleeve: ['sleeve'],
  belt: ['belt'],
  sash: ['cloth', 'belt'],
  tie: ['tie', 'band'],
  necktie: ['neck', 'band'],
  ribbon: ['flat', 'band'],
  glove: ['hand', 'cover'],
  gloves: ['hand', 'cover'],
  mitten: ['warm', 'hand', 'cover'],
  shoe: ['shoe'],
  shoes: ['shoe'],
  boot: ['tall', 'shoe'],
  boots: ['tall', 'shoe'],
  sandal: ['sandal'],
  slipper: ['soft', 'shoe'],
  footwear: ['foot', 'garment'],
  sock: ['foot', 'sleeve'],
  socks: ['foot', 'sleeve'],
  stocking: ['leg', 'sleeve'],
  apron: ['front', 'cloth'],
  bra: ['chest', 'garment'],
  bikini: ['swim', 'garment'],
  swimsuit: ['swim', 'garment'],
  armor: ['metal', 'coat'],
  armour: ['metal', 'coat'],
  shield: ['shield'],
  guard: ['protect', 'cover'],
  glasses: ['eye', 'lens'],
  eyeglasses: ['eye', 'lens'],
  goggles: ['eye', 'shield'],
  watch: ['watch_clock'],
  wristwatch: ['wrist', 'watch_clock'],
  ring: ['ring'],
  bracelet: ['wrist', 'ring'],
  necklace: ['neck', 'chain'],
  earring: ['ear', 'ring'],
  brooch: ['pin', 'jewel'],
  pendant: ['hang', 'jewel'],
  pin: ['pin'],
  buckle: ['buckle'],
  button: ['button'],
  badge: ['badge'],
  medal: ['award', 'disk'],
  kimono: ['wrap', 'robe'],
  sari: ['wrap', 'dress'],
  undergarment: ['inner', 'garment'],
  underwear: ['inner', 'garment'],
  diaper: ['baby', 'cloth'],
  bib: ['neck', 'cloth'],
}

const FURNITURE_HEADS: Record<string, string[]> = {
  furniture: ['home', 'frame'],
  chair: ['chair'],
  armchair: ['arm', 'chair'],
  seat: ['chair'],
  seating: ['chair'],
  bench: ['bench'],
  stool: ['stool'],
  sofa: ['soft', 'bench'],
  couch: ['long', 'chair'],
  throne: ['throne'],
  pew: ['worship', 'bench'],
  table: ['table'],
  desk: ['desk'],
  counter: ['work', 'table'],
  bed: ['bed'],
  cradle: ['cradle'],
  crib: ['young', 'bed'],
  cot: ['camp', 'bed'],
  hammock: ['hang', 'bed'],
  mattress: ['sleep', 'cushion'],
  shelf: ['shelf'],
  shelving: ['shelf'],
  bookshelf: ['book', 'shelf'],
  bookcase: ['book', 'case'],
  cabinet: ['cabinet'],
  cupboard: ['door', 'cabinet'],
  wardrobe: ['garment', 'cabinet'],
  dresser: ['slide', 'cabinet'],
  closet: ['wall', 'cabinet'],
  locker: ['lock', 'cabinet'],
  drawer: ['slide', 'box'],
  chest: ['chest_box'],
  rack: ['rack'],
  stand: ['stand'],
  easel: ['paint', 'stand'],
  podium: ['speak', 'stand'],
  lectern: ['read', 'stand'],
  pulpit: ['priest', 'stand'],
  altar: ['altar'],
  mirror: ['mirror'],
  lamp: ['lamp'],
  lantern: ['lantern'],
  candlestick: ['candle', 'stand'],
  chandelier: ['ceiling', 'lamp'],
  rug: ['rug'],
  carpet: ['carpet'],
  mat: ['mat'],
  curtain: ['curtain'],
  drape: ['curtain'],
  pillow: ['pillow'],
  cushion: ['cushion'],
  blanket: ['blanket'],
  quilt: ['quilt'],
  screen: ['screen'],
  frame: ['frame'],
  clock: ['clock'],
  stove: ['fire', 'oven'],
  oven: ['oven'],
  sink: ['sink_basin'],
  toilet: ['toilet'],
  booth: ['small', 'stall'],
  swing: ['swing', 'bench'],
  wheelchair: ['wheel', 'chair'],
  saddle: ['ride', 'chair'],
}

const CONTAINER_HEADS: Record<string, string[]> = {
  container: ['vessel'],
  vessel: ['vessel'],
  holder: ['holder'],
  box: ['box'],
  chest: ['chest_box'],
  crate: ['wood', 'box'],
  bin: ['store', 'box'],
  carton: ['paper', 'box'],
  case: ['case'],
  casket: ['lid', 'box'],
  coffin: ['death', 'box'],
  reliquary: ['sacred', 'box'],
  bag: ['bag'],
  sack: ['cloth', 'bag'],
  pouch: ['small', 'bag'],
  pack: ['pack'],
  backpack: ['back', 'bag'],
  satchel: ['strap', 'bag'],
  handbag: ['hand', 'bag'],
  purse: ['coin', 'bag'],
  wallet: ['money', 'bag'],
  suitcase: ['travel', 'box'],
  briefcase: ['brief', 'case'],
  cup: ['cup'],
  mug: ['mug'],
  goblet: ['stem', 'cup'],
  chalice: ['ritual', 'cup'],
  tumbler: ['glass', 'cup'],
  beaker: ['science', 'cup'],
  glass: ['drink', 'cup'],
  bowl: ['bowl'],
  dish: ['dish'],
  plate: ['plate'],
  tray: ['flat', 'plate'],
  platter: ['large', 'plate'],
  saucer: ['small', 'plate'],
  pot: ['pot'],
  pan: ['pan'],
  kettle: ['boil', 'pot'],
  cauldron: ['iron', 'pot'],
  skillet: ['fry', 'pan'],
  jar: ['jar'],
  vase: ['flower', 'jar'],
  urn: ['tall', 'jar'],
  canister: ['metal', 'jar'],
  amphora: ['clay', 'jar'],
  bottle: ['bottle'],
  flask: ['narrow', 'bottle'],
  vial: ['small', 'bottle'],
  canteen: ['water', 'bottle'],
  jug: ['jug'],
  pitcher: ['pour', 'jug'],
  carafe: ['glass', 'jug'],
  bucket: ['bucket'],
  basket: ['basket'],
  hamper: ['weave', 'basket'],
  barrel: ['barrel'],
  cask: ['wine', 'barrel'],
  keg: ['wood', 'barrel'],
  can: ['can_container'],
  tin: ['tin', 'box'],
  tub: ['tub'],
  vat: ['large', 'tub'],
  basin: ['basin'],
  trough: ['trough'],
  tank: ['fluid', 'vessel'],
  cistern: ['water', 'vessel'],
  reservoir: ['water', 'basin'],
  silo: ['grain', 'tower'],
  tube: ['tube'],
  capsule: ['seal', 'shell'],
  envelope: ['envelope'],
  folder: ['paper', 'cover'],
  sheath: ['sheath'],
  scabbard: ['sword', 'sheath'],
  holster: ['gun', 'sheath'],
  quiver: ['quiver'],
  cage: ['cage'],
  dispenser: ['give', 'holder'],
  carrier: ['carry', 'holder'],
  package: ['wrap', 'box'],
  packaging: ['wrap', 'cover'],
  shaker: ['shake', 'jar'],
  feeder: ['eat', 'trough'],
  cooker: ['cook', 'pot'],
}

const BUILDING_HEADS: Record<string, string[]> = {
  building: ['house'],
  structure: ['structure'],
  house: ['house'],
  home: ['house'],
  housing: ['dwell', 'house'],
  residence: ['dwell', 'house'],
  cottage: ['small', 'house'],
  villa: ['garden', 'house'],
  mansion: ['great', 'house'],
  chalet: ['mountain', 'house'],
  hut: ['hut'],
  cabin: ['wood', 'hut'],
  tent: ['tent'],
  shelter: ['shelter'],
  apartment: ['rent', 'room'],
  barn: ['barn'],
  shed: ['shed'],
  stable: ['stable_barn'],
  granary: ['grain', 'barn'],
  tower: ['tower'],
  lighthouse: ['light', 'tower'],
  pagoda: ['temple', 'tower'],
  castle: ['castle'],
  palace: ['palace'],
  fort: ['fort'],
  fortress: ['wall', 'fort'],
  bunker: ['earth', 'fort'],
  temple: ['temple'],
  shrine: ['shrine'],
  church: ['worship', 'house'],
  chapel: ['pray', 'room'],
  cathedral: ['chief', 'temple'],
  mosque: ['dome', 'temple'],
  monastery: ['priest', 'house'],
  abbey: ['sacred', 'house'],
  hall: ['hall'],
  room: ['room'],
  chamber: ['room'],
  cell: ['cell'],
  cellar: ['deep', 'room'],
  vault: ['vault'],
  tomb: ['tomb'],
  mausoleum: ['stone', 'tomb'],
  school: ['school'],
  college: ['learn', 'school'],
  academy: ['study', 'school'],
  library: ['library'],
  museum: ['museum'],
  hospital: ['hospital'],
  clinic: ['heal', 'house'],
  station: ['station'],
  terminal: ['travel', 'station'],
  depot: ['store', 'station'],
  factory: ['factory'],
  plant: ['industry', 'factory'],
  mill: ['grind', 'house'],
  forge: ['forge'],
  workshop: ['craft', 'room'],
  warehouse: ['store', 'hall'],
  shop: ['shop'],
  store: ['store_shop'],
  market: ['market'],
  bakery: ['oven', 'shop'],
  cafe: ['coffee', 'shop'],
  restaurant: ['eat', 'house'],
  hotel: ['guest', 'house'],
  inn: ['road', 'house'],
  resort: ['rest', 'house'],
  tavern: ['drink', 'house'],
  bar: ['drink', 'room'],
  office: ['office'],
  studio: ['art', 'room'],
  laboratory: ['science', 'room'],
  bank: ['bank'],
  prison: ['prison'],
  jail: ['jail'],
  theater: ['theater'],
  theatre: ['theater'],
  cinema: ['picture', 'theater'],
  arena: ['arena'],
  stadium: ['sport', 'arena'],
  bridge: ['bridge'],
  gate: ['gate'],
  gatehouse: ['gate', 'tower'],
  arch: ['arch'],
  dome: ['dome'],
  wall: ['wall'],
  dam: ['dam'],
  port: ['port'],
  harbor: ['harbor'],
  harbour: ['harbor'],
  dock: ['dock'],
  pier: ['sea', 'dock'],
  pavilion: ['open', 'hall'],
  gazebo: ['garden', 'shelter'],
  kiosk: ['street', 'shop'],
  greenhouse: ['glass', 'house'],
  farm: ['farm'],
  observatory: ['star', 'tower'],
  monument: ['monument'],
  center: ['center', 'hall'],
  centre: ['center', 'hall'],
  facility: ['work', 'hall'],
  complex: ['group', 'hall'],
  court: ['court'],
  courthouse: ['court', 'house'],
}

// Shared modifier dictionary -> 1 seated base atom (strictly validated against base.json at runtime)
const SHARED_MOD: Record<string, string> = {
  // Material & substance adjectives
  wooden: 'wood', wood: 'wood', timber: 'timber', bamboo: 'bamboo', cork: 'cork', straw: 'straw',
  wicker: 'reed', rattan: 'reed', cane: 'reed', bark: 'bark',
  metallic: 'metal', metal: 'metal', iron: 'iron', steel: 'iron', bronze: 'bronze', brass: 'copper',
  copper: 'copper', gold: 'gold', golden: 'gold', silver: 'silver', tin: 'tin', lead: 'lead_metal',
  aluminum: 'metal', aluminium: 'metal', wire: 'wire', chain: 'chain',
  stone: 'stone', rock: 'rock', marble: 'stone', granite: 'stone', slate: 'stone', brick: 'brick',
  concrete: 'concrete', cement: 'cement', clay: 'clay', ceramic: 'ceramic', porcelain: 'ceramic',
  earthenware: 'clay', terracotta: 'clay', mud: 'mud', adobe: 'clay', sand: 'sand', lime: 'lime',
  glass: 'glass', crystal: 'crystal', mirrored: 'mirror', mirror: 'mirror',
  plastic: 'plastic', rubber: 'rubber', foam: 'foam', sponge: 'sponge', wax: 'wax', resin: 'resin',
  paper: 'paper', cardboard: 'paper', parchment: 'paper',
  cloth: 'cloth', fabric: 'cloth', textile: 'cloth', cotton: 'cotton', wool: 'wool', woolen: 'wool',
  woollen: 'wool', silk: 'silk', linen: 'linen', velvet: 'velvet', canvas: 'canvas', felt: 'wool',
  lace: 'net', denim: 'cotton', satin: 'silk', fleece: 'wool', knitted: 'knit', knit: 'knit',
  woven: 'weave', braided: 'braid', pleated: 'fold', quilted: 'quilt', padded: 'cushion',
  leather: 'leather', suede: 'leather', hide: 'hide_skin', fur: 'fur', skin: 'skin', feather: 'feather',
  bone: 'bone', ivory: 'bone', horn: 'horn', shell: 'shell', pearl: 'pearl',
  // Physical properties & shapes
  folding: 'fold', foldable: 'fold', collapsible: 'fold', portable: 'carry', mobile: 'move',
  movable: 'move', fixed: 'firm', permanent: 'stable', temporary: 'brief',
  adjustable: 'change', swivel: 'spin', rotating: 'rotate', rocking: 'rock_sway',
  hanging: 'hang', suspended: 'hang', floating: 'float', standing: 'stand', seated: 'sit',
  reclining: 'lie_recline', sleeping: 'sleep', resting: 'rest',
  flat: 'flat', round: 'round', rounded: 'round', circular: 'circle', oval: 'oval',
  square: 'square', triangular: 'triangle', conical: 'cone', cylindrical: 'cylinder',
  arched: 'arch', domed: 'dome', vaulted: 'vault', tiered: 'layer', stepped: 'step',
  tall: 'tall', high: 'high', low: 'low', short: 'short', long: 'long', wide: 'wide',
  narrow: 'narrow', deep: 'deep', shallow: 'shallow', thick: 'thick', thin: 'thin',
  big: 'big', large: 'large', giant: 'giant', small: 'small', mini: 'tiny', miniature: 'tiny',
  heavy: 'heavy', light: 'light_weight', lightweight: 'light_weight', ultralight: 'light_weight',
  hard: 'hard', soft: 'soft', stiff: 'stiff', rigid: 'firm', flexible: 'bend', elastic: 'stretch',
  solid: 'solid', hollow: 'hollow', porous: 'hollow', open: 'open', closed: 'close',
  sealed: 'seal', airtight: 'seal', waterproof: 'water', fireproof: 'fire', insulated: 'warm',
  insulation: 'warm', thermal: 'heat', heated: 'heat', cooled: 'cool', cooling: 'cool',
  electric: 'electric', electrical: 'electric', solar: 'sun', wind: 'wind', water: 'water',
  steam: 'steam', hydraulic: 'water', pneumatic: 'air', air: 'air', gas: 'gas', oil: 'oil',
  fuel: 'fuel', coal: 'coal', nuclear: 'atom',
  coarse: 'coarse', fine: 'fine', smooth: 'smooth', rough: 'rough', glossy: 'shine', shiny: 'shine',
  clear: 'clear', transparent: 'clear', opaque: 'opaque', reflective: 'mirror',
  // Colors
  red: 'red', blue: 'blue', green: 'green', yellow: 'yellow', orange: 'orange', purple: 'purple',
  pink: 'pink', brown: 'brown', black: 'black', white: 'white', gray: 'gray', grey: 'gray',
  dark: 'dark', pale: 'pale', bright: 'bright', colored: 'color', colorful: 'color',
  // Functions, actions, and uses
  protective: 'protect', safety: 'safe', armored: 'shield', fortified: 'fort', defensive: 'defend',
  military: 'army', war: 'war', combat: 'fight', battle: 'battle', tactical: 'war',
  ceremonial: 'ritual', ritual: 'ritual', religious: 'sacred', sacred: 'sacred', holy: 'holy',
  monastic: 'priest', ecclesiastical: 'priest', liturgical: 'ritual', votive: 'pray',
  baptismal: 'ritual', funeral: 'death', burial: 'grave', memorial: 'memory',
  royal: 'noble', imperial: 'empire', noble: 'noble', official: 'official', civic: 'city',
  public: 'public', private: 'private', communal: 'group', national: 'nation', state: 'state_polity',
  municipal: 'city', administrative: 'office', judicial: 'judge', diplomatic: 'nation',
  commercial: 'trade', retail: 'shop', industrial: 'industry', agricultural: 'farm', agrarian: 'farm',
  residential: 'dwell', domestic: 'home', household: 'home', indoor: 'inside', outdoor: 'outside',
  garden: 'garden', park: 'park', street: 'street', road: 'road', urban: 'city', rural: 'village',
  coastal: 'coast', marine: 'sea', naval: 'ship', maritime: 'sea', river: 'river', mountain: 'mountain',
  alpine: 'mountain', desert: 'desert', arctic: 'ice', tropical: 'warm', underground: 'earth',
  underwater: 'water', aerial: 'air', space: 'space',
  academic: 'study', educational: 'teach', scientific: 'science', medical: 'medicine',
  surgical: 'surgery', dental: 'tooth', clinical: 'heal', therapeutic: 'heal',
  musical: 'music', theatrical: 'theater', artistic: 'art', literary: 'book', archival: 'record',
  athletic: 'sport', sports: 'sport', sport: 'sport', racing: 'race', riding: 'ride',
  ski: 'snow', skiing: 'snow', skating: 'ice', swimming: 'swim', diving: 'dive',
  climbing: 'climb', hiking: 'walk', running: 'run', cycling: 'wheel', bicycle: 'wheel',
  motorcycle: 'motor', aviation: 'fly', flight: 'fly', railway: 'rail', railroad: 'rail',
  train: 'train', bus: 'car', car: 'car', auto: 'car', boat: 'boat', ship: 'ship',
  horse: 'horse', cattle: 'cow', sheep: 'sheep', pig: 'pig', dog: 'dog', bird: 'bird',
  chicken: 'chicken', bee: 'bee', fish: 'fish', fishing: 'fish', hunting: 'hunt', camping: 'camp',
  cooking: 'cook', baking: 'bake', brewing: 'brew', dining: 'eat', eating: 'eat', drinking: 'drink',
  serving: 'serve', pouring: 'pour', storing: 'store', storage: 'store', packing: 'pack',
  shipping: 'ship', transport: 'carry', carrying: 'carry', travel: 'travel', traveling: 'travel',
  writing: 'write', reading: 'read', drawing: 'draw', painting: 'paint', printing: 'print',
  sewing: 'sew', weaving: 'weave', spinning: 'spin', knitting: 'knit', grinding: 'grind',
  drying: 'dry', washing: 'wash', bathing: 'bath', cleaning: 'clean', ironing: 'press',
  heating: 'heat', lighting: 'light', freezing: 'freeze', smoking: 'smoke',
  working: 'work', work: 'work', labor: 'labor', maintenance: 'repair', repair: 'repair',
  testing: 'test', measuring: 'measure', reference: 'standard', structural: 'structure',
  building: 'build', construction: 'build', finishing: 'finish', architectural: 'build',
  wedding: 'marry', bridal: 'marry', evening: 'evening', morning: 'morning', night: 'night',
  summer: 'summer', winter: 'winter', autumn: 'autumn', weather: 'weather', rain: 'rain',
  snow: 'snow', sun: 'sun', cold: 'cold', warm: 'warm', hot: 'heat',
  men: 'man', male: 'male', women: 'woman', female: 'female', child: 'child', children: 'child',
  baby: 'baby', infant: 'baby', youth: 'young', elderly: 'old', adult: 'adult',
  head: 'head', face: 'face', eye: 'eye', ear: 'ear', nose: 'nose', mouth: 'mouth',
  neck: 'neck', throat: 'throat', shoulder: 'shoulder', arm: 'arm', elbow: 'elbow',
  wrist: 'wrist', hand: 'hand', finger: 'finger', breast: 'breast',
  back: 'back', waist: 'waist', hip: 'hip', leg: 'leg', knee: 'knee', ankle: 'ankle',
  foot: 'foot', toe: 'toe', body: 'body', abdominal: 'belly', palm: 'palm_tree',
  // Compound sub-items used as modifiers
  coffee: 'coffee', tea: 'tea', wine: 'wine', beer: 'beer', milk: 'milk', bread: 'bread',
  cake: 'cake', soup: 'soup', salad: 'salad', spice: 'spice', salt: 'salt', sugar: 'sugar',
  butter: 'butter', cheese: 'cheese', fruit: 'fruit', grain: 'grain', flour: 'flour',
  rice: 'rice', corn: 'corn', wheat: 'wheat', meat: 'meat', food: 'food', drink: 'drink',
  book: 'book', letter: 'letter_mail', mail: 'mail', money: 'money', coin: 'coin',
  jewel: 'jewel', jewelry: 'jewel', tool: 'tool', weapon: 'weapon', sword: 'sword',
  gun: 'gun', arrow: 'arrow', candle: 'candle', fire: 'fire', ash: 'ash', waste: 'waste',
  trash: 'waste', dust: 'dust', laundry: 'wash', flower: 'flower', plant: 'plant',
  tree: 'tree', seed: 'seed', root: 'root', leaf: 'leaf', herb: 'herb', medicine: 'medicine',
  pill: 'medicine', perfume: 'scent', incense: 'scent', cosmetic: 'beauty',
  toilet: 'toilet', bath: 'bath', bathroom: 'bath', bedroom: 'bed', kitchen: 'cook',
  office: 'office', school: 'school', church: 'worship', temple: 'temple', palace: 'palace',
  castle: 'castle', prison: 'prison', hospital: 'hospital', hotel: 'guest', farm: 'farm',
  factory: 'factory', shop: 'shop', market: 'market', theater: 'theater', library: 'library',
  museum: 'museum', gallery: 'art', cinema: 'picture', studio: 'art',
  // Material science modifiers
  natural: 'nature', organic: 'life', biogenic: 'life', biobased: 'life', synthetic: 'synthetic',
  artificial: 'artificial', composite: 'mix', hybrid: 'mix', layered: 'layer',
  granular: 'grain', cellular: 'hollow', crystalline: 'crystal', amorphous: 'raw',
  magnetic: 'magnet', diamagnetic: 'magnet', paramagnetic: 'magnet', conductive: 'electric',
  reactive: 'change', inert: 'calm', durable: 'tough', recyclable: 'cycle', recycled: 'cycle',
  reused: 'use', biodegradable: 'rot', compostable: 'rot',
  double: 'two', twin: 'two', dual: 'two', single: 'single', triple: 'three', multi: 'many',
  front: 'front', rear: 'back', side: 'side', top: 'top', bottom: 'bottom', upper: 'upper',
  lower: 'lower', inner: 'inner', outer: 'outer', central: 'center', corner: 'corner',
  wall: 'wall', floor: 'floor', ceiling: 'ceiling', roof: 'roof', window: 'window', door: 'door',
  table: 'table', desk: 'desk', bed: 'bed', chair: 'chair', shelf: 'shelf',
  pocket: 'pocket', belt: 'belt', collar: 'collar', sleeve: 'sleeve', hood: 'hood',
  handled: 'handle', lidded: 'lid', footed: 'foot', wheeled: 'wheel',
  antique: 'old', ancient: 'old', historic: 'old', modern: 'new', new: 'new', old: 'old',
  formal: 'formal', casual: 'loose', everyday: 'usual', traditional: 'custom',
  decorative: 'beauty', ornamental: 'beauty', plain: 'plain', simple: 'simple',
  active: 'active', passive: 'passive', automatic: 'machine', manual: 'hand',
  emergency: 'urgent', rescue: 'save', survival: 'survive',
  bulk: 'mass', liquid: 'liquid', dry: 'dry', wet: 'wet', raw: 'raw',
  pressure: 'press', vacuum: 'empty',
  // Common clothing/furniture/building specific nouns
  clothing: 'garment', garment: 'garment', shoe: 'shoe', boot: 'shoe', hat: 'hat',
  coat: 'coat', shirt: 'shirt', dress: 'dress', pants: 'pants', skirt: 'skirt',
  glove: 'hand', sock: 'foot', scarf: 'scarf', mask: 'mask', veil: 'veil',
  helmet: 'head', armor: 'shield', armour: 'shield',
  bike: 'wheel', hockey: 'ice', football: 'ball',
  baseball: 'ball', basketball: 'ball', tennis: 'ball', golf: 'ball', boxing: 'fight',
  fencing: 'sword', archery: 'bow',
  graduation: 'school', choir: 'sing', nurse: 'nurse', doctor: 'doctor',
  chef: 'cook', cook: 'cook', soldier: 'soldier', police: 'police', pilot: 'fly',
  sailor: 'sail', miner: 'mine', farmer: 'farm', worker: 'work', student: 'student',
  priest: 'priest', monk: 'priest', judge: 'judge', guard: 'guard', hunter: 'hunt',
  guest: 'guest', visitor: 'guest', patient: 'sick',
}

// Noise tokens that immediately disqualify a Wikidata record from Tier 2
const NOISE_WORD_RE = /\b(undifferentiated|unnamed|unknown|unspecified|unclassified|other|misc|miscellaneous|former|abandoned|destroyed|demolished|ruined|defunct|proposed|unbuilt|fictional|mythical|legendary|deprecated|classification|list|category|template|stub|porn|erotic|fetish|sex|adult|nude|abortion|nazi|hitler|slave|prisoner|sperm|bondage|bdsm|bomb|torpedo|grenade|missile|landmine|mine|reactor|ammunition|warhead|explosive|incendiary|circuit|microchip|transistor|diode|resistor|capacitor|semiconductor|software|algorithm|wetland|pond|swale|stormwater|pylon|antenna|speaker|ship|vessel|boat|aircraft|tanker|submarine|frigate|destroyer|cruiser|corvette)\b|\b(blood bank|sperm bank|gene bank|seed bank|data bank|human furniture|vacuum bed|love hotel|in-line|dual in|single in|system in)\b/i

const NOISE_DESC_RE = /\b(species of|genus of|family of|order of|taxon|bacterium|fungus|insect|bird|mammal|fish|plant|tree crown|agricultural policy|chemical compound|hormone|enzyme|protein|gene|municipality|village in|town in|city in|commune in|district in|province in|river in|lake in|mountain in|located in|situated in|building in|church in|house in|tower in|station in|bridge in|castle in|palace in|temple in|museum in|hospital in|school in|hotel in|theater in|brand of|trademark|registered trademark|manufactured by|made by|designed by|created by|founded in|built in \d|opened in \d|constructed in \d|film|movie|album|song|novel|book by|character|video game|television|tv series|manga|anime|comic|band|musician|singer|actor|politician|surname|given name|family name|explosive weapon|guided missile|naval mine|land mine|hand grenade|nuclear reactor|fission reactor|integrated circuit|semiconductor device|computer software)\b/i

// Safe description filter when attaching Wikidata zh/ru/ar labels to Tier 1 curated items
function isSafeWikidataMatch(rec: NormRecord, domain: DomainKey): boolean {
  const desc = String(rec.properties?.description || '').toLowerCase()
  if (!desc) return true
  if (NOISE_DESC_RE.test(desc)) return false
  if (domain === 'clothing' && /\b(state in|currency|policy|element|gas|metal|disease|fever|bone|anatomy|tree|shrub|flower)\b/.test(desc)) return false
  if (domain === 'material' && /\b(fictional|franchise|brand|trademark|toy)\b/.test(desc)) return false
  if (domain === 'furniture' && /\b(building|tower|shrine|weapon|vehicle|turret)\b/.test(desc)) return false
  if (domain === 'container' && /\b(weapon|bomb|torpedo|grenade|reactor|pond|wetland|reservoir|lake|dam)\b/.test(desc)) return false
  if (domain === 'building' && /\b(ship|boat|warship|aircraft|vehicle|organization|company|brand)\b/.test(desc)) return false
  return true
}

function csvCell(s: string): string {
  const v = s ?? ''
  if (v.includes(',') || v.includes('"') || v.includes('\n')) {
    return '"' + v.replace(/"/g, '""') + '"'
  }
  return v
}

function collapseLeaves(modLeaves: string[], headLeaves: string[], maxLen = 4): string[] {
  const headClean: string[] = []
  for (const h of headLeaves) {
    if (!h || PREPS_AND_FUNC.has(h) || headClean.includes(h)) continue
    headClean.push(h)
  }
  const mods: string[] = []
  for (const w of modLeaves) {
    if (!w || PREPS_AND_FUNC.has(w)) continue
    if (mods.includes(w) || headClean.includes(w)) continue
    mods.push(w)
  }
  const maxMods = Math.max(0, maxLen - headClean.length)
  return [...mods.slice(0, maxMods), ...headClean]
}

function decodeModifier(
  tok: string,
  domain: DomainKey,
  seated: Set<string>,
  aliasMap: Map<string, string>,
): string | null {
  if (PREPS_AND_FUNC.has(tok)) return null
  if (tok === 'chest') return domain === 'clothing' ? 'chest' : 'chest_box'
  if (SHARED_MOD[tok] && seated.has(SHARED_MOD[tok])) return SHARED_MOD[tok]
  if (HOMONYM_SAFE[tok] && seated.has(HOMONYM_SAFE[tok])) return HOMONYM_SAFE[tok]
  if (seated.has(tok)) return tok
  const aliased = aliasMap.get(tok)
  if (aliased && seated.has(aliased) && !PREPS_AND_FUNC.has(aliased)) return aliased

  // Safe morphological singularization for plural modifiers
  if (tok.length > 4 && tok.endsWith('ies')) {
    const stem = tok.slice(0, -3) + 'y'
    if (SHARED_MOD[stem] && seated.has(SHARED_MOD[stem])) return SHARED_MOD[stem]
    if (seated.has(stem) && !PREPS_AND_FUNC.has(stem)) return stem
  }
  if (tok.length > 4 && tok.endsWith('es')) {
    const stem = tok.slice(0, -2)
    if (SHARED_MOD[stem] && seated.has(SHARED_MOD[stem])) return SHARED_MOD[stem]
    if (HOMONYM_SAFE[stem] && seated.has(HOMONYM_SAFE[stem])) return HOMONYM_SAFE[stem]
    if (seated.has(stem) && !PREPS_AND_FUNC.has(stem)) return stem
  }
  if (tok.length > 3 && tok.endsWith('s') && !tok.endsWith('ss')) {
    const stem = tok.slice(0, -1)
    if (SHARED_MOD[stem] && seated.has(SHARED_MOD[stem])) return SHARED_MOD[stem]
    if (HOMONYM_SAFE[stem] && seated.has(HOMONYM_SAFE[stem])) return HOMONYM_SAFE[stem]
    if (seated.has(stem) && !PREPS_AND_FUNC.has(stem)) return stem
  }
  return null
}

const BRIDGE_WORDS = new Set(['and', 'or', 'with', 'type', 'style', 'shaped'])

function synthesizeRecord(
  rec: NormRecord,
  domain: DomainKey,
  headMap: Record<string, string[]>,
  seated: Set<string>,
  aliasMap: Map<string, string>,
  claimed: Set<string>,
): string[] | null {
  const en = (rec.names?.en || '').trim()
  if (!en || en.length < 4 || en.length > 52) return null

  // Strictly lowercase generic English phrases only (eliminates proper names, brands, addresses, named buildings)
  if (!/^[a-z][a-z\s\-]+$/.test(en)) return null
  if (NOISE_WORD_RE.test(en)) return null
  if (!isSafeWikidataMatch(rec, domain)) return null

  const toks = en.split(/[\s\-]+/).filter(Boolean)
  if (toks.length < 2 || toks.length > 5) return null

  // Rightmost token must be an explicit domain head
  const lastTok = toks[toks.length - 1]
  const headLeaves = headMap[lastTok]
  if (!headLeaves) return null
  if (headLeaves.some(h => !seated.has(h) || PREPS_AND_FUNC.has(h))) return null

  // Every preceding non-bridge token MUST decode losslessly (zero unknown dropped tokens)
  const modLeaves: string[] = []
  for (let i = 0; i < toks.length - 1; i++) {
    const t = toks[i]
    if (BRIDGE_WORDS.has(t)) continue
    const decoded = decodeModifier(t, domain, seated, aliasMap)
    if (!decoded) return null
    modLeaves.push(decoded)
  }
  if (modLeaves.length === 0) return null

  // Collapse preserving the full domain head at end
  const leaves = collapseLeaves(modLeaves, headLeaves, 4)
  if (leaves.length < 2 || leaves.length > 4) return null
  if (leaves.some(l => !seated.has(l) || PREPS_AND_FUNC.has(l))) return null

  const expr = leaves.join('-')
  if (claimed.has(expr)) return null
  return leaves
}

function main() {
  const baseJson: WordEntry[] = JSON.parse(readFileSync(join(WORD, 'base.json'), 'utf8'))
  const aliasJson: AliasEntry[] = JSON.parse(readFileSync(join(WORD, 'alias.json'), 'utf8'))
  const seated = new Set(baseJson.map(e => e.name))
  const codeByName = new Map(baseJson.map(e => [e.name, e.code]))
  const aliasMap = new Map(aliasJson.map(a => [a.alias, a.target]))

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

  // Load wikidata-concrete.json and partition by subdomain + also_subdomains
  const wdPath = join(NORM_DIR, 'wikidata-concrete.json')
  const allRecords: NormRecord[] = existsSync(wdPath) ? JSON.parse(readFileSync(wdPath, 'utf8')) : []

  const domains: DomainKey[] = ['material', 'clothing', 'furniture', 'container', 'building']
  const byDomain: Record<DomainKey, NormRecord[]> = {
    material: [],
    clothing: [],
    furniture: [],
    container: [],
    building: [],
  }
  const byDomainEn: Record<DomainKey, Map<string, NormRecord>> = {
    material: new Map(),
    clothing: new Map(),
    furniture: new Map(),
    container: new Map(),
    building: new Map(),
  }

  for (const r of allRecords) {
    const subs = new Set<string>()
    if (r.subdomain) subs.add(r.subdomain)
    const also = r.properties?.also_subdomains
    if (Array.isArray(also)) {
      for (const s of also) subs.add(String(s))
    }
    const enKey = (r.names?.en || '').toLowerCase().trim()
    for (const d of domains) {
      if (!subs.has(d)) continue
      byDomain[d].push(r)
      if (enKey && isSafeWikidataMatch(r, d)) {
        const existing = byDomainEn[d].get(enKey)
        const score = (x?: NormRecord) =>
          x ? (x.subdomain === d ? 20 : 0) + (x.names?.zh ? 5 : 0) + (x.names?.ru ? 3 : 0) + (x.names?.ar ? 2 : 0) : -1
        if (score(r) > score(existing)) byDomainEn[d].set(enKey, r)
      }
    }
  }

  const specs: Array<{
    key: DomainKey
    file: string
    curated: Array<[string, string, string, string?, string?]>
    heads: Record<string, string[]>
  }> = [
    { key: 'material', file: 'material.csv', curated: CURATED_MATERIALS, heads: MATERIAL_HEADS },
    { key: 'clothing', file: 'clothing.csv', curated: CURATED_CLOTHING, heads: CLOTHING_HEADS },
    { key: 'furniture', file: 'furniture.csv', curated: CURATED_FURNITURE, heads: FURNITURE_HEADS },
    { key: 'container', file: 'container.csv', curated: CURATED_CONTAINERS, heads: CONTAINER_HEADS },
    { key: 'building', file: 'building.csv', curated: CURATED_BUILDINGS, heads: BUILDING_HEADS },
  ]

  // Pass 1: Claim all Tier 1 curated entries across all 5 domains first so curated concepts always win clean expressions
  const outputs: Record<DomainKey, ShelterOut[]> = {
    material: [],
    clothing: [],
    furniture: [],
    container: [],
    building: [],
  }
  const seenNames: Record<DomainKey, Set<string>> = {
    material: new Set(),
    clothing: new Set(),
    furniture: new Set(),
    container: new Set(),
    building: new Set(),
  }

  for (const spec of specs) {
    for (const [name, expr, zhFallback, ruFallback, arFallback] of spec.curated) {
      const allow1 = expr.split('-').length === 1 && seated.has(expr)
      const leaves = validateExpr(`${spec.key}:${name}`, expr, allow1)
      claimed.add(expr)
      const k = name.toLowerCase()
      const normK = k.replace(/[\s\-]+/g, '')
      if (seenNames[spec.key].has(normK)) {
        throw new Error(`Duplicate curated name "${name}" in ${spec.key}`)
      }
      seenNames[spec.key].add(normK)
      const hit = byDomainEn[spec.key].get(k)
      outputs[spec.key].push({
        name,
        chinese: zhFallback || hit?.names?.zh || '',
        russian: ruFallback || hit?.names?.ru || '',
        arabic: arFallback || hit?.names?.ar || '',
        expression: expr,
        code: leaves.map(l => codeByName.get(l)!).join('-'),
        source: 'curated',
      })
    }
  }

  // Pass 2: Tier 2 compositional synthesis over clean generic Wikidata classes per domain
  for (const spec of specs) {
    const sorted = [...byDomain[spec.key]].sort((a, b) => {
      const sa =
        (a.subdomain === spec.key ? 15 : 0) +
        (a.names?.zh ? 10 : 0) +
        (a.names?.ru ? 4 : 0) +
        (a.names?.ar ? 2 : 0) -
        (a.names?.en || '').length * 0.05
      const sb =
        (b.subdomain === spec.key ? 15 : 0) +
        (b.names?.zh ? 10 : 0) +
        (b.names?.ru ? 4 : 0) +
        (b.names?.ar ? 2 : 0) -
        (b.names?.en || '').length * 0.05
      return sb - sa || (a.names?.en || '').localeCompare(b.names?.en || '')
    })

    for (const rec of sorted) {
      const name = (rec.names?.en || '').trim()
      const normK = name.toLowerCase().replace(/[\s\-]+/g, '')
      if (!name || seenNames[spec.key].has(normK)) continue
      const leaves = synthesizeRecord(rec, spec.key, spec.heads, seated, aliasMap, claimed)
      if (!leaves) continue
      const expr = leaves.join('-')
      validateExpr(`${spec.key}:${name}`, expr, false)
      claimed.add(expr)
      seenNames[spec.key].add(normK)
      outputs[spec.key].push({
        name,
        chinese: rec.names?.zh || '',
        russian: rec.names?.ru || '',
        arabic: rec.names?.ar || '',
        expression: expr,
        code: leaves.map(l => codeByName.get(l)!).join('-'),
        source: 'wikidata-synth',
      })
    }
  }

  // Write all 5 CSV files
  for (const spec of specs) {
    const rows = outputs[spec.key]
    const csv = ['name,chinese,russian,arabic,expression,code,source']
    for (const r of rows) {
      csv.push([r.name, r.chinese, r.russian, r.arabic, r.expression, r.code, r.source].map(csvCell).join(','))
    }
    writeFileSync(join(WORD, spec.file), csv.join('\n') + '\n', 'utf8')

    const bySrc: Record<string, number> = {}
    for (const r of rows) bySrc[r.source] = (bySrc[r.source] || 0) + 1
    console.log(`${spec.file.padEnd(15)} ${String(rows.length).padStart(5)} unique concepts`, bySrc)
  }
  console.log(`TOTAL           ${String(claimed.size).padStart(5)} 100% unique, 0-collision, 0-preposition shelter expressions`)
}

main()
