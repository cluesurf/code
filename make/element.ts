/**
 * Compile standout, chemically accurate, preposition-clean, 100% UNIQUE
 * chemical element and alloy Code expressions built strictly from
 * `base/word/base.json`.
 *
 *   pnpm exec tsx make/element.ts
 *
 * Reads `/Volumes/Data/datasets/terminology-normalized/domains/elements-alloys.json`
 * and emits:
 *   - `base/word/element.csv` (all 118 official IUPAC chemical elements)
 *   - `base/word/alloy.csv` (curated iconic alloys + composition-driven synthesis)
 *
 * Fail-closed against `base.json`: 0 collisions across both files, 0 unseated
 * leaves, 0 prepositions/function words, valid `parse(expr)` and `checkName(leaf)`.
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

// All 118 official IUPAC chemical elements (1 hydrogen through 118 oganesson).
// Tuple: [atomicNumber, symbol, name, expression, chinese, sanskrit, russianFallback, arabicFallback]
// The 15 already-seated base atoms use their direct 1-word base atom; all other 103
// use vivid, physically/chemically accurate 2 to 4 word seated Code expressions.
type ElementSeed = [number, string, string, string, string, string, string, string]

const ELEMENTS: ElementSeed[] = [
  [1, 'H', 'hydrogen', 'hydrogen', '氢', 'उदजन', 'водород', 'هيدروجين'],
  [2, 'He', 'helium', 'helium', '氦', '', 'гелий', 'هيليوم'],
  [3, 'Li', 'lithium', 'light-battery-metal', '锂', '', 'литий', 'ليثيوم'],
  [4, 'Be', 'beryllium', 'gem-light-metal', '铍', '', 'бериллий', 'بريليوم'],
  [5, 'B', 'boron', 'hard-glass-element', '硼', '', 'бор', 'بور'],
  [6, 'C', 'carbon', 'carbon', '碳', 'अङ्गार', 'углерод', 'كربون'],
  [7, 'N', 'nitrogen', 'nitrogen', '氮', 'भूयाति', 'азот', 'نتروجين'],
  [8, 'O', 'oxygen', 'oxygen', '氧', 'प्राणवायु', 'кислород', 'أكسجين'],
  [9, 'F', 'fluorine', 'fierce-pale-gas', '氟', '', 'фтор', 'فلور'],
  [10, 'Ne', 'neon', 'red-lamp-gas', '氖', '', 'неон', 'نيون'],
  [11, 'Na', 'sodium', 'sodium', '钠', 'क्षारक', 'натрий', 'صوديوم'],
  [12, 'Mg', 'magnesium', 'magnesium', '镁', '', 'магний', 'مغنيسيوم'],
  [13, 'Al', 'aluminum', 'aluminum', '铝', '', 'алюминий', 'ألومنيوم'],
  [14, 'Si', 'silicon', 'silicon', '硅', 'सैकत', 'кремний', 'سيليكون'],
  [15, 'P', 'phosphorus', 'phosphorus', '磷', 'भास्वर', 'фосфор', 'فسفور'],
  [16, 'S', 'sulfur', 'sulfur', '硫', 'गन्धक', 'сера', 'كبريت'],
  [17, 'Cl', 'chlorine', 'chlorine', '氯', '', 'хлор', 'كلور'],
  [18, 'Ar', 'argon', 'calm-air-gas', '氩', '', 'аргон', 'آرغون'],
  [19, 'K', 'potassium', 'ash-metal', '钾', '', 'калий', 'بوتاسيوم'],
  [20, 'Ca', 'calcium', 'calcium', '钙', 'चूर्णक', 'кальций', 'كلسيوم'],
  [21, 'Sc', 'scandium', 'light-rare-metal', '钪', '', 'скандий', 'سكانديوم'],
  [22, 'Ti', 'titanium', 'strong-light-metal', '钛', '', 'титан', 'تيتانيوم'],
  [23, 'V', 'vanadium', 'spring-hard-metal', '钒', '', 'ванадий', 'فاناديوم'],
  [24, 'Cr', 'chromium', 'mirror-color-metal', '铬', '', 'хром', 'كروم'],
  [25, 'Mn', 'manganese', 'tough-iron-metal', '锰', '', 'марганец', 'منغنيز'],
  [26, 'Fe', 'iron', 'iron', '铁', 'लोह', 'железо', 'حديد'],
  [27, 'Co', 'cobalt', 'blue-metal', '钴', '', 'кобальт', 'كوبالت'],
  [28, 'Ni', 'nickel', 'coin-silver-metal', '镍', '', 'никель', 'نيكل'],
  [29, 'Cu', 'copper', 'copper', '铜', 'ताम्र', 'медь', 'نحاس'],
  [30, 'Zn', 'zinc', 'zinc', '锌', 'यशद', 'цинк', 'زنك'],
  [31, 'Ga', 'gallium', 'hand-melt-metal', '镓', '', 'галлий', 'غاليوم'],
  [32, 'Ge', 'germanium', 'chip-crystal-element', '锗', '', 'германий', 'جرمانيوم'],
  [33, 'As', 'arsenic', 'poison-gray-element', '砷', 'हरिताल', 'мышьяк', 'زرنيخ'],
  [34, 'Se', 'selenium', 'moon-light-element', '硒', '', 'селен', 'سيلينيوم'],
  [35, 'Br', 'bromine', 'red-stink-liquid', '溴', '', 'бром', 'بروم'],
  [36, 'Kr', 'krypton', 'flash-lamp-gas', '氪', '', 'криптон', 'كريبتون'],
  [37, 'Rb', 'rubidium', 'deep-red-alkali', '铷', '', 'рубидий', 'روبيديوم'],
  [38, 'Sr', 'strontium', 'red-flame-metal', '锶', '', 'стронций', 'سترونتيوم'],
  [39, 'Y', 'yttrium', 'red-screen-metal', '钇', '', 'иттрий', 'إتريوم'],
  [40, 'Zr', 'zirconium', 'heat-gem-metal', '锆', '', 'цирконий', 'زركونيوم'],
  [41, 'Nb', 'niobium', 'cold-wire-metal', '铌', '', 'ниобий', 'نيوبيوم'],
  [42, 'Mo', 'molybdenum', 'high-heat-metal', '钼', '', 'молибден', 'موليبدنوم'],
  [43, 'Tc', 'technetium', 'doctor-ray-metal', '锝', '', 'технеций', 'تكنيشيوم'],
  [44, 'Ru', 'ruthenium', 'hard-noble-metal', '钌', '', 'рутений', 'روثينيوم'],
  [45, 'Rh', 'rhodium', 'bright-mirror-metal', '铑', '', 'родий', 'روديوم'],
  [46, 'Pd', 'palladium', 'hydrogen-sponge-metal', '钯', '', 'палладий', 'بالاديوم'],
  [47, 'Ag', 'silver', 'silver', '银', 'रजत', 'серебро', 'فضة'],
  [48, 'Cd', 'cadmium', 'yellow-toxic-metal', '镉', '', 'кадмий', 'كادميوم'],
  [49, 'In', 'indium', 'soft-screen-metal', '铟', '', 'индий', 'إنديوم'],
  [50, 'Sn', 'tin', 'tin', '锡', 'वङ्ग', 'олово', 'قصدير'],
  [51, 'Sb', 'antimony', 'brittle-eye-metal', '锑', 'अञ्जन', 'сурьма', 'أنتيمون'],
  [52, 'Te', 'tellurium', 'earth-silver-element', '碲', '', 'теллур', 'تيلوريوم'],
  [53, 'I', 'iodine', 'purple-element', '碘', '', 'иод', 'يود'],
  [54, 'Xe', 'xenon', 'blue-beam-gas', '氙', '', 'ксенон', 'زينون'],
  [55, 'Cs', 'cesium', 'clock-gold-alkali', '铯', '', 'цезий', 'سيزيوم'],
  [56, 'Ba', 'barium', 'heavy-green-metal', '钡', '', 'барий', 'باريوم'],
  [57, 'La', 'lanthanum', 'lens-rare-metal', '镧', '', 'лантан', 'لانثانوم'],
  [58, 'Ce', 'cerium', 'spark-rare-metal', '铈', '', 'церий', 'سيريوم'],
  [59, 'Pr', 'praseodymium', 'green-glass-metal', '镨', '', 'празеодим', 'براسوديميوم'],
  [60, 'Nd', 'neodymium', 'strong-magnet-metal', '钕', '', 'неодим', 'نيوديميوم'],
  [61, 'Pm', 'promethium', 'fire-glow-rare-metal', '钷', '', 'прометий', 'بروميثيوم'],
  [62, 'Sm', 'samarium', 'heat-magnet-metal', '钐', '', 'самарий', 'ساماريوم'],
  [63, 'Eu', 'europium', 'red-glow-rare-metal', '铕', '', 'европий', 'يوروبيوم'],
  [64, 'Gd', 'gadolinium', 'cool-magnet-metal', '钆', '', 'гадолиний', 'غادولينيوم'],
  [65, 'Tb', 'terbium', 'green-glow-rare-metal', '铽', '', 'тербий', 'تربيوم'],
  [66, 'Dy', 'dysprosium', 'motor-magnet-metal', '镝', '', 'диспрозий', 'ديسبروسيوم'],
  [67, 'Ho', 'holmium', 'peak-magnet-metal', '钬', '', 'гольмий', 'هولميوم'],
  [68, 'Er', 'erbium', 'pink-fiber-metal', '铒', '', 'эрбий', 'إربيوم'],
  [69, 'Tm', 'thulium', 'north-rare-metal', '铥', '', 'тулий', 'ثوليوم'],
  [70, 'Yb', 'ytterbium', 'clock-rare-metal', '镱', '', 'иттербий', 'إتيربيوم'],
  [71, 'Lu', 'lutetium', 'dense-rare-metal', '镥', '', 'лютеций', 'لوتيتيوم'],
  [72, 'Hf', 'hafnium', 'chip-heat-metal', '铪', '', 'гафний', 'هافنيوم'],
  [73, 'Ta', 'tantalum', 'acid-resist-metal', '钽', '', 'тантал', 'تانتالوم'],
  [74, 'W', 'tungsten', 'bulb-heavy-metal', '钨', '', 'вольфрам', 'تنجستن'],
  [75, 'Re', 'rhenium', 'jet-heat-metal', '铼', '', 'рений', 'رينيوم'],
  [76, 'Os', 'osmium', 'dense-blue-metal', '锇', '', 'осмий', 'أوزميوم'],
  [77, 'Ir', 'iridium', 'star-hard-metal', '铱', '', 'иридий', 'إريديوم'],
  [78, 'Pt', 'platinum', 'noble-metal', '铂', 'महाधवल', 'платина', 'بلاتين'],
  [79, 'Au', 'gold', 'gold', '金', 'सुवर्ण', 'золото', 'ذهب'],
  [80, 'Hg', 'mercury', 'mercury', '汞', 'पारद', 'ртуть', 'زئبق'],
  [81, 'Tl', 'thallium', 'green-poison-metal', '铊', '', 'таллий', 'ثاليوم'],
  [82, 'Pb', 'lead', 'lead', '铅', 'सीस', 'свинец', 'رصاص'],
  [83, 'Bi', 'bismuth', 'prism-crystal-metal', '铋', 'भिस्म', 'висмут', 'بزموث'],
  [84, 'Po', 'polonium', 'fierce-ray-metal', '钋', '', 'полоний', 'بولونيوم'],
  [85, 'At', 'astatine', 'rare-decay-element', '砹', '', 'астат', 'أستاتين'],
  [86, 'Rn', 'radon', 'heavy-ray-gas', '氡', '', 'радон', 'رادون'],
  [87, 'Fr', 'francium', 'brief-wild-alkali', '钫', '', 'франций', 'فرانسيوم'],
  [88, 'Ra', 'radium', 'night-glow-metal', '镭', '', 'радий', 'راديوم'],
  [89, 'Ac', 'actinium', 'blue-ray-metal', '锕', '', 'актиний', 'أكتينيوم'],
  [90, 'Th', 'thorium', 'thunder-ray-metal', '钍', '', 'торий', 'ثوريوم'],
  [91, 'Pa', 'protactinium', 'rare-bright-ray-metal', '镤', '', 'протактиний', 'بروتكتينيوم'],
  [92, 'U', 'uranium', 'uranium', '铀', '', 'уран', 'يورانيوم'],
  [93, 'Np', 'neptunium', 'sea-planet-metal', '镎', '', 'нептуний', 'نبتونيوم'],
  [94, 'Pu', 'plutonium', 'bomb-power-metal', '钚', '', 'плутоний', 'بلوتونيوم'],
  [95, 'Am', 'americium', 'smoke-ray-metal', '镅', '', 'америций', 'أميرسيوم'],
  [96, 'Cm', 'curium', 'space-heat-ray-metal', '锔', '', 'кюрий', 'كوريوم'],
  [97, 'Bk', 'berkelium', 'west-ray-metal', '锫', '', 'берклий', 'بركليوم'],
  [98, 'Cf', 'californium', 'spark-ray-metal', '锎', '', 'калифорний', 'كاليفورنيوم'],
  [99, 'Es', 'einsteinium', 'bright-decay-metal', '锿', '', 'эйнштейний', 'أينشتاينيوم'],
  [100, 'Fm', 'fermium', 'hundred-ray-metal', '镄', '', 'фермий', 'فرميوم'],
  [101, 'Md', 'mendelevium', 'grid-ray-metal', '钔', '', 'менделевий', 'مندليفيوم'],
  [102, 'No', 'nobelium', 'noble-ray-metal', '锘', '', 'нобелий', 'نوبليوم'],
  [103, 'Lr', 'lawrencium', 'ring-ray-metal', '铹', '', 'лоуренсий', 'لورنسيوم'],
  [104, 'Rf', 'rutherfordium', 'atom-heart-metal', '𬬻', '', 'резерфордий', 'رذرفورديوم'],
  [105, 'Db', 'dubnium', 'river-ray-metal', '𬭊', '', 'дубний', 'دوبنيوم'],
  [106, 'Sg', 'seaborgium', 'sea-ray-metal', '𬭳', '', 'сиборгий', 'سيبورغيوم'],
  [107, 'Bh', 'bohrium', 'shell-ray-metal', '𬭛', '', 'борий', 'بوريوم'],
  [108, 'Hs', 'hassium', 'dense-ray-metal', '𬭶', '', 'хассий', 'هاسيوم'],
  [109, 'Mt', 'meitnerium', 'split-ray-metal', '鿏', '', 'мейтнерий', 'مايتنريوم'],
  [110, 'Ds', 'darmstadtium', 'beam-ray-metal', '𫟼', '', 'дармштадтий', 'دارمشتاتيوم'],
  [111, 'Rg', 'roentgenium', 'gold-ray-metal', '𬬭', '', 'рентгений', 'رونتجينيوم'],
  [112, 'Cn', 'copernicium', 'sun-ray-metal', '鿔', '', 'коперниций', 'كوبرنيسيوم'],
  [113, 'Nh', 'nihonium', 'east-sun-metal', '鿭', '', 'нихоний', 'نيهونيوم'],
  [114, 'Fl', 'flerovium', 'island-heavy-metal', '𫓧', '', 'флеровий', 'فليروفيوم'],
  [115, 'Mc', 'moscovium', 'north-heavy-metal', '镆', '', 'московий', 'موسكوفيوم'],
  [116, 'Lv', 'livermorium', 'brief-heavy-element', '𫟷', '', 'ливерморий', 'ليفرموريوم'],
  [117, 'Ts', 'tennessine', 'heavy-salt-element', '鿬', '', 'теннессин', 'تينيسين'],
  [118, 'Og', 'oganesson', 'last-noble-element', '鿫', '', 'оганесон', 'أوغانيسون'],
]

// Tier 1: Iconic historical, precious, structural, and industrial alloys.
// Tuple: [name, expression, chinese, russian, arabic, parts]
type AlloySeed = [string, string, string, string, string, string]

const CURATED_ALLOYS: AlloySeed[] = [
  // Already-seated 1-word base atom
  ['bronze', 'bronze', '青铜', 'бронза', 'برونز', 'copper+tin'],

  // Classic everyday & historical alloys
  ['steel', 'hard-iron-alloy', '钢', 'сталь', 'فولاذ', 'iron+carbon'],
  ['brass', 'yellow-copper-alloy', '黄铜', 'латунь', 'نحاس أصفر', 'copper+zinc'],
  ['pewter', 'soft-tin-alloy', '白镴', 'пьютер', 'بيوتر', 'tin+copper+antimony'],
  ['solder', 'melt-join-alloy', '焊料', 'припой', 'سبيكة لحام', 'tin+lead'],
  ['amalgam', 'mercury-metal-alloy', '汞齐', 'амальгама', 'ملغم', 'mercury+silver+tin'],
  ['electrum', 'pale-gold-silver-alloy', '琥珀金', 'электрум', 'إلكتروم', 'gold+silver'],
  ['sterling silver', 'pure-copper-silver-alloy', '纯银', 'стерлинговое серебро', 'فضة إسترلينية', 'silver+copper'],
  ['white gold', 'pale-gold-alloy', '白金', 'белое золото', 'ذهب أبيض', 'gold+nickel+palladium'],
  ['rose gold', 'red-copper-gold-alloy', '玫瑰金', 'розовое золото', 'ذهب وردي', 'gold+copper'],
  ['green gold', 'green-silver-gold-alloy', '绿金', 'зелёное золото', 'ذهب أخضر', 'gold+silver'],
  ['crown gold', 'coin-copper-gold-alloy', '冠金', 'кронное золото', '', 'gold+copper'],
  ['coin silver', 'coin-copper-silver-alloy', '币银', 'монетное серебро', '', 'silver+copper'],
  ['cast iron', 'cast-carbon-iron-alloy', '铸铁', 'чугун', 'حديد زهر', 'iron+carbon+silicon'],
  ['wrought iron', 'forge-pure-iron-alloy', '熟铁', 'кованое железо', 'حديد مطاوع', 'iron+carbon'],
  ['pig iron', 'raw-carbon-iron-alloy', '生铁', 'передельный чугун', 'حديد غفل', 'iron+carbon'],
  ['stainless steel', 'rust-guard-iron-alloy', '不锈钢', 'нержавеющая сталь', 'فولاذ مقاوم للصدأ', 'iron+chromium+nickel+carbon'],
  ['carbon steel', 'carbon-iron-alloy', '碳钢', 'углеродистая сталь', 'فولاذ كربوني', 'iron+carbon'],
  ['tool steel', 'tool-hard-iron-alloy', '工具钢', 'инструментальная сталь', 'فولاذ العدد', 'iron+carbon+tungsten+chromium'],
  ['spring steel', 'spring-iron-alloy', '弹簧钢', 'рессорная сталь', 'فولاذ النوابض', 'iron+carbon+silicon+manganese'],
  ['maraging steel', 'rocket-strong-iron-alloy', '马氏体时效钢', 'мартенситно-стареющая сталь', '', 'iron+nickel+cobalt+molybdenum'],
  ['high speed steel', 'fast-cut-iron-alloy', '高速钢', 'быстрорежущая сталь', 'فولاذ السرعات العالية', 'iron+tungsten+molybdenum+chromium+vanadium'],
  ['electrical steel', 'silicon-magnet-iron-alloy', '电工钢', 'электротехническая сталь', 'فولاذ كهربائي', 'iron+silicon'],
  ['damascus steel', 'wave-blade-iron-alloy', '大马士革钢', 'дамасская сталь', 'فولاذ دمشقي', 'iron+carbon'],
  ['wootz steel', 'ancient-blade-iron-alloy', '乌兹钢', 'вуц', 'فولاذ هندي', 'iron+carbon'],
  ['tamahagane', 'sand-blade-iron-alloy', '玉钢', 'тамахаганэ', '', 'iron+carbon'],
  ['bulat steel', 'river-blade-iron-alloy', '布拉特钢', 'булат', '', 'iron+carbon'],
  ['corten steel', 'weather-rust-iron-alloy', '耐候钢', 'кортеновская сталь', '', 'iron+copper+chromium+nickel'],
  ['mangalloy', 'tough-impact-iron-alloy', '高锰钢', 'сталь Гадфильда', '', 'iron+manganese+carbon'],

  // Aerospace, electrical, magnetic & precision engineering alloys
  ['duralumin', 'light-copper-wing-alloy', '硬铝', 'дюралюминий', 'دورالومين', 'aluminum+copper+magnesium+manganese'],
  ['titanium alloy', 'strong-light-wing-alloy', '钛合金', 'титановый сплав', 'سبيكة تيتانيوم', 'titanium+aluminum+vanadium'],
  ['nichrome', 'heat-wire-alloy', '镍铬合金', 'нихром', 'نيكروم', 'nickel+chromium'],
  ['invar', 'calm-size-iron-alloy', '因瓦合金', 'инвар', 'إنفار', 'iron+nickel'],
  ['elinvar', 'calm-spring-iron-alloy', '埃林瓦合金', 'элинвар', '', 'iron+nickel+chromium'],
  ['cupronickel', 'sea-coin-copper-alloy', '白铜', 'мельхиор', 'كوبرونيكل', 'copper+nickel'],
  ['monel', 'acid-sea-copper-alloy', '蒙乃尔合金', 'монель', 'مونيل', 'nickel+copper+iron'],
  ['alnico', 'strong-magnet-iron-alloy', '铝镍钴', 'альнико', 'ألنيكو', 'aluminum+nickel+cobalt+iron'],
  ['babbitt', 'smooth-wheel-tin-alloy', '巴氏合金', 'баббит', 'سبيكة بابيت', 'tin+antimony+copper+lead'],
  ['zamak', 'cast-light-metal-alloy', '锌铝合金', 'цамак', 'زاماك', 'zinc+aluminum+magnesium+copper'],
  ['constantan', 'stable-wire-copper-alloy', '康铜', 'константан', 'كونستانتان', 'copper+nickel'],
  ['manganin', 'measure-wire-copper-alloy', '锰铜', 'манганин', 'منغانين', 'copper+manganese+nickel'],
  ['nitinol', 'shape-memory-alloy', '镍钛合金', 'нитинол', 'نيتينول', 'nickel+titanium'],
  ['inconel', 'jet-heat-alloy', '因科镍合金', 'инконель', 'إنكونيل', 'nickel+chromium+iron'],
  ['hastelloy', 'acid-heat-alloy', '哈氏合金', 'хастеллой', 'هاستيلوي', 'nickel+molybdenum+chromium'],
  ['stellite', 'hard-edge-blue-alloy', '司太立合金', 'стеллит', 'ستيليت', 'cobalt+chromium+tungsten'],
  ['kovar', 'glass-seal-iron-alloy', '可伐合金', 'ковар', 'كوفار', 'iron+nickel+cobalt'],
  ['permalloy', 'soft-magnet-iron-alloy', '坡莫合金', 'пермаллой', 'بيرمالوي', 'nickel+iron'],
  ['mu-metal', 'field-shield-iron-alloy', '高导磁合金', 'мю-металл', '', 'nickel+iron+copper+molybdenum'],
  ['sendust', 'powder-magnet-iron-alloy', '铁硅铝合金', 'сендаст', '', 'iron+silicon+aluminum'],
  ['chromel', 'heat-measure-alloy', '镍铬测温合金', 'хромель', '', 'nickel+chromium'],
  ['alumel', 'cool-measure-alloy', '镍铝测温合金', 'алюмель', '', 'nickel+aluminum+manganese+silicon'],
  ['cobalt-chrome', 'bone-blue-metal-alloy', '钴铬合金', 'кобальт-хром', '', 'cobalt+chromium'],
  ['copper-tungsten', 'heavy-heat-copper-alloy', '钨铜合金', 'медно-вольфрамовый сплав', '', 'copper+tungsten'],
  ['platinum-iridium alloy', 'measure-noble-alloy', '铂铱合金', 'платино-иридиевый сплав', '', 'platinum+iridium'],
  ['plutonium-gallium alloy', 'bomb-stable-metal-alloy', '钚镓合金', 'сплав плутония и галлия', '', 'plutonium+gallium'],

  // Historical copper, gold, silver & ceremonial alloys
  ['billon', 'low-silver-copper-alloy', '低银合金', 'биллон', 'بيلون', 'copper+silver'],
  ['orichalcum', 'ancient-gold-copper-alloy', '山铜', 'орихалк', 'أوريكالكوم', 'copper+zinc'],
  ['tumbaga', 'red-gold-copper-alloy', '通巴加金', 'тумбага', '', 'gold+copper'],
  ['shakudo', 'dark-purple-copper-alloy', '赤铜', 'сякудо', '', 'copper+gold'],
  ['shibuichi', 'gray-silver-copper-alloy', '四分一', 'сибуити', '', 'copper+silver'],
  ['corinthian bronze', 'ancient-gold-bronze', '科林斯青铜', 'коринфская бронза', '', 'copper+gold+silver'],
  ['bell metal', 'ring-bell-bronze', '响铜', 'колокольная бронза', '', 'copper+tin'],
  ['gunmetal', 'red-cast-bronze', '炮铜', 'пушечная бронза', '', 'copper+tin+zinc'],
  ['phosphor bronze', 'spring-glow-bronze', '磷青铜', 'фосфористая бронза', 'برونز فوسفوري', 'copper+tin+phosphorus'],
  ['aluminum bronze', 'gold-strong-bronze', '铝青铜', 'алюминиевая бронза', 'برونز ألومنيوم', 'copper+aluminum'],
  ['silicon bronze', 'silicon-sea-bronze', '硅青铜', 'кремнистая бронза', '', 'copper+silicon+manganese+zinc'],
  ['bismuth bronze', 'prism-tin-bronze', '铋青铜', 'висмутовая бронза', '', 'copper+tin+bismuth'],
  ['muntz metal', 'hull-yellow-copper-alloy', '蒙茨金属', 'мунц-металл', '', 'copper+zinc'],
  ['naval brass', 'ship-tin-copper-alloy', '海军黄铜', 'морская латунь', '', 'copper+zinc+tin'],
  ['tombac', 'red-soft-copper-alloy', '顿巴黄铜', 'томпак', 'تومباك', 'copper+zinc'],
  ['german silver', 'white-coin-copper-alloy', '德银', 'нейзильбер', 'فضة ألمانية', 'copper+nickel+zinc'],
  ['nordic gold', 'coin-yellow-copper-alloy', '北欧金', 'северное золото', 'ذهب شمالي', 'copper+aluminum+zinc+tin'],
  ['britannia metal', 'bright-tin-alloy', '不列颠合金', 'британский металл', '', 'tin+antimony+copper'],
  ['speculum metal', 'mirror-tin-copper-alloy', '镜青铜', 'зеркальная бронза', '', 'copper+tin'],
  ['type metal', 'stamp-lead-tin-alloy', '活字合金', 'гарт', '', 'lead+tin+antimony'],
  ['ashtadhatu', 'eight-sacred-metal-alloy', '八宝合金', 'аштадхату', '', 'gold+silver+copper+lead+zinc+tin+iron+mercury'],
  ['panchaloha', 'five-sacred-metal-alloy', '五宝合金', 'панчалоха', '', 'gold+silver+copper+zinc+iron'],

  // Fusible, liquid & ferroalloys
  ["wood's metal", 'low-melt-lead-alloy', '伍德合金', 'сплав Вуда', 'سبيكة وود', 'bismuth+lead+tin+cadmium'],
  ["field's metal", 'clean-melt-tin-alloy', '菲尔德合金', 'сплав Филда', '', 'bismuth+indium+tin'],
  ["rose's metal", 'warm-melt-lead-alloy', '罗斯合金', 'сплав Розе', '', 'bismuth+lead+tin'],
  ['galinstan', 'cold-liquid-metal-alloy', '镓铟锡合金', 'галинстан', 'غالينستان', 'gallium+indium+tin'],
  ['ferrocerium', 'spark-iron-alloy', '铈铁合金', 'ферроцерий', 'فيروسيريوم', 'iron+cerium+lanthanum'],
  ['ferrochrome', 'mirror-iron-alloy', '铬铁', 'феррохром', '', 'iron+chromium'],
  ['ferronickel', 'coin-iron-alloy', '镍铁', 'ферроникель', '', 'iron+nickel'],
  ['ferrosilicon', 'silicon-iron-alloy', '硅铁', 'ферросилиций', '', 'iron+silicon'],
  ['ferromanganese', 'tough-iron-alloy', '锰铁', 'ферромарганец', '', 'iron+manganese'],
  ['ferrotitanium', 'light-iron-alloy', '钛铁', 'ферротитан', '', 'iron+titanium'],
  ['ferrotungsten', 'heavy-iron-alloy', '钨铁', 'ферровольфрам', '', 'iron+tungsten'],
  ['ferrovanadium', 'hard-spring-iron-alloy', '钒铁', 'феррованадий', '', 'iron+vanadium'],
  ['ferromolybdenum', 'heat-iron-alloy', '钼铁', 'ферромолибден', '', 'iron+molybdenum'],
  ['ferroboron', 'glass-iron-alloy', '硼铁', 'ферробор', '', 'iron+boron'],
  ['mischmetal', 'rare-earth-metal-alloy', '混合稀土金属', 'мишметалл', '', 'cerium+lanthanum+neodymium+praseodymium'],
  ['leaded copper', 'lead-copper-alloy', '铅铜', 'свинцовистая медь', '', 'copper+lead'],
]

// Constituent name -> salient seated base atom for composition-driven alloy synthesis.
const PART_TO_ATOM: Record<string, string> = {
  gold: 'gold',
  silver: 'silver',
  argent: 'silver',
  copper: 'copper',
  iron: 'iron',
  ferrite: 'iron',
  tin: 'tin',
  lead: 'lead',
  mercury: 'mercury',
  carbon: 'carbon',
  carbide: 'carbon',
  cementite: 'carbon',
  silicon: 'silicon',
  sulfur: 'sulfur',
  uranium: 'uranium',
  hydrogen: 'hydrogen',
  bronze: 'bronze',
  'aluminum bronze': 'bronze',
  'aluminium alloy': 'light',
  aluminum: 'light',
  aluminium: 'light',
  titanium: 'strong',
  chromium: 'mirror',
  chrome: 'mirror',
  nickel: 'coin',
  zinc: 'rust',
  cobalt: 'blue',
  manganese: 'tough',
  molybdenum: 'heat',
  tungsten: 'heavy',
  vanadium: 'spring',
  bismuth: 'prism',
  antimony: 'brittle',
  cadmium: 'yellow',
  indium: 'soft',
  gallium: 'melt',
  arsenic: 'poison',
  arsenide: 'poison',
  phosphorus: 'glow',
  phosphide: 'glow',
  tellurium: 'earth',
  telluride: 'earth',
  magnesium: 'flash',
  scandium: 'rare',
  lanthanum: 'lens',
  lanthanide: 'rare',
  platinum: 'noble',
  iridium: 'star',
  niobium: 'cold',
  boron: 'glass',
  cerium: 'spark',
  sodium: 'salt',
  rosin: 'resin',
  resin: 'resin',
  'stannic sulfide': 'tin',
  'aluminium arsenide': 'light',
  'gallium arsenide': 'melt',
  'gallium phosphide': 'glow',
  'indium arsenide': 'soft',
  'indium phosphide': 'soft',
  'cadmium telluride': 'yellow',
  'zinc telluride': 'rust',
  'mercury telluride': 'mercury',
}

// Metallurgical descriptor words for compositional alloy-name synthesis.
const ALLOY_MOD: Record<string, string> = {
  ...PART_TO_ATOM,
  stainless: 'clean',
  austenitic: 'calm',
  martensitic: 'hard',
  magnetic: 'magnet',
  ferromagnetic: 'magnet',
  soft: 'soft',
  hard: 'hard',
  light: 'light',
  heavy: 'heavy',
  liquid: 'liquid',
  fusible: 'melt',
  sintered: 'powder',
  beaten: 'hammer',
  chilled: 'cold',
  cast: 'cast',
  weld: 'weld',
  ballistic: 'shield',
  electrical: 'electric',
  heat: 'heat',
  resistant: 'resist',
  high: 'high',
  speed: 'fast',
  free: 'smooth',
  machining: 'cut',
  dental: 'tooth',
  pig: 'raw',
  argentiferous: 'silver',
  leaded: 'lead',
  green: 'green',
  red: 'red',
  yellow: 'yellow',
  white: 'white',
  black: 'black',
  blue: 'blue',
  dutch: 'bright',
  calamine: 'ore',
  florentine: 'brown',
  french: 'dark',
  english: 'fine',
  tibetan: 'pale',
  chinese: 'white',
  ordered: 'grid',
  random: 'mix',
  superalloy: 'jet',
  tombac: 'red',
  quasicrystal: 'crystal',
  holmium: 'magnet',
}

// Non-alloy Wikidata noise records in elements-alloys.json to skip strictly.
const SKIP_ALLOY_RE = /(steel mill|cauldron|section$|glass$|prestressed|couple$|morlaàs|alloy \d+|^\d{4}\b|^\d{3}[a-z]?\b|^aisi\b|^astm\b|^din\b|^sae\b|^aa\b|^cpm\b|^am-|^ati\b|^bg\d|^al-|^c\d|^custom\b|^inconel \d|^nitronic\b|^ti-\d|^a\d{3}\b|^x\d|^m\d{2,3}\b|^hy-tuf|^jethete|^elc\b|^twip\b|^ncm\d|^nickel \d|^nitinol \d|^invar \d|^monel \d|^hastelloy\b|^haynes\b|^perminvar\b)/i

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
  return [...out.slice(0, maxLen - 1), out[out.length - 1]]
}

function buildWithHead(mods: string[], head: string, maxLen = 4): string[] {
  const cleanMods: string[] = []
  for (const w of mods) {
    if (!w || w === head || PREPS_AND_FUNC.has(w)) continue
    if (!cleanMods.includes(w)) cleanMods.push(w)
  }
  return [...cleanMods.slice(0, maxLen - 1), head]
}

function normalizeElementKey(name: string): string {
  const k = name.toLowerCase().trim()
  if (k === 'aluminium') return 'aluminum'
  if (k === 'caesium') return 'cesium'
  if (k === 'sulphur') return 'sulfur'
  return k
}

function normalizeAlloyKey(name: string): string {
  return name
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[–—]/g, '-')
    .replace(/\baluminium\b/g, 'aluminum')
    .replace(/\s+/g, ' ')
    .trim()
}

function synthesizeAlloyFromParts(
  rec: NormRecord,
  seated: Set<string>,
  claimed: Set<string>,
): { leaves: string[]; parts: string[]; source: string } | null {
  const rawParts: string[] = Array.isArray(rec.properties?.parts) ? rec.properties!.parts : []
  if (!rawParts.length) return null

  const en = (rec.names?.en || '').trim()
  const enLower = en.toLowerCase()
  if (!en || /steel mill|cauldron|section|slavyanov|lavinite|perminvar \d/i.test(enLower)) return null

  const atoms: string[] = []
  const normalizedParts: string[] = []

  // Prioritize parts explicitly referenced in the alloy's own name so base metals lead
  const orderedParts = [...rawParts].sort((a, b) => {
    const al = String(a).toLowerCase()
    const bl = String(b).toLowerCase()
    const aHit = enLower.includes(al) || (al === 'aluminium' && enLower.includes('alum')) ? 0 : 1
    const bHit = enLower.includes(bl) || (bl === 'aluminium' && enLower.includes('alum')) ? 0 : 1
    return aHit - bHit
  })

  // First extract direct part-to-atom mappings
  for (const p of orderedParts) {
    const pk = String(p).toLowerCase().trim()
    if (!pk) continue
    normalizedParts.push(pk.replace(/\baluminium\b/g, 'aluminum'))
    const direct = PART_TO_ATOM[pk]
    if (direct && seated.has(direct) && !atoms.includes(direct)) {
      atoms.push(direct)
      continue
    }
    // Split multi-word part (e.g. "gallium arsenide") into constituent tokens
    for (const tok of pk.split(/[\s\-/,]+/)) {
      const m = PART_TO_ATOM[tok]
      if (m && seated.has(m) && !atoms.includes(m)) {
        atoms.push(m)
      }
    }
  }

  // Enrich with alloy_class signal if present and human-readable (not Wikidata Q-id)
  const cls = String(rec.properties?.alloy_class || '').toLowerCase()
  const classAtoms: string[] = []
  if (cls === 'microstructure' && seated.has('layer')) {
    classAtoms.push('layer')
  } else if (cls && !/^q\d+$/i.test(cls)) {
    for (const tok of cls.split(/[\s\-/,]+/)) {
      const m = ALLOY_MOD[tok]
      if (m && seated.has(m) && !classAtoms.includes(m)) classAtoms.push(m)
    }
  }

  if (!atoms.length) return null

  const preferredHeads = enLower.includes('bronze')
    ? ['bronze', 'alloy', 'metal']
    : enLower.includes('telluride') || enLower.includes('arsenide') || enLower.includes('phosphide')
      ? ['crystal', 'chip', 'alloy']
      : ['alloy', 'metal']

  const candidates: string[][] = []
  // Microstructure / class-led signatures first when distinctive
  if (classAtoms[0] && atoms.length >= 2) {
    candidates.push([classAtoms[0], atoms[0], atoms[1]])
  }
  // 2-part and 3-part compositional signatures
  if (atoms.length >= 3) {
    candidates.push([atoms[0], atoms[1], atoms[2]])
    candidates.push([atoms[0], atoms[1], atoms[atoms.length - 1]])
  }
  if (atoms.length >= 2) {
    if (enLower.includes('steel')) candidates.push([atoms[0], atoms[1], 'iron'])
    candidates.push([atoms[0], atoms[1]])
    if (enLower.includes('copper')) candidates.push([atoms[0], atoms[1], 'copper'])
  }
  if (atoms.length === 1) {
    if (enLower.includes('solder')) candidates.push([atoms[0], 'melt', 'join'])
    if (enLower.includes('gold')) candidates.push([atoms[0], 'gold'])
    if (enLower.includes('silver')) candidates.push([atoms[0], 'silver'])
    if (enLower.includes('bronze')) candidates.push([atoms[0]])
    if (classAtoms[0]) candidates.push([classAtoms[0], atoms[0]])
    candidates.push([atoms[0], 'coat'])
    candidates.push([atoms[0], 'metal'])
  }
  if (enLower.includes('bronze') && atoms.includes('silver')) {
    candidates.push(['rich', 'silver'])
  }

  const headPool = [...preferredHeads, 'alloy', 'metal', 'crystal'].filter(
    (h, i, a) => seated.has(h) && a.indexOf(h) === i,
  )

  for (const h of headPool) {
    for (const mods of candidates) {
      const leaves = buildWithHead(mods, h, 4)
      if (leaves.length < 2 || leaves.length > 4) continue
      if (leaves.some(l => !seated.has(l) || PREPS_AND_FUNC.has(l))) continue
      const expr = leaves.join('-')
      if (!claimed.has(expr)) {
        return { leaves, parts: normalizedParts, source: 'parts-synth' }
      }
    }
  }
  return null
}

function synthesizeAlloyFromName(
  rec: NormRecord,
  seated: Set<string>,
  claimed: Set<string>,
): { leaves: string[]; parts: string[]; source: string } | null {
  const enRaw = (rec.names?.en || '').trim()
  if (!enRaw || enRaw.length > 52 || SKIP_ALLOY_RE.test(enRaw)) return null
  if (/\d/.test(enRaw) || /\(/.test(enRaw)) return null

  const norm = normalizeAlloyKey(enRaw)
  const toks = norm.replace(/[^a-z\s\-]/g, ' ').split(/[\s\-]+/).filter(Boolean)
  if (toks.length < 1 || toks.length > 5) return null

  // Handle single-word ferro-* alloys (e.g. ferroaluminum, ferrouranium)
  if (toks.length === 1 && toks[0].startsWith('ferro') && toks[0].length > 6) {
    const rest = toks[0].slice(5)
    const atom = PART_TO_ATOM[rest]
    if (atom && seated.has(atom)) {
      const leaves = collapseLeaves([atom, 'iron', 'alloy'], 4)
      const expr = leaves.join('-')
      if (leaves.length >= 2 && !claimed.has(expr)) {
        return { leaves, parts: ['iron', rest], source: 'comp-synth' }
      }
    }
    return null
  }
  if (toks.length < 2) return null

  // Determine head from last token
  const last = toks[toks.length - 1]
  let headLeaves: string[] | null = null
  const inferredParts: string[] = []
  if (last === 'alloy' || last === 'alloys') {
    headLeaves = ['alloy']
  } else if (last === 'steel') {
    headLeaves = ['iron', 'alloy']
    inferredParts.push('iron', 'carbon')
  } else if (last === 'bronze') {
    headLeaves = ['bronze']
    inferredParts.push('copper', 'tin')
  } else if (last === 'brass') {
    headLeaves = ['yellow', 'copper', 'alloy']
    inferredParts.push('copper', 'zinc')
  } else if (last === 'iron') {
    headLeaves = ['iron', 'alloy']
    inferredParts.push('iron')
  } else if (last === 'copper') {
    headLeaves = ['copper', 'alloy']
    inferredParts.push('copper')
  } else if (last === 'silver') {
    headLeaves = ['silver', 'alloy']
    inferredParts.push('silver')
  } else if (last === 'gold') {
    headLeaves = ['gold', 'alloy']
    inferredParts.push('gold')
  } else if (last === 'pewter') {
    headLeaves = ['tin', 'alloy']
    inferredParts.push('tin')
  } else if (last === 'metal') {
    headLeaves = ['metal', 'alloy']
  } else if (last === 'tombac') {
    headLeaves = ['red', 'copper', 'alloy']
    inferredParts.push('copper', 'zinc')
  } else if (PART_TO_ATOM[last]) {
    // e.g. "bismuth indium", "iron platinum"
    headLeaves = [PART_TO_ATOM[last], 'alloy']
    inferredParts.push(last)
  } else {
    return null
  }

  const modLeaves: string[] = []
  for (let i = 0; i < toks.length - 1; i++) {
    const t = toks[i]
    if (t === 'and' || t === 'of' || t === 'alloy' || t === 'metal' || t === 'special' || t === 'purpose') continue
    if (ALLOY_MOD[t] && seated.has(ALLOY_MOD[t])) {
      modLeaves.push(ALLOY_MOD[t])
      if (PART_TO_ATOM[t] && !inferredParts.includes(t)) inferredParts.push(t)
    } else {
      // Fail-closed: zero lossy drops of unknown modifiers
      return null
    }
  }
  if (!modLeaves.length) return null

  const raw = [...modLeaves, ...headLeaves]
  const candidateLists: string[][] = [raw]
  if (headLeaves[headLeaves.length - 1] === 'alloy') {
    candidateLists.push([...modLeaves, ...headLeaves.slice(0, -1), 'metal'])
  }

  for (const cand of candidateLists) {
    const leaves = collapseLeaves(cand, 4)
    if (leaves.length < 2 || leaves.length > 4) continue
    if (leaves.some(l => !seated.has(l) || PREPS_AND_FUNC.has(l))) continue
    const expr = leaves.join('-')
    if (!claimed.has(expr)) {
      return { leaves, parts: inferredParts, source: 'comp-synth' }
    }
  }
  return null
}

function main() {
  const baseJson: WordEntry[] = JSON.parse(readFileSync(join(WORD, 'base.json'), 'utf8'))
  const seated = new Set(baseJson.map(e => e.name))
  const codeByName = new Map(baseJson.map(e => [e.name, e.code]))

  // Fail-closed validation across BOTH element.csv and alloy.csv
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

  // Load normalized NAS elements-alloys JSON if available
  const normPath = join(NORM_DIR, 'elements-alloys.json')
  const normRecords: NormRecord[] = existsSync(normPath) ? JSON.parse(readFileSync(normPath, 'utf8')) : []
  const normElements = normRecords.filter(r => r.subdomain === 'element')
  const normAlloys = normRecords.filter(r => r.subdomain === 'alloy')

  const normElByEn = new Map<string, NormRecord>()
  const normElByZ = new Map<number, NormRecord>()
  for (const r of normElements) {
    const en = normalizeElementKey(r.names?.en || '')
    if (en && !normElByEn.has(en)) normElByEn.set(en, r)
    const desc = String(r.properties?.description || '')
    const m = desc.match(/atomic number (?:of )?(\d+)/i)
    if (m) {
      const z = Number(m[1])
      if (z >= 1 && z <= 118 && (!en.startsWith('anti') || en === 'antimony') && !en.includes(' ') && !en.includes('-')) {
        if (!normElByZ.has(z) || (r.names?.ru && !normElByZ.get(z)!.names?.ru)) {
          normElByZ.set(z, r)
        }
      }
    }
  }

  const normAlloyByKey = new Map<string, NormRecord>()
  for (const r of normAlloys) {
    const k = normalizeAlloyKey(r.names?.en || '')
    if (k && !normAlloyByKey.has(k)) normAlloyByKey.set(k, r)
  }

  // ---- 1. Compile all 118 Chemical Elements ----
  type ElementOut = {
    atomic_number: number
    symbol: string
    name: string
    chinese: string
    russian: string
    arabic: string
    sanskrit: string
    expression: string
    code: string
    source: string
  }
  const elementRows: ElementOut[] = []

  for (const [z, symbol, name, expr, zh, sa, ruFallback, arFallback] of ELEMENTS) {
    const isBase = expr.split('-').length === 1 && seated.has(expr)
    const leaves = validateExpr(`${z}:${name}`, expr, isBase)
    claimed.add(expr)
    const hit = normElByEn.get(name) || normElByZ.get(z)
    const hitRu = hit?.names?.ru && /[А-Яа-яЁё]/.test(hit.names.ru) ? hit.names.ru : ''
    elementRows.push({
      atomic_number: z,
      symbol,
      name,
      chinese: zh || hit?.names?.zh || '',
      russian: hitRu || ruFallback || '',
      arabic: hit?.names?.ar || arFallback || '',
      sanskrit: hit?.names?.sa || sa || '',
      expression: expr,
      code: leaves.map(l => codeByName.get(l)!).join('-'),
      source: isBase ? 'base-atom' : 'curated',
    })
  }

  if (elementRows.length !== 118) {
    throw new Error(`Expected exactly 118 elements, got ${elementRows.length}`)
  }

  // ---- 2. Compile Alloys (Curated + Parts Synthesis + Compositional Synthesis) ----
  type AlloyOut = {
    name: string
    chinese: string
    russian: string
    arabic: string
    parts: string
    expression: string
    code: string
    source: string
  }
  const alloyRows: AlloyOut[] = []
  const seenAlloy = new Set<string>()

  // Tier 1: Curated iconic alloys
  for (const [name, expr, zhFallback, ruFallback, arFallback, partsFallback] of CURATED_ALLOYS) {
    const isBase = expr.split('-').length === 1 && seated.has(expr)
    const leaves = validateExpr(`alloy:${name}`, expr, isBase)
    claimed.add(expr)
    const k = normalizeAlloyKey(name)
    seenAlloy.add(k)
    const hit = normAlloyByKey.get(k)
    const hitParts = Array.isArray(hit?.properties?.parts) && hit!.properties!.parts.length
      ? hit!.properties!.parts.map((p: string) => p.toLowerCase().replace(/\baluminium\b/g, 'aluminum')).join('+')
      : ''
    alloyRows.push({
      name,
      chinese: hit?.names?.zh || zhFallback || '',
      russian: hit?.names?.ru || ruFallback || '',
      arabic: hit?.names?.ar || arFallback || '',
      parts: partsFallback || hitParts,
      expression: expr,
      code: leaves.map(l => codeByName.get(l)!).join('-'),
      source: isBase ? 'base-atom' : 'curated',
    })
  }

  // Tier 2: Parts-driven alloy synthesis from elements-alloys.json (properties.parts)
  const alloysWithParts = [...normAlloys]
    .filter(r => Array.isArray(r.properties?.parts) && r.properties!.parts.length > 0)
    .sort((a, b) => (a.names?.en || '').localeCompare(b.names?.en || ''))

  for (const rec of alloysWithParts) {
    const rawName = (rec.names?.en || '').trim()
    const name = rawName.replace(/\bAluminium\b/g, 'Aluminum').replace(/\baluminium\b/g, 'aluminum')
    const k = normalizeAlloyKey(name)
    if (!name || seenAlloy.has(k)) continue
    const syn = synthesizeAlloyFromParts(rec, seated, claimed)
    if (!syn) continue
    const expr = syn.leaves.join('-')
    validateExpr(`alloy-parts:${name}`, expr, false)
    claimed.add(expr)
    seenAlloy.add(k)
    alloyRows.push({
      name,
      chinese: rec.names?.zh || '',
      russian: rec.names?.ru || '',
      arabic: rec.names?.ar || '',
      parts: syn.parts.join('+'),
      expression: expr,
      code: syn.leaves.map(l => codeByName.get(l)!).join('-'),
      source: syn.source,
    })
  }

  // Tier 3: Compositional alloy-name synthesis from elements-alloys.json
  const remainingAlloys = [...normAlloys]
    .filter(r => !seenAlloy.has(normalizeAlloyKey(r.names?.en || '')))
    .sort((a, b) => (a.names?.en || '').localeCompare(b.names?.en || ''))

  for (const rec of remainingAlloys) {
    const rawName = (rec.names?.en || '').trim()
    const name = rawName
      .replace(/[–—]/g, '-')
      .replace(/\bAluminium\b/g, 'Aluminum')
      .replace(/\baluminium\b/g, 'aluminum')
    const k = normalizeAlloyKey(name)
    if (!name || seenAlloy.has(k)) continue
    const syn = synthesizeAlloyFromName(rec, seated, claimed)
    if (!syn) continue
    const expr = syn.leaves.join('-')
    validateExpr(`alloy-comp:${name}`, expr, false)
    claimed.add(expr)
    seenAlloy.add(k)
    alloyRows.push({
      name,
      chinese: rec.names?.zh || '',
      russian: rec.names?.ru || '',
      arabic: rec.names?.ar || '',
      parts: syn.parts.join('+'),
      expression: expr,
      code: syn.leaves.map(l => codeByName.get(l)!).join('-'),
      source: syn.source,
    })
  }

  // Write element.csv
  const elCsv = ['atomic_number,symbol,name,chinese,russian,arabic,sanskrit,expression,code,source']
  for (const r of elementRows) {
    elCsv.push(
      [
        String(r.atomic_number),
        r.symbol,
        r.name,
        r.chinese,
        r.russian,
        r.arabic,
        r.sanskrit,
        r.expression,
        r.code,
        r.source,
      ]
        .map(csvCell)
        .join(','),
    )
  }
  writeFileSync(join(WORD, 'element.csv'), elCsv.join('\n') + '\n', 'utf8')

  // Write alloy.csv
  const alloyCsv = ['name,chinese,russian,arabic,parts,expression,code,source']
  for (const r of alloyRows) {
    alloyCsv.push(
      [r.name, r.chinese, r.russian, r.arabic, r.parts, r.expression, r.code, r.source]
        .map(csvCell)
        .join(','),
    )
  }
  writeFileSync(join(WORD, 'alloy.csv'), alloyCsv.join('\n') + '\n', 'utf8')

  const elBySrc: Record<string, number> = {}
  for (const r of elementRows) elBySrc[r.source] = (elBySrc[r.source] || 0) + 1
  const alloyBySrc: Record<string, number> = {}
  for (const r of alloyRows) alloyBySrc[r.source] = (alloyBySrc[r.source] || 0) + 1

  console.log(`element.csv  ${elementRows.length} unique IUPAC chemical elements`, elBySrc)
  console.log(`alloy.csv    ${alloyRows.length} unique alloys`, alloyBySrc)
  console.log(`TOTAL        ${claimed.size} 100% unique, 0-collision, 0-preposition element & alloy expressions`)
}

main()
