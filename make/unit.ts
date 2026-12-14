/**
 * Compile standout, metrologically and mathematically accurate, preposition-clean,
 * 100% UNIQUE Units of Measurement and Mathematical Symbol Code expressions
 * built strictly from `base/word/base.json`.
 *
 *   pnpm exec tsx make/unit.ts
 *
 * Reads `/Volumes/Data/datasets/terminology-normalized/domains/units-math.json`
 * (`2,561` records across UO `unit`, UCUM `ucum-unit`, and Unicode `math-symbol`)
 * and emits:
 *   - `base/word/unit.csv` (`id,name,symbol,chinese,russian,arabic,expression,code,source`)
 *   - `base/word/math.csv` (`id,name,glyph,math_class,expression,code,source`)
 *
 * Two synthesis tiers (fail-closed against `base.json`, 0 cross-table collisions,
 * 0 prepositions, 0 unseated leaves, valid `checkName` + `parse`):
 *   1. Curated iconic SI/CGS/imperial units (~115) and mathematical symbols (~90).
 *   2. Compositional synthesis over UO/UCUM unit records (metric prefixes,
 *      square/cubic geometry, rate/ratio expressions, physical constants) and
 *      Unicode `math-symbol` operators, relations, arrows, brackets, and geometry
 *      (filtering out redundant styled alphabet/digit variants).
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

function decodeHtml(s: string): string {
  return (s || '')
    .replace(/&#(\d+);/g, (_, n) => {
      const code = Number(n)
      if (code === 160) return ' '
      return String.fromCharCode(code)
    })
    .replace(/\s+/g, ' ')
    .trim()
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
  return [...out.slice(0, maxLen - 1), out[out.length - 1]]
}

// ---------------------------------------------------------------------------
// Tier 1: Curated Units of Measurement
// [name, expression, symbol, zh, ru, ar, idFallback?]
// 1-word expressions ONLY for exact seated base atoms in base.json.
// ---------------------------------------------------------------------------
const CURATED_UNITS: Array<[string, string, string, string, string, string, string?]> = [
  // Length & Distance
  ['meter', 'meter', 'm', '米', 'метр', 'متر', 'UO:0000008'],
  ['kilometer', 'thousand-meter', 'km', '千米', 'километр', 'كيلومتر', 'UO:0010006'],
  ['hectometer', 'hundred-meter', 'hm', '百米', 'гектометр', 'هكتومتر'],
  ['decameter', 'ten-meter', 'dam', '十米', 'декаметр', 'ديكامتر'],
  ['decimeter', 'ten-fraction-meter', 'dm', '分米', 'дециметр', 'ديسيمتر'],
  ['centimeter', 'hundred-fraction-meter', 'cm', '厘米', 'сантиметр', 'سنتيمتر', 'UO:0000015'],
  ['millimeter', 'thousand-fraction-meter', 'mm', '毫米', 'миллиметр', 'ملليمتر', 'UO:0000016'],
  ['micrometer', 'million-fraction-meter', 'µm', '微米', 'микрометр', 'ميكرومتر', 'UO:0000017'],
  ['nanometer', 'billion-fraction-meter', 'nm', '纳米', 'нанометр', 'نانومتر', 'UO:0000018'],
  ['picometer', 'trillion-fraction-meter', 'pm', '皮米', 'пикометр', 'بيكومتر', 'UO:0000020'],
  ['femtometer', 'nucleus-scale-meter', 'fm', '飞米', 'фемтометр', 'فيمتومتر'],
  ['angstrom', 'atom-scale-meter', 'Å', '埃', 'ангстрем', 'أنغستروم', 'UO:0000019'],
  ['inch', 'thumb-distance-unit', 'in', '英寸', 'дюйм', 'بوصة', 'UO:0010012'],
  ['foot', 'foot-distance-unit', 'ft', '英尺', 'фут', 'قدم', 'UO:0010014'],
  ['yard', 'yard', 'yd', '码', 'ярд', 'ياردة', 'UO:0010015'],
  ['mile', 'road-distance-unit', 'mi', '英里', 'миля', 'ميل', 'UO:0010018'],
  ['nautical mile', 'sea-distance-unit', 'nmi', '海里', 'морская миля', 'ميل بحري', 'UO:0010022'],
  ['fathom', 'sea-deep-unit', 'ftm', '寻', 'фатом', 'قامة', 'UO:0010020'],
  ['furlong', 'farm-row-distance-unit', 'fur', '弗隆', 'фарлонг', 'فرلونغ', 'UO:0010017'],
  ['league', 'long-walk-distance-unit', 'lea', '里格', 'лига', 'فرسخ', 'UO:0010019'],
  ['astronomical unit', 'earth-sun-distance-unit', 'AU', '天文单位', 'астрономическая единица', 'وحدة فلكية', 'ucum:AU'],
  ['light year', 'light-year-distance-unit', 'ly', '光年', 'световой год', 'سنة ضوئية', 'ucum:[ly]'],
  ['parsec', 'star-angle-distance-unit', 'pc', '秒差距', 'парсек', 'فرسخ فلكي', 'ucum:pc'],

  // Mass & Weight
  ['gram', 'base-mass-unit', 'g', '克', 'грамм', 'غرام', 'UO:0000021'],
  ['kilogram', 'thousand-mass-unit', 'kg', '千克', 'килограмм', 'كيلوغرام', 'UO:0000009'],
  ['milligram', 'thousand-fraction-mass', 'mg', '毫克', 'миллиграмм', 'ملليغرام', 'UO:0000022'],
  ['microgram', 'million-fraction-mass', 'µg', '微克', 'микрограмм', 'ميكروغرام', 'UO:0000023'],
  ['nanogram', 'billion-fraction-mass', 'ng', '纳克', 'нанограмм', 'نانوغرام', 'UO:0000024'],
  ['picogram', 'trillion-fraction-mass', 'pg', '皮克', 'пикограмм', 'بيكوغرام', 'UO:0000025'],
  ['ton', 'ton', 't', '吨', 'тонна', 'طن', 'ucum:t'],
  ['ounce', 'small-weight-unit', 'oz', '盎司', 'унция', 'أونصة', 'UO:0010033'],
  ['pound', 'pound', 'lb', '磅', 'фунт', 'رطل', 'UO:0010034'],
  ['stone', 'stone-mass-unit', 'st', '英石', 'стоун', 'ستون', 'UO:0010035'],
  ['grain', 'grain-mass-unit', 'gr', '格令', 'гран', 'حبة', 'UO:0010031'],
  ['carat', 'gem-mass-unit', 'ct', '克拉', 'карат', 'قيراط', 'ucum:[car_m]'],
  ['dalton', 'atom-mass-unit', 'Da', '道尔顿', 'дальтон', 'دالتون', 'UO:0000221'],

  // Time
  ['second', 'second', 's', '秒', 'секунда', 'ثانية', 'UO:0000010'],
  ['millisecond', 'thousand-fraction-second', 'ms', '毫秒', 'миллисекунда', 'مللي ثانية', 'UO:0000028'],
  ['microsecond', 'million-fraction-second', 'µs', '微秒', 'микросекунда', 'ميكروثانية', 'UO:0000029'],
  ['nanosecond', 'billion-fraction-second', 'ns', '纳秒', 'наносекунда', 'نانوثانية', 'UO:0000150'],
  ['picosecond', 'trillion-fraction-second', 'ps', '皮秒', 'пикосекунда', 'بيكوثانية', 'UO:0000030'],
  ['minute', 'minute_time', 'min', '分钟', 'минута', 'دقيقة', 'UO:0000031'],
  ['hour', 'hour', 'h', '小时', 'час', 'ساعة', 'UO:0000032'],
  ['day', 'day', 'd', '天', 'сутки', 'يوم', 'UO:0000033'],
  ['week', 'week', 'wk', '周', 'неделя', 'أسبوع', 'UO:0000034'],
  ['month', 'month', 'mo', '月', 'месяц', 'شهر', 'UO:0000035'],
  ['year', 'year', 'a', '年', 'год', 'سنة', 'UO:0000036'],
  ['decade', 'ten-year-span', 'dec', '十年', 'десятилетие', 'عقد'],
  ['century', 'hundred-year-span', 'c', '世纪', 'век', 'قرن', 'UO:0000151'],
  ['millennium', 'thousand-year-span', 'ka', '千年', 'тысячелетие', 'ألفية'],

  // Area
  ['square meter', 'square-meter', 'm²', '平方米', 'квадратный метр', 'متر مربع', 'UO:0000080'],
  ['square kilometer', 'square-thousand-meter', 'km²', '平方千米', 'квадратный километр', 'كيلومتر مربع'],
  ['square centimeter', 'square-hundred-fraction-meter', 'cm²', '平方厘米', 'квадратный сантиметр', 'سنتيمتر مربع', 'UO:0000081'],
  ['square millimeter', 'square-thousand-fraction-meter', 'mm²', '平方毫米', 'квадратный миллиметр', 'ملليمتر مربع', 'UO:0000082'],
  ['square foot', 'square-foot-area-unit', 'ft²', '平方英尺', 'квадратный фут', 'قدم مربع', 'ucum:[sft_i]'],
  ['square mile', 'square-road-area-unit', 'mi²', '平方英里', 'квадратная миля', 'ميل مربع', 'ucum:[smi_us]'],
  ['hectare', 'hundred-square-land-unit', 'ha', '公顷', 'гектар', 'هكتار', 'UO:0010010'],
  ['acre', 'farm-land-area-unit', 'ac', '英亩', 'акр', 'فدان', 'UO:0010025'],
  ['barn', 'nucleus-cross-area-unit', 'b', '靶恩', 'барн', 'بارن', 'ucum:b'],

  // Volume
  ['liter', 'cube-fluid-unit', 'L', '升', 'литр', 'لتر', 'UO:0000099'],
  ['milliliter', 'thousand-fraction-fluid-unit', 'mL', '毫升', 'миллилитр', 'ملليلتر', 'UO:0000098'],
  ['microliter', 'million-fraction-fluid-unit', 'µL', '微升', 'микролитр', 'ميكرولتر', 'UO:0000101'],
  ['deciliter', 'ten-fraction-fluid-unit', 'dL', '分升', 'децилитр', 'ديسيلتر', 'UO:0000209'],
  ['cubic meter', 'cube-meter', 'm³', '立方米', 'кубический метр', 'متر مكعب', 'UO:0000096'],
  ['cubic centimeter', 'cube-hundred-fraction-meter', 'cm³', '立方厘米', 'кубический сантиметр', 'سنتيمتر مكعب', 'UO:0000097'],
  ['gallon', 'large-fluid-vessel-unit', 'gal', '加仑', 'галлон', 'غالون', 'UO:0010030'],
  ['quart', 'four-part-fluid-unit', 'qt', '夸脱', 'кварта', 'كوارت', 'UO:0010029'],
  ['pint', 'two-cup-fluid-unit', 'pt', '品脱', 'пинта', 'باينت', 'UO:0010028'],
  ['cup', 'cup-volume-unit', 'cup', '杯', 'чашка', 'كوب', 'ucum:[cup_us]'],
  ['fluid ounce', 'small-fluid-volume-unit', 'fl oz', '液量盎司', 'жидкая унция', 'أونصة سائلة', 'UO:0010026'],
  ['tablespoon', 'large-spoon-volume-unit', 'tbsp', '汤匙', 'столовая ложка', 'ملعقة كبيرة', 'ucum:[tbs_us]'],
  ['teaspoon', 'small-spoon-volume-unit', 'tsp', '茶匙', 'чайная ложка', 'ملعقة صغيرة', 'UO:0010040'],
  ['barrel', 'barrel-volume-unit', 'bbl', '桶', 'баррель', 'برميل', 'ucum:[bbl_us]'],
  ['bushel', 'dry-grain-volume-unit', 'bu', '蒲式耳', 'бушель', 'بوشل', 'ucum:[bu_us]'],

  // Temperature
  ['kelvin', 'absolute-temperature-unit', 'K', '开尔文', 'кельвин', 'كلفن', 'UO:0000012'],
  ['celsius', 'water-freeze-temperature-unit', '°C', '摄氏度', 'градус Цельсия', 'درجة مئوية', 'UO:0000027'],
  ['fahrenheit', 'salt-ice-temperature-unit', '°F', '华氏度', 'градус Фаренгейта', 'فهرنهايت', 'UO:0000195'],
  ['rankine', 'absolute-foot-temperature-unit', '°R', '兰氏度', 'градус Ранкина', 'رانكين', 'ucum:[degR]'],

  // Energy & Power
  ['joule', 'work-energy-unit', 'J', '焦耳', 'джоуль', 'جول', 'UO:0000112'],
  ['kilojoule', 'thousand-energy-unit', 'kJ', '千焦', 'килоджоуль', 'كيلوجول'],
  ['calorie', 'water-heat-energy-unit', 'cal', '卡路里', 'калория', 'سعرة', 'ucum:cal'],
  ['kilocalorie', 'food-heat-energy-unit', 'kcal', '千卡', 'килокалория', 'كيلو سعرة', 'ucum:[Cal]'],
  ['electronvolt', 'electron-energy-unit', 'eV', '电子伏特', 'электронвольт', 'إلكترون فولت', 'UO:0000266'],
  ['erg', 'tiny-work-energy-unit', 'erg', '尔格', 'эрг', 'إرغ', 'ucum:erg'],
  ['watt', 'energy-power-unit', 'W', '瓦特', 'ватт', 'واط', 'UO:0000114'],
  ['kilowatt', 'thousand-power-unit', 'kW', '千瓦', 'киловатт', 'كيلوواط'],
  ['megawatt', 'million-power-unit', 'MW', '兆瓦', 'мегаватт', 'ميغاواط'],
  ['watt-hour', 'power-hour-energy-unit', 'Wh', '瓦时', 'ватт-час', 'واط ساعة', 'UO:0000223'],
  ['kilowatt-hour', 'thousand-power-hour-unit', 'kWh', '千瓦时', 'киловатт-час', 'كيلوواط ساعة', 'UO:0000224'],
  ['horsepower', 'horse-work-power-unit', 'hp', '马力', 'лошадиная сила', 'حصان ميكانيكي'],

  // Force & Pressure
  ['newton', 'mass-force-unit', 'N', '牛顿', 'ньютон', 'نيوتن', 'UO:0000108'],
  ['dyne', 'small-mass-force-unit', 'dyn', '达因', 'дина', 'داين', 'ucum:dyn'],
  ['pascal', 'force-area-press-unit', 'Pa', '帕斯卡', 'паскаль', 'باسكال', 'UO:0000110'],
  ['kilopascal', 'thousand-press-unit', 'kPa', '千帕', 'килопаскаль', 'كيلوباسكال'],
  ['bar', 'air-press-bar-unit', 'bar', '巴', 'бар', 'بار', 'UO:0010009'],
  ['millibar', 'thousand-fraction-bar-unit', 'mbar', '毫巴', 'миллибар', 'مليبار'],
  ['atmosphere', 'earth-air-press-unit', 'atm', '标准大气压', 'атмосфера', 'ضغط جوي', 'ucum:atm'],
  ['torr', 'mercury-column-press-unit', 'Torr', '托', 'торр', 'تور'],
  ['pound per square inch', 'pound-square-thumb-press', 'psi', '磅每平方英寸', 'фунт на квадратный дюйм', 'رطل لكل بوصة مربعة', 'ucum:[psi]'],

  // Frequency, Velocity & Fluid Mechanics
  ['hertz', 'cycle-second-frequency-unit', 'Hz', '赫兹', 'герц', 'هرتز', 'UO:0000106'],
  ['kilohertz', 'thousand-frequency-unit', 'kHz', '千赫', 'килогерц', 'كيلوهرتز'],
  ['megahertz', 'million-frequency-unit', 'MHz', '兆赫', 'мегагерц', 'ميغاهرتز', 'UO:0000325'],
  ['gigahertz', 'billion-frequency-unit', 'GHz', '吉赫', 'гигагерц', 'غيغاهرتز'],
  ['meter per second', 'meter-second-speed-unit', 'm/s', '米每秒', 'метр в секунду', 'متر في الثانية', 'UO:0000094'],
  ['kilometer per hour', 'thousand-meter-hour-speed', 'km/h', '千米每小时', 'километр в час', 'كيلومتر في الساعة'],
  ['knot', 'sea-speed-unit', 'kn', '节', 'узел', 'عقدة', 'ucum:[kn_i]'],
  ['mach', 'sound-speed-ratio-unit', 'Ma', '马赫', 'число Маха', 'ماخ'],
  ['poise', 'fluid-drag-unit', 'P', '泊', 'пуаз', 'بواز', 'UO:0000258'],
  ['stokes', 'fluid-flow-drag-unit', 'St', '斯托克斯', 'стокс', 'ستوكس', 'ucum:St'],

  // Electric & Magnetic
  ['ampere', 'electric-current_flow-unit', 'A', '安培', 'ампер', 'أمبير', 'UO:0000011'],
  ['milliampere', 'thousand-fraction-current_flow-unit', 'mA', '毫安', 'миллиампер', 'مللي أمبير', 'UO:0000037'],
  ['volt', 'electric-push-unit', 'V', '伏特', 'вольт', 'فولت', 'UO:0000218'],
  ['millivolt', 'thousand-fraction-push-unit', 'mV', '毫伏', 'милливольт', 'مللي فولت', 'UO:0000247'],
  ['kilovolt', 'thousand-electric-push-unit', 'kV', '千伏', 'киловольт', 'كيلوفولت', 'UO:0000248'],
  ['ohm', 'electric-resist-unit', 'Ω', '欧姆', 'ом', 'أوم', 'ucum:Ohm'],
  ['siemens', 'electric-conduct-unit', 'S', '西门子', 'сименс', 'سيمنز', 'UO:0000264'],
  ['coulomb', 'electric-charge-unit', 'C', '库仑', 'кулон', 'كولوم', 'UO:0000220'],
  ['farad', 'charge-store-unit', 'F', '法拉', 'фарада', 'فاراد', 'ucum:F'],
  ['henry', 'coil-magnet-induce-unit', 'H', '亨利', 'генри', 'هنري', 'ucum:H'],
  ['tesla', 'magnet-field-dense-unit', 'T', '特斯拉', 'тесла', 'تسلا', 'UO:0000228'],
  ['gauss', 'small-magnet-field-unit', 'G', '高斯', 'гаусс', 'غاوس', 'ucum:G'],
  ['weber', 'magnet-flow-unit', 'Wb', '韦伯', 'вебер', 'ويبر', 'UO:0000226'],
  ['maxwell', 'small-magnet-flow-unit', 'Mx', '麦克斯韦', 'максвелл', 'ماكسويل', 'ucum:Mx'],
  ['oersted', 'magnet-field-force-unit', 'Oe', '奥斯特', 'эрстед', 'أورستد', 'ucum:Oe'],

  // Optical & Acoustic
  ['candela', 'candle-light-unit', 'cd', '坎德拉', 'кандела', 'شمعة', 'UO:0000014'],
  ['lumen', 'light-flow-unit', 'lm', '流明', 'люмен', 'لومن', 'UO:0000118'],
  ['lux', 'light-surface-unit', 'lx', '勒克斯', 'люкс', 'لوكس', 'UO:0000116'],
  ['diopter', 'lens-focus-power-unit', 'dpt', '屈光度', 'диоптрия', 'ديوبتر'],
  ['decibel', 'ten-sound-ratio-unit', 'dB', '分贝', 'децибел', 'ديسيبل', 'UO:0000259'],
  ['bel', 'sound-ratio-level-unit', 'B', '贝尔', 'бел', 'بل', 'ucum:B'],
  ['neper', 'exponent-ratio-level-unit', 'Np', '奈培', 'непер', 'نيبر', 'ucum:Np'],

  // Chemistry & Radiation
  ['mole', 'molecule-count-unit', 'mol', '摩尔', 'моль', 'مول', 'UO:0000013'],
  ['millimole', 'thousand-fraction-molecule-unit', 'mmol', '毫摩尔', 'миллимоль', 'ملليمول', 'UO:0000040'],
  ['micromole', 'million-fraction-molecule-unit', 'µmol', '微摩尔', 'микромоль', 'ميكرومول', 'UO:0000039'],
  ['molar', 'molecule-fluid-dense-unit', 'M', '摩尔浓度', 'молярность', 'مولاري', 'UO:0000062'],
  ['katal', 'molecule-change-rate-unit', 'kat', '卡塔尔', 'катал', 'كاتال', 'UO:0000120'],
  ['becquerel', 'atom-decay-rate-unit', 'Bq', '贝克勒尔', 'беккерель', 'بيكريل', 'UO:0000132'],
  ['curie', 'high-decay-rate-unit', 'Ci', '居里', 'кюри', 'كوري', 'UO:0000133'],
  ['gray', 'absorb-ray-dose-unit', 'Gy', '戈瑞', 'грэй', 'غراي', 'UO:0000134'],
  ['sievert', 'body-ray-dose-unit', 'Sv', '希沃特', 'зиверт', 'سيفرت', 'UO:0000137'],
  ['millisievert', 'thousand-fraction-body-dose', 'mSv', '毫希沃特', 'миллизиверт', 'مللي سيفرت', 'UO:0000138'],
  ['roentgen', 'air-ray-charge-unit', 'R', '伦琴', 'рентген', 'رونتغن', 'UO:0000136'],
  ['pH', 'acid-alkali-scale-unit', 'pH', '酸碱度', 'водородный показатель', 'درجة حموضة', 'UO:0000196'],

  // Angle & Dimensionless Ratios
  ['radian', 'arc-angle-unit', 'rad', '弧度', 'радиан', 'راديان', 'UO:0000123'],
  ['steradian', 'sphere-solid-angle-unit', 'sr', '球面度', 'стерадиан', 'ستراديان', 'UO:0000125'],
  ['degree', 'degree', '°', '度', 'градус', 'درجة', 'UO:0000185'],
  ['arcminute', 'angle-minute_time-unit', '′', '角分', 'угловая минута', 'دقيقة قوسية'],
  ['arcsecond', 'angle-second-unit', '″', '角秒', 'угловая секунда', 'ثانية قوسية'],
  ['percent', 'hundred-part-ratio', '%', '百分之一', 'процент', 'بالمئة', 'UO:0000187'],
  ['parts per thousand', 'thousand-part-ratio', '‰', '千分之一', 'промилле', 'في الألف', 'UO:0000168'],
  ['parts per million', 'million-part-ratio', 'ppm', '百万分之一', 'миллионная доля', 'جزء في المليون', 'UO:0000169'],
  ['parts per billion', 'billion-part-ratio', 'ppb', '十亿分之一', 'миллиардная доля', 'جزء في المليار', 'UO:0000170'],
  ['parts per trillion', 'trillion-part-ratio', 'ppt', '万亿分之一', 'триллионная доля', 'جزء في التريليون', 'UO:0000171'],

  // Information & Data
  ['bit', 'bit', 'bit', '比特', 'бит', 'بت', 'UO:0000232'],
  ['byte', 'byte', 'B', '字节', 'байт', 'بايت', 'UO:0000233'],
  ['kilobyte', 'thousand-byte', 'kB', '千字节', 'килобайт', 'كيلوبايت', 'UO:0000234'],
  ['megabyte', 'million-byte', 'MB', '兆字节', 'мегабайт', 'ميغابايت', 'UO:0000235'],
  ['gigabyte', 'billion-byte', 'GB', '吉字节', 'гигабайт', 'غيغابايت'],
  ['terabyte', 'trillion-byte', 'TB', '太字节', 'терабайт', 'تيرابايت'],
  ['petabyte', 'vast-trillion-byte', 'PB', '拍字节', 'петабайт', 'بيتابايت'],
  ['baud', 'signal-symbol-rate-unit', 'Bd', '波特', 'бод', 'بود', 'ucum:Bd'],
  ['dots per inch', 'dot-thumb-print-scale', 'dpi', '每英寸点数', 'точек на дюйм', 'نقطة في البوصة', 'UO:0000240'],
]

// ---------------------------------------------------------------------------
// Tier 1: Curated Mathematical Symbols
// [name, expression, glyph, math_class, idFallback?]
// ---------------------------------------------------------------------------
const CURATED_MATH: Array<[string, string, string, string, string?]> = [
  // Arithmetic & Core Operators
  ['plus', 'plus', '+', 'Vary', 'unicode:U+002B'],
  ['minus', 'subtract-sign', '−', 'Vary', 'unicode:U+2212'],
  ['times', 'multiply-sign', '×', 'Binary', 'unicode:U+00D7'],
  ['divide', 'divide', '÷', 'Binary', 'unicode:U+00F7'],
  ['plus-minus', 'plus-subtract-sign', '±', 'Vary', 'unicode:U+00B1'],
  ['minus-or-plus', 'subtract-plus-sign', '∓', 'Vary', 'unicode:U+2213'],
  ['square root', 'square-root-sign', '√', 'Large', 'unicode:U+221A'],
  ['cube root', 'cube-root-sign', '∛', 'Large', 'unicode:U+221B'],
  ['fourth root', 'four-root-sign', '∜', 'Large', 'unicode:U+221C'],
  ['factorial', 'product-factor-sign', '!', 'Normal', 'unicode:U+0021'],
  ['modulo', 'divide-rest_remain-sign', 'mod', 'Binary'],
  ['dot product', 'dot-multiply-sign', '⋅', 'Binary', 'unicode:U+22C5'],
  ['cross product', 'vector-cross-multiply', '⨯', 'Binary', 'unicode:U+2A2F'],
  ['tensor product', 'circle-multiply-tensor', '⊗', 'Binary', 'unicode:U+2297'],
  ['direct sum', 'circle-plus-sum', '⊕', 'Binary', 'unicode:U+2295'],
  ['compose', 'compose', '∘', 'Binary', 'unicode:U+2218'],
  ['asterisk operator', 'star-math-sign', '∗', 'Binary', 'unicode:U+2217'],

  // Equality & Order Relations
  ['equals', 'equal', '=', 'Relation', 'unicode:U+003D'],
  ['not equal', 'differ-equal-sign', '≠', 'Relation', 'unicode:U+2260'],
  ['identical', 'three-bar-equal-sign', '≡', 'Relation', 'unicode:U+2261'],
  ['not identical', 'differ-three-bar-equal', '≢', 'Relation', 'unicode:U+2262'],
  ['colon equals', 'define-equal-sign', '≔', 'Relation', 'unicode:U+2254'],
  ['less than', 'small-order-sign', '<', 'Relation', 'unicode:U+003C'],
  ['greater than', 'great-order-sign', '>', 'Relation', 'unicode:U+003E'],
  ['less or equal', 'small-equal-sign', '≤', 'Relation', 'unicode:U+2264'],
  ['greater or equal', 'great-equal-sign', '≥', 'Relation', 'unicode:U+2265'],
  ['much less than', 'twin-small-order-sign', '≪', 'Relation', 'unicode:U+226A'],
  ['much greater than', 'twin-great-order-sign', '≫', 'Relation', 'unicode:U+226B'],
  ['approximately equal', 'almost-equal-sign', '≈', 'Relation', 'unicode:U+2248'],
  ['asymptotically equal', 'wave-bar-equal-sign', '≃', 'Relation', 'unicode:U+2243'],
  ['proportional', 'proportion-scale-sign', '∝', 'Relation', 'unicode:U+221D'],
  ['congruent', 'match-shape-equal-sign', '≅', 'Relation', 'unicode:U+2245'],
  ['similar', 'similar', '∼', 'Relation', 'unicode:U+223C'],
  ['precedes', 'previous-order-sign', '≺', 'Relation', 'unicode:U+227A'],
  ['succeeds', 'next-order-sign', '≻', 'Relation', 'unicode:U+227B'],

  // Calculus & Analysis
  ['infinity', 'infinite', '∞', 'Normal', 'unicode:U+221E'],
  ['sum', 'sum', '∑', 'Large', 'unicode:U+2211'],
  ['product', 'product', '∏', 'Large', 'unicode:U+220F'],
  ['coproduct', 'reverse-product-sign', '∐', 'Large', 'unicode:U+2210'],
  ['integral', 'curve-area-sum-sign', '∫', 'Large', 'unicode:U+222B'],
  ['double integral', 'twin-curve-sum-sign', '∬', 'Large', 'unicode:U+222C'],
  ['triple integral', 'three-curve-sum-sign', '∭', 'Large', 'unicode:U+222D'],
  ['contour integral', 'loop-curve-sum-sign', '∮', 'Large', 'unicode:U+222E'],
  ['surface integral', 'surface-loop-sum-sign', '∯', 'Large', 'unicode:U+222F'],
  ['volume integral', 'volume-loop-sum-sign', '∰', 'Large', 'unicode:U+2230'],
  ['partial derivative', 'part-slope-change-sign', '∂', 'Normal', 'unicode:U+2202'],
  ['nabla', 'vector-slope-triangle', '∇', 'Unary', 'unicode:U+2207'],
  ['increment', 'delta-change-triangle', '∆', 'Unary', 'unicode:U+2206'],
  ['prime', 'prime-tick-mark', '′', 'Normal', 'unicode:U+2032'],

  // Set Theory
  ['element of', 'set-member-sign', '∈', 'Relation', 'unicode:U+2208'],
  ['not element of', 'absent-member-sign', '∉', 'Relation', 'unicode:U+2209'],
  ['contains as member', 'set-contain-sign', '∋', 'Relation', 'unicode:U+220B'],
  ['subset', 'part-set-sign', '⊂', 'Relation', 'unicode:U+2282'],
  ['superset', 'whole-set-sign', '⊃', 'Relation', 'unicode:U+2283'],
  ['subset or equal', 'part-equal-set-sign', '⊆', 'Relation', 'unicode:U+2286'],
  ['superset or equal', 'whole-equal-set-sign', '⊇', 'Relation', 'unicode:U+2287'],
  ['union', 'union', '∪', 'Binary', 'unicode:U+222A'],
  ['intersection', 'intersection', '∩', 'Binary', 'unicode:U+2229'],
  ['set minus', 'set-subtract-sign', '∖', 'Binary', 'unicode:U+2216'],
  ['empty set', 'empty-set-sign', '∅', 'Normal', 'unicode:U+2205'],
  ['complement', 'complement-set-sign', '∁', 'Unary', 'unicode:U+2201'],
  ['aleph', 'infinite-set-size-sign', 'ℵ', 'Alphabetic', 'unicode:U+2135'],

  // Logic & Proof
  ['for all', 'whole-logic-sign', '∀', 'Unary', 'unicode:U+2200'],
  ['there exists', 'exist-logic-sign', '∃', 'Unary', 'unicode:U+2203'],
  ['there does not exist', 'absent-exist-logic-sign', '∄', 'Unary', 'unicode:U+2204'],
  ['logical and', 'both-logic-sign', '∧', 'Binary', 'unicode:U+2227'],
  ['logical or', 'either-logic-sign', '∨', 'Binary', 'unicode:U+2228'],
  ['logical not', 'deny-logic-sign', '¬', 'Unary', 'unicode:U+00AC'],
  ['exclusive or', 'unique-either-logic-sign', '⊻', 'Binary', 'unicode:U+22BB'],
  ['implies', 'imply', '⇒', 'Relation', 'unicode:U+21D2'],
  ['if and only if', 'mutual-imply-sign', '⇔', 'Relation', 'unicode:U+21D4'],
  ['therefore', 'therefore', '∴', 'Relation', 'unicode:U+2234'],
  ['because', 'because', '∵', 'Relation', 'unicode:U+2235'],
  ['right tack', 'prove-logic-bar', '⊢', 'Relation', 'unicode:U+22A2'],
  ['true model', 'valid-model-bar', '⊨', 'Relation', 'unicode:U+22A8'],
  ['down tack', 'top-true-logic-bar', '⊤', 'Normal', 'unicode:U+22A4'],
  ['up tack', 'bottom-false-logic-bar', '⊥', 'Relation', 'unicode:U+22A5'],
  ['end of proof', 'prove-complete-square', '∎', 'Normal', 'unicode:U+220E'],

  // Geometry, Bounds & Arrows
  ['perpendicular', 'perpendicular', '⟂', 'Relation', 'unicode:U+27C2'],
  ['parallel', 'parallel', '∥', 'Relation', 'unicode:U+2225'],
  ['not parallel', 'cross-parallel-sign', '∦', 'Relation', 'unicode:U+2226'],
  ['angle', 'angle', '∠', 'Normal', 'unicode:U+2220'],
  ['measured angle', 'arc-measure-angle', '∡', 'Normal', 'unicode:U+2221'],
  ['spherical angle', 'sphere-surface-angle', '∢', 'Normal', 'unicode:U+2222'],
  ['right angle', 'square-corner-angle', '∟', 'Normal', 'unicode:U+221F'],
  ['absolute value', 'absolute-value-bar', '|', 'Fence', 'unicode:U+007C'],
  ['norm', 'norm', '‖', 'Fence', 'unicode:U+2016'],
  ['floor', 'floor-bound-brace', '⌊', 'Opening', 'unicode:U+230A'],
  ['ceiling', 'ceiling-bound-brace', '⌈', 'Opening', 'unicode:U+2308'],
  ['maps to', 'bar-right_side-map-arrow', '↦', 'Relation', 'unicode:U+21A6'],
  ['rightwards arrow', 'right_side-arrow', '→', 'Relation', 'unicode:U+2192'],
  ['leftwards arrow', 'left-arrow', '←', 'Relation', 'unicode:U+2190'],
  ['left right arrow', 'left-right_side-arrow', '↔', 'Relation', 'unicode:U+2194'],
  ['upwards arrow', 'rise-arrow', '↑', 'Relation', 'unicode:U+2191'],
  ['downwards arrow', 'fall-arrow', '↓', 'Relation', 'unicode:U+2193'],

  // Fundamental Constants & Number Systems
  ['pi', 'circle-diameter-ratio', 'π', 'Alphabetic', 'unicode:U+03C0'],
  ['euler number', 'grow-rate-base-constant', 'e', 'Alphabetic'],
  ['imaginary unit', 'negative-square-root-unit', 'i', 'Alphabetic'],
  ['natural numbers', 'whole-count-number-set', 'ℕ', 'Alphabetic', 'unicode:U+2115'],
  ['integers', 'negative-positive-whole-set', 'ℤ', 'Alphabetic', 'unicode:U+2124'],
  ['rational numbers', 'fraction-ratio-number-set', 'ℚ', 'Alphabetic', 'unicode:U+211A'],
  ['real numbers', 'line-real-number-set', 'ℝ', 'Alphabetic', 'unicode:U+211D'],
  ['complex numbers', 'plane-complex-number-set', 'ℂ', 'Alphabetic', 'unicode:U+2102'],
  ['quaternions', 'four-axis-number-set', 'ℍ', 'Alphabetic', 'unicode:U+210D'],
]

// ---------------------------------------------------------------------------
// Tier 2 Unit Synthesis Dictionaries (UO + UCUM)
// ---------------------------------------------------------------------------
const SI_PREFIX_MAP: Array<[string, string[]]> = [
  ['yotta', ['extreme', 'trillion']],
  ['zetta', ['giant', 'trillion']],
  ['exa', ['large', 'trillion']],
  ['peta', ['vast', 'trillion']],
  ['tera', ['trillion']],
  ['giga', ['billion']],
  ['mega', ['million']],
  ['kilo', ['thousand']],
  ['hecto', ['hundred']],
  ['deca', ['ten']],
  ['deka', ['ten']],
  ['deci', ['ten', 'fraction']],
  ['centi', ['hundred', 'fraction']],
  ['milli', ['thousand', 'fraction']],
  ['micro', ['million', 'fraction']],
  ['nano', ['billion', 'fraction']],
  ['pico', ['trillion', 'fraction']],
  ['femto', ['nucleus', 'fraction']],
  ['atto', ['quantum', 'fraction']],
  ['zepto', ['deep', 'quantum']],
  ['yocto', ['tiny', 'quantum']],
  ['kibi', ['two', 'thousand']],
  ['mebi', ['two', 'million']],
  ['gibi', ['two', 'billion']],
  ['tebi', ['two', 'trillion']],
]

const UNIT_ROOT_ATOMS: Record<string, string[]> = {
  meter: ['meter'],
  metre: ['meter'],
  meters: ['meter'],
  metres: ['meter'],
  gram: ['mass'],
  grams: ['mass'],
  second: ['second'],
  seconds: ['second'],
  minute: ['minute_time'],
  minutes: ['minute_time'],
  hour: ['hour'],
  hours: ['hour'],
  day: ['day'],
  days: ['day'],
  week: ['week'],
  weeks: ['week'],
  month: ['month'],
  months: ['month'],
  year: ['year'],
  years: ['year'],
  liter: ['fluid'],
  litre: ['fluid'],
  liters: ['fluid'],
  litres: ['fluid'],
  mole: ['molecule'],
  moles: ['molecule'],
  molar: ['molecule', 'dense'],
  molal: ['molecule', 'mass'],
  ampere: ['current_flow'],
  ampère: ['current_flow'],
  amperes: ['current_flow'],
  volt: ['electric', 'push'],
  volts: ['electric', 'push'],
  watt: ['power'],
  watts: ['power'],
  joule: ['energy'],
  joules: ['energy'],
  newton: ['force'],
  newtons: ['force'],
  pascal: ['press'],
  pascals: ['press'],
  hertz: ['frequency'],
  ohm: ['resist'],
  siemens: ['conduct'],
  coulomb: ['charge'],
  farad: ['store'],
  henry: ['coil'],
  tesla: ['magnet'],
  weber: ['magnet', 'flow'],
  gauss: ['magnet', 'field'],
  lumen: ['light', 'flow'],
  lux: ['light', 'surface'],
  candela: ['candle'],
  radian: ['arc', 'angle'],
  radians: ['arc', 'angle'],
  steradian: ['sphere', 'angle'],
  degree: ['degree'],
  degrees: ['degree'],
  kelvin: ['temperature'],
  celsius: ['water', 'temperature'],
  fahrenheit: ['ice', 'temperature'],
  gray: ['ray', 'dose'],
  sievert: ['body', 'dose'],
  becquerel: ['decay', 'rate'],
  curie: ['decay'],
  roentgen: ['ray', 'charge'],
  rad: ['absorb', 'dose'],
  rem: ['body', 'ray'],
  katal: ['molecule', 'change'],
  dalton: ['atom', 'mass'],
  electronvolt: ['electron', 'energy'],
  electronvolts: ['electron', 'energy'],
  einstein: ['photon', 'molecule'],
  bar: ['bar'],
  bit: ['bit'],
  bits: ['bit'],
  byte: ['byte'],
  bytes: ['byte'],
  calorie: ['heat', 'energy'],
  calories: ['heat', 'energy'],
  erg: ['work'],
  dyne: ['force'],
  poise: ['drag'],
  stokes: ['flow', 'drag'],
  angstrom: ['atom', 'meter'],
  ångström: ['atom', 'meter'],
  micron: ['million', 'meter'],
  inch: ['thumb'],
  inches: ['thumb'],
  foot: ['foot'],
  feet: ['foot'],
  yard: ['yard'],
  yards: ['yard'],
  mile: ['road'],
  miles: ['road'],
  fathom: ['sea', 'deep'],
  chain: ['chain'],
  link: ['link'],
  rod: ['rod'],
  furlong: ['farm', 'row'],
  league: ['walk'],
  perch: ['land', 'rod'],
  rood: ['farm', 'four', 'part'],
  acre: ['farm', 'area'],
  hectare: ['hundred', 'land'],
  are: ['land', 'area'],
  ounce: ['small', 'weight'],
  ounces: ['small', 'weight'],
  pound: ['pound'],
  pounds: ['pound'],
  stone: ['stone'],
  ton: ['ton'],
  tons: ['ton'],
  tonne: ['ton'],
  grain: ['grain'],
  dram: ['pinch', 'weight'],
  drachm: ['pinch', 'weight'],
  scruple: ['tiny', 'weight'],
  pennyweight: ['coin', 'weight'],
  hundredweight: ['hundred', 'pound'],
  slug: ['mass', 'force'],
  gallon: ['large', 'vessel'],
  quart: ['four', 'vessel'],
  pint: ['half', 'vessel'],
  gill: ['small', 'cup'],
  cup: ['cup'],
  barrel: ['barrel'],
  bushel: ['grain', 'vessel'],
  peck: ['dry', 'vessel'],
  minim: ['tiny', 'drop'],
  cord: ['wood', 'volume'],
  stere: ['cube', 'wood'],
  tablespoon: ['large', 'spoon'],
  teaspoon: ['small', 'spoon'],
  carat: ['gem', 'mass'],
  knot: ['sea', 'speed'],
  bel: ['ratio', 'level'],
  neper: ['exponent', 'level'],
  osmole: ['salt', 'molecule'],
  svedberg: ['sink', 'rate'],
  mho: ['conduct'],
  phot: ['light', 'area'],
  stilb: ['bright', 'area'],
  lambert: ['glow', 'surface'],
  gal: ['fall', 'speed'],
  kayser: ['wave', 'count'],
  biot: ['flow', 'charge'],
  gilbert: ['magnet', 'push'],
  oersted: ['magnet', 'force'],
  maxwell: ['magnet', 'line'],
  gon: ['hundred', 'angle'],
  mil: ['thousand', 'thumb'],
  thou: ['thousand', 'thumb'],
  pica: ['print', 'line'],
  point: ['print', 'dot'],
  didot: ['print', 'point'],
  cicero: ['print', 'span'],
  pied: ['old', 'foot'],
  pouce: ['old', 'thumb'],
  ligne: ['old', 'line'],
  smoot: ['human', 'tall'],
  morgan: ['gene', 'distance'],
  ray: ['ray'],
  cm: ['hundred', 'meter'],
  disk: ['disk'],
  bottle: ['bottle'],
  well: ['well'],
  container: ['vessel'],
  cell: ['cell_biology'],
  cells: ['cell_biology'],
  count: ['count'],
  counts: ['count'],
  turn: ['turn'],
  turns: ['turn'],
  dot: ['dot'],
  dots: ['dot'],
  pixel: ['screen', 'dot'],
  pixels: ['screen', 'dot'],
  heartbeat: ['heart', 'beat'],
  heartbeats: ['heart', 'beat'],
  breath: ['breath'],
  breaths: ['breath'],
  nucleon: ['nucleus', 'particle'],
  disintegration: ['atom', 'decay'],
  disintegrations: ['atom', 'decay'],
  unit: ['unit'],
  units: ['unit'],
  volume: ['volume'],
  mass: ['mass'],
  area: ['area'],
  time: ['time'],
  length: ['distance'],
  distance: ['distance'],
  speed: ['speed'],
  velocity: ['velocity'],
  acceleration: ['speed', 'change'],
  force: ['force'],
  pressure: ['press'],
  energy: ['energy'],
  power: ['power'],
  frequency: ['frequency'],
  temperature: ['temperature'],
  substance: ['molecule'],
  angle: ['angle'],
  plane: ['plane'],
  solid: ['solid'],
  density: ['dense'],
  concentration: ['dense'],
  viscosity: ['fluid', 'drag'],
  conduction: ['conduct'],
  conductance: ['conduct'],
  resistance: ['resist'],
  capacitance: ['store'],
  inductance: ['coil'],
  potential: ['push'],
  difference: ['shift'],
  charge: ['charge'],
  current: ['current_flow'],
  electric: ['electric'],
  electrical: ['electric'],
  magnetic: ['magnet'],
  flux: ['flow'],
  luminous: ['light'],
  luminance: ['bright'],
  illuminance: ['light', 'surface'],
  irradiance: ['ray', 'surface'],
  radiance: ['ray', 'bright'],
  radiant: ['ray'],
  light: ['light'],
  intensity: ['strong'],
  radiation: ['ray'],
  radioactivity: ['decay'],
  activity: ['active'],
  absorbed: ['absorb'],
  absorbance: ['absorb'],
  dose: ['dose'],
  dosage: ['dose'],
  equivalent: ['equal'],
  effective: ['real'],
  exposure: ['open', 'ray'],
  catalytic: ['change'],
  enzyme: ['cell_biology', 'change'],
  information: ['data'],
  resolution: ['sharp'],
  spatial: ['space'],
  image: ['image'],
  chroma: ['color'],
  sampling: ['sample'],
  dynamic: ['active'],
  range: ['range'],
  surface: ['surface'],
  tension: ['tension'],
  heat: ['heat'],
  thermal: ['heat'],
  momentum: ['momentum'],
  angular: ['angle'],
  rotational: ['spin'],
  linear: ['line'],
  specific: ['pure'],
  volumetric: ['volume'],
  flow: ['flow'],
  rate: ['rate'],
  ratio: ['ratio'],
  fraction: ['fraction'],
  percentage: ['hundred', 'ratio'],
  percent: ['hundred', 'ratio'],
  dimensionless: ['pure', 'ratio'],
  purity: ['pure'],
  confluence: ['surface', 'fill'],
  turbidity: ['cloud', 'fluid'],
  nephelometric: ['scatter', 'light'],
  luminescence: ['glow'],
  fluorescence: ['flash', 'glow'],
  relative: ['scale'],
  colony: ['group'],
  plaque: ['spot'],
  forming: ['grow'],
  base: ['base'],
  pair: ['pair'],
  molecule: ['molecule'],
  molecular: ['molecule'],
  atomic: ['atom'],
  unified: ['standard'],
  standard: ['standard'],
  mean: ['mean'],
  average: ['average'],
  tropical: ['sun'],
  synodal: ['moon'],
  julian: ['old', 'calendar'],
  gregorian: ['modern', 'calendar'],
  dry: ['dry'],
  fluid: ['fluid'],
  liquid: ['liquid'],
  metric: ['decimal'],
  imperial: ['crown'],
  maritime: ['sea'],
  nautical: ['sea'],
  british: ['island'],
  international: ['world'],
  arbitrary: ['free'],
  short: ['short'],
  long: ['long'],
  small: ['small'],
  large: ['large'],
  high: ['high'],
  low: ['low'],
  board: ['board_plank'],
  circular: ['circle'],
  square: ['square'],
  cubic: ['cube'],
  half: ['half'],
  life: ['life'],
  fold: ['fold'],
  dilution: ['thin', 'mix'],
  titer: ['mix', 'strong'],
  multiplicity: ['multiple'],
  infection: ['virus'],
  parts: ['part'],
  hundred: ['hundred'],
  thousand: ['thousand'],
  million: ['million'],
  billion: ['billion'],
  trillion: ['trillion'],
  quadrillion: ['thousand', 'trillion'],
  ten: ['ten'],
  number: ['number'],
  pi: ['circle', 'ratio'],
  normal: ['standard'],
  mercury: ['mercury'],
  water: ['water'],
  air: ['air'],
  vacuum: ['void'],
  space: ['space'],
  free: ['free'],
  fall: ['fall'],
  gravitation: ['gravity'],
  constant: ['constant'],
  elementary: ['base'],
  electron: ['electron'],
  proton: ['proton'],
  planck: ['quantum'],
  boltzmann: ['heat', 'atom'],
  newtonian: ['gravity'],
  permittivity: ['electric', 'space'],
  permeability: ['magnet', 'space'],
  sound: ['sound'],
  column: ['column'],
  hand: ['hand'],
  pace: ['pace'],
  section: ['land', 'square'],
  township: ['town', 'land'],
  circle: ['circle'],
  sphere: ['sphere'],
  technical: ['work'],
  atmosphere: ['air', 'press'],
  atmospheres: ['air', 'press'],
  millimetres: ['thousand', 'meter'],
  millimeters: ['thousand', 'meter'],
  thermochemical: ['heat', 'change'],
  nutrition: ['food'],
  label: ['mark'],
  gunter: ['land', 'measure'],
  ramden: ['iron', 'chain'],
  printer: ['print'],
  troy: ['gold'],
  apothecaries: ['medicine'],
  avoirdupois: ['trade'],
  winchester: ['old', 'grain'],
  wine: ['wine'],
  field: ['field'],
  view: ['view'],
  microscope: ['tiny', 'lens'],
  allergen: ['allergy'],
  antigen: ['germ'],
  protein: ['protein'],
  nitrogen: ['nitrogen'],
  infectious: ['germ'],
  tissue: ['tissue'],
  embryo: ['seed', 'life'],
  culture: ['grow'],
  focus: ['focus'],
  reactivity: ['change'],
  flocculation: ['clump'],
  fibrinogen: ['blood', 'fiber'],
  tuberculin: ['lung', 'germ'],
  gold: ['gold'],
  alloys: ['metal', 'mix'],
  spectral: ['spectrum'],
  amplitude: ['wave', 'peak'],
  cycle: ['cycle'],
  quantification: ['measure'],
  pcr: ['gene', 'copy'],
  formazin: ['cloud'],
  ug: ['million', 'mass'],
  nmole: ['billion', 'molecule'],
  milliunits: ['thousand', 'unit'],
  equivalents: ['equal', 'molecule'],
  man: ['human'],
  quarter: ['four', 'part'],
  table: ['table_grid'],
  action: ['work'],
  signal: ['signal'],
  transmission: ['send'],
  strength: ['strong'],
  level: ['level'],
  prefix: ['scale', 'factor'],
  molarity: ['molecule', 'fluid'],
  molality: ['molecule', 'mass'],
  normality: ['acid', 'dense'],
  sedimentation: ['sink'],
  coefficient: ['scale', 'factor'],
  acidity: ['acid'],
  brightness: ['bright'],
  depth: ['deep'],
  height: ['high'],
  horses: ['horse'],
  biologic: ['life'],
  lineic: ['line'],
  kinematic: ['flow'],
  induction: ['coil'],
  ion: ['charge', 'atom'],
  radionuclide: ['decay', 'atom'],
}

// UCUM property -> disambiguator atom(s)
const UCUM_PROP_DISAMBIG: Record<string, string[]> = {
  length: ['distance'],
  mass: ['mass'],
  time: ['time'],
  volume: ['volume'],
  'fluid volume': ['fluid'],
  'dry volume': ['dry'],
  area: ['area'],
  pressure: ['press'],
  energy: ['energy'],
  power: ['power'],
  force: ['force'],
  velocity: ['speed'],
  acceleration: ['speed'],
  temperature: ['temperature'],
  frequency: ['frequency'],
  'plane angle': ['plane'],
  'solid angle': ['solid'],
  'electric current': ['electric'],
  'electric potential': ['electric'],
  'electric charge': ['charge'],
  'electric resistance': ['resist'],
  'electric conductance': ['conduct'],
  'electric capacitance': ['store'],
  inductance: ['coil'],
  'magnetic flux': ['magnet'],
  'magnetic flux density': ['magnet'],
  'magnetic field intensity': ['magnet'],
  'magnetic tension': ['magnet'],
  radioactivity: ['decay'],
  'energy dose': ['ray'],
  'dose equivalent': ['body'],
  'ion dose': ['charge'],
  level: ['level'],
  'pressure level': ['press'],
  'power level': ['power'],
  'electric potential level': ['electric'],
  fraction: ['ratio'],
  number: ['number'],
  'amount of information': ['data'],
  'amount of substance': ['molecule'],
  'catalytic activity': ['change'],
  'luminous intensity': ['light'],
  'luminous flux': ['light'],
  illuminance: ['bright'],
  brightness: ['glow'],
  turbidity: ['cloud'],
  acidity: ['acid'],
}

// Known compound prefixed unit suffixes to split e.g. "femtogram" -> "femto" + "gram"
const PREFIX_SPLIT_ROOTS = [
  'electronvolt', 'electronvolts', 'ampere', 'amperes', 'sievert', 'becquerel', 'candela',
  'steradian', 'coulomb', 'siemens', 'pascal', 'newton', 'second', 'seconds', 'meter', 'meters',
  'metre', 'metres', 'liter', 'liters', 'litre', 'litres', 'molar', 'molal', 'mole', 'moles',
  'curie', 'henry', 'farad', 'weber', 'tesla', 'hertz', 'joule', 'lumen', 'gram', 'grams',
  'gray', 'volt', 'volts', 'watt', 'watts', 'byte', 'bytes', 'bit', 'bits', 'radian', 'radians',
  'katal', 'dalton', 'calorie', 'bar', 'ohm', 'lux', 'bel', 'unit', 'units', 'morgan', 'ray',
  'einstein', 'poise', 'dyne', 'erg',
]

function decodeUnitToken(tok: string, seated: Set<string>): string[] | null {
  const t = tok.toLowerCase()
  if (UNIT_ROOT_ATOMS[t]) {
    const mapped = UNIT_ROOT_ATOMS[t].filter(w => seated.has(w) && !PREPS_AND_FUNC.has(w))
    if (mapped.length) return mapped
  }
  // Try splitting SI/binary prefix + known unit root
  for (const [pref, prefAtoms] of SI_PREFIX_MAP) {
    if (t.startsWith(pref) && t.length > pref.length + 1) {
      const rest = t.slice(pref.length)
      if (PREFIX_SPLIT_ROOTS.includes(rest) && UNIT_ROOT_ATOMS[rest]) {
        const mapped = [...prefAtoms, ...UNIT_ROOT_ATOMS[rest]].filter(w => seated.has(w) && !PREPS_AND_FUNC.has(w))
        if (mapped.length) return mapped
      }
    }
  }
  if (seated.has(t) && !PREPS_AND_FUNC.has(t)) return [t]
  return null
}

function synthesizeUnit(rec: NormRecord, seated: Set<string>, claimed: Set<string>): { leaves: string[]; source: string } | null {
  const rawName = decodeHtml(rec.names?.en || '')
  if (!rawName) return null
  const low = rawName.toLowerCase()

  // Skip meta-ontology classes and noisy homeopathic / obscure assay codes
  if (/based unit$/i.test(low)) return null
  if (/homeopathic|retired|stallergenes|ambrosia|anticardiolipin|factor viii|factor xa|antistreptolysin|bethesda|bodansky|king-armstrong|somogyi|kunkel|mac lagan|todd unit|dye unit|ehrlich|elisa|wheaton|arbitrary|pharmacopeia|infectious dose|d-antigen|gpl unit|mpl unit|apl unit|for arbitrary powers|wood unit/.test(low)) {
    return null
  }
  if (low.length > 68) return null

  const prop = (rec.properties?.property || '').toLowerCase()
  const sym = String(rec.properties?.symbol || '')
  const extraDisambig: string[] = []
  if (sym.includes('_us')) extraDisambig.push('west')
  else if (sym.includes('_br')) extraDisambig.push('island')
  else if (sym.includes('_i')) extraDisambig.push('world')
  else if (sym.includes('_tr')) extraDisambig.push('gold')
  else if (sym.includes('_ap')) extraDisambig.push('medicine')
  else if (sym.includes('_m')) extraDisambig.push('decimal')
  else if (sym.includes('_av')) extraDisambig.push('trade')
  else if (sym.includes('_pr')) extraDisambig.push('print')
  if (UCUM_PROP_DISAMBIG[prop]) extraDisambig.push(...UCUM_PROP_DISAMBIG[prop])

  // Pure SI/binary prefix entry (e.g. "yotta", "kilo", "milli", "kibi")
  for (const [pref, prefAtoms] of SI_PREFIX_MAP) {
    if (low === pref) {
      const cands = [
        [...prefAtoms, 'scale', 'unit'],
        [...prefAtoms, 'scale', 'factor'],
        [...prefAtoms, 'number', 'scale'],
      ]
      for (const c of cands) {
        const leaves = collapseLeaves(c, 4)
        if (leaves.length >= 2 && leaves.every(l => seated.has(l) && !PREPS_AND_FUNC.has(l)) && !claimed.has(leaves.join('-'))) {
          return { leaves, source: 'unit-synth' }
        }
      }
      return null
    }
  }

  // Handle "A per B" / "A per B per C" rate/ratio expressions
  if (/\bper\b/.test(low) || /\//.test(low)) {
    const parts = low
      .replace(/\([^)]*\)/g, ' ')
      .split(/\bper\b|\//)
      .map(p => p.trim())
      .filter(Boolean)
    if (parts.length >= 2 && parts.length <= 3) {
      const partAtoms: string[][] = []
      let ok = true
      for (const p of parts) {
        const toks = p.replace(/[^a-z\s\-]/g, ' ').split(/[\s\-]+/).filter(Boolean)
        const atoms: string[] = []
        for (const tk of toks) {
          if (tk === 'of' || tk === 'a' || tk === 'an' || tk === 'the' || tk === 'in' || tk === 'for' || tk === 'unit') continue
          const dec = decodeUnitToken(tk, seated)
          if (!dec) { ok = false; break }
          atoms.push(...dec)
        }
        if (!ok || !atoms.length) { ok = false; break }
        partAtoms.push(collapseLeaves(atoms, 2))
      }
      if (ok && partAtoms.length >= 2) {
        const num = partAtoms[0]
        const den = partAtoms[1]
        const den2 = partAtoms[2] || []
        const tailHeads = ['rate', 'ratio', 'scale', 'unit', 'measure']
        const cands: string[][] = []
        if (den2.length) {
          cands.push([num[0], den[0], den2[0], 'rate'])
          cands.push([...num, den[0], den2[0]])
          cands.push([num[0], den[0], den2[0], 'ratio'])
          cands.push([num[0], den[0], den2[0], 'unit'])
        }
        cands.push([...num, ...den])
        for (const h of tailHeads) {
          cands.push([...num.slice(0, 2), den[0], h])
          cands.push([num[0], ...den.slice(0, 2), h])
          cands.push([num[0], den[0], h])
        }
        for (const d of extraDisambig) {
          cands.push([d, num[0], den[0], 'rate'])
          cands.push([d, num[0], den[0], 'unit'])
        }
        for (const c of cands) {
          const leaves = collapseLeaves(c, 4)
          if (leaves.length < 2 || leaves.length > 4) continue
          if (leaves.some(l => !seated.has(l) || PREPS_AND_FUNC.has(l))) continue
          if (!claimed.has(leaves.join('-'))) return { leaves, source: 'unit-synth' }
        }
      }
    }
  }

  // General compositional token synthesis
  const clean = low
    .replace(/\([^)]*\)/g, ' ')
    .replace(/['’]s\b/g, ' ')
    .replace(/[^a-z\s\-]/g, ' ')
    .trim()
  const toks = clean.split(/[\s\-]+/).filter(Boolean)
  if (!toks.length || toks.length > 8) return null

  const GLUE = new Set(['of', 'the', 'a', 'an', 'for', 'in', 'on', 'to', 'by', 'with', 'at', 'and', 'or', 'as', 'from'])
  const atoms: string[] = []
  let unknown = 0
  for (const t of toks) {
    if (GLUE.has(t)) continue
    const dec = decodeUnitToken(t, seated)
    if (dec) atoms.push(...dec)
    else unknown++
  }
  if (!atoms.length || unknown > 0) return null

  const baseLeaves = collapseLeaves(atoms, 4)
  const hasUnitTail = baseLeaves[baseLeaves.length - 1] === 'unit'
  const cands: string[][] = []
  if (hasUnitTail) {
    cands.push(baseLeaves)
    cands.push([...baseLeaves.slice(0, -1), 'measure'])
    cands.push([...baseLeaves.slice(0, -1), 'scale'])
  } else {
    cands.push([...baseLeaves, 'unit'])
    cands.push(baseLeaves)
    cands.push([...baseLeaves, 'measure'])
    cands.push([...baseLeaves, 'scale'])
  }
  for (const d of extraDisambig) {
    if (!baseLeaves.includes(d)) {
      cands.push([d, ...baseLeaves, 'unit'])
      cands.push([d, ...baseLeaves])
      cands.push([...baseLeaves, d, 'unit'])
    }
  }
  // Additional metrological heads if collided
  for (const h of ['unit', 'measure', 'scale', 'gauge', 'quantity', 'standard']) {
    cands.push([...baseLeaves.slice(0, 3), h])
    if (extraDisambig[0]) cands.push([extraDisambig[0], ...baseLeaves.slice(0, 2), h])
  }

  for (const c of cands) {
    const leaves = collapseLeaves(c, 4)
    if (leaves.length < 2 || leaves.length > 4) continue
    if (leaves.some(l => !seated.has(l) || PREPS_AND_FUNC.has(l))) continue
    const expr = leaves.join('-')
    if (!claimed.has(expr)) return { leaves, source: 'unit-synth' }
  }
  return null
}

// ---------------------------------------------------------------------------
// Tier 2 Math Symbol Synthesis (Unicode `math-symbol`)
// ---------------------------------------------------------------------------
const MATH_TOKEN_MAP: Record<string, string[]> = {
  // Directions & Positions
  left: ['left'],
  leftwards: ['left'],
  right: ['right_side'],
  rightwards: ['right_side'],
  up: ['rise'],
  upwards: ['rise'],
  down: ['fall'],
  downwards: ['fall'],
  north: ['north'],
  south: ['south'],
  east: ['east'],
  west: ['west'],
  top: ['top'],
  bottom: ['bottom'],
  upper: ['upper'],
  lower: ['lower'],
  above: ['top'],
  below: ['bottom'],
  over: ['upper'],
  under: ['lower'],
  midline: ['middle'],
  middle: ['middle'],
  center: ['center'],
  inside: ['inside'],
  inner: ['inner'],
  outer: ['outer'],
  horizontal: ['flat'],
  vertical: ['vertical'],
  diagonal: ['diagonal'],
  slanted: ['slant'],
  rising: ['rise', 'slant'],
  falling: ['fall', 'slant'],
  clockwise: ['spin', 'right_side'],
  anticlockwise: ['spin', 'left'],
  counterclockwise: ['spin', 'left'],
  sideways: ['side'],

  // Counts & Multiplicity
  one: ['one'],
  two: ['two'],
  three: ['three'],
  four: ['four'],
  single: ['single'],
  double: ['twin'],
  triple: ['three'],
  quadruple: ['four'],
  paired: ['pair'],
  half: ['half'],
  n: ['multiple'],
  ary: ['multiple'],

  // Visual Styles & Modifiers
  black: ['black'],
  white: ['white'],
  filled: ['solid'],
  hollow: ['hollow'],
  open: ['open'],
  closed: ['shut'],
  bold: ['bold'],
  heavy: ['thick'],
  thick: ['thick'],
  light: ['thin'],
  thin: ['thin'],
  small: ['small'],
  medium: ['middle'],
  large: ['large'],
  short: ['short'],
  long: ['long'],
  wide: ['wide'],
  narrow: ['narrow'],
  dashed: ['dash'],
  dotted: ['dot'],
  wave: ['wave'],
  wavy: ['wave'],
  squiggle: ['wave'],
  wiggly: ['wave'],
  zigzag: ['sharp', 'wave'],
  curly: ['curl'],
  curved: ['curve'],
  bent: ['bend'],
  arched: ['arch'],
  rounded: ['round'],
  flattened: ['flat'],
  turned: ['turn'],
  rotated: ['rotate'],
  inverted: ['flip'],
  reversed: ['reverse'],
  reverse: ['reverse'],
  reflected: ['mirror'],
  broken: ['break'],
  gapped: ['gap'],
  crossed: ['cross'],
  crossing: ['cross'],
  intersecting: ['cross'],
  circled: ['circle'],
  squared: ['square'],
  framed: ['frame'],
  stroked: ['stroke'],
  barred: ['bar'],
  tailed: ['tail'],
  headed: ['head'],
  hooked: ['hook'],
  looped: ['loop'],
  barbed: ['barb'],
  pointed: ['point'],
  pointing: ['point'],
  forked: ['fork'],
  split: ['split'],
  stacked: ['layer'],
  nested: ['nest'],
  interlocked: ['lock'],
  overlapping: ['layer'],

  // Math Operators & Relations
  plus: ['plus'],
  minus: ['subtract'],
  multiplication: ['multiply'],
  multiply: ['multiply'],
  times: ['multiply'],
  division: ['divide'],
  divide: ['divide'],
  equal: ['equal'],
  equals: ['equal'],
  equivalent: ['match'],
  equivalence: ['match'],
  identical: ['exact', 'equal'],
  almost: ['almost'],
  approximately: ['rough'],
  asymptotically: ['approach'],
  similar: ['similar'],
  congruent: ['match', 'shape'],
  proportional: ['proportion'],
  less: ['small'],
  greater: ['great'],
  precedes: ['previous'],
  preceding: ['previous'],
  succeeds: ['next'],
  succeeding: ['next'],
  between: ['middle'],
  not: ['deny'],
  neither: ['deny'],
  nor: ['deny', 'either'],
  negated: ['deny'],
  cancelled: ['cancel'],
  logical: ['logic'],
  and: ['both'],
  or: ['either'],
  xor: ['unique', 'either'],
  nand: ['deny', 'both'],
  implies: ['imply'],
  entails: ['imply'],
  forces: ['force'],
  models: ['model'],
  proves: ['prove'],
  valid: ['valid'],
  true: ['true'],
  false: ['false'],
  therefore: ['therefore'],
  because: ['because'],
  exists: ['exist'],
  exist: ['exist'],
  all: ['whole'],
  complement: ['complement'],
  subset: ['part', 'set'],
  superset: ['whole', 'set'],
  subgroup: ['part', 'group'],
  normal: ['standard'],
  element: ['member'],
  membership: ['member'],
  contains: ['contain'],
  union: ['union'],
  intersection: ['intersection'],
  multiset: ['multiple', 'set'],
  bag: ['pack'],
  set: ['set'],
  join: ['join'],
  meet: ['meet'],
  semidirect: ['half', 'direct'],
  direct: ['direct'],
  wreath: ['twist'],
  product: ['product'],
  coproduct: ['reverse', 'product'],
  summation: ['sum'],
  sum: ['sum'],
  integral: ['curve', 'sum'],
  contour: ['loop'],
  surface: ['surface'],
  volume: ['volume'],
  derivative: ['slope'],
  partial: ['part'],
  differential: ['change'],
  increment: ['delta'],
  nabla: ['vector', 'slope'],
  root: ['root'],
  radical: ['root'],
  square: ['square'],
  cube: ['cube'],
  fourth: ['four'],
  infinity: ['infinite'],
  limit: ['limit'],
  bound: ['bound'],
  parallel: ['parallel'],
  perpendicular: ['perpendicular'],
  orthogonal: ['perpendicular'],
  measured: ['measure'],
  spherical: ['sphere'],
  angle: ['angle'],
  corner: ['corner'],
  ratio: ['ratio'],
  proportion: ['proportion'],
  factor: ['factor'],
  hermitian: ['mirror'],
  conjugate: ['pair'],
  matrix: ['matrix'],
  projective: ['cast'],
  perspective: ['view'],
  intercalate: ['insert'],
  original: ['source'],
  image: ['image'],
  homothetic: ['scale', 'similar'],
  geometrically: ['geometry'],
  strictly: ['strict'],
  locally: ['local'],
  bowtie: ['bow', 'tie'],
  multimap: ['multiple', 'map'],
  relation: ['relate'],
  domain: ['domain'],
  range: ['range'],
  restriction: ['limit'],
  antirestriction: ['reverse', 'limit'],
  composition: ['compose'],
  override: ['replace'],
  binding: ['bind'],
  schema: ['frame'],
  piping: ['pipe'],
  projection: ['cast'],
  spot: ['dot'],

  // Shapes, Arrows, Brackets & Symbols
  arrow: ['arrow'],
  arrows: ['arrow'],
  harpoon: ['barb', 'arrow'],
  harpoons: ['barb', 'arrow'],
  barb: ['barb'],
  tail: ['tail'],
  head: ['head'],
  tip: ['tip'],
  hook: ['hook'],
  loop: ['loop'],
  stroke: ['stroke'],
  bar: ['bar'],
  overbar: ['top', 'bar'],
  underbar: ['bottom', 'bar'],
  line: ['line'],
  dash: ['dash'],
  hyphen: ['dash'],
  solidus: ['slant', 'bar'],
  slash: ['slant', 'bar'],
  backslash: ['back', 'slant'],
  dot: ['dot'],
  dots: ['dot'],
  bullet: ['bullet'],
  circle: ['circle'],
  ring: ['ring'],
  disc: ['disk'],
  semicircle: ['half', 'circle'],
  arc: ['arc'],
  ellipse: ['ellipse'],
  oval: ['oval'],
  box: ['box'],
  rectangle: ['rectangle'],
  diamond: ['prism', 'shape'],
  lozenge: ['slant', 'square'],
  triangle: ['triangle'],
  wedge: ['wedge'],
  pentagon: ['five', 'shape'],
  hexagon: ['six', 'shape'],
  star: ['star'],
  asterisk: ['star'],
  cross: ['cross'],
  saltire: ['diagonal', 'cross'],
  dagger: ['blade'],
  tack: ['pin'],
  turnstile: ['gate', 'bar'],
  bracket: ['brace'],
  parenthesis: ['curve', 'brace'],
  brace: ['curl', 'brace'],
  chevron: ['angle', 'brace'],
  fence: ['fence'],
  delimiter: ['bound'],
  ceiling: ['ceiling'],
  floor: ['floor'],
  tortoise: ['shell'],
  shell: ['shell'],
  cap: ['cap'],
  cup: ['cup'],
  tilde: ['wave'],
  caret: ['peak'],
  circumflex: ['peak'],
  macron: ['flat', 'bar'],
  breve: ['bowl', 'mark'],
  caron: ['wedge', 'mark'],
  diaeresis: ['twin', 'dot'],
  grave: ['back', 'accent'],
  acute: ['sharp', 'accent'],
  accent: ['accent'],
  prime: ['prime'],
  tick: ['tick'],
  colon: ['twin', 'dot'],
  semicolon: ['dot', 'tail'],
  comma: ['pause', 'mark'],
  stop: ['stop'],
  ellipsis: ['three', 'dot'],
  exclamation: ['shout', 'mark'],
  question: ['question'],
  ampersand: ['join', 'sign'],
  section: ['section'],
  pilcrow: ['page', 'mark'],
  degree: ['degree'],
  percent: ['hundred', 'ratio'],
  cent: ['coin'],
  dollar: ['money'],
  pound: ['pound'],
  yen: ['silver', 'coin'],
  currency: ['money'],
  number: ['number'],
  commercial: ['trade'],
  at: ['place'],
  sign: ['sign'],
  symbol: ['symbol'],
  operator: ['math'],
  mark: ['mark'],
  character: ['glyph'],
  tie: ['tie'],
  frown: ['arch', 'curve'],
  smile: ['bowl', 'curve'],
  sine: ['wave'],
  pitchfork: ['fork'],
  fork: ['fork'],
  arm: ['arm'],
  wing: ['wing'],
  stem: ['stem'],
  base: ['base'],
  ending: ['end'],
  opening: ['open'],
  closing: ['shut'],
  beside: ['side'],
  through: ['cross'],
  across: ['cross'],
  underneath: ['bottom'],
  from: ['start'],
  to: ['target'],
  into: ['enter'],
  out: ['exit'],
  on: ['top'],
  in: ['inside'],
  of: ['part'],
  with: ['join'],
  without: ['absent'],
  but: ['differ'],
  than: ['compare'],
  as: ['match'],
  does: ['act'],
  z: ['set'],
  notation: ['code'],
  mathematical: ['math'],
  ornament: ['form'],
  apl: ['table_grid'],
  functional: ['function'],
  quad: ['box'],
  suit: ['card'],
  spade: ['leaf', 'card'],
  heart: ['heart'],
  club: ['three', 'leaf'],
  die: ['cube'],
  face: ['face'],
  music: ['music'],
  flat: ['flat'],
  sharp: ['sharp'],
  natural: ['pure'],
  check: ['check'],
  ballot: ['vote'],
  key: ['key'],
  note: ['note_music'],
  clock: ['clock'],
  hourglass: ['sand', 'clock'],
  sun: ['sun'],
  moon: ['moon'],
  mercury: ['mercury'],
  earth: ['earth'],
  jupiter: ['giant', 'planet'],
  saturn: ['ring', 'planet'],
  mars: ['iron', 'planet'],
  venus: ['bright', 'planet'],
  female: ['woman'],
  male: ['man'],
  neuter: ['neutral'],
  lazy: ['slant'],
  s: ['curve'],
  mod: ['rest_remain'],
  triangulated: ['triangle'],
  sub: ['lower'],
  sup: ['upper'],
  super: ['upper'],
  equiangular: ['equal', 'angle'],
  equilateral: ['equal', 'side'],
  isosceles: ['twin', 'side'],
  obtuse: ['wide', 'angle'],
  per: ['ratio'],
  em: ['wide'],
  en: ['half'],
  hair: ['hair'],
  figure: ['digit'],
  zero: ['zero'],
  width: ['wide'],
  space: ['space'],
  break: ['break'],
  no: ['deny'],
  low: ['low'],
  high: ['high'],
  micro: ['million', 'fraction'],
  fraction: ['fraction'],
  type: ['type'],
  very: ['strong'],
  much: ['great'],
  full: ['full'],
  empty: ['empty'],
}

const MATH_CLASS_HEAD: Record<string, string[]> = {
  Relation: ['sign', 'symbol', 'mark', 'relate'],
  Binary: ['math', 'sign', 'symbol', 'mark'],
  Large: ['math', 'sum', 'sign', 'symbol'],
  Opening: ['brace', 'open', 'bound', 'mark'],
  Closing: ['brace', 'shut', 'bound', 'mark'],
  Fence: ['fence', 'bar', 'bound', 'mark'],
  Unary: ['logic', 'sign', 'symbol', 'mark'],
  Vary: ['sign', 'math', 'symbol', 'mark'],
  Normal: ['symbol', 'sign', 'mark', 'glyph'],
  Punctuation: ['mark', 'sign', 'symbol', 'glyph'],
  Diacritic: ['accent', 'mark', 'sign', 'glyph'],
  Special: ['symbol', 'sign', 'mark', 'glyph'],
}

function shouldSkipMathRecord(rec: NormRecord): boolean {
  const n = (rec.names?.en || '').toLowerCase()
  const cls = rec.properties?.math_class || ''
  if (!n) return true
  if (cls === 'Space' || cls === 'Glyph_Part' || cls === 'Alphabetic') return true
  if (/^mathematical (bold|italic|bold italic|script|bold script|fraktur|bold fraktur|double-struck|sans-serif|monospace)/.test(n)) return true
  if (/^(latin|greek|cyrillic|arabic|hebrew|coptic) (capital|small) letter/.test(n)) return true
  if (/^arabic mathematical/.test(n)) return true
  if (/^arabic-indic/.test(n)) return true
  if (/^hebrew letter/.test(n)) return true
  if (/^greek (letter|beta|theta|upsilon|phi|pi|kappa|rho|capital|small|reversed|lunate)/.test(n)) return true
  if (/^(digit|fullwidth|halfwidth|superscript|subscript|vulgar fraction|combining|variation selector|invisible|modifier letter)/.test(n)) return true
  if (/^(script|black-letter|double-struck) (capital|small)/.test(n)) return true
  if (/\bdie face\b|\bsuit\b/.test(n)) return true
  return false
}

function synthesizeMath(rec: NormRecord, seated: Set<string>, claimed: Set<string>): { leaves: string[]; source: string } | null {
  if (shouldSkipMathRecord(rec)) return null
  const raw = (rec.names?.en || '').toLowerCase().trim()
  const cls = rec.properties?.math_class || 'Normal'

  const clean = raw.replace(/[^a-z\s\-]/g, ' ').trim()
  const toks = clean.split(/[\s\-]+/).filter(Boolean)
  if (!toks.length || toks.length > 10) return null

  const SKIP = new Set(['with', 'of', 'to', 'from', 'in', 'on', 'at', 'by', 'for', 'the', 'a', 'an', 'as', 'than', 'but', 'does', 'mathematical', 'notation', 'z', 'ornament', 's', 'shaped', 'operator'])
  const atoms: string[] = []
  let unknown = 0
  for (const t of toks) {
    if (SKIP.has(t)) continue
    if (MATH_TOKEN_MAP[t]) {
      for (const a of MATH_TOKEN_MAP[t]) {
        if (seated.has(a) && !PREPS_AND_FUNC.has(a)) atoms.push(a)
      }
    } else if (seated.has(t) && !PREPS_AND_FUNC.has(t)) {
      atoms.push(t)
    } else {
      unknown++
    }
  }
  if (!atoms.length || unknown > 0) return null

  const GENERIC_MATH = new Set(['sign', 'symbol', 'mark', 'glyph', 'math', 'form'])
  if (atoms.every(a => GENERIC_MATH.has(a))) return null

  // Deduplicate preserving order
  const dedup: string[] = []
  for (const a of atoms) {
    if (!dedup.includes(a)) dedup.push(a)
  }

  const headPool = MATH_CLASS_HEAD[cls] || ['symbol', 'sign', 'mark', 'glyph']
  const tail = dedup[dedup.length - 1]
  const cands: string[][] = []

  // Primary: natural 2..4 atom slice keeping head at end
  if (dedup.length >= 2 && dedup.length <= 4) {
    cands.push(dedup)
  } else if (dedup.length > 4) {
    // Keep first 3 modifiers + head, and also try middle + head variants
    cands.push([dedup[0], dedup[1], dedup[2], tail])
    cands.push([dedup[0], dedup[1], dedup[dedup.length - 2], tail])
    cands.push([dedup[0], dedup[2], dedup[dedup.length - 2], tail])
    cands.push([dedup[1], dedup[2], dedup[dedup.length - 2], tail])
  }

  // Try appending class heads for 1..3 atom stems or disambiguation on collisions
  for (const h of headPool) {
    if (dedup.length <= 3) {
      cands.push([...dedup, h])
    } else {
      cands.push([dedup[0], dedup[1], tail, h])
      cands.push([dedup[0], dedup[dedup.length - 2], tail, h])
      cands.push([dedup[1], dedup[dedup.length - 2], tail, h])
    }
    if (dedup.length >= 2) {
      cands.push([dedup[0], tail, h])
      cands.push([dedup[0], dedup[1], h])
    }
  }

  // Secondary class-typed head variations for rich Unicode arrows/relations/brackets
  for (const h of ['glyph', 'sign', 'symbol', 'mark', 'form']) {
    if (dedup.length >= 2 && dedup.length <= 3) cands.push([...dedup, h])
    else if (dedup.length > 3) cands.push([dedup[0], dedup[2], tail, h])
  }

  for (const c of cands) {
    const leaves = collapseLeaves(c, 4)
    if (leaves.length < 2 || leaves.length > 4) continue
    if (leaves.some(l => !seated.has(l) || PREPS_AND_FUNC.has(l))) continue
    const expr = leaves.join('-')
    if (!claimed.has(expr)) return { leaves, source: 'unicode-synth' }
  }
  return null
}

function main() {
  const baseJson: WordEntry[] = JSON.parse(readFileSync(join(WORD, 'base.json'), 'utf8'))
  const seated = new Set(baseJson.map(e => e.name))
  const codeByName = new Map(baseJson.map(e => [e.name, e.code]))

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

  // Load normalized NAS JSON
  const dataPath = join(NORM_DIR, 'units-math.json')
  const allRecords: NormRecord[] = existsSync(dataPath) ? JSON.parse(readFileSync(dataPath, 'utf8')) : []
  const uoRecords = allRecords.filter(r => r.subdomain === 'unit')
  const ucumRecords = allRecords.filter(r => r.subdomain === 'ucum-unit')
  const mathRecords = allRecords.filter(r => r.subdomain === 'math-symbol')

  // Build lookup indexes for metadata enrichment
  const unitByName = new Map<string, NormRecord>()
  const ucumByName = new Map<string, NormRecord>()
  const unitById = new Map<string, NormRecord>()
  for (const r of uoRecords) {
    unitById.set(r.id, r)
    const k = decodeHtml(r.names?.en || '').toLowerCase()
    if (k && !unitByName.has(k)) unitByName.set(k, r)
  }
  for (const r of ucumRecords) {
    unitById.set(r.id, r)
    const k = decodeHtml(r.names?.en || '').toLowerCase()
    if (k && !ucumByName.has(k)) ucumByName.set(k, r)
  }

  const mathById = new Map<string, NormRecord>()
  const mathByGlyph = new Map<string, NormRecord>()
  const mathByName = new Map<string, NormRecord>()
  for (const r of mathRecords) {
    mathById.set(r.id, r)
    const g = r.properties?.glyph
    if (g && !mathByGlyph.has(g)) mathByGlyph.set(g, r)
    const k = (r.names?.en || '').toLowerCase().trim()
    if (k && !mathByName.has(k)) mathByName.set(k, r)
  }

  // ---- 1. Compile Units (`unit.csv`) ----
  type UnitOut = {
    id: string
    name: string
    symbol: string
    chinese: string
    russian: string
    arabic: string
    expression: string
    code: string
    source: string
  }
  const unitRows: UnitOut[] = []
  const seenUnitName = new Set<string>()
  const seenUnitId = new Set<string>()

  // Tier 1: Curated Units
  for (const [name, expr, symFallback, zhFallback, ruFallback, arFallback, idFallback] of CURATED_UNITS) {
    const allow1 = expr.split('-').length === 1 && seated.has(expr)
    const leaves = validateExpr(`unit:${name}`, expr, allow1)
    claimed.add(expr)
    const k = name.toLowerCase()
    seenUnitName.add(k)
    const hitUo = (idFallback ? unitById.get(idFallback) : undefined) || unitByName.get(k)
    const hitUcum = ucumByName.get(k) || (idFallback?.startsWith('ucum:') ? unitById.get(idFallback) : undefined)
    const id = hitUo?.id || hitUcum?.id || idFallback || `curated:unit:${k.replace(/\s+/g, '-')}`
    seenUnitId.add(id)
    if (hitUo) seenUnitId.add(hitUo.id)
    if (hitUcum) seenUnitId.add(hitUcum.id)
    unitRows.push({
      id,
      name,
      symbol: symFallback || hitUcum?.properties?.symbol || hitUo?.properties?.symbol || '',
      chinese: zhFallback || hitUo?.names?.zh || hitUcum?.names?.zh || '',
      russian: ruFallback || hitUo?.names?.ru || hitUcum?.names?.ru || '',
      arabic: arFallback || hitUo?.names?.ar || hitUcum?.names?.ar || '',
      expression: expr,
      code: leaves.map(l => codeByName.get(l)!).join('-'),
      source: 'curated',
    })
  }

  // Also mark aliases of curated names (like "degree celsius" -> "celsius", "degree fahrenheit" -> "fahrenheit", "light-year" -> "light year", "tonne" -> "ton", "ampère" -> "ampere")
  for (const alias of [
    'degree celsius', 'degree fahrenheit', 'degree rankine', 'light-year', 'tonne',
    'ampère', 'ångström', 'astronomic unit', 'standard atmosphere', 'radiation absorbed dose',
    'radiation equivalent man', 'roentgen equivalent man', 'large calorie', 'nutrition label calories',
    'metric carat', 'parts per hundred', 'unit',
  ]) {
    seenUnitName.add(alias)
  }

  // Tier 2: UO + UCUM Compositional Synthesis (UO first, then UCUM)
  const BAD_ZH_HOMONYMS = new Set(['pica', 'perch', 'grain', 'pace', 'mesh'])
  const combinedUnits = [...uoRecords, ...ucumRecords]
  for (const rec of combinedUnits) {
    const rawName = decodeHtml(rec.names?.en || '')
    const k = rawName.toLowerCase()
    const singular = k.endsWith('s') ? k.slice(0, -1) : k
    if (!rawName || seenUnitName.has(k) || seenUnitName.has(singular) || seenUnitId.has(rec.id)) continue
    const syn = synthesizeUnit(rec, seated, claimed)
    if (!syn) continue
    const expr = syn.leaves.join('-')
    validateExpr(`unit:${rawName}`, expr, false)
    claimed.add(expr)
    seenUnitName.add(k)
    seenUnitId.add(rec.id)
    const hitUcum = ucumByName.get(k)
    const allowMultilingual = !BAD_ZH_HOMONYMS.has(k)
    unitRows.push({
      id: rec.id,
      name: rawName,
      symbol: rec.properties?.symbol || hitUcum?.properties?.symbol || '',
      chinese: allowMultilingual ? (rec.names?.zh || '') : '',
      russian: allowMultilingual ? (rec.names?.ru || '') : '',
      arabic: allowMultilingual ? (rec.names?.ar || '') : '',
      expression: expr,
      code: syn.leaves.map(l => codeByName.get(l)!).join('-'),
      source: syn.source,
    })
  }

  // ---- 2. Compile Math Symbols (`math.csv`) ----
  type MathOut = {
    id: string
    name: string
    glyph: string
    math_class: string
    expression: string
    code: string
    source: string
  }
  const mathRows: MathOut[] = []
  const seenMathName = new Set<string>()
  const seenMathId = new Set<string>()
  const seenMathGlyph = new Set<string>()

  // Tier 1: Curated Math Symbols
  for (const [name, expr, glyphFallback, clsFallback, idFallback] of CURATED_MATH) {
    const allow1 = expr.split('-').length === 1 && seated.has(expr)
    const leaves = validateExpr(`math:${name}`, expr, allow1)
    claimed.add(expr)
    const k = name.toLowerCase()
    seenMathName.add(k)
    const hit = (idFallback ? mathById.get(idFallback) : undefined) || mathByGlyph.get(glyphFallback) || mathByName.get(k)
    const id = hit?.id || idFallback || `curated:math:${k.replace(/\s+/g, '-')}`
    seenMathId.add(id)
    const glyph = hit?.properties?.glyph || glyphFallback
    if (glyph) seenMathGlyph.add(glyph)
    if (hit?.names?.en) seenMathName.add(hit.names.en.toLowerCase().trim())
    mathRows.push({
      id,
      name,
      glyph,
      math_class: hit?.properties?.math_class || clsFallback,
      expression: expr,
      code: leaves.map(l => codeByName.get(l)!).join('-'),
      source: 'curated',
    })
  }

  // Tier 2: Unicode `math-symbol` Compositional Synthesis
  // Prioritize concise, core math classes first (Large, Unary, Vary, Binary, Opening, Closing, Fence, Relation, Normal, Punctuation, Diacritic)
  const classPriority: Record<string, number> = {
    Large: 1, Unary: 2, Vary: 3, Binary: 4, Opening: 5, Closing: 6,
    Fence: 7, Relation: 8, Normal: 9, Punctuation: 10, Diacritic: 11, Special: 12, Alphabetic: 13,
  }
  const sortedMath = [...mathRecords].sort((a, b) => {
    const pa = classPriority[a.properties?.math_class || ''] ?? 99
    const pb = classPriority[b.properties?.math_class || ''] ?? 99
    if (pa !== pb) return pa - pb
    return (a.names?.en || '').length - (b.names?.en || '').length || a.id.localeCompare(b.id)
  })

  // Reserve geometric shape expressions from shape.csv so math symbols disambiguate with `-sign` / `-symbol`
  const mathBlocked = new Set<string>(claimed)
  const shapePath = join(WORD, 'shape.csv')
  if (existsSync(shapePath)) {
    for (const line of readFileSync(shapePath, 'utf8').split('\n').slice(1)) {
      const cols = line.split(',')
      const exprCol = cols[cols.length - 3]?.trim()
      if (exprCol) mathBlocked.add(exprCol)
    }
  }

  for (const rec of sortedMath) {
    const rawName = (rec.names?.en || '').trim()
    const k = rawName.toLowerCase()
    const glyph = rec.properties?.glyph || ''
    if (!rawName || seenMathId.has(rec.id) || seenMathName.has(k) || (glyph && seenMathGlyph.has(glyph))) continue
    const syn = synthesizeMath(rec, seated, mathBlocked)
    if (!syn) continue
    const expr = syn.leaves.join('-')
    validateExpr(`math:${rawName}`, expr, false)
    claimed.add(expr)
    mathBlocked.add(expr)
    seenMathName.add(k)
    seenMathId.add(rec.id)
    if (glyph) seenMathGlyph.add(glyph)
    mathRows.push({
      id: rec.id,
      name: rawName,
      glyph,
      math_class: rec.properties?.math_class || 'Normal',
      expression: expr,
      code: syn.leaves.map(l => codeByName.get(l)!).join('-'),
      source: syn.source,
    })
  }

  // Write unit.csv and math.csv
  const unitCsv = ['id,name,symbol,chinese,russian,arabic,expression,code,source']
  for (const r of unitRows) {
    unitCsv.push([r.id, r.name, r.symbol, r.chinese, r.russian, r.arabic, r.expression, r.code, r.source].map(csvCell).join(','))
  }
  writeFileSync(join(WORD, 'unit.csv'), unitCsv.join('\n') + '\n', 'utf8')

  const mathCsv = ['id,name,glyph,math_class,expression,code,source']
  for (const r of mathRows) {
    mathCsv.push([r.id, r.name, r.glyph, r.math_class, r.expression, r.code, r.source].map(csvCell).join(','))
  }
  writeFileSync(join(WORD, 'math.csv'), mathCsv.join('\n') + '\n', 'utf8')

  const unitBySrc: Record<string, number> = {}
  for (const r of unitRows) unitBySrc[r.source] = (unitBySrc[r.source] || 0) + 1
  const mathBySrc: Record<string, number> = {}
  for (const r of mathRows) mathBySrc[r.source] = (mathBySrc[r.source] || 0) + 1

  console.log(`unit.csv  ${unitRows.length} unique units`, unitBySrc)
  console.log(`math.csv  ${mathRows.length} unique math symbols`, mathBySrc)
  console.log(`TOTAL     ${claimed.size} 100% unique, 0-collision, 0-preposition unit & math expressions`)
}

main()
