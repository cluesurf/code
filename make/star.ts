/**
 * Compile standout, astronomically accurate, preposition-clean, 100% UNIQUE
 * constellation and named star Code expressions built strictly from
 * `base/word/base.json`.
 *
 *   pnpm exec tsx make/star.ts
 *
 * Reads `/Volumes/Data/datasets/terminology-normalized/domains/astronomy.json`
 * and emits:
 *   - `base/word/constellation.csv` (all 88 official IAU constellations)
 *   - `base/word/star.csv` (curated iconic stars + property-driven named stars)
 *
 * Two synthesis tiers for stars (fail-closed against `base.json`, 0 collisions, 0 prepositions):
 *   1. Curated brightest & most famous named stars (hand-verified spectral,
 *      luminosity, and traditional celestial traits).
 *   2. Property-driven astrophysical synthesis across all remaining named proper
 *      stars from ATHYG using spectral color, luminosity class, apparent
 *      magnitude, spectral peculiarity, directional/companion cues, Bayer rank,
 *      and constellation archetype noun.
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

type ConstellationDef = {
  iauCode: string
  latin: string
  english: string
  chinese: string
  russian: string
  arabic: string
  expression: string
  archetype: string[]
  emblem?: string
}

// All 88 official IAU constellations (Andromeda through Vulpecula)
const IAU_CONSTELLATIONS: ConstellationDef[] = [
  { iauCode: 'And', latin: 'Andromeda', english: 'Chained Woman', chinese: '仙女座', russian: 'Андромеда', arabic: 'المرأة المسلسلة', expression: 'chain-woman-star-group', archetype: ['chain'] },
  { iauCode: 'Ant', latin: 'Antlia', english: 'Air Pump', chinese: '唧筒座', russian: 'Насос', arabic: 'مفرغة الهواء', expression: 'air-pump-star-group', archetype: ['pump'] },
  { iauCode: 'Aps', latin: 'Apus', english: 'Bird of Paradise', chinese: '天燕座', russian: 'Райская Птица', arabic: 'طائر الفردوس', expression: 'paradise-bird-star-group', archetype: ['paradise'] },
  { iauCode: 'Aqr', latin: 'Aquarius', english: 'Water Bearer', chinese: '宝瓶座', russian: 'Водолей', arabic: 'الدلو', expression: 'water-pour-star-group', archetype: ['jar'], emblem: 'pour' },
  { iauCode: 'Aql', latin: 'Aquila', english: 'Eagle', chinese: '天鹰座', russian: 'Орёл', arabic: 'العقاب', expression: 'eagle-star-group', archetype: ['eagle'] },
  { iauCode: 'Ara', latin: 'Ara', english: 'Altar', chinese: '天坛座', russian: 'Жертвенник', arabic: 'المجمرة', expression: 'altar-star-group', archetype: ['altar'] },
  { iauCode: 'Ari', latin: 'Aries', english: 'Ram', chinese: '白羊座', russian: 'Овен', arabic: 'الحمل', expression: 'horn-sheep-star-group', archetype: ['sheep'] },
  { iauCode: 'Aur', latin: 'Auriga', english: 'Charioteer', chinese: '御夫座', russian: 'Возничий', arabic: 'ممسك الأعنة', expression: 'cart-drive-star-group', archetype: ['cart'] },
  { iauCode: 'Boo', latin: 'Boötes', english: 'Herdsman', chinese: '牧夫座', russian: 'Волопас', arabic: 'العواء', expression: 'herd-man-star-group', archetype: ['herd'] },
  { iauCode: 'Cae', latin: 'Caelum', english: 'Chisel', chinese: '雕具座', russian: 'Резец', arabic: 'آلة النقاش', expression: 'chisel-star-group', archetype: ['chisel'] },
  { iauCode: 'Cam', latin: 'Camelopardalis', english: 'Giraffe', chinese: '鹿豹座', russian: 'Жираф', arabic: 'الزرافة', expression: 'tall-neck-star-group', archetype: ['neck'] },
  { iauCode: 'Cnc', latin: 'Cancer', english: 'Crab', chinese: '巨蟹座', russian: 'Рак', arabic: 'السرطان', expression: 'crab-star-group', archetype: ['crab'] },
  { iauCode: 'CVn', latin: 'Canes Venatici', english: 'Hunting Dogs', chinese: '猎犬座', russian: 'Гончие Псы', arabic: 'السلوقيان', expression: 'hunt-dog-star-group', archetype: ['pack'] },
  { iauCode: 'CMa', latin: 'Canis Major', english: 'Great Dog', chinese: '大犬座', russian: 'Большой Пёс', arabic: 'الكلب الأكبر', expression: 'big-dog-star-group', archetype: ['dog'] },
  { iauCode: 'CMi', latin: 'Canis Minor', english: 'Little Dog', chinese: '小犬座', russian: 'Малый Пёс', arabic: 'الكلب الأصغر', expression: 'small-dog-star-group', archetype: ['small', 'dog'], emblem: 'bark' },
  { iauCode: 'Cap', latin: 'Capricornus', english: 'Sea Goat', chinese: '摩羯座', russian: 'Козерог', arabic: 'الجدي', expression: 'sea-goat-star-group', archetype: ['goat'] },
  { iauCode: 'Car', latin: 'Carina', english: 'Keel', chinese: '船底座', russian: 'Киль', arabic: 'القاعدة', expression: 'ship-hull-star-group', archetype: ['hull'] },
  { iauCode: 'Cas', latin: 'Cassiopeia', english: 'Seated Queen', chinese: '仙后座', russian: 'Кассиопея', arabic: 'ذات الكرسي', expression: 'throne-woman-star-group', archetype: ['throne'] },
  { iauCode: 'Cen', latin: 'Centaurus', english: 'Centaur', chinese: '半人马座', russian: 'Центавр', arabic: 'قنطورس', expression: 'horse-man-star-group', archetype: ['horse', 'man'], emblem: 'hoof' },
  { iauCode: 'Cep', latin: 'Cepheus', english: 'King', chinese: '仙王座', russian: 'Цефей', arabic: 'الملتهب', expression: 'crown-chief-star-group', archetype: ['chief'] },
  { iauCode: 'Cet', latin: 'Cetus', english: 'Sea Monster', chinese: '鲸鱼座', russian: 'Кит', arabic: 'قيطس', expression: 'whale-star-group', archetype: ['whale'] },
  { iauCode: 'Cha', latin: 'Chamaeleon', english: 'Chameleon', chinese: '蝘蜓座', russian: 'Хамелеон', arabic: 'الحرباء', expression: 'shift-lizard-star-group', archetype: ['shift', 'lizard'] },
  { iauCode: 'Cir', latin: 'Circinus', english: 'Compasses', chinese: '圆规座', russian: 'Циркуль', arabic: 'البيكار', expression: 'circle-compass-star-group', archetype: ['circle', 'compass'] },
  { iauCode: 'Col', latin: 'Columba', english: 'Dove', chinese: '天鸽座', russian: 'Голубь', arabic: 'الحمامة', expression: 'dove-star-group', archetype: ['dove'] },
  { iauCode: 'Com', latin: 'Coma Berenices', english: 'Berenice Hair', chinese: '后发座', russian: 'Волосы Вероники', arabic: 'الهلبة', expression: 'braid-hair-star-group', archetype: ['hair'] },
  { iauCode: 'CrA', latin: 'Corona Australis', english: 'Southern Crown', chinese: '南冕座', russian: 'Южная Корона', arabic: 'الإكليل الجنوبي', expression: 'south-crown-star-group', archetype: ['south', 'crown'] },
  { iauCode: 'CrB', latin: 'Corona Borealis', english: 'Northern Crown', chinese: '北冕座', russian: 'Северная Корона', arabic: 'الإكليل الشمالي', expression: 'north-crown-star-group', archetype: ['crown'] },
  { iauCode: 'Crv', latin: 'Corvus', english: 'Crow', chinese: '乌鸦座', russian: 'Ворон', arabic: 'الغراب', expression: 'crow-star-group', archetype: ['crow'] },
  { iauCode: 'Crt', latin: 'Crater', english: 'Cup', chinese: '巨爵座', russian: 'Чаша', arabic: 'الباطية', expression: 'cup-star-group', archetype: ['cup'] },
  { iauCode: 'Cru', latin: 'Crux', english: 'Southern Cross', chinese: '南十字座', russian: 'Южный Крест', arabic: 'صليب الجنوب', expression: 'south-cross-star-group', archetype: ['cross'] },
  { iauCode: 'Cyg', latin: 'Cygnus', english: 'Swan', chinese: '天鹅座', russian: 'Лебедь', arabic: 'الدجاجة', expression: 'swan-star-group', archetype: ['swan'] },
  { iauCode: 'Del', latin: 'Delphinus', english: 'Dolphin', chinese: '海豚座', russian: 'Дельфин', arabic: 'الدلفين', expression: 'dolphin-star-group', archetype: ['dolphin'] },
  { iauCode: 'Dor', latin: 'Dorado', english: 'Dolphinfish', chinese: '剑鱼座', russian: 'Золотая Рыба', arabic: 'أبو سيف', expression: 'sword-fish-star-group', archetype: ['sword', 'fish'] },
  { iauCode: 'Dra', latin: 'Draco', english: 'Dragon', chinese: '天龙座', russian: 'Дракон', arabic: 'التنين', expression: 'dragon-star-group', archetype: ['dragon'] },
  { iauCode: 'Equ', latin: 'Equuleus', english: 'Little Horse', chinese: '小马座', russian: 'Малый Конь', arabic: 'قطعة الفرس', expression: 'small-horse-star-group', archetype: ['small', 'horse'] },
  { iauCode: 'Eri', latin: 'Eridanus', english: 'River', chinese: '波江座', russian: 'Эридан', arabic: 'النهر', expression: 'river-star-group', archetype: ['river'] },
  { iauCode: 'For', latin: 'Fornax', english: 'Furnace', chinese: '天炉座', russian: 'Печь', arabic: 'الكور', expression: 'furnace-star-group', archetype: ['furnace'] },
  { iauCode: 'Gem', latin: 'Gemini', english: 'Twins', chinese: '双子座', russian: 'Близнецы', arabic: 'التوأمان', expression: 'twin-star-group', archetype: ['twin'] },
  { iauCode: 'Gru', latin: 'Grus', english: 'Crane', chinese: '天鹤座', russian: 'Журавль', arabic: 'الكركي', expression: 'crane-star-group', archetype: ['crane'] },
  { iauCode: 'Her', latin: 'Hercules', english: 'Hero', chinese: '武仙座', russian: 'Геркулес', arabic: 'الجاثي', expression: 'hero-star-group', archetype: ['hero'] },
  { iauCode: 'Hor', latin: 'Horologium', english: 'Clock', chinese: '时钟座', russian: 'Часы', arabic: 'الساعة', expression: 'clock-star-group', archetype: ['clock'] },
  { iauCode: 'Hya', latin: 'Hydra', english: 'Water Snake', chinese: '长蛇座', russian: 'Гидра', arabic: 'الشجاع', expression: 'water-snake-star-group', archetype: ['water', 'snake'], emblem: 'coil' },
  { iauCode: 'Hyi', latin: 'Hydrus', english: 'Lesser Water Snake', chinese: '水蛇座', russian: 'Южная Гидра', arabic: 'حية الماء', expression: 'south-snake-star-group', archetype: ['south', 'snake'] },
  { iauCode: 'Ind', latin: 'Indus', english: 'Indian', chinese: '印第安座', russian: 'Индеец', arabic: 'الهندي', expression: 'spear-man-star-group', archetype: ['spear'] },
  { iauCode: 'Lac', latin: 'Lacerta', english: 'Lizard', chinese: '蝎虎座', russian: 'Ящерица', arabic: 'العظاءة', expression: 'lizard-star-group', archetype: ['lizard'] },
  { iauCode: 'Leo', latin: 'Leo', english: 'Lion', chinese: '狮子座', russian: 'Лев', arabic: 'الأسد', expression: 'lion-star-group', archetype: ['lion'] },
  { iauCode: 'LMi', latin: 'Leo Minor', english: 'Little Lion', chinese: '小狮座', russian: 'Малый Лев', arabic: 'الأسد الأصغر', expression: 'small-lion-star-group', archetype: ['small', 'lion'] },
  { iauCode: 'Lep', latin: 'Lepus', english: 'Hare', chinese: '天兔座', russian: 'Заяц', arabic: 'الأرنب', expression: 'hare-star-group', archetype: ['hare'] },
  { iauCode: 'Lib', latin: 'Libra', english: 'Scales', chinese: '天秤座', russian: 'Весы', arabic: 'الميزان', expression: 'scale-star-group', archetype: ['scale'] },
  { iauCode: 'Lup', latin: 'Lupus', english: 'Wolf', chinese: '豺狼座', russian: 'Волк', arabic: 'السبع', expression: 'wolf-star-group', archetype: ['wolf'] },
  { iauCode: 'Lyn', latin: 'Lynx', english: 'Lynx', chinese: '天猫座', russian: 'Рысь', arabic: 'الوشق', expression: 'wild-cat-star-group', archetype: ['cat'] },
  { iauCode: 'Lyr', latin: 'Lyra', english: 'Lyre', chinese: '天琴座', russian: 'Лира', arabic: 'القيثارة', expression: 'harp-star-group', archetype: ['harp'] },
  { iauCode: 'Men', latin: 'Mensa', english: 'Table Mountain', chinese: '山案座', russian: 'Столовая Гора', arabic: 'الجبل', expression: 'table-mountain-star-group', archetype: ['table'] },
  { iauCode: 'Mic', latin: 'Microscopium', english: 'Microscope', chinese: '显微镜座', russian: 'Микроскоп', arabic: 'المجهر', expression: 'tiny-lens-star-group', archetype: ['lens'] },
  { iauCode: 'Mon', latin: 'Monoceros', english: 'Unicorn', chinese: '麒麟座', russian: 'Единорог', arabic: 'وحيد القرن', expression: 'one-horn-star-group', archetype: ['horn'] },
  { iauCode: 'Mus', latin: 'Musca', english: 'Fly', chinese: '苍蝇座', russian: 'Муха', arabic: 'الذبابة', expression: 'fly-star-group', archetype: ['fly'] },
  { iauCode: 'Nor', latin: 'Norma', english: 'Carpenter Square', chinese: '矩尺座', russian: 'Наугольник', arabic: 'مربع النجار', expression: 'square-level-star-group', archetype: ['square'] },
  { iauCode: 'Oct', latin: 'Octans', english: 'Octant', chinese: '南极座', russian: 'Октант', arabic: 'الثمن', expression: 'eight-arc-star-group', archetype: ['eight', 'arc'] },
  { iauCode: 'Oph', latin: 'Ophiuchus', english: 'Serpent Bearer', chinese: '蛇夫座', russian: 'Змееносец', arabic: 'الحواء', expression: 'snake-hold-star-group', archetype: ['staff'], emblem: 'doctor' },
  { iauCode: 'Ori', latin: 'Orion', english: 'Hunter', chinese: '猎户座', russian: 'Орион', arabic: 'الجبار', expression: 'hunt-man-star-group', archetype: ['hunt'] },
  { iauCode: 'Pav', latin: 'Pavo', english: 'Peacock', chinese: '孔雀座', russian: 'Павлин', arabic: 'الطاووس', expression: 'peacock-star-group', archetype: ['peacock'] },
  { iauCode: 'Peg', latin: 'Pegasus', english: 'Winged Horse', chinese: '飞马座', russian: 'Пегас', arabic: 'الفرس الأعظم', expression: 'wing-horse-star-group', archetype: ['horse'], emblem: 'wing' },
  { iauCode: 'Per', latin: 'Perseus', english: 'Hero Perseus', chinese: '英仙座', russian: 'Персей', arabic: 'حامل رأس الغول', expression: 'blade-hero-star-group', archetype: ['blade'] },
  { iauCode: 'Phe', latin: 'Phoenix', english: 'Phoenix', chinese: '凤凰座', russian: 'Феникс', arabic: 'العنقاء', expression: 'fire-bird-star-group', archetype: ['fire', 'bird'], emblem: 'ash' },
  { iauCode: 'Pic', latin: 'Pictor', english: 'Painter Easel', chinese: '绘架座', russian: 'Живописец', arabic: 'المرسمة', expression: 'paint-brush-star-group', archetype: ['brush'] },
  { iauCode: 'Psc', latin: 'Pisces', english: 'Fishes', chinese: '双鱼座', russian: 'Рыбы', arabic: 'الحوت', expression: 'twin-fish-star-group', archetype: ['fish'] },
  { iauCode: 'PsA', latin: 'Piscis Austrinus', english: 'Southern Fish', chinese: '南鱼座', russian: 'Южная Рыба', arabic: 'الحوت الجنوبي', expression: 'south-fish-star-group', archetype: ['south', 'fish'] },
  { iauCode: 'Pup', latin: 'Puppis', english: 'Stern', chinese: '船尾座', russian: 'Корма', arabic: 'الكوثل', expression: 'ship-stern-star-group', archetype: ['stern'] },
  { iauCode: 'Pyx', latin: 'Pyxis', english: 'Mariner Compass', chinese: '罗盘座', russian: 'Компас', arabic: 'بيت الإبرة', expression: 'sea-compass-star-group', archetype: ['compass'] },
  { iauCode: 'Ret', latin: 'Reticulum', english: 'Reticle', chinese: '网罟座', russian: 'Сетка', arabic: 'الشبكة', expression: 'net-grid-star-group', archetype: ['net'] },
  { iauCode: 'Sge', latin: 'Sagitta', english: 'Arrow', chinese: '天箭座', russian: 'Стрела', arabic: 'السهم', expression: 'arrow-star-group', archetype: ['arrow'] },
  { iauCode: 'Sgr', latin: 'Sagittarius', english: 'Archer', chinese: '人马座', russian: 'Стрелец', arabic: 'الرامي', expression: 'bow-man-star-group', archetype: ['bow'] },
  { iauCode: 'Sco', latin: 'Scorpius', english: 'Scorpion', chinese: '天蝎座', russian: 'Скорпион', arabic: 'العقرب', expression: 'scorpion-star-group', archetype: ['scorpion'] },
  { iauCode: 'Scl', latin: 'Sculptor', english: 'Sculptor', chinese: '玉夫座', russian: 'Скульптор', arabic: 'معمل النحات', expression: 'stone-carve-star-group', archetype: ['carve'] },
  { iauCode: 'Sct', latin: 'Scutum', english: 'Shield', chinese: '盾牌座', russian: 'Щит', arabic: 'الترس', expression: 'shield-star-group', archetype: ['shield'] },
  { iauCode: 'Ser', latin: 'Serpens', english: 'Serpent', chinese: '巨蛇座', russian: 'Змея', arabic: 'الحية', expression: 'snake-star-group', archetype: ['snake'] },
  { iauCode: 'Sex', latin: 'Sextans', english: 'Sextant', chinese: '六分仪座', russian: 'Секстант', arabic: 'السدس', expression: 'six-arc-star-group', archetype: ['six', 'arc'] },
  { iauCode: 'Tau', latin: 'Taurus', english: 'Bull', chinese: '金牛座', russian: 'Телец', arabic: 'الثور', expression: 'bull-star-group', archetype: ['bull'] },
  { iauCode: 'Tel', latin: 'Telescopium', english: 'Telescope', chinese: '望远镜座', russian: 'Телескоп', arabic: 'المرقب', expression: 'far-scope-star-group', archetype: ['scope'] },
  { iauCode: 'Tri', latin: 'Triangulum', english: 'Triangle', chinese: '三角座', russian: 'Треугольник', arabic: 'المثلث', expression: 'triangle-star-group', archetype: ['triangle'] },
  { iauCode: 'TrA', latin: 'Triangulum Australe', english: 'Southern Triangle', chinese: '南三角座', russian: 'Южный Треугольник', arabic: 'المثلث الجنوبي', expression: 'south-triangle-star-group', archetype: ['south', 'triangle'] },
  { iauCode: 'Tuc', latin: 'Tucana', english: 'Toucan', chinese: '杜鹃座', russian: 'Тукан', arabic: 'الطوقان', expression: 'big-beak-star-group', archetype: ['beak'] },
  { iauCode: 'UMa', latin: 'Ursa Major', english: 'Great Bear', chinese: '大熊座', russian: 'Большая Медведица', arabic: 'الدب الأكبر', expression: 'big-bear-star-group', archetype: ['bear'] },
  { iauCode: 'UMi', latin: 'Ursa Minor', english: 'Little Bear', chinese: '小熊座', russian: 'Малая Медведица', arabic: 'الدب الأصغر', expression: 'small-bear-star-group', archetype: ['small', 'bear'] },
  { iauCode: 'Vel', latin: 'Vela', english: 'Sails', chinese: '船帆座', russian: 'Паруса', arabic: 'الشراع', expression: 'sail-star-group', archetype: ['sail'] },
  { iauCode: 'Vir', latin: 'Virgo', english: 'Maiden', chinese: '室女座', russian: 'Дева', arabic: 'العذراء', expression: 'virgin-star-group', archetype: ['virgin'] },
  { iauCode: 'Vol', latin: 'Volans', english: 'Flying Fish', chinese: '飞鱼座', russian: 'Летучая Рыба', arabic: 'السمكة الطائرة', expression: 'glide-fish-star-group', archetype: ['glide', 'fish'] },
  { iauCode: 'Vul', latin: 'Vulpecula', english: 'Little Fox', chinese: '狐狸座', russian: 'Лисичка', arabic: 'الثعلب', expression: 'fox-star-group', archetype: ['fox'] },
]

// Tier 1: Iconic brightest and historically famous stars (100% seated, 100% unique)
// Tuple: [name, expression, chinese, russian?, arabic?]
const CURATED_STARS: Array<[string, string, string, string?, string?]> = [
  // Seated 1-word native archetype
  ['Sol', 'sun', '太阳', 'Солнце', 'الشمس'],

  // Brightest stars of the sky & famous celestial landmarks
  ['Sirius', 'bright-dog-star', '天狼星', 'Сириус', 'الشعرى اليمانية'],
  ['Canopus', 'bright-hull-star', '老人星', 'Канопус', 'سهيل'],
  ['Rigil Kentaurus', 'close-yellow-horse-star', '南门二', 'Ригиль Кентаврус', 'رجل قنطورس'],
  ['Arcturus', 'bright-orange-herd-star', '大角星', 'Арктур', 'السماك الرامح'],
  ['Vega', 'bright-harp-star', '织女一', 'Вега', 'النسر الواقع'],
  ['Capella', 'gold-cart-star', '五车二', 'Капелла', 'العيوق'],
  ['Rigel', 'blue-giant-hunt-star', '参宿七', 'Ригель', 'رجل الجبار'],
  ['Procyon', 'bright-small-dog-star', '南河三', 'Процион', 'الشعرى الشامية'],
  ['Achernar', 'bright-river-end-star', '水委一', 'Ахернар', 'آخر النهر'],
  ['Betelgeuse', 'red-giant-hunt-star', '参宿四', 'Бетельгейзе', 'منكب الجوزاء'],
  ['Hadar', 'blue-giant-horse-star', '马腹一', 'Хадар', 'حضار'],
  ['Altair', 'bright-eagle-star', '河鼓二', 'Альтаир', 'النسر الطائر'],
  ['Acrux', 'bright-cross-star', '十字架二', 'Акрукс', 'نير الصليب'],
  ['Aldebaran', 'orange-eye-bull-star', '毕宿五', 'Альдебаран', 'الدبران'],
  ['Antares', 'red-heart-scorpion-star', '心宿二', 'Антарес', 'قلب العقرب'],
  ['Spica', 'blue-wheat-virgin-star', '角宿一', 'Спика', 'السماك الأعزل'],
  ['Pollux', 'orange-giant-twin-star', '北河三', 'Поллукс', 'رأس التوأم المؤخر'],
  ['Fomalhaut', 'bright-south-fish-star', '北落师门', 'Фомальгаут', 'فم الحوت'],
  ['Deneb', 'tail-swan-giant-star', '天津四', 'Денеб', 'ذنب الدجاجة'],
  ['Mimosa', 'blue-giant-cross-star', '十字架三', 'Мимоза', 'ميموزا'],
  ['Regulus', 'heart-lion-star', '轩辕十四', 'Регул', 'قلب الأسد'],
  ['Adhara', 'blue-giant-dog-star', '弧矢七', 'Адара', 'العذارى'],
  ['Shaula', 'sting-scorpion-star', '尾宿八', 'Шаула', 'الشولة'],
  ['Castor', 'white-twin-star', '北河二', 'Кастор', 'رأس التوأم المقدم'],
  ['Gacrux', 'red-giant-cross-star', '十字架一', 'Гакрукс', 'غاكروكس'],
  ['Bellatrix', 'blue-shoulder-hunt-star', '参宿五', 'Беллатрикс', 'الناجذ'],
  ['Elnath', 'horn-tip-bull-star', '五车五', 'Эльнат', 'النطح'],
  ['Miaplacidus', 'white-giant-hull-star', '南船五', 'Миаплацидус', 'ميابلاسيدوس'],
  ['Alnilam', 'center-belt-hunt-star', '参宿二', 'Альнилам', 'النظام'],
  ['Alnair', 'bright-crane-star', '鹤一', 'Альнаир', 'النير'],
  ['Alnitak', 'east-belt-hunt-star', '参宿一', 'Альнитак', 'النطاق'],
  ['Alioth', 'bright-tail-bear-star', '玉衡', 'Алиот', 'الإلية'],
  ['Dubhe', 'rim-bear-star', '天枢', 'Дубхе', 'ظهر الدب الأكبر'],
  ['Mirfak', 'pale-giant-blade-star', '天船三', 'Мирфак', 'مرفق الثريا'],
  ['Wezen', 'pale-giant-dog-star', '弧矢一', 'Везен', 'الوزن'],
  ['Sargas', 'pale-tail-scorpion-star', '尾宿五', 'Саргас', 'سارغاس'],
  ['Kaus Australis', 'south-bow-star', '箕宿三', 'Каус Аустралис', 'القوس الجنوبي'],
  ['Avior', 'orange-giant-hull-star', '海石一', 'Авиор', 'أفيور'],
  ['Alkaid', 'blue-tail-bear-star', '摇光', 'Алькаид', 'القائد'],
  ['Menkalinan', 'white-shoulder-cart-star', '五车三', 'Менкалинан', 'منكب ذي العنان'],
  ['Atria', 'orange-south-triangle-star', '三角形三', 'Атриа', 'أتريا'],
  ['Alhena', 'white-foot-twin-star', '井宿三', 'Альхена', 'الهنعة'],
  ['Peacock', 'bright-peacock-star', '孔雀十一', 'Пикок', 'الطاووس'],
  ['Polaris', 'north-pole-star', '勾陈一', 'Полярная', 'نجم الشمال'],
  ['Mirzam', 'front-blue-dog-star', '军市一', 'Мирцам', 'المرزم'],
  ['Alphard', 'orange-water-snake-star', '星宿一', 'Альфард', 'الفرد'],
  ['Hamal', 'orange-head-sheep-star', '娄宿三', 'Хамаль', 'الحمل'],
  ['Algieba', 'mane-gold-lion-star', '轩辕十二', 'Альгиеба', 'الجبهة'],
  ['Diphda', 'tail-whale-star', '土司空', 'Дифда', 'الضفدع الثاني'],
  ['Mizar', 'twin-tail-bear-star', '开阳', 'Мицар', 'المئزر'],
  ['Nunki', 'blue-bow-star', '斗宿四', 'Нунки', 'نونكي'],
  ['Menkent', 'orange-shoulder-horse-star', '库楼三', 'Менкент', 'منكب قنطورس'],
  ['Mirach', 'red-belt-chain-star', '奎宿九', 'Мирах', 'المراق'],
  ['Alpheratz', 'blue-head-chain-star', '壁宿二', 'Альферац', 'سرة الفرس'],
  ['Rasalhague', 'head-staff-star', '候', 'Рас Альхаге', 'رأس الحواء'],
  ['Kochab', 'orange-small-bear-star', '帝星', 'Кохаб', 'كوكب'],
  ['Saiph', 'blue-knee-hunt-star', '参宿六', 'Саиф', 'سيف الجبار'],
  ['Denebola', 'tail-lion-star', '五帝座一', 'Денебола', 'ذنب الأسد'],
  ['Algol', 'blink-demon-star', '大陵五', 'Алголь', 'رأس الغول'],
  ['Phecda', 'white-hip-bear-star', '天玑', 'Фекда', 'الفخذ'],
  ['Merak', 'guide-pole-bear-star', '天璇', 'Мерак', 'المراق'],
  ['Megrez', 'joint-tail-bear-star', '天权', 'Мегрец', 'المغرز'],
  ['Alcor', 'faint-twin-bear-star', '辅', 'Алькор', 'السها'],
  ['Proxima Centauri', 'close-red-dwarf-star', '比邻星', 'Проксима Центавра', 'قنطورس الأقرب'],
  ["Barnard's Star", 'fast-red-dwarf-star', '巴纳德星', 'Звезда Барнарда', 'نجم برنارد'],
  ['Mira', 'pulse-red-whale-star', '蒭藁增二', 'Мира', 'أعجوبة قيطس'],
  ['Albireo', 'gold-blue-swan-star', '辇道增七', 'Альбирео', 'منقار الدجاجة'],
  ['Mintaka', 'west-belt-hunt-star', '参宿三', 'Минтака', 'المنطقة'],
  ['Alcyone', 'seven-cluster-bull-star', '昴宿六', 'Альциона', 'نير الثريا'],

  // Additional landmark stars (nearby, polar, carbon, bright navigation stars)
  ['Toliman', 'close-orange-horse-star', '南门二B', 'Толиман', 'الظليمان'],
  ['Polaris Australis', 'south-pole-star', '南极星', 'Южная Полярная', 'النجم القطبي الجنوبي'],
  ['Wolf 359', 'dim-close-lion-star', '沃尔夫359', 'Вольф 359', 'وولف 359'],
  ['La Superba', 'red-carbon-pack-star', '猎犬座Y', 'Ла Суперба', 'لا سوبيربا'],
  ["Van Maanen's Star", 'close-dense-fish-star', '范马南星', 'Звезда ван Маанена', 'نجم فان مانن'],
  ['Alsephina', 'bright-sail-star', '天社三', 'Альсефина', 'السفينة'],
  ['Alphecca', 'gem-crown-star', '贯索四', 'Гемма', 'الفكة'],
  ['Schedar', 'orange-throne-star', '王良四', 'Шедар', 'الصدر'],
  ['Caph', 'pale-throne-star', '王良一', 'Каф', 'الكف الخضيب'],
  ['Eltanin', 'eye-dragon-star', '天棓四', 'Этамин', 'التنين'],
  ['Sadr', 'chest-swan-star', '天津一', 'Садр', 'صدر الدجاجة'],
  ['Enif', 'nose-horse-star', '危宿三', 'Эниф', 'الأنف'],
  ['Ankaa', 'bright-fire-bird-star', '火鸟六', 'Анкаа', 'العنقاء'],
  ['Alderamin', 'white-arm-chief-star', '天钩五', 'Альдерамин', 'الذراع الأيمن'],
  ['Almach', 'foot-chain-star', '天大将军一', 'Аламак', 'عناق الأرض'],
  ['Naos', 'blaze-blue-stern-star', '弧矢增二十二', 'Наос', 'الناوس'],
  ['Suhail', 'orange-sail-star', '天记', 'Сухайль', 'سهيل المحلف'],
  ['Ross 248', 'close-red-chain-star', '罗斯248', 'Росс 248', 'روس 248'],
  ['EZ Aqr', 'close-red-jar-star', '宝瓶座EZ', 'EZ Водолея', 'EZ الدلو'],
]

// Bayer Greek letter prefix -> seated ordering/position token (when needed for disambiguation)
const BAYER_ORDER: Record<string, string> = {
  alp: 'prime',
  bet: 'second',
  gam: 'three',
  del: 'four',
  eps: 'five',
  zet: 'six',
  eta: 'seven',
  the: 'eight',
  iot: 'nine',
  kap: 'ten',
  lam: 'twelve',
  mu: 'upper',
  nu: 'lower',
  xi: 'inner',
  omi: 'outer',
  pi: 'front',
  rho: 'back',
  sig: 'side',
  tau: 'edge',
  ups: 'rim',
  phi: 'peak',
  chi: 'base',
  psi: 'end',
  ome: 'tail',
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
    if (out.includes(w)) continue
    out.push(w)
  }
  if (out.length <= maxLen) return out
  return [...out.slice(0, maxLen - 1), out[out.length - 1]]
}

function cleanExternalName(val: string | undefined, en: string): string {
  const v = (val || '').trim()
  if (!v) return ''
  // Reject Wikidata fallback strings where Latin/English name was copied verbatim
  if (v.toLowerCase() === en.toLowerCase()) return ''
  return v
}

type SpectralTraits = {
  color: string
  altColor: string
  lum: string
  altLum: string
  temp: string
  specials: string[]
}

function parseSpectral(raw: string): SpectralTraits {
  const s = (raw || '').trim()
  const out: SpectralTraits = { color: '', altColor: '', lum: '', altLum: '', temp: '', specials: [] }
  if (!s) return out

  const isSubdwarf = /^\(?sd/i.test(s)
  const stripped = s.replace(/^\(/, '').replace(/^sd/i, '').trim()
  const first = (stripped[0] || '').toUpperCase()

  if (first === 'O') {
    out.color = 'blue'
    out.altColor = 'vivid'
    out.temp = 'high'
  } else if (first === 'B') {
    out.color = 'blue'
    out.altColor = 'sky'
  } else if (first === 'A') {
    out.color = 'white'
    out.altColor = 'silver'
  } else if (first === 'F') {
    out.color = 'pale'
    out.altColor = 'cream'
  } else if (first === 'G') {
    out.color = 'yellow'
    out.altColor = 'gold'
  } else if (first === 'K') {
    out.color = 'orange'
    out.altColor = 'amber'
  } else if (first === 'M') {
    out.color = 'red'
    out.altColor = 'rose'
  } else if (first === 'C' || first === 'N' || first === 'S') {
    out.color = 'red'
    out.altColor = 'carbon'
    out.specials.push('carbon')
  } else if (first === 'D') {
    out.color = 'white'
    out.altColor = 'silver'
    out.lum = 'dense'
    out.altLum = 'tiny'
  } else if (first === 'W') {
    out.color = 'blue'
    out.altColor = 'vivid'
    out.specials.push('flare')
  }

  // Sub-spectral temperature digit 0..9
  const digitMatch = stripped.match(/^[A-Za-z]\s*([0-9])/)
  if (digitMatch && !out.temp) {
    const d = Number(digitMatch[1])
    if (d <= 2) out.temp = 'keen'
    else if (d <= 6) out.temp = 'warm'
    else out.temp = 'cool'
  }

  // Luminosity class (check longest Roman numerals first)
  if (isSubdwarf) {
    out.lum = 'tiny'
    out.altLum = 'old'
  } else if (!out.lum) {
    const lumMatch = s.match(/(?:^|[^A-Za-z])(III|II|IV|IAB|IA|IB|I|V)(?![IV])/i)
    if (lumMatch) {
      const code = lumMatch[1].toUpperCase()
      if (code === 'IA' || code === 'IAB' || code === 'IB' || code === 'I') {
        out.lum = 'giant'
        out.altLum = 'vast'
      } else if (code === 'II') {
        out.lum = 'giant'
        out.altLum = 'great'
      } else if (code === 'III') {
        out.lum = 'big'
        out.altLum = 'giant'
      } else if (code === 'IV') {
        out.lum = 'wide'
        out.altLum = 'tall'
      } else if (code === 'V') {
        out.lum = 'dwarf'
        out.altLum = 'small'
      }
    }
  }

  // Spectral peculiarities
  if (/\+|SB|\bcomp\b/i.test(s)) out.specials.push('twin')
  if (/var\b|(?<![IV])v(?![a-z])/i.test(s) && !/V/.test(s.slice(-1))) out.specials.push('pulse')
  if (/(?:[0-9IV]\s*e(?![a-z])|:E)/i.test(s)) out.specials.push('flare')
  if (/[0-9]m(?![a-z])/i.test(s)) out.specials.push('metal')
  if (/[0-9IV]\s*p(?![a-z])/i.test(s)) out.specials.push('rare')
  if (/[0-9IV]\s*n(?![a-z])/i.test(s)) out.specials.push('spin')

  return out
}

function magnitudeAtoms(magStr: string): string[] {
  const m = parseFloat(magStr)
  if (Number.isNaN(m)) return []
  if (m <= 1.5) return ['bright', 'shine']
  if (m <= 3.0) return ['clear', 'bright', 'vivid']
  if (m <= 4.5) return ['mild', 'calm', 'soft']
  if (m <= 6.5) return ['dim', 'soft', 'low']
  if (m <= 9.0) return ['faint', 'dim', 'far']
  return ['far', 'deep', 'faint', 'dark']
}

function nameCueAtoms(name: string): string[] {
  const cues: string[] = []
  if (/\bBorealis\b/i.test(name)) cues.push('north')
  if (/\bAustralis\b/i.test(name)) cues.push('south')
  if (/\bPrior\b|\bPrima\b/i.test(name)) cues.push('front')
  if (/\bPosterior\b|\bSecunda\b/i.test(name)) cues.push('back')
  if (/\bMajoris\b/i.test(name)) cues.push('great')
  if (/\bMinoris\b/i.test(name)) cues.push('small')
  if (/\sB$/i.test(name)) cues.push('twin', 'second')
  if (/\sC$/i.test(name)) cues.push('three', 'pair')
  return cues
}

function synthesizeStar(
  rec: NormRecord,
  constMap: Map<string, ConstellationDef>,
  seated: Set<string>,
  claimed: Set<string>,
): { leaves: string[]; source: string } | null {
  const name = (rec.names?.en || '').trim()
  const props = rec.properties || {}
  const conCode = String(props.constellation || '').trim()
  const con = constMap.get(conCode)
  if (!con) return null

  const arch = con.archetype
  const emblem = con.emblem ? [con.emblem] : null
  const sp = parseSpectral(String(props.spect || ''))
  const mags = magnitudeAtoms(String(props.mag ?? ''))
  const cues = nameCueAtoms(name)
  const bayerRaw = String(props.bayer || '').toLowerCase().replace(/[^a-z]/g, '')
  const bayerAtom = BAYER_ORDER[bayerRaw] || ''

  const c1 = sp.color
  const c2 = sp.altColor
  const l1 = sp.lum
  const l2 = sp.altLum
  const m1 = mags[0] || ''
  const m2 = mags[1] || ''
  const m3 = mags[2] || ''
  const temp = sp.temp
  const cue = cues[0] || ''
  const spec = sp.specials[0] || ''
  const spec2 = sp.specials[1] || ''

  // Build ordered candidate modifier lists (most astrophysically descriptive first)
  const modLists: string[][] = []
  const push = (...mods: string[]) => {
    const clean = mods.filter(Boolean)
    if (clean.length) modLists.push(clean)
  }

  // Primary combinations: color + luminosity / magnitude / name cue / peculiarity
  if (cue && c1) push(cue, c1)
  if (cue && l1) push(cue, l1)
  if (c1 && l1) push(c1, l1)
  if (c1 && l2 && (l2 === 'vast' || l2 === 'great')) push(c1, l2)
  if (m1 === 'bright' && c1) push(m1, c1)
  if (c1 && m1) push(c1, m1)
  if (c1 && spec) push(spec, c1)
  if (c1 && l2) push(c1, l2)
  if (l1 && m1) push(m1, l1)
  if (c1 && temp) push(temp, c1)
  if (c1 && bayerAtom) push(bayerAtom, c1)
  if (c1 && m2) push(c1, m2)
  if (l1 && temp) push(temp, l1)
  if (l1 && spec) push(spec, l1)
  if (l1 && bayerAtom) push(bayerAtom, l1)
  if (l1 && m2) push(m2, l1)
  if (c2 && l1) push(c2, l1)
  if (c2 && m1) push(c2, m1)
  if (c2 && l2) push(c2, l2)
  if (c2 && temp) push(temp, c2)
  if (c2 && bayerAtom) push(bayerAtom, c2)
  if (c2 && m2) push(c2, m2)
  if (c1 && m3) push(c1, m3)
  if (c2 && spec) push(spec, c2)
  if (l2 && m1) push(m1, l2)
  if (l2 && m2) push(m2, l2)
  if (l2 && temp) push(temp, l2)
  if (l2 && bayerAtom) push(bayerAtom, l2)
  if (m1 && temp) push(m1, temp)
  if (m1 && spec) push(m1, spec)
  if (m1 && spec2) push(m1, spec2)
  if (m1 && bayerAtom) push(bayerAtom, m1)
  if (m2 && temp) push(m2, temp)
  if (m2 && bayerAtom) push(bayerAtom, m2)
  if (m1 && m2) push(m1, m2)
  if (m1 && m3) push(m1, m3)
  if (m2 && m3) push(m2, m3)
  if (c1) push(c1)
  if (l1) push(l1)
  if (m1) push(m1)
  if (c2) push(c2)
  if (bayerAtom) push(bayerAtom)

  // Secondary magnitude-band + temperature/luminosity pairs (strictly astronomical)
  const extraTiers: string[] = [
    ...mags,
    ...(temp ? [temp] : []),
    ...(l1 ? [l1] : []),
    ...(l2 ? [l2] : []),
    ...(c1 ? [c1] : []),
    ...(c2 ? [c2] : []),
    ...(bayerAtom ? [bayerAtom] : []),
    'steady', 'calm', 'quiet', 'still', 'old', 'deep', 'high', 'low',
  ]
  for (const a of extraTiers) {
    for (const b of extraTiers) {
      if (a !== b) push(a, b)
    }
  }

  // Try primary constellation archetype first, then emblem, then single last-word archetype if 2-word
  const bases: string[][] = [arch]
  if (emblem) bases.push(emblem)
  if (arch.length > 1) bases.push([arch[arch.length - 1]])

  for (const base of bases) {
    const maxMods = 3 - base.length // total leaves = mods + base + 'star' <= 4
    for (const mods of modLists) {
      const sliced = mods.slice(0, Math.max(1, maxMods))
      const leaves = collapseLeaves([...sliced, ...base, 'star'], 4)
      if (leaves.length < 2 || leaves.length > 4) continue
      if (leaves[leaves.length - 1] !== 'star') continue
      if (leaves.some(l => !seated.has(l) || PREPS_AND_FUNC.has(l))) continue
      const expr = leaves.join('-')
      if (!claimed.has(expr)) {
        return { leaves, source: 'property-synth' }
      }
    }
  }

  return null
}

function main() {
  const baseJson: WordEntry[] = JSON.parse(readFileSync(join(WORD, 'base.json'), 'utf8'))
  const seated = new Set(baseJson.map(e => e.name))
  const codeByName = new Map(baseJson.map(e => [e.name, e.code]))

  // Fail-closed validator shared across BOTH constellation.csv and star.csv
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

  // Load normalized astronomy.json
  const astroPath = join(NORM_DIR, 'astronomy.json')
  const normRecords: NormRecord[] = existsSync(astroPath) ? JSON.parse(readFileSync(astroPath, 'utf8')) : []
  const normConsByEn = new Map<string, NormRecord>()
  const normStars: NormRecord[] = []
  for (const r of normRecords) {
    if (r.subdomain === 'constellation') {
      const k = (r.names?.en || '').toLowerCase().trim()
      if (k && !normConsByEn.has(k)) normConsByEn.set(k, r)
    } else if (r.subdomain === 'star') {
      normStars.push(r)
    }
  }

  const normStarByEn = new Map<string, NormRecord>()
  for (const r of normStars) {
    const k = (r.names?.en || '').toLowerCase().trim()
    if (k && !normStarByEn.has(k)) normStarByEn.set(k, r)
  }

  // ---- 1. Compile 88 Official IAU Constellations ----
  if (IAU_CONSTELLATIONS.length !== 88) {
    throw new Error(`Expected 88 IAU constellations, got ${IAU_CONSTELLATIONS.length}`)
  }

  type ConstellationOut = {
    iau_code: string; latin: string; english: string
    chinese: string; russian: string; arabic: string
    expression: string; code: string; source: string
  }
  const constRows: ConstellationOut[] = []
  const constByCode = new Map<string, ConstellationDef>()

  for (const c of IAU_CONSTELLATIONS) {
    if (constByCode.has(c.iauCode)) throw new Error(`Duplicate IAU code: ${c.iauCode}`)
    constByCode.set(c.iauCode, c)
    // Verify archetype and emblem atoms are seated too
    for (const a of c.archetype) {
      if (!seated.has(a) || PREPS_AND_FUNC.has(a)) {
        throw new Error(`Invalid archetype leaf "${a}" for ${c.iauCode}`)
      }
    }
    if (c.emblem && (!seated.has(c.emblem) || PREPS_AND_FUNC.has(c.emblem))) {
      throw new Error(`Invalid emblem leaf "${c.emblem}" for ${c.iauCode}`)
    }

    const leaves = validateExpr(`${c.iauCode}:${c.latin}`, c.expression, false)
    claimed.add(c.expression)

    const hit = normConsByEn.get(c.latin.toLowerCase()) || normConsByEn.get(c.latin.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase())
    constRows.push({
      iau_code: c.iauCode,
      latin: c.latin,
      english: c.english,
      chinese: c.chinese,
      russian: c.russian,
      arabic: c.arabic,
      expression: c.expression,
      code: leaves.map(l => codeByName.get(l)!).join('-'),
      source: hit ? 'curated+wikidata' : 'curated',
    })
  }

  // ---- 2. Compile Named Stars ----
  type StarOut = {
    name: string; constellation: string; bayer: string; magnitude: string; spectral: string
    chinese: string; russian: string; arabic: string
    expression: string; code: string; source: string
  }
  const starRows: StarOut[] = []
  const seenStar = new Set<string>()

  // Tier 1: Curated iconic stars
  for (const [name, expr, zh, ru, ar] of CURATED_STARS) {
    const allow1 = expr.split('-').length === 1 && seated.has(expr)
    const leaves = validateExpr(name, expr, allow1)
    claimed.add(expr)
    const k = name.toLowerCase()
    seenStar.add(k)
    const hit = normStarByEn.get(k)
    starRows.push({
      name,
      constellation: String(hit?.properties?.constellation || ''),
      bayer: String(hit?.properties?.bayer || ''),
      magnitude: String(hit?.properties?.mag ?? ''),
      spectral: String(hit?.properties?.spect || ''),
      chinese: zh || cleanExternalName(hit?.names?.zh, name),
      russian: ru || cleanExternalName(hit?.names?.ru, name),
      arabic: ar || cleanExternalName(hit?.names?.ar, name),
      expression: expr,
      code: leaves.map(l => codeByName.get(l)!).join('-'),
      source: 'curated',
    })
  }

  // Tier 2: Property-driven synthesis for all remaining named stars in astronomy.json
  // Sort brightest & Bayer-designated stars first so cleaner short expressions go to prominent stars
  const sortedStars = [...normStars].sort((a, b) => {
    const ba = a.properties?.bayer ? 1 : 0
    const bb = b.properties?.bayer ? 1 : 0
    const ma = parseFloat(String(a.properties?.mag ?? '99'))
    const mb = parseFloat(String(b.properties?.mag ?? '99'))
    if (ba !== bb) return bb - ba
    if (ma !== mb) return ma - mb
    return (a.names?.en || '').localeCompare(b.names?.en || '')
  })

  const skipped: string[] = []
  for (const rec of sortedStars) {
    const name = (rec.names?.en || '').trim()
    const k = name.toLowerCase()
    if (!name || seenStar.has(k)) continue
    const syn = synthesizeStar(rec, constByCode, seated, claimed)
    if (!syn) {
      skipped.push(name)
      continue
    }
    const expr = syn.leaves.join('-')
    validateExpr(name, expr, false)
    claimed.add(expr)
    seenStar.add(k)
    starRows.push({
      name,
      constellation: String(rec.properties?.constellation || ''),
      bayer: String(rec.properties?.bayer || ''),
      magnitude: String(rec.properties?.mag ?? ''),
      spectral: String(rec.properties?.spect || ''),
      chinese: cleanExternalName(rec.names?.zh, name),
      russian: cleanExternalName(rec.names?.ru, name),
      arabic: cleanExternalName(rec.names?.ar, name),
      expression: expr,
      code: syn.leaves.map(l => codeByName.get(l)!).join('-'),
      source: syn.source,
    })
  }

  // Write constellation.csv
  const constCsv = ['iau_code,latin,english,chinese,russian,arabic,expression,code,source']
  for (const r of constRows) {
    constCsv.push(
      [r.iau_code, r.latin, r.english, r.chinese, r.russian, r.arabic, r.expression, r.code, r.source]
        .map(csvCell)
        .join(','),
    )
  }
  writeFileSync(join(WORD, 'constellation.csv'), constCsv.join('\n') + '\n', 'utf8')

  // Write star.csv
  const starCsv = ['name,constellation,bayer,magnitude,spectral,chinese,russian,arabic,expression,code,source']
  for (const r of starRows) {
    starCsv.push(
      [
        r.name, r.constellation, r.bayer, r.magnitude, r.spectral,
        r.chinese, r.russian, r.arabic, r.expression, r.code, r.source,
      ]
        .map(csvCell)
        .join(','),
    )
  }
  writeFileSync(join(WORD, 'star.csv'), starCsv.join('\n') + '\n', 'utf8')

  const constBySrc: Record<string, number> = {}
  for (const r of constRows) constBySrc[r.source] = (constBySrc[r.source] || 0) + 1
  const starBySrc: Record<string, number> = {}
  for (const r of starRows) starBySrc[r.source] = (starBySrc[r.source] || 0) + 1

  console.log(`constellation.csv  ${constRows.length} unique IAU constellations`, constBySrc)
  console.log(`star.csv           ${starRows.length} unique named stars`, starBySrc)
  if (skipped.length) console.log(`skipped (${skipped.length}):`, skipped.join(', '))
  console.log(`TOTAL              ${claimed.size} 100% unique, 0-collision, 0-preposition astronomy expressions`)
}

main()
