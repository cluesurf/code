/**
 * Compile geographically, meteorologically, chromatically, and geometrically
 * accurate, preposition-clean, 100% UNIQUE Nature Code expressions built
 * strictly from `base/word/base.json`.
 *
 *   pnpm --dir /Users/lancepollard/base/crew/cluesurf/deck/code exec tsx make/nature.ts
 *
 * Reads:
 *   - `/Volumes/Data/datasets/terminology-normalized/domains/wikidata-concrete.json`
 *     (filtered by `landform`, `weather`, `color`, `shape`)
 *   - `/Volumes/Data/datasets/terminology-normalized/domains/environments.json`
 *     (filtered strictly to `ENVO:` biomes, landforms, water bodies, and weather)
 *
 * Emits:
 *   - `base/word/landform.csv`
 *   - `base/word/weather.csv`
 *   - `base/word/color.csv`
 *   - `base/word/shape.csv`
 *
 * Fail-closed invariants:
 *   - 0 duplicate expressions across ALL 4 output files
 *   - 0 unseated leaves (every leaf exists in `base/word/base.json`)
 *   - 0 prepositions or function words
 *   - valid `checkName(leaf)`, `parse(expression)`, and exact code parity
 *   - strict proper-noun, digit, and non-natural noise filtering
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
  also_subdomains?: string[]
  names: { en?: string; la?: string; zh?: string; ru?: string; ar?: string; sa?: string }
  aliases?: Record<string, string[]>
  properties?: Record<string, any>
  source?: string[]
}

type NatureOut = {
  name: string
  chinese: string
  russian: string
  arabic: string
  expression: string
  code: string
  source: string
}

const PREPS_AND_FUNC = new Set([
  'on', 'in', 'up', 'down', 'to', 'at', 'by', 'of', 'for', 'from', 'with',
  'out', 'off', 'over', 'under', 'after', 'before', 'between', 'through',
  'about', 'across', 'around', 'along', 'against', 'among', 'above', 'below',
  'near', 'not', 'no', 'yes', 'or', 'and', 'but', 'if', 'so', 'then', 'than',
  'as', 'all', 'any', 'some', 'each', 'every', 'other', 'same', 'very', 'too',
  'more', 'most', 'less', 'also', 'still', 'just', 'only', 'even',
])

// Strict noise words never allowed in generic natural class names
const BANNED_NOISE_TOKENS = new Set([
  'artificial', 'anthropogenic', 'manmade', 'synthetic', 'simulated',
  'aircraft', 'military', 'tank', 'war', 'defence', 'defense', 'fort', 'castle',
  'memorial', 'monument', 'grave', 'tomb', 'kofun', 'barrow', 'obelisk', 'altar',
  'quarry', 'mine', 'mining', 'tailing', 'dam', 'reservoir', 'port', 'harbor',
  'harbour', 'dock', 'pier', 'canal', 'ditch', 'facility', 'building', 'station',
  'urban', 'city', 'town', 'village', 'road', 'highway', 'street', 'railway',
  'agricultural', 'agriculture', 'farm', 'farmland', 'cropland', 'planted',
  'plantation', 'orchard', 'vineyard', 'garden', 'park', 'golf', 'ski',
  'administrative', 'geopolitical', 'national', 'municipal', 'political',
  'process', 'activity', 'effect', 'genetics', 'notation', 'comparison',
  'cinema', 'movie', 'film', 'television', 'album', 'song', 'book', 'novel',
  'brand', 'company', 'crayola', 'pantone', 'ral', 'css', 'web', 'html', 'x11',
  'rgb', 'cmyk', 'hex', 'background', 'foreground', 'body', 'camouflage',
  'army', 'battleship', 'cadet', 'alice', 'barbie', 'android', 'bismarck',
  'bondi', 'brunswick', 'kelly', 'payne', 'mountbatten', 'mardi', 'yale',
  'harvard', 'oxford', 'dartmouth', 'columbia', 'michigan', 'hollywood',
  'american', 'british', 'byzantine', 'egyptian', 'english', 'french', 'german',
  'greek', 'han', 'indian', 'irish', 'italian', 'japanese', 'lincoln', 'maya',
  'mexican', 'paris', 'persian', 'prussian', 'roman', 'russian', 'spanish',
  'tuscan', 'venetian', 'african', 'asian', 'australian', 'european', 'chinese',
  'arabic', 'turkish', 'polish', 'swedish', 'norwegian', 'dutch', 'scottish',
  'welsh', 'korean', 'brazilian', 'canadian', 'antarctic', 'atlantic', 'pacific',
  'mediterranean', 'sahara', 'himalayan', 'andean', 'siberia', 'siberian',
  'amazon', 'nile', 'everest', 'superior', 'april', 'january', 'february',
  'march', 'may', 'june', 'july', 'august', 'september', 'october', 'november',
  'december', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday',
  'sunday', 'magic', 'alphamagic', 'bimagic', 'multimagic', 'associative',
  'anatomical', 'artistic', 'atomic', 'nuclear', 'molecular', 'aerodynamic',
  'acoustic', 'telogen', 'effluvium', 'postcard', 'labour', 'labor', 'supply',
  'demand', 'price', 'market', 'money', 'currency', 'tax', 'law', 'legal',
  'unknown', 'unnamed', 'undifferentiated', 'unclassified', 'other', 'misc',
  'former', 'future', 'hypothetical', 'fictional', 'mythical', 'divine',
  'beaver', 'camel', 'peafowl', 'afro', 'puffs', 'bedlam', 'beveridge',
  'apollonius', 'archimedes', 'artzt', 'penrose', 'sierpinski', 'koch',
  'menger', 'cantor', 'voronoi', 'lissajous', 'fermat', 'mobius', 'klein',
  'borromean', 'hopf', 'deltoid', 'bad', 'good', 'nice', 'weird',
])

const SKIP_FUNC_TOKENS = new Set([
  'a', 'an', 'the', 'of', 'with', 'and', 'or', 'on', 'at', 'by', 'for', 'to',
  'from', 'into', 'onto', 'area', 'type', 'kind', 'form', 'class', 'system',
  'feature', 'features', 'zone', 'region', 'part', 'section', 'group', 'subgroup',
  'supergroup', 'subsection', 'sector', 'unit', 'layer', 'belt', 'set', 'color',
  'colour', 'colors', 'colours', 'tinted', 'colored', 'coloured', 'shaped',
  'like', 'based', 'dominated', 'rich', 'bearing', 'covered', 'filled',
])

// ============================================================================
// 1. LANDFORMS, WATER BODIES, AND ENVO BIOMES
// ============================================================================

// Seated 1-word base atoms (100% unique across all 4 nature files)
const LANDFORM_BASES: Array<[string, string, string?, string?, string?]> = [
  ['mountain', 'mountain', '山', 'гора', 'جبل'],
  ['hill', 'hill', '丘陵', 'холм', 'تل'],
  ['valley', 'valley', '山谷', 'долина', 'وادٍ'],
  ['cliff', 'cliff', '悬崖', 'утёс', 'جرف'],
  ['cave', 'cave', '洞穴', 'пещера', 'كهف'],
  ['plain', 'plain', '平原', 'равнина', 'سهل'],
  ['desert', 'desert', '沙漠', 'пустыня', 'صحراء'],
  ['forest', 'forest', '森林', 'лес', 'غابة'],
  ['jungle', 'jungle', '丛林', 'джунгли', 'أدغال'],
  ['meadow', 'meadow', '草甸', 'луг', 'مرج'],
  ['marsh', 'marsh', '沼泽', 'марш', 'سبخة'],
  ['swamp', 'swamp', '湿地沼泽', 'болото', 'مستنقع'],
  ['bog', 'bog', '泥炭沼', 'торфяник', 'مستنقع خث'],
  ['island', 'island', '岛屿', 'остров', 'جزيرة'],
  ['reef', 'reef', '礁', 'риф', 'شعاب'],
  ['coast', 'coast', '海岸', 'побережье', 'ساحل'],
  ['shore', 'shore', '岸边', 'берег', 'شاطئ'],
  ['beach', 'beach', '海滩', 'пляж', 'شاطئ رملي'],
  ['bay', 'bay', '海湾', 'залив', 'خليج'],
  ['river', 'river', '河流', 'река', 'نهر'],
  ['stream', 'stream', '溪流', 'ручей', 'جدول'],
  ['lake', 'lake', '湖泊', 'озеро', 'بحيرة'],
  ['pond', 'pond', '池塘', 'пруд', 'بركة'],
  ['sea', 'sea', '海', 'море', 'بحر'],
  ['ocean', 'ocean', '大洋', 'океан', 'محيط'],
  ['spring', 'spring_water', '泉', 'родник', 'ينبوع'],
  ['glacier', 'glacier', '冰川', 'ледник', 'نهر جليدي'],
  ['volcano', 'volcano', '火山', 'вулкан', 'بركان'],
  ['crater', 'crater', '火山口', 'кратер', 'فوهة'],
  ['dune', 'dune', '沙丘', 'дюна', 'كثيب'],
  ['ridge', 'ridge', '山脊', 'хребет', 'سلسلة جبلية'],
  ['peak', 'peak', '山峰', 'пик', 'قمة'],
  ['slope', 'slope', '斜坡', 'склон', 'منحدر'],
  ['basin', 'basin', '盆地', 'бассейн', 'حوض'],
  ['canyon', 'canyon', '峡谷', 'каньон', 'وادي عميق'],
  ['delta', 'delta', '三角洲', 'дельта', 'دلتا'],
  ['creek', 'creek', '小溪', 'речка', 'جدول صغير'],
  ['pool', 'pool', '水潭', 'омут', 'بركة ماء'],
  ['well', 'well', '水井', 'колодец', 'بئر'],
  ['channel', 'channel', '水道', 'проток', 'قناة مائية'],
  ['strait', 'strait', '海峡', 'пролив', 'مضيق'],
  ['tundra', 'tundra', '苔原', 'тундра', 'تندرا'],
  ['savanna', 'savanna', '热带草原', 'саванна', 'سافانا'],
  ['wetland', 'wetland', '湿地', 'водно-болотное угодье', 'أرض رطبة'],
  ['lagoon', 'lagoon', '潟湖', 'лагуна', 'بحيرة شاطئية'],
  ['estuary', 'estuary', '河口湾', 'эстуарий', 'مصب نهر'],
  ['geyser', 'geyser', '间歇泉', 'гейзер', 'نبع حار فوار'],
  ['cascade', 'cascade', '叠瀑', 'каскад', 'شلال متدرج'],
  ['oasis', 'oasis', '绿洲', 'оазис', 'واحة'],
  ['abyss', 'abyss', '深渊', 'бездна', 'هاوية'],
  ['trench', 'trench', '海沟', 'жёлоб', 'خندق بحري'],
  ['riverbank', 'bank_river', '河岸', 'берег реки', 'ضفة نهر'],
  ['bluff', 'bluff', '陡岸', 'обрыв', 'جرف عالٍ'],
  ['mound', 'mound', '土丘', 'курган', 'رابية'],
  ['saddle', 'saddle', '鞍部', 'седловина', 'سرج جبلي'],
  ['summit', 'summit', '顶峰', 'вершина', 'ذروة'],
  ['crest', 'crest', '脊顶', 'гребень', 'عرف'],
  ['rift', 'rift', '裂谷', 'рифт', 'صدع'],
  ['fault', 'fault', '断层', 'разлом', 'فالق'],
  ['ledge', 'ledge', '岩架', 'уступ', 'حافة صخرية'],
  ['shelf', 'shelf', '陆架', 'шельф', 'رف قاري'],
  ['hollow', 'hollow', '洼地', 'ложбина', 'منخفض'],
  ['trough', 'trough', '海槽', 'котловина', 'منخفض طولي'],
  ['mountain pass', 'pass', '山口', 'перевал', 'ممر جبلي'],
  ['gap', 'gap', '豁口', 'проход', 'ثغرة'],
  ['spit', 'spit', '沙嘴', 'коса', 'لسان رملي'],
]

// Curated ~115 iconic landforms, water bodies, and biomes
const CURATED_LANDFORMS: Array<[string, string, string?, string?, string?]> = [
  ['gulf', 'wide-sea-bay', '海湾', 'залив', 'خليج كبير'],
  ['cape', 'point-coast-land', '海角', 'мыс', 'رأس بحري'],
  ['waterfall', 'cliff-fall-water', '瀑布', 'водопад', 'شلال'],
  ['gorge', 'deep-narrow-canyon', '深峡', 'ущелье', 'مضيق جبلي'],
  ['fjord', 'steep-glacier-bay', '峡湾', 'фьорд', 'فيورد'],
  ['atoll', 'ring-coral-island', '环礁', 'атолл', 'جزيرة مرجانية حلقية'],
  ['mesa', 'flat-top-mountain', '方山', 'столовая гора', 'هضبة مائدة'],
  ['butte', 'steep-flat-hill', '孤丘', 'останец', 'تل مسطح القمة'],
  ['plateau', 'high-flat-plain', '高原', 'плато', 'هضبة'],
  ['steppe', 'dry-flat-grass-plain', '草原', 'степь', 'سهوب'],
  ['taiga', 'cold-pine-forest', '泰加林', 'тайга', 'تايغا'],
  ['prairie', 'wide-grass-plain', '大草原', 'прерия', 'براري'],
  ['pampa', 'south-grass-plain', '潘帕斯草原', 'пампа', 'بامبا'],
  ['archipelago', 'sea-island-chain', '群岛', 'архипелаг', 'أرخبيل'],
  ['peninsula', 'long-sea-land', '半岛', 'полуостров', 'شبه جزيرة'],
  ['isthmus', 'narrow-land-neck', '地峡', 'перешеек', 'برزخ'],
  ['sound', 'wide-sea-channel', '海峡湾', 'пролив-залив', 'بوغاز'],
  ['inlet', 'narrow-sea-bay', '小海湾', 'бухта', 'خور'],
  ['cove', 'small-shelter-bay', '小湾', 'маленькая бухта', 'جون'],
  ['shoal', 'shallow-sand-shelf', '浅滩', 'отмель', 'مخاضة'],
  ['sandbar', 'water-sand-ridge', '沙洲', 'песчаная отмель', 'حاجز رملي'],
  ['headland', 'high-coast-point', '岬角', 'высокий мыс', 'رأس ساحلي'],
  ['promontory', 'steep-sea-ridge', '海岬', 'выступ', 'نتوء ساحلي'],
  ['escarpment', 'long-steep-cliff', '陡崖', 'эскарп', 'جرف صخري طويل'],
  ['scarp', 'sharp-fault-cliff', '断崖', 'уступ разлома', 'منحدر فالق'],
  ['terrace', 'flat-step-slope', '阶地', 'терраса', 'مدرج طبيعي'],
  ['alluvial fan', 'river-sand-fan', '冲积扇', 'конус выноса', 'مروحة طميية'],
  ['floodplain', 'flat-flood-valley', '冲积平原', 'пойма', 'سهل فيضي'],
  ['meander', 'wide-river-bend', '河曲', 'меандр', 'تعرج نهري'],
  ['oxbow lake', 'bend-cut-lake', '牛轭湖', 'старица', 'بحيرة هلالية'],
  ['rapids', 'fast-rock-stream', '急流', 'пороги', 'منحدرات نهرية'],
  ['cataract', 'big-cliff-cascade', '大瀑布', 'катаракта', 'شلال عظيم'],
  ['hot spring', 'warm-earth-spring_water', '温泉', 'горячий источник', 'نبع حار'],
  ['fumarole', 'volcano-steam-vent', '喷气孔', 'фумарола', 'فوهة بخارية'],
  ['caldera', 'wide-volcano-crater', '破火山口', 'кальдера', 'كالديرا'],
  ['lava tube', 'hollow-lava-tunnel', '熔岩管', 'лавовая трубка', 'أنبوب حمم'],
  ['moraine', 'glacier-rock-ridge', '冰碛', 'морена', 'ركام جليدي'],
  ['cirque', 'bowl-glacier-valley', '冰斗', 'кар', 'حلبة جليدية'],
  ['arete', 'sharp-glacier-ridge', '刃脊', 'арет', 'حافة جليدية حادة'],
  ['crevasse', 'deep-glacier-crack', '冰裂缝', 'ледниковая трещина', 'شق جليدي'],
  ['iceberg', 'float-sea-ice', '冰山', 'айсберг', 'جبل جليدي'],
  ['ice shelf', 'coast-ice-sheet', '冰架', 'шельфовый ледник', 'رف جليدي'],
  ['wadi', 'dry-desert-valley', '干谷', 'вади', 'وادي جاف'],
  ['arroyo', 'dry-flash-creek', '干溪沟', 'сухое русло', 'مجرى جاف'],
  ['playa', 'flat-dry-lake', '干盐湖', 'плайя', 'قاع بحيرة جافة'],
  ['salt flat', 'flat-salt-plain', '盐沼平地', 'солончак', 'سبخة ملحية'],
  ['badlands', 'dry-carve-hill', '恶地', 'бедленд', 'أراضٍ وعرة'],
  ['karst', 'lime-cave-land', '喀斯特地貌', 'карст', 'كارست'],
  ['sinkhole', 'deep-round-pit', '天坑', 'карстовая воронка', 'بالوعة أرضية'],
  ['cenote', 'water-cave-pit', '溶洞水坑', 'сенот', 'سينوتي'],
  ['cavern', 'big-deep-cave', '大洞穴', 'большая пещера', 'مغارة كبرى'],
  ['grotto', 'small-coast-cave', '石窟', 'грот', 'مغارة صغيرة'],
  ['stalactite', 'hang-cave-stone', '钟乳石', 'сталактит', 'هابطة كهفية'],
  ['stalagmite', 'rise-cave-stone', '石笋', 'сталагмит', 'صاعدة كهفية'],
  ['abyssal plain', 'deep-ocean-plain', '深海平原', 'абиссальная равнина', 'سهل سحيق'],
  ['seamount', 'deep-sea-mountain', '海山', 'подводная гора', 'جبل بحري'],
  ['guyot', 'flat-sea-mountain', '平顶海山', 'гайот', 'جبل بحري مسطح'],
  ['hydrothermal vent', 'heat-sea-vent', '海底热液口', 'гидротермальный источник', 'فوهة حرارية بحرية'],
  ['mangrove', 'salt-coast-forest', '红树林', 'мангры', 'أيكة ساحلية'],
  ['rainforest', 'wet-dense-forest', '雨林', 'тропический лес', 'غابة مطيرة'],
  ['cloud forest', 'mist-mountain-forest', '云雾林', 'облачный лес', 'غابة سحابية'],
  ['chaparral', 'dry-coast-bush-land', '常绿灌木林', 'чапараль', 'أدغال ساحلية'],
  ['heath', 'wild-low-bush-plain', '荒原灌木地', 'верещатник', 'أرض خلنجية'],
  ['moor', 'wet-high-moss-plain', '沼泽荒原', 'болотистая пустошь', 'مرج رطب'],
  ['fen', 'lime-grass-marsh', '碱沼', 'низинное болото', 'سبخة عشبية'],
  ['watershed', 'river-drain-basin', '流域', 'водосборный бассейн', 'مستجمع مائي'],
  ['continental shelf', 'shallow-coast-shelf', '大陆架', 'континентальный шельф', 'رف قاري ساحلي'],
  ['rift valley', 'deep-fault-valley', '大裂谷', 'рифтовая долина', 'وادي متصدع'],
  ['fault scarp', 'steep-crack-slope', '断层崖', 'сбросовый уступ', 'جرف صدعي'],
  // Additional iconic landforms & biomes
  ['brook', 'small-clear-stream', '小溪流', 'ручеёк', 'ساقية'],
  ['ravine', 'steep-cut-valley', '沟壑', 'овраг', 'أخدود'],
  ['gulch', 'narrow-wash-valley', '冲沟', 'расщелина', 'شعب ضيق'],
  ['chasm', 'deep-rock-gap', '深壑', 'пропасть', 'هوة صخرية'],
  ['knoll', 'small-round-hill', '圆丘', 'пригорок', 'أكمة'],
  ['crag', 'rough-steep-cliff', '峭壁', 'скала', 'صخرة شاهقة'],
  ['talus', 'loose-slope-rock', '岩堆', 'осыпь', 'حطام منحدر'],
  ['scree', 'fine-slope-stone', '碎石坡', 'каменная осыпь', 'حصى منحدر'],
  ['drumlin', 'oval-glacier-hill', '鼓丘', 'друмлин', 'تل جليدي بيضاوي'],
  ['esker', 'long-glacier-ridge', '蛇形丘', 'оз', 'حيد جليدي'],
  ['kettle lake', 'ice-melt-pond', '冰砾湖', 'ледниковое озеро', 'بحيرة جليدية'],
  ['tarn', 'high-bowl-lake', '冰斗湖', 'горное озеро', 'بحيرة جبلية صغيرة'],
  ['bayou', 'slow-marsh-stream', '缓流河口', 'байу', 'مجرى مستنقعي'],
  ['slough', 'mud-wet-hollow', '泥沼', 'топь', 'وحل مستنقعي'],
  ['salt marsh', 'tide-salt-marsh', '盐沼', 'солёный марш', 'مستنقع ملحي'],
  ['mudflat', 'flat-tide-mud', '泥滩', 'илистая отмель', 'مسطح طيني'],
  ['tidal flat', 'coast-tide-plain', '潮滩', 'приливная отмель', 'سهل مدي'],
  ['barrier island', 'long-coast-sand-island', '障壁岛', 'барьерный остров', 'جزيرة حاجزة'],
  ['barrier reef', 'long-coast-coral-reef', '堡礁', 'барьерный риф', 'حاجز مرجاني'],
  ['coral reef', 'warm-sea-coral-reef', '珊瑚礁', 'коралловый риф', 'شعاب مرجانية'],
  ['sea stack', 'tall-coast-rock-pillar', '海蚀柱', 'кекур', 'مسلة بحرية'],
  ['sea arch', 'coast-wave-rock-arch', '海蚀拱门', 'морская арка', 'قوس بحري'],
  ['sea cave', 'coast-wave-cave', '海蚀洞', 'морская пещера', 'كهف بحري'],
  ['tombolo', 'sand-island-bridge', '连岛沙洲', 'томболо', 'لسان رابط'],
  ['erg', 'great-sand-dune-desert', '沙海', 'эрг', 'عرق رملي'],
  ['hamada', 'bare-rock-desert', '岩漠', 'хамада', 'حمادة صخرية'],
  ['yardang', 'wind-carve-rock-ridge', '雅丹地貌', 'ярданг', 'ياردانغ'],
  ['shield volcano', 'wide-low-volcano', '盾状火山', 'щитовой вулкан', 'بركان درعي'],
  ['stratovolcano', 'tall-layer-volcano', '层状火山', 'стратовулкан', 'بركان طبقي'],
  ['cinder cone', 'steep-ash-volcano', '火山渣锥', 'шлаковый конус', 'مخروط رماد'],
  ['lava dome', 'thick-lava-mound', '熔岩穹丘', 'лавовый купол', 'قبة حمم'],
  ['mud volcano', 'warm-mud-vent', '泥火山', 'грязевой вулкан', 'بركان طيني'],
  ['oceanic trench', 'deep-ocean-trench', '大洋海沟', 'океанический жёлоб', 'خندق محيطي'],
  ['continental slope', 'steep-ocean-slope', '大陆坡', 'континентальный склон', 'منحدر قاري'],
  ['kelp forest', 'cold-sea-kelp-forest', '海藻林', 'лес ламинарии', 'غابة عشب بحري'],
  ['grassland', 'open-grass-plain', '草地', 'лугопастбище', 'أرض عشبية'],
  ['shrubland', 'dry-bush-land', '灌丛', 'кустарниковая степь', 'أرض شجيرية'],
  ['woodland', 'open-tree-forest', '林地', 'редколесье', 'أرض مشجرة'],
  ['boreal forest', 'north-cold-forest', '北方针叶林', 'бореальный лес', 'غابة شمالية'],
  ['temperate forest', 'mild-season-forest', '温带森林', 'умеренный лес', 'غابة معتدلة'],
  ['alpine meadow', 'high-mountain-meadow', '高山草甸', 'альпийский луг', 'مرج ألبي'],
  ['alpine tundra', 'high-mountain-tundra', '高山苔原', 'горная тундра', 'تندرا ألبية'],
  ['arctic tundra', 'north-freeze-tundra', '北极苔原', 'арктическая тундра', 'تندرا قطبية'],
  ['bamboo forest', 'dense-bamboo-forest', '竹林', 'бамбуковый лес', 'غابة خيزران'],
  ['aquifer', 'deep-rock-water-layer', '含水层', 'водоносный горизонт', 'خزان جوفي'],
  ['ice cap', 'dome-mountain-ice', '冰帽', 'ледяная шапка', 'قلنسوة جليدية'],
  ['ice sheet', 'great-land-ice', '冰盖', 'ледниковый щит', 'غطاء جليدي'],
  ['snowfield', 'wide-high-snow-plain', '雪原', 'снежник', 'حقل ثلجي'],
  ['nunatak', 'ice-peak-rock', '冰原岛峰', 'нунатак', 'نوناتاك'],
  ['intertidal zone', 'coast-tide-shore', '潮间带', 'литораль', 'منطقة المد والجزر'],
  ['pelagic zone', 'open-deep-ocean', '远洋带', 'пелагиаль', 'منطقة البحر المفتوح'],
  ['benthic zone', 'deep-ocean-floor', '底栖带', 'бенталь', 'منطقة القاع'],
]

// ============================================================================
// 2. WEATHER, ATMOSPHERE, AND CLIMATE PHENOMENA
// ============================================================================

const WEATHER_BASES: Array<[string, string, string?, string?, string?]> = [
  ['rain', 'rain', '雨', 'дождь', 'مطر'],
  ['snow', 'snow', '雪', 'снег', 'ثلج'],
  ['ice', 'ice', '冰', 'лёд', 'جليد'],
  ['frost', 'frost', '霜', 'иней', 'صقيع'],
  ['hail', 'hail', '冰雹', 'град', 'بَرَد'],
  ['fog', 'fog', '雾', 'туман', 'ضباب'],
  ['mist', 'mist', '薄雾', 'дымка', 'ضباب خفيف'],
  ['cloud', 'cloud', '云', 'облако', 'سحابة'],
  ['wind', 'wind', '风', 'ветер', 'ريح'],
  ['storm', 'storm', '风暴', 'шторм', 'عاصفة'],
  ['thunder', 'thunder', '雷', 'гром', 'رعد'],
  ['lightning', 'lightning', '闪电', 'молния', 'برق'],
  ['flood', 'flood', '洪水', 'наводнение', 'فيضان'],
  ['drought', 'drought', '干旱', 'засуха', 'جفاف'],
  ['dew', 'dew', '露水', 'роса', 'ندى'],
  ['breeze', 'breeze', '微风', 'бриз', 'نسيم'],
  ['shade', 'shade', '阴凉', 'тень', 'ظل'],
  ['sun', 'sun', '太阳', 'солнце', 'شمس'],
  ['climate', 'climate', '气候', 'климат', 'مناخ'],
  ['season', 'season', '季节', 'сезон', 'موسم'],
  ['weather', 'weather', '天气', 'погода', 'طقس'],
  ['atmosphere', 'atmosphere', '大气层', 'атмосфера', 'غلاف جوي'],
  ['haze', 'haze', '霾', 'мгла', 'غبار جوي'],
  ['glaze', 'glaze', '雨凇', 'гололёд', 'جليد شفاف'],
  ['tornado', 'tornado', '龙卷风', 'смерч', 'إعصار قمعي'],
  ['aurora', 'aurora', '极光', 'полярное сияние', 'شفق قطبي'],
]

const CURATED_WEATHER: Array<[string, string, string?, string?, string?]> = [
  ['rainbow', 'rain-bow', '彩虹', 'радуга', 'قوس قزح'],
  ['gale', 'strong-sea-wind', '大风', 'штормовой ветер', 'ريح عاتية'],
  ['gust', 'sudden-sharp-wind', '阵风', 'порыв ветра', 'هبة ريح'],
  ['drizzle', 'fine-light-rain', '毛毛雨', 'морось', 'رذاذ'],
  ['downpour', 'heavy-pour-rain', '倾盆大雨', 'ливень', 'وابل مطر'],
  ['shower', 'brief-fall-rain', '阵雨', 'кратковременный дождь', 'زخة مطر'],
  ['cloudburst', 'sudden-heavy-rain', '骤雨', 'внезапный ливень', 'انهمار مفاجئ'],
  ['sleet', 'rain-ice-mix', '雨夹雪', 'мокрый снег', 'مطر متجمد'],
  ['slush', 'wet-melt-snow', '雪泥', 'слякоть', 'ثلج ذائب'],
  ['freezing rain', 'freeze-glaze-rain', '冻雨', 'ледяной дождь', 'مطر جليدي'],
  ['blizzard', 'fierce-wind-snow', '暴风雪', 'метель', 'عاصفة ثلجية'],
  ['snowstorm', 'heavy-snow-storm', '雪暴', 'снежная буря', 'عاصفة ثلج'],
  ['sandstorm', 'wind-sand-storm', '沙暴', 'песчаная буря', 'عاصفة رملية'],
  ['dust storm', 'wind-dust-storm', '沙尘暴', 'пыльная буря', 'عاصفة ترابية'],
  ['thunderstorm', 'thunder-lightning-storm', '雷暴', 'гроза', 'عاصفة رعدية'],
  ['supercell', 'spin-giant-thunder-storm', '超级单体风暴', 'суперъячейка', 'خلية رعدية فائقة'],
  ['squall', 'sudden-fierce-storm', '飑', 'шквал', 'زوبعة مفاجئة'],
  ['waterspout', 'sea-spin-funnel-wind', '水龙卷', 'водяной смерч', 'عمود مائي'],
  ['whirlwind', 'spin-air-column', '旋风', 'вихрь', 'دوامة هوائية'],
  ['dust devil', 'warm-spin-dust-wind', '尘卷风', 'пыльный вихрь', 'عفريت غبار'],
  ['cyclone', 'giant-spin-storm', '气旋', 'циклон', 'إعصار'],
  ['hurricane', 'warm-ocean-spin-storm', '飓风', 'ураган', 'إعصار استوائي'],
  ['typhoon', 'west-ocean-spin-storm', '台风', 'тайфун', 'تايفون'],
  ['monsoon', 'season-rain-wind', '季风', 'муссон', 'رياح موسمية'],
  ['trade wind', 'steady-tropical-wind', '信风', 'пассат', 'رياح تجارية'],
  ['jet stream', 'fast-high-air-stream', '急流', 'струйное течение', 'تيار نفاث'],
  ['foehn', 'warm-dry-slope-wind', '焚风', 'фён', 'رياح فوهن'],
  ['chinook', 'warm-snow-melt-wind', '钦诺克风', 'чинук', 'رياح شينوك'],
  ['katabatic wind', 'cold-sink-slope-wind', '下降风', 'катабатический ветер', 'ريح هابطة'],
  ['sea breeze', 'cool-sea-land-breeze', '海风', 'морской бриз', 'نسيم البحر'],
  ['land breeze', 'night-land-sea-breeze', '陆风', 'береговой бриз', 'نسيم البر'],
  ['heatwave', 'long-high-heat-wave', '热浪', 'волна жары', 'موجة حر'],
  ['cold snap', 'sudden-bitter-cold-wave', '寒潮骤冷', 'резкое похолодание', 'موجة برد مفاجئة'],
  ['freeze', 'hard-cold-ice-weather', '冰冻', 'заморозок', 'تجمّد'],
  ['thaw', 'warm-ice-melt-weather', '解冻', 'оттепель', 'ذوبان الجليد'],
  ['hoarfrost', 'white-needle-frost', '白霜', 'изморозь', 'صقيع أبيض'],
  ['rime', 'wind-freeze-fog-ice', '雾凇', 'налёт инея', 'صقيع ضبابي'],
  ['icicle', 'hang-freeze-ice-spike', '冰柱', 'сосулька', 'متدلي جليدي'],
  ['avalanche', 'fast-mountain-snow-slide', '雪崩', 'лавина', 'انهيار ثلجي'],
  ['smog', 'smoke-fog-haze', '烟雾', 'смог', 'ضباب دخاني'],
  ['cumulus', 'heap-white-cloud', '积云', 'кучевое облако', 'سحاب ركامي'],
  ['stratus', 'flat-low-layer-cloud', '层云', 'слоистое облако', 'سحاب طبقي'],
  ['cirrus', 'high-thin-ice-cloud', '卷云', 'перистое облако', 'سحاب سمحاقي'],
  ['nimbus', 'dark-rain-cloud', '雨云', 'дождевое облако', 'سحاب ممطر'],
  ['cumulonimbus', 'tall-thunder-storm-cloud', '积雨云', 'кучево-дождевое облако', 'سحاب ركامي مزني'],
  ['anvil cloud', 'flat-top-storm-cloud', '砧状云', 'облако-наковальня', 'سحابة سندانية'],
  ['halo', 'ice-sky-light-ring', '晕', 'гало', 'هالة ضوئية'],
  ['sundog', 'twin-side-sun-glow', '幻日', 'паргелий', 'شمس كاذبة'],
  ['mirage', 'heat-bend-light-image', '海市蜃楼', 'мираж', 'سراب'],
  ['zodiacal light', 'faint-dust-sky-glow', '黄道光', 'зодиакальный свет', 'ضوء بروجي'],
  ['airglow', 'faint-night-sky-glow', '气辉', 'свечение атмосферы', 'توهج جوي'],
  ['ball lightning', 'float-glow-lightning-ball', '球状闪电', 'шаровая молния', 'برق كروي'],
  ['sheet lightning', 'wide-cloud-flash-lightning', '片状闪电', 'плоская молния', 'برق صفائحي'],
  ['heat lightning', 'far-silent-storm-flash', '热闪电', 'зарница', 'برق صامت'],
  ['microburst', 'sharp-sink-wind-burst', '微下击暴流', 'микропорыв', 'اندفاع هوائي هابط'],
  ['derecho', 'long-straight-wind-storm', '德雷科风暴', 'деречо', 'عاصفة ديريتشو'],
  ['weather front', 'air-mass-border-front', '锋面', 'атмосферный фронт', 'جبهة هوائية'],
  ['cold front', 'cold-air-push-front', '冷锋', 'холодный фронт', 'جبهة باردة'],
  ['warm front', 'warm-air-rise-front', '暖锋', 'тёплый фронт', 'جبهة دافئة'],
  ['inversion', 'warm-cap-air-layer', '逆温层', 'температурная инверсия', 'انقلاب حراري'],
  ['el nino', 'warm-east-ocean-cycle', '厄尔尼诺', 'Эль-Ниньо', 'النينيو'],
  ['la nina', 'cool-east-ocean-cycle', '拉尼娜', 'Ла-Нинья', 'لا نينيا'],
  ['humidity', 'air-water-vapor-level', '湿度', 'влажность', 'رطوبة'],
  ['barometric pressure', 'air-column-weight-force', '气压', 'атмосферное давление', 'ضغط جوي'],
  // Additional iconic weather phenomena
  ['altocumulus', 'middle-heap-cloud', '高积云', 'высококучевое облако', 'ركام متوسط'],
  ['altostratus', 'middle-layer-cloud', '高层云', 'высокослоистое облако', 'طبق متوسط'],
  ['cirrocumulus', 'high-ripple-ice-cloud', '卷积云', 'перисто-кучевое облако', 'سمحاق ركامي'],
  ['cirrostratus', 'high-thin-veil-cloud', '卷层云', 'перисто-слоистое облако', 'سمحاق طبقي'],
  ['stratocumulus', 'low-roll-layer-cloud', '层积云', 'слоисто-кучевое облако', 'ركام طبقي'],
  ['nimbostratus', 'thick-steady-rain-cloud', '雨层云', 'слоисто-дождевое облако', 'طبقي مزني'],
  ['lenticular cloud', 'lens-mountain-wave-cloud', '荚状云', 'лентикулярное облако', 'سحابة عدسية'],
  ['mammatus cloud', 'hang-sac-storm-cloud', '乳状云', 'вымеобразное облако', 'سحاب ماماتوس'],
  ['noctilucent cloud', 'high-night-shine-cloud', '夜光云', 'серебристые облака', 'سحب مضيئة ليلاً'],
  ['shelf cloud', 'low-wedge-front-cloud', '弧状云', 'шкваловый ворот', 'سحابة رفية'],
  ['wall cloud', 'low-spin-storm-cloud', '墙云', 'стеновое облако', 'سحابة جدارية'],
  ['funnel cloud', 'hang-spin-cloud-cone', '漏斗云', 'воронкообразное облако', 'سحابة قمعية'],
  ['virga', 'dry-air-fade-rain', '幡状云雨', 'вирга', 'فيرغا'],
  ['graupel', 'soft-frost-snow-pellet', '霰', 'снежная крупа', 'برد ناعم'],
  ['diamond dust', 'fine-clear-sky-ice', '钻石尘', 'алмазная пыль', 'غبار ماسي جليدي'],
  ['black ice', 'clear-thin-road-ice', '黑冰', 'чёрный лёд', 'جليد أسود'],
  ['ice storm', 'heavy-freeze-glaze-storm', '冰暴', 'ледяной шторм', 'عاصفة جليدية'],
  ['hailstorm', 'heavy-ice-hail-storm', '冰雹暴', 'градовая буря', 'عاصفة برد'],
  ['windstorm', 'fierce-dry-wind-storm', '狂风暴', 'ветровая буря', 'عاصفة رياح'],
  ['anticyclone', 'high-calm-spin-air', '反气旋', 'антициклон', 'مرتفع جوي'],
  ['tropical storm', 'warm-sea-wind-storm', '热带风暴', 'тропический шторм', 'عاصفة مدارية'],
  ['polar vortex', 'cold-pole_axis-spin-wind', '极地涡旋', 'полярный вихрь', 'دوامة قطبية'],
  ['anabatic wind', 'warm-rise-slope-wind', '上坡风', 'анабатический ветер', 'ريح صاعدة'],
  ['mountain breeze', 'night-cold-mountain-breeze', '山风', 'горный ветер', 'نسيم الجبل'],
  ['valley breeze', 'day-warm-valley-breeze', '谷风', 'долинный ветер', 'نسيم الوادي'],
  ['occluded front', 'merge-cold-warm-front', '锢囚锋', 'фронт окклюзии', 'جبهة مقفلة'],
  ['stationary front', 'calm-air-border-front', '静止锋', 'стационарный фронт', 'جبهة ثابتة'],
  ['storm surge', 'storm-push-sea-wave', '风暴潮', 'штормовой нагон', 'عرام العواصف'],
  ['flash flood', 'sudden-fast-rain-flood', '山洪', 'внезапный паводок', 'سيل مفاجئ'],
  ['cold wave', 'wide-deep-cold-air', '寒潮', 'волна холода', 'موجة صقيع'],
  ['wind chill', 'wind-cold-feel-air', '风寒效应', 'ветро-холодовой индекс', 'برودة الرياح'],
  ['dew point', 'vapor-dew-cool-mark', '露点', 'точка росы', 'نقطة الندى'],
  ['overcast', 'full-gray-cloud-sky', '阴天', 'пасмурно', 'غائم كلياً'],
  ['moonbow', 'night-moon-rain-arc', '月虹', 'лунная радуга', 'قوس قمر'],
  ['green flash', 'horizon-sun-green-flash', '绿闪', 'зелёный луч', 'وميض أخضر'],
  ['crepuscular ray', 'cloud-gap-sun-ray', '耶稣光', 'сумеречные лучи', 'أشعة شفقية'],
]

// ============================================================================
// 3. COLORS, SHADES, AND PIGMENTS
// ============================================================================

const COLOR_BASES: Array<[string, string, string?, string?, string?]> = [
  ['white', 'white', '白色', 'белый', 'أبيض'],
  ['black', 'black', '黑色', 'чёрный', 'أسود'],
  ['red', 'red', '红色', 'красный', 'أحمر'],
  ['orange', 'orange', '橙色', 'оранжевый', 'برتقالي'],
  ['yellow', 'yellow', '黄色', 'жёлтый', 'أصفر'],
  ['green', 'green', '绿色', 'зелёный', 'أخضر'],
  ['blue', 'blue', '蓝色', 'синий', 'أزرق'],
  ['purple', 'purple', '紫色', 'фиолетовый', 'أرجواني'],
  ['pink', 'pink', '粉色', 'розовый', 'وردي'],
  ['brown', 'brown', '棕色', 'коричневый', 'بني'],
  ['gray', 'gray', '灰色', 'серый', 'رمادي'],
  ['gold', 'gold', '金色', 'золотой', 'ذهبي'],
  ['silver', 'silver', '银色', 'серебряный', 'فضي'],
  ['bronze', 'bronze', '古铜色', 'бронзовый', 'برونزي'],
  ['copper', 'copper', '铜色', 'медный', 'نحاسي'],
  ['amber', 'amber', '琥珀色', 'янтарный', 'كهرماني'],
  ['olive', 'olive', '橄榄色', 'оливковый', 'زيتوني'],
  ['rose', 'rose', '玫瑰色', 'роза', 'وردي داكن'],
  ['cream', 'cream', '奶油色', 'кремовый', 'كريمي'],
]

const CURATED_COLORS: Array<[string, string, string?, string?, string?]> = [
  ['ivory', 'warm-bone-white', '象牙白', 'слоновая кость', 'عاجي'],
  ['crimson', 'deep-blood-red', '深红', 'малиновый', 'قرمزي'],
  ['scarlet', 'bright-flame-red', '猩红', 'алый', 'قرمزي فاقع'],
  ['vermilion', 'vivid-orange-red', '朱红', 'киноварь', 'زنجفري'],
  ['ruby', 'rich-gem-red', '宝石红', 'рубиновый', 'ياقوتي'],
  ['carmine', 'pure-vivid-red', '胭脂红', 'кармин', 'قرمزي ناصع'],
  ['burgundy', 'dark-wine-red', '勃艮第红', 'бордовый', 'خمري'],
  ['maroon', 'dark-brown-red', '栗红', 'тёмно-бордовый', 'كستنائي محمر'],
  ['garnet', 'deep-dark-red', '石榴红', 'гранатовый', 'عقيقي أحمر'],
  ['rust', 'rust-brown-red', '铁锈红', 'ржавый', 'صدئي'],
  ['terracotta', 'bake-clay-orange', '陶土红', 'терракотовый', 'فخاري'],
  ['coral', 'coral-orange-pink', '珊瑚色', 'коралловый', 'مرجاني'],
  ['salmon', 'salmon-pink-orange', '三文鱼粉', 'лососёвый', 'سلموني'],
  ['peach', 'peach-pale-orange', '桃色', 'персиковый', 'خوخي'],
  ['apricot', 'soft-fruit-orange', '杏色', 'абрикосовый', 'مشمشي'],
  ['tangerine', 'vivid-citrus-orange', '橘红', 'мандариновый', 'يوسفي'],
  ['ochre', 'earth-yellow-brown', '赭石色', 'охра', 'مغري'],
  ['saffron', 'rich-spice-yellow', '藏红花黄', 'шафрановый', 'زعفراني'],
  ['mustard', 'dark-spice-yellow', '芥末黄', 'горчичный', 'خردلي'],
  ['lemon', 'lemon-bright-yellow', '柠檬黄', 'лимонный', 'ليموني'],
  ['canary', 'pure-bright-yellow', '金丝雀黄', 'канареечный', 'كناري'],
  ['chartreuse', 'vivid-yellow-green', '黄绿色', 'шартрез', 'أخضر مصفر'],
  ['lime', 'lime_fruit-bright-green', '青柠绿', 'лаймовый', 'ليموني أخضر'],
  ['jade', 'smooth-gem-green', '翡翠绿', 'нефритовый', 'يشمي'],
  ['emerald', 'vivid-gem-green', '祖母绿', 'изумрудный', 'زمردي'],
  ['mint', 'mint-pale-green', '薄荷绿', 'мятный', 'نعناعي'],
  ['sage', 'sage_herb-gray-green', '鼠尾草绿', 'шалфейный', 'مريمي'],
  ['moss', 'moss-earth-green', '苔藓绿', 'мшистый', 'طحلبي'],
  ['forest green', 'deep-forest-green', '森林绿', 'лесной зелёный', 'أخضر غابات'],
  ['pine green', 'dark-pine-green', '松绿', 'сосновый зелёный', 'أخضر صنوبري'],
  ['teal', 'deep-blue-green', '青色', 'бирюзово-синий', 'أزرق مخضر داكن'],
  ['turquoise', 'bright-sea-blue-green', '绿松石色', 'бирюзовый', 'فيروزي'],
  ['cyan', 'pure-bright-blue-green', '青蓝', 'циан', 'سماوي مخضر'],
  ['aqua', 'clear-water-blue-green', '水蓝', 'аква', 'مائي'],
  ['cerulean', 'clear-sky-blue', '天蓝色', 'церулеум', 'سماوي صافٍ'],
  ['azure', 'bright-sky-blue', '蔚蓝', 'лазурный', 'لازوردي'],
  ['cobalt', 'vivid-deep-blue', '钴蓝', 'кобальтовый', 'كوبالتي'],
  ['sapphire', 'rich-gem-blue', '蓝宝石色', 'сапфировый', 'ياقوتي أزرق'],
  ['indigo', 'deep-purple-blue', '靛蓝', 'индиго', 'نيلي'],
  ['navy', 'dark-navy-blue', '藏青', 'тёмно-синий', 'كحلي'],
  ['ultramarine', 'pure-deep-sea-blue', '群青', 'ультрамарин', 'أزرق بحري فاقع'],
  ['periwinkle', 'pale-purple-blue', '长春花蓝', 'барвинковый', 'أزرق بنفسجي فاتح'],
  ['lavender', 'pale-flower-purple', '薰衣草紫', 'лавандовый', 'خزامي'],
  ['lilac', 'soft-pink-purple', '丁香紫', 'сиреневый', 'ليلكي'],
  ['violet', 'pure-blue-purple', '紫罗兰色', 'фиалковый', 'بنفسجي'],
  ['amethyst', 'clear-gem-purple', '紫水晶色', 'аметистовый', 'جمشتي'],
  ['plum', 'dark-fruit-purple', '李子紫', 'сливовый', 'برقوقي'],
  ['magenta', 'vivid-red-purple', '洋红', 'пурпурный', 'أرجواني محمر'],
  ['fuchsia', 'bright-pink-purple', '品红', 'фуксия', 'فوشي'],
  ['mauve', 'pale-gray-purple', '淡紫红', 'лиловый', 'موف'],
  ['beige', 'pale-sand-brown', '米色', 'бежевый', 'بيج'],
  ['tan', 'warm-light-brown', '棕褐色', 'рыжевато-коричневый', 'أسمر فاتح'],
  ['khaki', 'dry-dust-yellow-brown', '卡其色', 'хаки', 'كاكي'],
  ['sand', 'sand-pale-yellow', '沙色', 'песочный', 'رملي'],
  ['buff', 'soft-cream-yellow-brown', '浅黄褐', 'буйволовый', 'أصفر جلدي'],
  ['taupe', 'warm-gray-brown', '灰褐色', 'серо-коричневый', 'رمادي بني'],
  ['umber', 'deep-earth-brown', '棕土色', 'умбра', 'بني ترابي داكن'],
  ['sienna', 'warm-red-earth-brown', '赭红棕', 'сиена', 'بني محمر'],
  ['chestnut', 'rich-nut-red-brown', '栗色', 'каштановый', 'كستنائي'],
  ['mahogany', 'deep-wood-red-brown', '红木色', 'красное дерево', 'ماهوجني'],
  ['chocolate', 'chocolate-dark-brown', '巧克力色', 'шоколадный', 'شوكولاتي'],
  ['sepia', 'dark-ink-brown', '深褐色', 'сепия', 'بني داكن قديم'],
  ['charcoal', 'charcoal-dark-gray', '炭灰', 'угольно-серый', 'فحمي'],
  ['slate', 'blue-stone-gray', '石板灰', 'сланцевый', 'أردوازي'],
  ['ash', 'ash-pale-gray', '灰白', 'пепельный', 'رمادي رماد'],
  ['pearl', 'pearl-shine-white', '珍珠白', 'жемчужный', 'لؤلؤي'],
  ['ebony', 'deep-wood-black', '乌木黑', 'эбеновый', 'أبنوسي'],
  ['jet', 'jet-shine-black', '墨黑', 'гагатовый', 'أسود حالك'],
  ['obsidian', 'glass-lava-black', '黑曜黑', 'обсидиановый', 'سبجي أسود'],
  ['snow white', 'snow-pure-white', '雪白', 'белоснежный', 'أبيض ثلجي'],
  ['chalk white', 'chalk-dull-white', '粉笔白', 'меловой белый', 'أبيض طباشيري'],
  ['milk white', 'milk-soft-white', '乳白', 'молочно-белый', 'أبيض حليبي'],
  ['bone white', 'bone-pale-white', '骨白', 'костяной белый', 'أبيض عظمي'],
  // Additional rich descriptive colors & pigments
  ['blood red', 'blood-red', '血红', 'кроваво-красный', 'أحمر دموي'],
  ['brick red', 'brick-red', '砖红', 'кирпично-красный', 'أحمر طوبي'],
  ['wine red', 'wine-red', '酒红', 'винно-красный', 'أحمر نبيذي'],
  ['cherry red', 'bright-berry-red', '樱桃红', 'вишнёвый', 'كرزي'],
  ['burnt orange', 'dark-burn-orange', '焦橙', 'жжёный оранжевый', 'برتقالي محروق'],
  ['flame orange', 'flame-orange', '火焰橙', 'огненно-оранжевый', 'برتقالي لهبي'],
  ['honey yellow', 'honey-yellow', '蜂蜜黄', 'медовый', 'عسلي'],
  ['butter yellow', 'butter-yellow', '黄油黄', 'сливочно-жёлтый', 'أصفر زبدي'],
  ['straw yellow', 'straw-yellow', '稻草黄', 'соломенный', 'قشي'],
  ['wheat', 'wheat-pale-yellow', '麦色', 'пшеничный', 'قمحي'],
  ['flax', 'flax-pale-yellow', '亚麻色', 'льняной', 'كتاني'],
  ['linen', 'linen-warm-white', '亚麻白', 'цвет льна', 'أبيض كتاني'],
  ['ecru', 'raw-linen-white', '本白', 'экрю', 'بيج طبيعي'],
  ['celadon', 'pale-gem-gray-green', '青瓷绿', 'селадон', 'أخضر خزفي'],
  ['sea green', 'sea-green', '海绿', 'цвет морской волны', 'أخضر بحري'],
  ['grass green', 'grass-green', '草绿', 'травяно-зелёный', 'أخضر عشبي'],
  ['leaf green', 'leaf-green', '叶绿', 'лиственно-зелёный', 'أخضر ورقي'],
  ['apple green', 'apple-green', '苹果绿', 'яблочно-зелёный', 'أخضر تفاحي'],
  ['fern green', 'fern-green', '蕨绿', 'папоротниково-зелёный', 'أخضر سرخسي'],
  ['pea green', 'pea-green', '豌豆绿', 'горохово-зелёный', 'أخضر بازلائي'],
  ['sky blue', 'sky-blue', '天空蓝', 'небесно-голубой', 'أزرق سماوي'],
  ['ice blue', 'ice-blue', '冰蓝', 'ледяной синий', 'أزرق جليدي'],
  ['ocean blue', 'ocean-blue', '海洋蓝', 'океанический синий', 'أزرق محيطي'],
  ['midnight blue', 'night-dark-blue', '午夜蓝', 'полуночно-синий', 'أزرق منتصف الليل'],
  ['peacock blue', 'peacock-blue', '孔雀蓝', 'павлиний синий', 'أزرق طاووسي'],
  ['grape purple', 'grape-purple', '葡萄紫', 'виноградный', 'عنبي'],
  ['orchid', 'bright-petal-purple', '兰花紫', 'орхидейный', 'أوركيدي'],
  ['blush pink', 'blush-pink', '腮红粉', 'румяно-розовый', 'وردي خجول'],
  ['shell pink', 'shell-pink', '贝壳粉', 'ракушечно-розовый', 'وردي صدفي'],
  ['coffee brown', 'coffee-brown', '咖啡棕', 'кофейный', 'بني قهوي'],
  ['bark brown', 'bark-brown', '树皮棕', 'цвет коры', 'بني لحائي'],
  ['smoke gray', 'smoke-gray', '烟灰', 'дымчато-серый', 'رمادي دخاني'],
  ['dove gray', 'dove-gray', '鸽灰', 'голубино-серый', 'رمادي حمامي'],
  ['lead gray', 'lead_metal-gray', '铅灰', 'свинцово-серый', 'رمادي رصاصي'],
  ['coal black', 'coal-black', '煤黑', 'угольно-чёрный', 'أسود فحمي'],
  ['pitch black', 'pitch_tar-black', '漆黑', 'смоляно-чёрный', 'أسود قاري'],
  ['raven black', 'raven-black', '鸦黑', 'вороново крыло', 'أسود غرابي'],
  ['frost white', 'frost-white', '霜白', 'морозно-белый', 'أبيض صقيعي'],
]

// ============================================================================
// 4. GEOMETRIC SHAPES, CURVES, SOLIDS, AND PATTERNS
// ============================================================================

const SHAPE_BASES: Array<[string, string, string?, string?, string?]> = [
  ['circle', 'circle', '圆', 'круг', 'دائرة'],
  ['square', 'square', '正方形', 'квадрат', 'مربع'],
  ['line', 'line', '直线', 'линия', 'خط'],
  ['point', 'point', '点', 'точка', 'نقطة'],
  ['curve', 'curve', '曲线', 'кривая', 'منحنى'],
  ['angle', 'angle', '角', 'угол', 'زاوية'],
  ['arc', 'arc', '弧', 'дуга', 'قوس'],
  ['ring', 'ring', '环', 'кольцо', 'حلقة'],
  ['disk', 'disk', '圆盘', 'диск', 'قرص'],
  ['ball', 'ball', '球体', 'шар', 'كرة'],
  ['sphere', 'sphere', '球面', 'сфера', 'كرة هندسية'],
  ['cube', 'cube', '立方体', 'куб', 'مكعب'],
  ['cone', 'cone', '圆锥', 'конус', 'مخروط'],
  ['prism', 'prism', '棱柱', 'призма', 'منشور'],
  ['column', 'column', '圆柱', 'колонна', 'عمود'],
  ['arch', 'arch', '拱形', 'арка', 'قنطرة'],
  ['dome', 'dome', '穹顶', 'купол', 'قبة'],
  ['spiral', 'spiral', '螺线', 'спираль', 'حلزون'],
  ['wave', 'wave', '波浪线', 'волна', 'موجة'],
  ['star', 'star', '星形', 'звезда', 'نجمة'],
  ['cross', 'cross', '十字形', 'крест', 'صليب'],
  ['wedge', 'wedge', '楔形', 'клин', 'إسفين'],
  ['hook', 'hook', '钩形', 'крюк', 'خطاف'],
  ['loop', 'loop', '环形扣', 'петля', 'عروة'],
  ['knot', 'knot', '纽结', 'узел', 'عقدة'],
  ['grid', 'grid', '网格', 'сетка', 'شبكة مربعات'],
  ['mesh', 'mesh', '网面', 'ячеистая сеть', 'شبكة'],
  ['net', 'net', '展开图网', 'развёртка', 'شبكة هندسية'],
  ['band', 'band', '带形', 'полоса', 'شريط'],
  ['stripe', 'stripe', '条纹', 'полоска', 'خط ملون'],
  ['spot', 'spot', '斑点', 'пятно', 'بقعة'],
  ['edge', 'edge', '棱边', 'ребро', 'حافة'],
  ['corner', 'corner', '角隅', 'угол', 'ركن'],
  ['face', 'face', '面', 'грань', 'وجه'],
  ['surface', 'surface', '曲面', 'поверхность', 'سطح'],
  ['plane', 'plane', '平面', 'плоскость', 'مستوى'],
  ['triangle', 'triangle', '三角形', 'треугольник', 'مثلث'],
  ['rectangle', 'rectangle', '矩形', 'прямоугольник', 'مستطيل'],
  ['kite', 'kite', '筝形', 'дельтоид', 'طائرة ورقية'],
  ['crescent', 'crescent', '新月形', 'полумесяц', 'هلال'],
  ['oval', 'oval', '卵形', 'овал', 'بيضاوي'],
  ['ellipse', 'ellipse', '椭圆', 'эллипс', 'قطع ناقص'],
  ['lens', 'lens', '透镜形', 'линза', 'عدسة'],
  ['sector', 'sector', '扇形', 'сектор', 'قطاع دائري'],
  ['segment', 'segment', '弓形线段', 'сегмент', 'قطعة'],
  ['cylinder', 'cylinder', '圆柱体', 'цилиндр', 'أسطوانة'],
  ['funnel', 'funnel', '漏斗形', 'воронка', 'قمع'],
  ['pyramid', 'pyramid', '棱锥', 'пирамида', 'هرم'],
  ['maze', 'maze', '迷宫', 'лабиринт', 'متاهة'],
]

const CURATED_SHAPES: Array<[string, string, string?, string?, string?]> = [
  ['rhombus', 'slant-equal-square', '菱形', 'ромб', 'معين'],
  ['parallelogram', 'slant-pair-rectangle', '平行四边形', 'параллелограмм', 'متوازي أضلاع'],
  ['trapezoid', 'one-pair-flat-shape', '梯形', 'трапеция', 'شبه منحرف'],
  ['pentagon', 'five-side-shape', '五边形', 'пятиугольник', 'خماسي'],
  ['hexagon', 'six-side-shape', '六边形', 'шестиугольник', 'سداسي'],
  ['heptagon', 'seven-side-shape', '七边形', 'семиугольник', 'سباعي'],
  ['octagon', 'eight-side-shape', '八边形', 'восьмиугольник', 'ثماني'],
  ['nonagon', 'nine-side-shape', '九边形', 'девятиугольник', 'تساعي'],
  ['decagon', 'ten-side-shape', '十边形', 'десятиугольник', 'عشاري'],
  ['polygon', 'many-side-shape', '多边形', 'многоугольник', 'مضلع'],
  ['semicircle', 'half-circle', '半圆', 'полукруг', 'نصف دائرة'],
  ['annulus', 'flat-ring-disk', '圆环', 'кольцо плоское', 'حلقة دائرية'],
  ['parabola', 'open-cup-curve', '抛物线', 'парабола', 'قطع مكافئ'],
  ['hyperbola', 'twin-open-curve', '双曲线', 'гипербола', 'قطع زائد'],
  ['helix', 'rise-coil-spiral', '螺旋线', 'винтовая линия', 'لولب ثلاثي'],
  ['catenary', 'hang-chain-curve', '悬链线', 'цепная линия', 'منحنى السلسلة'],
  ['cycloid', 'roll-wheel-curve', '摆线', 'циклоида', 'دويري'],
  ['cardioid', 'heart-loop-curve', '心形线', 'кардиоида', 'منحنى قلبي'],
  ['lemniscate', 'eight-loop-curve', '双纽线', 'лемниската', 'منحنى ليمينسكيت'],
  ['sinusoid', 'smooth-cycle-wave', '正弦曲线', 'синусоида', 'منحنى جيبي'],
  ['spline', 'smooth-bend-curve', '样条曲线', 'сплайн', 'منحنى سلاين'],
  ['fractal', 'self-repeat-shape', '分形', 'фрактал', 'كسرية هندسية'],
  ['torus', 'hollow-ring-solid', '环面', 'тор', 'طارة'],
  ['tetrahedron', 'four-face-solid', '四面体', 'тетраэдр', 'رباعي الوجوه'],
  ['octahedron', 'eight-face-solid', '八面体', 'октаэдр', 'ثماني الوجوه'],
  ['dodecahedron', 'twelve-face-solid', '十二面体', 'додекаэдр', 'اثنا عشري الوجوه'],
  ['icosahedron', 'many-triangle-solid', '二十面体', 'икосаэдр', 'عشروني الوجوه'],
  ['polyhedron', 'many-face-solid', '多面体', 'многогранник', 'متعدد الوجوه'],
  ['cuboid', 'box-rectangle-solid', '长方体', 'прямоугольный параллелепипед', 'متوازي مستطيلات'],
  ['ellipsoid', 'stretch-egg-sphere', '椭球体', 'эллипсоид', 'مجسم إهليلجي'],
  ['hemisphere', 'half-sphere', '半球体', 'полусфера', 'نصف كرة'],
  ['frustum', 'cut-top-cone', '截头锥体', 'усечённый конус', 'جذع مخروط'],
  ['mobius strip', 'one-side-twist-strip', '莫比乌斯带', 'лента Мёбиуса', 'شريط موبيوس'],
  ['klein bottle', 'one-side-loop-surface', '克莱因瓶', 'бутылка Клейна', 'زجاجة كلاين'],
  ['tesseract', 'four-axis-cube', '超立方体', 'тессеракт', 'تيسيراكت'],
  ['hypercube', 'high-axis-cube', '多维立方体', 'гиперкуб', 'مكعب فائق'],
  ['simplex', 'base-point-solid', '单纯形', 'симплекс', 'مبسط هندسي'],
  ['lattice', 'regular-point-grid', '晶格点阵', 'решётка', 'شبكة بلورية'],
  ['tessellation', 'tight-fit-tile-grid', '密铺镶嵌', 'замощение', 'تبليط هندسي'],
  ['chevron', 'angle-stripe-pattern', '人字纹', 'шеврон', 'نقش شيفرون'],
  ['zigzag', 'sharp-turn-line', '锯齿线', 'зигзаг', 'خط متعرج'],
  ['checkered', 'chess-square-pattern', '棋盘格', 'клетчатый узор', 'مربعات شطرنج'],
  ['plaid', 'cross-stripe-pattern', '格纹', 'шотландка', 'نقش مربعات'],
  ['polka dot', 'round-dot-pattern', '波点', 'горошек', 'نقاط بولكا'],
  ['honeycomb', 'six-cell-grid', '蜂巢格', 'соты', 'خلية نحل'],
  ['labyrinth', 'single-path-maze', '单径迷宫', 'лабиринт однопутный', 'متاهة أحادية'],
  ['vortex', 'spin-funnel-swirl', '涡旋形', 'вихревая форма', 'دوامة شكلية'],
  ['diamond shape', 'point-four-side-shape', '菱形块', 'ромб-фигура', 'شكل معين'],
  ['heart shape', 'twin-curve-heart-shape', '心形', 'сердцевидная форма', 'شكل قلب'],
  ['teardrop', 'point-round-drop', '泪滴形', 'каплевидная форма', 'شكل دمعة'],
  ['trefoil', 'three-leaf-shape', '三叶形', 'трилистник', 'ثلاثي الوريقات'],
  ['quatrefoil', 'four-leaf-shape', '四叶形', 'четырёхлистник', 'رباعي الوريقات'],
  ['pentagram', 'five-point-star', '五角星', 'пентаграмма', 'نجمة خماسية'],
  ['hexagram', 'six-point-star', '六角星', 'гексаграмма', 'نجمة سداسية'],
  // Additional fundamental geometric forms
  ['quadrilateral', 'four-side-shape', '四边形', 'четырёхугольник', 'رباعي أضلاع'],
  ['hendecagon', 'eleven-side-shape', '十一边形', 'одиннадцатиугольник', 'أحادي عشري'],
  ['dodecagon', 'twelve-side-shape', '十二边形', 'двенадцатиугольник', 'اثنا عشري أضلاع'],
  ['hexahedron', 'six-face-solid', '六面体', 'гексаэдр', 'سداسي الوجوه'],
  ['octagram', 'eight-point-star', '八角星', 'октаграмма', 'نجمة ثمانية'],
  ['equilateral triangle', 'equal-side-triangle', '等边三角形', 'равносторонний треугольник', 'مثلث متساوي الأضلاع'],
  ['isosceles triangle', 'pair-equal-triangle', '等腰三角形', 'равнобедренный треугольник', 'مثلث متساوي الساقين'],
  ['scalene triangle', 'rough-side-triangle', '不等边三角形', 'разносторонний треугольник', 'مثلث مختلف الأضلاع'],
  ['right triangle', 'square-angle-triangle', '直角三角形', 'прямоугольный треугольник', 'مثلث قائم الزاوية'],
  ['acute triangle', 'sharp-angle-triangle', '锐角三角形', 'остроугольный треугольник', 'مثلث حاد الزوايا'],
  ['obtuse triangle', 'wide-angle-triangle', '钝角三角形', 'тупоугольный треугольник', 'مثلث منفرج الزاوية'],
  ['right angle', 'square-corner-angle', '直角', 'прямой угол', 'زاوية قائمة'],
  ['acute angle', 'sharp-small-angle', '锐角', 'острый угол', 'زاوية حادة'],
  ['obtuse angle', 'wide-open-angle', '钝角', 'тупой угол', 'زاوية منفرجة'],
  ['straight angle', 'half-turn-angle', '平角', 'развёрнутый угол', 'زاوية مستقيمة'],
  ['antiprism', 'twist-base-prism', '反棱柱', 'антипризма', 'منشور مضاد'],
  ['bipyramid', 'twin-base-apex-solid', '双锥体', 'бипирамида', 'هرم مزدوج'],
  ['trapezohedron', 'kite-face-solid', '偏方面体', 'трапецоэдр', 'متعدد أوجه طائري'],
  ['cupola', 'dome-roof-solid', '台塔', 'купол-многогранник', 'قبة هندسية'],
  ['rhombohedron', 'slant-equal-cube', '菱面体', 'ромбоэдр', 'معيني الوجوه'],
  ['parallelepiped', 'slant-box-solid', '平行六面体', 'параллелепипед', 'متوازي سطوح'],
  ['triangular prism', 'triangle-prism', '三棱柱', 'треугольная призма', 'منشور ثلاثي'],
  ['pentagonal prism', 'five-side-prism', '五棱柱', 'пятиугольная призма', 'منشور خماسي'],
  ['hexagonal prism', 'six-side-prism', '六棱柱', 'шестиугольная призма', 'منشور سداسي'],
  ['square pyramid', 'square-apex-solid', '正四棱锥', 'четырёхугольная пирамида', 'هرم رباعي'],
  ['triangular pyramid', 'triangle-apex-solid', '三棱锥', 'треугольная пирамида', 'هرم ثلاثي'],
  ['pentagonal pyramid', 'five-apex-solid', '五棱锥', 'пятиугольная пирамида', 'هرم خماسي'],
  ['hexagonal pyramid', 'six-apex-solid', '六棱锥', 'шестиугольная пирамида', 'هرم سداسي'],
  ['truncated cube', 'cut-corner-cube', '截角立方体', 'усечённый куб', 'مكعب مقطوع'],
  ['truncated octahedron', 'cut-eight-face-solid', '截角八面体', 'усечённый октаэдр', 'ثماني وجوه مقطوع'],
  ['truncated tetrahedron', 'cut-four-face-solid', '截角四面体', 'усечённый тетраэдр', 'رباعي وجوه مقطوع'],
  ['truncated icosahedron', 'cut-triangle-ball-solid', '截角二十面体', 'усечённый икосаэдр', 'عشروني وجوه مقطوع'],
  ['truncated dodecahedron', 'cut-twelve-face-solid', '截角十二面体', 'усечённый додекаэдр', 'اثنا عشري مقطوع'],
  ['cuboctahedron', 'cube-eight-mix-solid', '截半立方体', 'кубооктаэдр', 'مكعب ثماني'],
  ['paraboloid', 'spin-cup-surface', '抛物面', 'параболоид', 'سطح مكافئ'],
  ['hyperboloid', 'saddle-waist-surface', '双曲面', 'гиперболоид', 'سطح زائد'],
  ['catenoid', 'waist-ring-surface', '悬链曲面', 'катеноид', 'سطح سلسلي'],
  ['helicoid', 'spiral-slope-surface', '螺旋面', 'геликоид', 'سطح لولبي'],
  ['epicycloid', 'outer-roll-circle-curve', '外摆线', 'эпициклоида', 'دويري خارجي'],
  ['hypocycloid', 'inner-roll-circle-curve', '内摆线', 'гипоциклоида', 'دويري داخلي'],
  ['astroid', 'four-peak-star-curve', '星形线', 'астроида', 'منحنى نجمي'],
  ['geodesic', 'short-surface-curve', '测地线', 'геодезическая', 'خط جيوديسي'],
  ['trefoil knot', 'three-cross-knot', '三叶结', 'трилистник-узел', 'عقدة ثلاثية'],
  ['torus knot', 'ring-wrap-knot', '环面结', 'торический узел', 'عقدة طارية'],
  ['hexagonal tiling', 'six-side-tile-grid', '六边形密铺', 'шестиугольное замощение', 'تبليط سداسي'],
  ['square tiling', 'square-tile-grid', '正方形密铺', 'квадратное замощение', 'تبليط مربع'],
  ['triangular tiling', 'triangle-tile-grid', '三角形密铺', 'треугольное замощение', 'تبليط مثلث'],
  ['spindle', 'narrow-twin-tip-solid', '纺锤形', 'веретено', 'مغزلي'],
  ['lozenge', 'narrow-slant-square', '长菱形', 'вытянутый ромб', 'معين ممدود'],
  ['herringbone', 'weave-angle-pattern', '人字斜纹', 'ёлочка', 'نقش متعرج منسوج'],
  ['conic section', 'slice-cone-curve', '圆锥曲线', 'коническое сечение', 'قطع مخروطي'],
]

// ============================================================================
// COMPOSITIONAL MODIFIER & HEAD DICTIONARIES (100% SEATED ATOMS)
// ============================================================================

const LANDFORM_MOD: Record<string, string> = {
  // Depth, elevation, position
  abyssal: 'deep', hadal: 'deep', bathyal: 'deep', pelagic: 'ocean', benthic: 'floor',
  subterranean: 'deep', underground: 'deep', subaqueous: 'water', submarine: 'sea',
  submerged: 'sink', sunken: 'sink', buried: 'deep', submerged2: 'sink',
  alpine: 'mountain', montane: 'mountain', subalpine: 'high', highland: 'high', upland: 'high',
  lowland: 'low', foothills: 'foot', summit: 'summit', crest: 'crest', ridge: 'ridge',
  upper: 'upper', lower: 'lower', middle: 'middle', inner: 'inner', outer: 'outer',
  inland: 'land', interior: 'inner', upland2: 'high', offshore: 'sea', nearshore: 'shore',
  coastal: 'coast', littoral: 'shore', intertidal: 'tide', subtidal: 'tide', supratidal: 'shore',
  neritic: 'shelf', continental: 'land', oceanic: 'ocean', marine: 'sea', pelagic2: 'ocean',
  // Water & hydrography
  freshwater: 'fresh', fresh: 'fresh', saline: 'salt', salty: 'salt', brackish: 'salt',
  hypersaline: 'salt', soda: 'alkali', alkaline: 'alkali', acidic: 'acid', acid: 'acid',
  mineral: 'mineral', sulfurous: 'sulfur', sulfur: 'sulfur', iron: 'iron', lime: 'lime',
  calcareous: 'lime', karstic: 'lime', karst: 'lime', limestone: 'lime', chalk: 'chalk',
  fluvial: 'river', riverine: 'river', alluvial: 'river', riparian: 'bank_river',
  lacustrine: 'lake', palustrine: 'marsh', estuarine: 'estuary', deltaic: 'delta',
  tidal: 'tide', wave: 'wave', current: 'current_flow', drainage: 'drain',
  artesian: 'press', spring: 'spring_water', thermal: 'warm', geothermal: 'heat',
  hydrothermal: 'heat', hot: 'heat', warm: 'warm', cold: 'cold', cool: 'cool',
  // Climate & biome zones
  tropical: 'tropical', subtropical: 'warm', equatorial: 'tropical',
  temperate: 'mild', boreal: 'north', arctic: 'cold', subarctic: 'cold',
  polar: 'ice', glacial: 'glacier', periglacial: 'frost', subglacial: 'glacier',
  proglacial: 'glacier', englacial: 'glacier', supraglacial: 'glacier',
  nival: 'snow', cryogenic: 'freeze', frozen: 'freeze', permafrost: 'freeze',
  arid: 'arid', semiarid: 'dry', hyperarid: 'dry', dry: 'dry', xeric: 'dry',
  humid: 'humid', moist: 'moist', wet: 'wet', damp: 'damp', mesic: 'moist',
  seasonal: 'season', perennial: 'long', permanent: 'steady', ephemeral: 'brief',
  intermittent: 'shift', temporary: 'brief', ancient: 'ancient', old: 'old',
  young: 'young', new: 'new', active: 'active', dormant: 'sleep', extinct: 'quiet',
  // Geology & processes
  volcanic: 'volcano', lava: 'lava', magmatic: 'lava', basaltic: 'basalt',
  tectonic: 'fault', structural: 'frame', fault: 'fault', rift: 'rift',
  erosional: 'wear', abrasion: 'wear', aeolian: 'wind', eolian: 'wind',
  depositional: 'layer', sedimentary: 'layer', stratified: 'layer', bedded: 'layer',
  impact: 'impact', collapse: 'fall', solution: 'melt', dissolution: 'melt',
  rocky: 'rock', stony: 'stone', sandy: 'sand', muddy: 'mud', clayey: 'clay',
  silty: 'mud', gravelly: 'stone', pebbly: 'stone', bouldery: 'rock',
  loess: 'dust', peat: 'moss', peaty: 'moss', organic: 'life', biogenic: 'life',
  // Ecology & vegetation
  forested: 'forest', wooded: 'wood', woodland: 'wood', mossy: 'moss', grassy: 'grass',
  shrubby: 'bush', bushy: 'bush', scrub: 'bush', herbaceous: 'herb',
  broadleaf: 'leaf', deciduous: 'leaf', evergreen: 'green', coniferous: 'pine',
  conifer: 'pine', pine: 'pine', oak: 'oak', willow: 'willow', palm: 'palm_tree',
  bamboo: 'bamboo', mangrove: 'coast', kelp: 'kelp', coral: 'coral', algal: 'algae',
  algal2: 'algae', reed: 'reed', fern: 'fern', cactus: 'cactus', lichen: 'lichen',
  savanna: 'savanna', steppe: 'grass', prairie: 'grass', tundra: 'tundra',
  meadow: 'meadow', marsh: 'marsh', swamp: 'swamp', bog: 'bog', wetland: 'wetland',
  desert: 'desert', jungle: 'jungle', rainforest: 'rain', cloud: 'cloud',
  // Geometry & appearance
  flat: 'flat', steep: 'steep', gentle: 'gentle', high: 'high', low: 'low',
  deep: 'deep', shallow: 'shallow', wide: 'wide', broad: 'wide', narrow: 'narrow',
  long: 'long', short: 'short', big: 'big', large: 'big', great: 'great',
  giant: 'giant', small: 'small', tiny: 'tiny', tall: 'tall', vast: 'vast',
  open: 'open', closed: 'shut', enclosed: 'shut', sheltered: 'shelter',
  exposed: 'bare', bare: 'bare', barren: 'barren', fertile: 'fertile', rich: 'rich',
  braided: 'braid', meandering: 'curve', winding: 'curve', straight: 'straight',
  hanging: 'hang', raised: 'rise', uplifted: 'rise', tilted: 'tilt', folded: 'fold',
  curved: 'curve', crescent: 'crescent', circular: 'circle', round: 'round',
  oval: 'oval', ring: 'ring', linear: 'line', parallel: 'pair',
  asymmetric: 'slant', symmetric: 'even_flat', stepped: 'step', terraced: 'step',
  black: 'black', white: 'white', red: 'red', green: 'green', blue: 'blue',
  yellow: 'yellow', brown: 'brown', gray: 'gray', grey: 'gray', pink: 'pink',
  dark: 'dark', pale: 'pale', bright: 'bright', clear: 'clear',
  // Basic nouns used as modifiers
  sea: 'sea', ocean: 'ocean', river: 'river', stream: 'stream', lake: 'lake',
  pond: 'pond', glacier: 'glacier', ice: 'ice', snow: 'snow', rain: 'rain',
  fog: 'fog', mist: 'mist', wind: 'wind', storm: 'storm', flood: 'flood',
  sun: 'sun', shade: 'shade', mountain: 'mountain', hill: 'hill', valley: 'valley',
  cliff: 'cliff', cave: 'cave', crater: 'crater', volcano: 'volcano', dune: 'dune',
  beach: 'beach', shore: 'shore', coast: 'coast', bay: 'bay', island: 'island',
  reef: 'reef', sand: 'sand', mud: 'mud', clay: 'clay', rock: 'rock', stone: 'stone',
  soil: 'soil', salt: 'salt', water: 'water', ash: 'ash', smoke: 'smoke',
  steam: 'steam', gas: 'gas', fire: 'fire', wood: 'wood', tree: 'tree',
  grass: 'grass', moss: 'moss', bird: 'bird', fish: 'fish', tide: 'tide',
  barrier: 'wall', back: 'back', front: 'front', side: 'side', head: 'head',
  mouth: 'mouth', foot: 'foot', top: 'top', bottom: 'bottom', floor: 'floor',
  bed: 'bed', bank: 'bank_river', margin: 'edge', border: 'border',
  north: 'north', south: 'south', east: 'east', west: 'west',
  summer: 'summer', winter: 'winter', autumn: 'autumn',
  dead: 'quiet', living: 'life', wild: 'wild', natural: 'wild',
  terrestrial: 'land', aquatic: 'water', lentic: 'calm', lotic: 'flow',
  flowing: 'flow', standing: 'calm', stagnant: 'calm', fast: 'fast', slow: 'slow',
  mixed: 'mix', stratified2: 'layer', layered: 'layer',
  end: 'end', terminal: 'end', lateral: 'side', medial: 'middle', ground: 'ground',
  recessional: 'back', push: 'push', thrust: 'push',
  oxbow: 'bend', kettle: 'ice', tarn: 'mountain', sink: 'sink',
  box: 'box', slot: 'slot', blind: 'shut', dry2: 'dry',
  caldera: 'crater', shield: 'wide', cinder: 'ash', composite: 'layer',
  fissure: 'crack', vent: 'vent', pipe: 'pipe', tube: 'tube',
  seep: 'drip', hot2: 'heat', cold2: 'cold', boiling: 'boil',
  blue2: 'blue', sinkhole: 'pit', cenote: 'pit',
  baymouth: 'bay', cuspate: 'point', parabolic: 'arc', barchan: 'crescent',
  transverse: 'cross', longitudinal: 'long', star: 'star', climbing: 'rise',
  falling: 'fall', echo: 'echo', shadow: 'shadow',
}

const LANDFORM_HEAD: Record<string, string[]> = {
  mountain: ['mountain'],
  mountains: ['mountain', 'chain'],
  hill: ['hill'],
  valley: ['valley'],
  cliff: ['cliff'],
  cave: ['cave'],
  cavern: ['deep', 'cave'],
  grotto: ['small', 'cave'],
  plain: ['plain'],
  plateau: ['high', 'plain'],
  mesa: ['flat', 'mountain'],
  butte: ['flat', 'hill'],
  desert: ['desert'],
  forest: ['forest'],
  rainforest: ['rain', 'forest'],
  woodland: ['open', 'forest'],
  jungle: ['jungle'],
  meadow: ['meadow'],
  grassland: ['grass', 'plain'],
  shrubland: ['bush', 'land'],
  bushland: ['bush', 'land'],
  savanna: ['savanna'],
  steppe: ['dry', 'plain'],
  prairie: ['grass', 'plain'],
  tundra: ['tundra'],
  taiga: ['pine', 'forest'],
  heath: ['bush', 'plain'],
  moor: ['moss', 'plain'],
  marsh: ['marsh'],
  swamp: ['swamp'],
  bog: ['bog'],
  fen: ['grass', 'marsh'],
  wetland: ['wetland'],
  mangrove: ['coast', 'forest'],
  island: ['island'],
  islet: ['small', 'island'],
  archipelago: ['island', 'chain'],
  atoll: ['coral', 'island'],
  reef: ['reef'],
  coast: ['coast'],
  coastline: ['coast', 'line'],
  shore: ['shore'],
  shoreline: ['shore', 'line'],
  beach: ['beach'],
  bay: ['bay'],
  gulf: ['sea', 'bay'],
  cove: ['small', 'bay'],
  inlet: ['narrow', 'bay'],
  fjord: ['glacier', 'bay'],
  lagoon: ['lagoon'],
  estuary: ['estuary'],
  river: ['river'],
  stream: ['stream'],
  creek: ['creek'],
  brook: ['small', 'stream'],
  watercourse: ['water', 'stream'],
  lake: ['lake'],
  pond: ['pond'],
  pool: ['pool'],
  sea: ['sea'],
  ocean: ['ocean'],
  spring: ['spring_water'],
  geyser: ['geyser'],
  waterfall: ['fall', 'water'],
  cascade: ['cascade'],
  rapids: ['fast', 'stream'],
  glacier: ['glacier'],
  iceberg: ['sea', 'ice'],
  icefield: ['ice', 'plain'],
  snowfield: ['snow', 'plain'],
  volcano: ['volcano'],
  caldera: ['volcano', 'crater'],
  crater: ['crater'],
  dune: ['dune'],
  ridge: ['ridge'],
  peak: ['peak'],
  summit: ['summit'],
  crest: ['crest'],
  slope: ['slope'],
  basin: ['basin'],
  watershed: ['drain', 'basin'],
  canyon: ['canyon'],
  gorge: ['narrow', 'canyon'],
  ravine: ['steep', 'valley'],
  gulch: ['wash', 'valley'],
  chasm: ['deep', 'gap'],
  delta: ['delta'],
  channel: ['channel'],
  strait: ['strait'],
  sound: ['sea', 'channel'],
  trench: ['trench'],
  trough: ['trough'],
  abyss: ['abyss'],
  shelf: ['shelf'],
  ledge: ['ledge'],
  terrace: ['step', 'slope'],
  floodplain: ['flood', 'plain'],
  oasis: ['oasis'],
  wadi: ['dry', 'valley'],
  playa: ['dry', 'lake'],
  sinkhole: ['round', 'pit'],
  moraine: ['glacier', 'ridge'],
  cirque: ['glacier', 'valley'],
  crevasse: ['glacier', 'crack'],
  seamount: ['sea', 'mountain'],
  vent: ['vent'],
  fumarole: ['steam', 'vent'],
  bank: ['bank_river'],
  bluff: ['bluff'],
  mound: ['mound'],
  knoll: ['round', 'hill'],
  spit: ['spit'],
  bar: ['sand', 'ridge'],
  sandbar: ['sand', 'ridge'],
  shoal: ['shallow', 'shelf'],
  headland: ['coast', 'point'],
  cape: ['coast', 'land'],
  peninsula: ['sea', 'land'],
  isthmus: ['land', 'neck'],
  pass: ['pass'],
  saddle: ['saddle'],
  gap: ['gap'],
  rift: ['rift'],
  fault: ['fault'],
  scarp: ['fault', 'cliff'],
  escarpment: ['steep', 'cliff'],
  fan: ['sand', 'fan'],
  cone: ['volcano', 'cone'],
  dome: ['lava', 'dome'],
  pit: ['pit'],
  hole: ['hole'],
  hollow: ['hollow'],
  aquifer: ['water', 'layer'],
  biome: ['habitat'],
  ecosystem: ['habitat'],
  habitat: ['habitat'],
  environment: ['habitat'],
  landform: ['land', 'form'],
  terrain: ['land', 'surface'],
  ice: ['ice'],
  snow: ['snow'],
  floor: ['floor'],
  bed: ['bed'],
  margin: ['edge'],
  mudflat: ['mud', 'plain'],
  saltflat: ['salt', 'plain'],
}

const WEATHER_MOD: Record<string, string> = {
  // Cloud genus / species / variety Latin roots
  altocumulus: 'middle', altostratus: 'middle', cirrocumulus: 'high',
  cirrostratus: 'high', stratocumulus: 'low', nimbostratus: 'rain',
  cumulonimbus: 'storm', cumulus: 'heap', stratus: 'layer', cirrus: 'high',
  nimbus: 'rain',
  castellanus: 'tower', floccus: 'wool', lenticularis: 'lens',
  stratiformis: 'layer', undulatus: 'wave', volutus: 'roll',
  fibratus: 'thread', nebulosus: 'veil', fractus: 'break',
  humilis: 'low', mediocris: 'middle', congestus: 'tall',
  uncinus: 'hook', spissatus: 'thick', radiatus: 'ray',
  duplicatus: 'twin', translucidus: 'clear', opacus: 'dense',
  perlucidus: 'gap', mamma: 'sac', mammatus: 'sac',
  arcus: 'arch', pileus: 'cap', velum: 'veil', virga: 'streak',
  praecipitatio: 'fall', tuba: 'funnel', asperitas: 'rough',
  cavum: 'hole', fluctus: 'curl', murus: 'wall', cauda: 'tail',
  flumen: 'stream', pannus: 'rag', incus: 'anvil',
  // Atmospheric & climatic modifiers
  air: 'air', sky: 'sky', atmosphere: 'atmosphere', atmospheric: 'atmosphere',
  weather: 'weather', climate: 'climate', barometric: 'press',
  pressure: 'press', solar: 'sun', sun: 'sun', lunar: 'moon', moon: 'moon',
  polar: 'pole_axis', arctic: 'cold', subarctic: 'cold', alpine: 'mountain',
  montane: 'mountain', tropical: 'tropical', subtropical: 'warm',
  equatorial: 'tropical', temperate: 'mild', continental: 'land',
  maritime: 'sea', marine: 'sea', oceanic: 'ocean', coastal: 'coast',
  sea: 'sea', ocean: 'ocean', land: 'land', mountain: 'mountain',
  valley: 'valley', hill: 'hill', slope: 'slope', lake: 'lake',
  desert: 'desert', tundra: 'tundra', steppe: 'grass', monsoon: 'season',
  savanna: 'savanna', rainforest: 'rain', forest: 'forest',
  arid: 'arid', semiarid: 'dry', dry: 'dry', wet: 'wet', humid: 'humid',
  moist: 'moist', damp: 'damp', warm: 'warm', hot: 'heat', heat: 'heat',
  cold: 'cold', cool: 'cool', chill: 'cold', freezing: 'freeze', frozen: 'freeze',
  frost: 'frost', ice: 'ice', icy: 'ice', snow: 'snow', snowy: 'snow',
  rain: 'rain', rainy: 'rain', hail: 'hail', sleet: 'ice',
  fog: 'fog', misty: 'mist', mist: 'mist', haze: 'haze', hazy: 'haze',
  cloud: 'cloud', cloudy: 'cloud', storm: 'storm', stormy: 'storm',
  thunder: 'thunder', lightning: 'lightning', electric: 'electric',
  magnetic: 'magnet', geomagnetic: 'magnet',
  wind: 'wind', windy: 'wind', gale: 'strong', gust: 'burst',
  breeze: 'breeze', squall: 'fierce', cyclone: 'spin', cyclonic: 'spin',
  anticyclonic: 'calm', annular: 'ring', convective: 'rise',
  frontal: 'front', orographic: 'mountain', katabatic: 'sink',
  anabatic: 'rise', geostrophic: 'earth', thermal: 'heat',
  radiation: 'ray', advection: 'drift', upslope: 'slope', downslope: 'slope',
  prevailing: 'steady', trade: 'trade', jet: 'jet', apparent: 'feel',
  true: 'true', local: 'near', global: 'earth', surface: 'surface',
  upper: 'upper', lower: 'lower', high: 'high', low: 'low',
  deep: 'deep', shallow: 'shallow', tall: 'tall', flat: 'flat',
  wide: 'wide', narrow: 'narrow', long: 'long', short: 'short',
  small: 'small', large: 'big', big: 'big', giant: 'giant',
  heavy: 'heavy', light: 'light_weight', strong: 'strong', weak: 'weak',
  gentle: 'gentle', fierce: 'fierce', violent: 'violent', severe: 'fierce',
  extreme: 'fierce', mild: 'mild', calm: 'calm', still: 'calm',
  clear: 'clear', dark: 'dark', bright: 'bright', black: 'black',
  white: 'white', red: 'red', blue: 'blue', green: 'green',
  yellow: 'yellow', gray: 'gray', grey: 'gray', silver: 'silver',
  east: 'east', easterly: 'east', west: 'west', westerly: 'west',
  north: 'north', northerly: 'north', south: 'south', southerly: 'south',
  summer: 'summer', winter: 'winter', spring: 'spring', autumn: 'autumn',
  seasonal: 'season', annual: 'year', daily: 'day', diurnal: 'day',
  nocturnal: 'night', night: 'night', day: 'day', morning: 'morning',
  evening: 'evening', dawn: 'dawn', dusk: 'dusk',
  blowing: 'blow', drifting: 'drift', falling: 'fall', rising: 'rise',
  sinking: 'sink', spinning: 'spin', rotating: 'spin', whirling: 'whirl',
  condensation: 'dew', evaporation: 'vapor', vapor: 'vapor', steam: 'steam',
  smoke: 'smoke', ash: 'ash', dust: 'dust', sand: 'sand', salt: 'salt',
  volcanic: 'volcano', acid: 'acid', fire: 'fire',
  ball: 'ball', sheet: 'sheet', fork: 'fork', forked: 'fork',
  bead: 'bead', ribbon: 'band', anvil: 'anvil', crawler: 'crawl',
  wall: 'wall', shelf: 'shelf', roll: 'roll', funnel: 'funnel',
  accessory: 'side', mother: 'parent', banner: 'flag', cap: 'cap',
  wave: 'wave', billow: 'wave', street: 'row', deck: 'deck',
  bank: 'bank', veil: 'veil', blanket: 'blanket', curtain: 'curtain',
  flash: 'flash', bolt: 'bolt', spark: 'spark', glow: 'glow',
  core: 'core', eye: 'eye', mass: 'mass', line: 'line', band: 'band',
  ring: 'ring', arc: 'arc', bow: 'bow', halo: 'halo',
  multiple: 'many', twin: 'twin', single: 'one', super: 'giant',
  micro: 'tiny', macro: 'big', meso: 'middle',
  subtropical2: 'warm', extratropical: 'outer', midlatitude: 'middle',
  wet2: 'wet', monsoon2: 'season',
}

const WEATHER_HEAD: Record<string, string[]> = {
  rain: ['rain'],
  rainfall: ['rain'],
  drizzle: ['fine', 'rain'],
  shower: ['brief', 'rain'],
  downpour: ['heavy', 'rain'],
  snow: ['snow'],
  snowfall: ['snow'],
  blizzard: ['snow', 'storm'],
  ice: ['ice'],
  frost: ['frost'],
  rime: ['fog', 'frost'],
  glaze: ['glaze'],
  hail: ['hail'],
  sleet: ['ice', 'rain'],
  fog: ['fog'],
  mist: ['mist'],
  haze: ['haze'],
  smog: ['smoke', 'fog'],
  dew: ['dew'],
  cloud: ['cloud'],
  clouds: ['cloud'],
  cumulus: ['heap', 'cloud'],
  stratus: ['layer', 'cloud'],
  cirrus: ['high', 'cloud'],
  nimbus: ['rain', 'cloud'],
  cumulonimbus: ['storm', 'cloud'],
  altocumulus: ['middle', 'heap', 'cloud'],
  altostratus: ['middle', 'layer', 'cloud'],
  cirrocumulus: ['high', 'heap', 'cloud'],
  cirrostratus: ['high', 'layer', 'cloud'],
  stratocumulus: ['low', 'layer', 'cloud'],
  nimbostratus: ['rain', 'layer', 'cloud'],
  castellanus: ['tower', 'cloud'],
  floccus: ['wool', 'cloud'],
  lenticularis: ['lens', 'cloud'],
  stratiformis: ['layer', 'cloud'],
  undulatus: ['wave', 'cloud'],
  volutus: ['roll', 'cloud'],
  fibratus: ['thread', 'cloud'],
  nebulosus: ['veil', 'cloud'],
  fractus: ['break', 'cloud'],
  asperitas: ['rough', 'cloud'],
  wind: ['wind'],
  winds: ['wind'],
  breeze: ['breeze'],
  gale: ['strong', 'wind'],
  gust: ['burst', 'wind'],
  squall: ['fierce', 'wind'],
  monsoon: ['season', 'wind'],
  draft: ['draft_air'],
  downdraft: ['sink', 'draft_air'],
  updraft: ['rise', 'draft_air'],
  current: ['air', 'current_flow'],
  stream: ['air', 'stream'],
  jet: ['fast', 'wind'],
  flow: ['air', 'flow'],
  storm: ['storm'],
  thunderstorm: ['thunder', 'storm'],
  cyclone: ['spin', 'storm'],
  anticyclone: ['calm', 'air'],
  hurricane: ['ocean', 'storm'],
  typhoon: ['sea', 'storm'],
  tornado: ['tornado'],
  waterspout: ['sea', 'tornado'],
  whirlwind: ['whirl', 'wind'],
  thunder: ['thunder'],
  lightning: ['lightning'],
  flood: ['flood'],
  drought: ['drought'],
  climate: ['climate'],
  weather: ['weather'],
  atmosphere: ['atmosphere'],
  front: ['front'],
  inversion: ['cap', 'layer'],
  burst: ['wind', 'burst'],
  wave: ['air', 'wave'],
  surge: ['storm', 'surge'],
  depression: ['low', 'air'],
  low: ['low', 'air'],
  high: ['high', 'air'],
  aurora: ['aurora'],
  halo: ['halo'],
  rainbow: ['rain', 'arc'],
  arc: ['sky', 'arc'],
  mirage: ['light', 'image'],
  glow: ['sky', 'glow'],
  flash: ['sky', 'flash'],
  spell: ['weather', 'spell'],
  snap: ['cold', 'wave'],
  freeze: ['freeze', 'weather'],
  thaw: ['melt', 'weather'],
  dust: ['wind', 'dust'],
  sand: ['wind', 'sand'],
  ash: ['volcano', 'ash'],
  avalanche: ['snow', 'slide'],
  circulation: ['air', 'cycle'],
  electricity: ['sky', 'electric'],
}

const COLOR_MOD: Record<string, string> = {
  // Value, chroma, temperature, finish
  light: 'light', pale: 'pale', soft: 'soft', pastel: 'pale', faint: 'faint',
  bright: 'bright', vivid: 'vivid', brilliant: 'bright', glowing: 'glow',
  rich: 'rich', deep: 'deep', dark: 'dark', dim: 'dim', dull: 'dull',
  muted: 'dull', dusty: 'dust', smoky: 'smoke', misty: 'mist', foggy: 'fog',
  warm: 'warm', cool: 'cool', cold: 'cold', icy: 'ice', frosty: 'frost',
  pure: 'pure', true: 'true', raw: 'raw', natural: 'raw', clear: 'clear',
  burnt: 'burn', roasted: 'roast', toasted: 'toast', smoked: 'smoke',
  faded: 'fade', washed: 'wash', stained: 'stain', antique: 'old',
  old: 'old', ancient: 'ancient', metallic: 'metal', shiny: 'shine',
  glossy: 'shine', matte: 'dull', velvety: 'velvet', silky: 'silk',
  creamy: 'cream', milky: 'milk', chalky: 'chalk', earthy: 'earth',
  muddy: 'mud', sandy: 'sand', stony: 'stone', ashy: 'ash',
  neon: 'glow', electric: 'electric', acid: 'acid', fluorescent: 'glow',
  medium: 'middle', mid: 'middle', strong: 'strong', intense: 'vivid',
  very: 'deep', ultra: 'deep', super: 'vivid',
  // Hue blends & compound modifiers
  white: 'white', whitish: 'white', black: 'black', blackish: 'black',
  red: 'red', reddish: 'red', orange: 'orange', orangish: 'orange',
  yellow: 'yellow', yellowish: 'yellow', green: 'green', greenish: 'green',
  blue: 'blue', bluish: 'blue', purple: 'purple', purplish: 'purple',
  pink: 'pink', pinkish: 'pink', brown: 'brown', brownish: 'brown',
  gray: 'gray', grey: 'gray', grayish: 'gray', greyish: 'gray',
  gold: 'gold', golden: 'gold', silver: 'silver', silvery: 'silver',
  bronze: 'bronze', copper: 'copper', amber: 'amber', olive: 'olive',
  rose: 'rose', rosy: 'rose', cream: 'cream',
  violet: 'purple', indigo: 'blue', crimson: 'red', scarlet: 'red',
  carmine: 'red', ruby: 'red', burgundy: 'wine', maroon: 'brown',
  coral: 'coral', salmon: 'salmon', peach: 'peach', lemon: 'lemon',
  lime: 'lime_fruit', mint: 'mint', moss: 'moss', sage: 'sage_herb',
  emerald: 'green', jade: 'green', teal: 'blue', turquoise: 'sea',
  cyan: 'sky', aqua: 'water', azure: 'sky', cerulean: 'sky',
  cobalt: 'blue', navy: 'navy', sapphire: 'blue', lavender: 'flower',
  lilac: 'flower', amethyst: 'crystal', magenta: 'red', fuchsia: 'pink',
  mauve: 'gray', beige: 'sand', tan: 'sand', khaki: 'dust',
  ochre: 'earth', sienna: 'clay', umber: 'soil', sepia: 'ink',
  slate: 'stone', charcoal: 'charcoal', jet: 'jet', pearl: 'pearl',
  ivory: 'bone', ebony: 'wood', obsidian: 'lava', rust: 'rust',
  rusty: 'rust', terracotta: 'clay', chestnut: 'nut', chocolate: 'chocolate',
  coffee: 'coffee', honey: 'honey',
  // Natural concrete objects used as color modifiers
  snow: 'snow', chalk: 'chalk', milk: 'milk', bone: 'bone', shell: 'shell',
  egg: 'egg', eggshell: 'shell', cloud: 'cloud', frost: 'frost', ice: 'ice',
  swan: 'swan', dove: 'dove', cotton: 'cotton', wool: 'wool', silk: 'silk',
  linen: 'linen', flax: 'flax', straw: 'straw', wheat: 'wheat',
  butter: 'butter', cream2: 'cream', sulfur: 'sulfur', sun: 'sun',
  flame: 'flame', fire: 'fire', ember: 'ember', blood: 'blood', wine: 'wine',
  berry: 'berry', grape: 'grape', fig: 'fig', apple: 'apple', fruit: 'fruit',
  citrus: 'citrus', pear: 'pear', pea: 'pea', bean: 'bean', nut: 'nut',
  tea: 'tea', spice: 'spice', sugar: 'sugar', salt: 'salt',
  brick: 'brick', clay: 'clay', mud: 'mud', soil: 'soil', earth: 'earth',
  sand: 'sand', dust: 'dust', stone: 'stone', rock: 'rock', lava: 'lava',
  ash: 'ash', smoke: 'smoke', soot: 'soot', coal: 'coal', tar: 'pitch_tar',
  pitch: 'pitch_tar', ink: 'ink', shadow: 'shadow', night: 'night',
  midnight: 'night', dawn: 'dawn', dusk: 'dusk', sky: 'sky', sea: 'sea',
  ocean: 'ocean', water: 'water', rain: 'rain', storm: 'storm',
  river: 'river', lake: 'lake', glacier: 'glacier', alpine: 'mountain',
  mountain: 'mountain', forest: 'forest', jungle: 'jungle', meadow: 'meadow',
  grass: 'grass', leaf: 'leaf', fern: 'fern', reed: 'reed', pine: 'pine',
  oak: 'oak', willow: 'willow', palm: 'palm_tree', bamboo: 'bamboo',
  cactus: 'cactus', kelp: 'kelp', algae: 'algae', lichen: 'lichen',
  basil: 'basil', herb: 'herb', flower: 'flower', petal: 'petal',
  blush: 'blush', skin: 'skin', flesh: 'flesh', bark: 'bark', wood: 'wood',
  lead: 'lead_metal', iron: 'iron', tin: 'tin', mercury: 'mercury',
  steel: 'iron', brass: 'gold', crystal: 'crystal', glass: 'glass',
  gem: 'gem', jewel: 'jewel', bottle: 'bottle', peacock: 'peacock',
  raven: 'raven', crow: 'crow', robin: 'bird', canary: 'bird',
  flamingo: 'bird', swan2: 'swan', baby: 'soft', royal: 'rich',
  spring: 'spring', summer: 'summer', autumn: 'autumn', winter: 'winter',
  carrot: 'orange', tomato: 'red', cherry: 'berry', plum: 'fruit',
  orchid: 'flower', violet2: 'flower', azalea: 'flower', marigold: 'flower',
  mustard: 'spice', saffron: 'spice', cinnamon: 'bark', ginger: 'root',
  walnut: 'nut', almond: 'nut', hazelnut: 'nut', cocoa: 'chocolate',
  caramel: 'sugar', copper2: 'copper', crimson2: 'red',
  celadon: 'gem', bistre: 'soot', taupe: 'gray',
  achromatic: 'gray', chromatic: 'vivid', neutral: 'gray',
  desert: 'desert', tropical: 'tropical', arctic: 'ice',
  candy: 'sweet', pastel2: 'pale',
}

const COLOR_HEAD: Record<string, string[]> = {
  white: ['white'],
  black: ['black'],
  red: ['red'],
  orange: ['orange'],
  yellow: ['yellow'],
  green: ['green'],
  blue: ['blue'],
  purple: ['purple'],
  pink: ['pink'],
  brown: ['brown'],
  gray: ['gray'],
  grey: ['gray'],
  gold: ['gold'],
  silver: ['silver'],
  bronze: ['bronze'],
  copper: ['copper'],
  amber: ['amber'],
  olive: ['olive'],
  rose: ['rose'],
  cream: ['cream'],
  violet: ['blue', 'purple'],
  indigo: ['deep', 'blue'],
  cyan: ['blue', 'green'],
  aqua: ['water', 'blue'],
  teal: ['deep', 'green'],
  turquoise: ['sea', 'blue'],
  magenta: ['red', 'purple'],
  fuchsia: ['pink', 'purple'],
  crimson: ['deep', 'red'],
  scarlet: ['bright', 'red'],
  ruby: ['gem', 'red'],
  carmine: ['vivid', 'red'],
  burgundy: ['wine', 'red'],
  maroon: ['brown', 'red'],
  emerald: ['gem', 'green'],
  jade: ['stone', 'green'],
  cobalt: ['vivid', 'blue'],
  navy: ['dark', 'blue'],
  azure: ['sky', 'blue'],
  cerulean: ['clear', 'blue'],
  beige: ['sand', 'brown'],
  tan: ['light', 'brown'],
  khaki: ['dust', 'brown'],
  ochre: ['earth', 'yellow'],
  sienna: ['clay', 'brown'],
  umber: ['soil', 'brown'],
  sepia: ['ink', 'brown'],
  slate: ['stone', 'gray'],
  charcoal: ['charcoal', 'gray'],
  ivory: ['bone', 'white'],
  coral: ['coral', 'pink'],
  salmon: ['salmon', 'pink'],
  peach: ['peach', 'orange'],
  mint: ['mint', 'green'],
  lime: ['lime_fruit', 'green'],
  moss: ['moss', 'green'],
  lavender: ['pale', 'purple'],
  lilac: ['soft', 'purple'],
  mauve: ['gray', 'purple'],
  plum: ['dark', 'purple'],
}

const SHAPE_MOD: Record<string, string> = {
  // Numbers & arity
  zero: 'zero', one: 'one', mono: 'one', single: 'one', uni: 'one',
  two: 'two', bi: 'two', di: 'two', twin: 'twin', double: 'pair', dual: 'pair',
  three: 'three', tri: 'three', triple: 'three', triangular: 'triangle', trigonal: 'three',
  four: 'four', tetra: 'four', quad: 'four', square: 'square', tetragonal: 'four',
  five: 'five', penta: 'five', pentagonal: 'five',
  six: 'six', hexa: 'six', hexagonal: 'six',
  seven: 'seven', hepta: 'seven', heptagonal: 'seven',
  eight: 'eight', octa: 'eight', octagonal: 'eight',
  nine: 'nine', nona: 'nine', nonagonal: 'nine',
  ten: 'ten', deca: 'ten', decagonal: 'ten',
  eleven: 'eleven', hendeca: 'eleven',
  twelve: 'twelve', dodeca: 'twelve', dodecagonal: 'twelve',
  thirteen: 'thirteen', fourteen: 'fourteen', fifteen: 'fifteen', sixteen: 'sixteen',
  many: 'many', poly: 'many', multi: 'many', infinite: 'many', apeirogonal: 'many',
  half: 'half', semi: 'half', hemi: 'half', quarter: 'half',
  // Polyhedron & tiling operations (Johnson / Conway / Wythoff)
  regular: 'regular', irregular: 'rough', uniform: 'even_flat',
  convex: 'bulge', concave: 'dip', star: 'star', stellated: 'star',
  great: 'great', small: 'small', grand: 'great', big: 'big', little: 'small',
  truncated: 'cut', bitruncated: 'pair', omnitruncated: 'full',
  cantellated: 'edge', rectified: 'flat', chamfered: 'trim',
  snub: 'twist', augmented: 'add', biaugmented: 'pair', triaugmented: 'three',
  diminished: 'cut', bidiminished: 'pair', tridiminished: 'three',
  elongated: 'long', gyroelongated: 'twist', gyrate: 'turn', ortho: 'right',
  medial: 'middle', compound: 'join', dual2: 'mirror',
  // Angles, symmetry, orientation
  acute: 'sharp', obtuse: 'wide', right: 'right', left: 'left',
  equilateral: 'equal', isosceles: 'pair', scalene: 'rough',
  oblique: 'slant', skew: 'slant', tilted: 'tilt', slanted: 'slant',
  orthogonal: 'right', perpendicular: 'cross', parallel: 'pair', antiparallel: 'reverse',
  vertical: 'tall', horizontal: 'flat', diagonal: 'slant', transverse: 'cross',
  longitudinal: 'long', axial: 'axis', radial: 'ray', polar: 'pole_axis',
  central: 'center', concentric: 'center', eccentric: 'shift', coaxial: 'axis',
  symmetric: 'mirror', asymmetric: 'rough', chiral: 'hand',
  planar: 'plane', spatial: 'space', flat: 'flat', curved: 'curve',
  straight: 'straight', bent: 'bend', twisted: 'twist', folded: 'fold',
  knotted: 'knot', linked: 'link', braided: 'braid', woven: 'weave',
  nested: 'inner', stacked: 'stack', layered: 'layer',
  open: 'open', closed: 'shut', simple: 'plain', smooth: 'smooth',
  broken: 'break', dashed: 'dash', dotted: 'dot', solid: 'solid', hollow: 'hollow',
  round: 'round', sharp: 'sharp', blunt: 'blunt', wide: 'wide', narrow: 'narrow',
  thick: 'thick', thin: 'thin', tall: 'tall', short: 'short', long: 'long',
  deep: 'deep', shallow: 'shallow', high: 'high', low: 'low',
  inner: 'inner', outer: 'outer', upper: 'upper', lower: 'lower',
  front: 'front', back: 'back', side: 'side', base: 'base', top: 'top',
  // Shape adjectives
  circular: 'circle', round2: 'round', spherical: 'sphere', cylindrical: 'cylinder',
  conical: 'cone', toroidal: 'ring', helical: 'coil', spiral: 'spiral',
  parabolic: 'cup', hyperbolic: 'saddle', elliptic: 'ellipse', oval: 'oval',
  rectangular: 'rectangle', rhombic: 'slant', trapezoidal: 'flat',
  polygonal: 'many', polyhedral: 'solid', tetrahedral: 'four',
  octahedral: 'eight', cubic: 'cube', dodecahedral: 'twelve',
  icosahedral: 'triangle', pyramidal: 'apex', prismatic: 'prism',
  periodic: 'cycle', aperiodic: 'free', algebraic: 'rule', rational: 'ratio',
  cubic2: 'three', quartic: 'four', quintic: 'five', quadratic: 'two',
  inscribed: 'inner', circumscribed: 'outer', cyclic: 'circle',
  tangential: 'touch', bicentric: 'twin', harmonic: 'even_flat',
  golden: 'gold', silver: 'silver', unit: 'one',
  tangent: 'touch', normal: 'right', principal: 'main',
  direct: 'direct', inverse: 'reverse', mirror: 'mirror', reverse: 'reverse',
  self: 'self', free: 'free', bound: 'bound',
  // Geometric noun modifiers
  circle: 'circle', square2: 'square', triangle: 'triangle', rectangle: 'rectangle',
  line: 'line', point: 'point', curve: 'curve', angle: 'angle', arc: 'arc',
  ring: 'ring', disk: 'disk', ball: 'ball', sphere: 'sphere', cube: 'cube',
  cone: 'cone', prism: 'prism', arch: 'arch', dome: 'dome', wave: 'wave',
  cross: 'cross', wedge: 'wedge', loop: 'loop', knot: 'knot', grid: 'grid',
  mesh: 'mesh', net: 'net', band: 'band', stripe: 'stripe', spot: 'spot',
  dot: 'dot', edge: 'edge', corner: 'corner', face: 'face', surface: 'surface',
  plane: 'plane', axis: 'axis', center: 'center', chord: 'chord',
  radius: 'radius', diameter: 'diameter', sector: 'sector', segment: 'segment',
  tile: 'tile', block: 'block', bar: 'bar', rod: 'rod', tube: 'tube',
  box: 'box', step: 'step', tooth: 'tooth', saw: 'saw', arrow: 'arrow',
  needle: 'needle', blade: 'blade', leaf: 'leaf', petal: 'petal',
  heart: 'heart', drop: 'drop', tear: 'tear_eye', wheel: 'wheel',
  fan: 'fan', wing: 'wing', crescent: 'crescent', moon: 'moon',
  lens: 'lens', eye: 'eye', egg: 'egg', pear: 'pear', bell: 'bell',
  funnel: 'funnel', coil: 'coil', spring: 'spring_coil', screw: 'screw',
  thread: 'thread', chain: 'chain', bridge: 'bridge',
  abstract: 'pure', affine: 'slant', projective: 'ray', euclidean: 'flat',
  asymptotic: 'near', medial2: 'middle', pedal: 'foot', antipedal: 'foot',
  cevian: 'split', orthogonal2: 'right',
  bisect: 'half', bisecting: 'half',
}

const SHAPE_HEAD: Record<string, string[]> = {
  circle: ['circle'],
  square: ['square'],
  rectangle: ['rectangle'],
  triangle: ['triangle'],
  quadrilateral: ['four', 'side', 'shape'],
  rhombus: ['slant', 'square'],
  parallelogram: ['slant', 'rectangle'],
  trapezoid: ['flat', 'four', 'shape'],
  kite: ['kite'],
  pentagon: ['five', 'side', 'shape'],
  hexagon: ['six', 'side', 'shape'],
  heptagon: ['seven', 'side', 'shape'],
  octagon: ['eight', 'side', 'shape'],
  nonagon: ['nine', 'side', 'shape'],
  decagon: ['ten', 'side', 'shape'],
  dodecagon: ['twelve', 'side', 'shape'],
  polygon: ['many', 'side', 'shape'],
  line: ['line'],
  point: ['point'],
  curve: ['curve'],
  angle: ['angle'],
  arc: ['arc'],
  ring: ['ring'],
  annulus: ['flat', 'ring'],
  disk: ['disk'],
  ball: ['ball'],
  sphere: ['sphere'],
  hemisphere: ['half', 'sphere'],
  ellipsoid: ['egg', 'sphere'],
  spheroid: ['oval', 'sphere'],
  cube: ['cube'],
  cuboid: ['box', 'solid'],
  hypercube: ['axis', 'cube'],
  cone: ['cone'],
  cylinder: ['cylinder'],
  prism: ['prism'],
  antiprism: ['twist', 'prism'],
  pyramid: ['apex', 'solid'],
  bipyramid: ['twin', 'apex', 'solid'],
  tetrahedron: ['four', 'face', 'solid'],
  hexahedron: ['six', 'face', 'solid'],
  octahedron: ['eight', 'face', 'solid'],
  dodecahedron: ['twelve', 'face', 'solid'],
  icosahedron: ['triangle', 'solid'],
  polyhedron: ['many', 'face', 'solid'],
  polytope: ['high', 'face', 'solid'],
  trapezohedron: ['kite', 'face', 'solid'],
  cupola: ['dome', 'solid'],
  frustum: ['cut', 'cone'],
  torus: ['ring', 'solid'],
  simplex: ['base', 'solid'],
  column: ['column'],
  arch: ['arch'],
  dome: ['dome'],
  spiral: ['spiral'],
  helix: ['coil', 'spiral'],
  wave: ['wave'],
  star: ['star'],
  cross: ['cross'],
  wedge: ['wedge'],
  hook: ['hook'],
  loop: ['loop'],
  knot: ['knot'],
  link: ['link'],
  grid: ['grid'],
  mesh: ['mesh'],
  net: ['net'],
  lattice: ['point', 'grid'],
  tiling: ['tile', 'grid'],
  tessellation: ['tile', 'grid'],
  band: ['band'],
  stripe: ['stripe'],
  spot: ['spot'],
  edge: ['edge'],
  corner: ['corner'],
  face: ['face'],
  surface: ['surface'],
  plane: ['plane'],
  solid: ['solid'],
  shape: ['shape'],
  figure: ['figure'],
  crescent: ['crescent'],
  oval: ['oval'],
  ellipse: ['ellipse'],
  lens: ['lens'],
  sector: ['sector'],
  segment: ['segment'],
  parabola: ['cup', 'curve'],
  hyperbola: ['twin', 'curve'],
  cycloid: ['wheel', 'curve'],
  cardioid: ['heart', 'curve'],
  spline: ['bend', 'curve'],
  fractal: ['repeat', 'shape'],
  funnel: ['funnel'],
  maze: ['maze'],
  strip: ['strip'],
  pattern: ['pattern'],
  chord: ['chord'],
  axis: ['axis'],
  ray: ['ray'],
  tangent: ['tangent'],
}

// Replace 'quad' in curated/head maps -> wait: verify 'quad' is NOT seated! Fix before use!
// Let's make sure every single value in LANDFORM_MOD, LANDFORM_HEAD, WEATHER_MOD, WEATHER_HEAD,
// COLOR_MOD, COLOR_HEAD, SHAPE_MOD, SHAPE_HEAD is validated against `seated` at runtime!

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
  // Preserve concrete head at the end, keep first (maxLen - 1) modifiers
  return [...out.slice(0, maxLen - 1), out[out.length - 1]]
}

function isCleanGenericEnglishName(raw: string): boolean {
  const en = raw.trim()
  if (!en || en.length < 3 || en.length > 52) return false
  // Reject digits, parentheses, punctuation, non-ASCII, uppercase proper nouns
  if (/\d/.test(en)) return false
  if (!/^[a-z][a-z\s\-]+$/.test(en)) return false
  if (/\b(in|and|or|of|for|from|with|by|to|at|on|a|an|the)\b/.test(en)) return false
  const toks = en.split(/[\s\-]+/).filter(Boolean)
  if (toks.length < 2 || toks.length > 5) return false
  for (const t of toks) {
    if (BANNED_NOISE_TOKENS.has(t)) return false
  }
  return true
}

function synthesizeFromName(
  en: string,
  modMap: Record<string, string>,
  headMap: Record<string, string[]>,
  seated: Set<string>,
  claimed: Set<string>,
): string[] | null {
  if (!isCleanGenericEnglishName(en)) return null
  const toks = en.trim().split(/[\s\-]+/).filter(Boolean)

  // Match head strictly at the final token (or second-to-last only when final token is a benign wrapper like 'zone'/'area'/'biome'/'ecosystem'/'cloud')
  let headIdx = toks.length - 1
  let headLeaves = headMap[toks[headIdx]]
  if (!headLeaves && toks.length >= 3 && (toks[toks.length - 1] === 'zone' || toks[toks.length - 1] === 'area' || toks[toks.length - 1] === 'cloud')) {
    headIdx = toks.length - 2
    headLeaves = headMap[toks[headIdx]]
  }
  if (!headLeaves) return null
  if (headLeaves.some(l => !seated.has(l) || PREPS_AND_FUNC.has(l))) return null

  const modLeaves: string[] = []
  let unknownMods = 0
  for (let i = 0; i < toks.length; i++) {
    if (i === headIdx) continue
    const t = toks[i]
    if (SKIP_FUNC_TOKENS.has(t)) continue
    const mapped = modMap[t]
    if (mapped && seated.has(mapped) && !PREPS_AND_FUNC.has(mapped)) {
      modLeaves.push(mapped)
    } else {
      unknownMods++
    }
  }
  // Strict domain-whitelist decoding: zero unmapped tokens, zero head substitution drift
  if (!modLeaves.length || unknownMods > 0) return null

  const primary = collapseLeaves([...modLeaves, ...headLeaves], 4)
  if (primary.length >= 2 && primary.length <= 4 && primary.every(l => seated.has(l) && !PREPS_AND_FUNC.has(l))) {
    if (!claimed.has(primary.join('-'))) return primary
  }
  return null
}

function hasSubdomain(rec: NormRecord, target: string): boolean {
  if (rec.subdomain === target) return true
  if (Array.isArray(rec.also_subdomains) && rec.also_subdomains.includes(target)) return true
  const propsAlso = rec.properties?.also_subdomains
  if (Array.isArray(propsAlso) && propsAlso.includes(target)) return true
  return false
}

function writeCsv(filename: string, rows: NatureOut[]) {
  const out = ['name,chinese,russian,arabic,expression,code,source']
  for (const r of rows) {
    out.push([r.name, r.chinese, r.russian, r.arabic, r.expression, r.code, r.source].map(csvCell).join(','))
  }
  writeFileSync(join(WORD, filename), out.join('\n') + '\n', 'utf8')
}

function main() {
  const baseJson: WordEntry[] = JSON.parse(readFileSync(join(WORD, 'base.json'), 'utf8'))
  const seated = new Set(baseJson.map(e => e.name))
  const codeByName = new Map(baseJson.map(e => [e.name, e.code]))

  // Global expression registry across ALL 4 tables -> 0 duplicates guaranteed!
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

  // Load normalized datasets
  const wcPath = join(NORM_DIR, 'wikidata-concrete.json')
  const envPath = join(NORM_DIR, 'environments.json')
  const wcAll: NormRecord[] = existsSync(wcPath) ? JSON.parse(readFileSync(wcPath, 'utf8')) : []
  const envAll: NormRecord[] = existsSync(envPath)
    ? (JSON.parse(readFileSync(envPath, 'utf8')) as NormRecord[]).filter(r => (r.id || '').startsWith('ENVO:'))
    : []

  const wdLandform = wcAll.filter(r => hasSubdomain(r, 'landform'))
  const wdWeather = wcAll.filter(r => hasSubdomain(r, 'weather'))
  const wdColor = wcAll.filter(r => hasSubdomain(r, 'color'))
  const wdShape = wcAll.filter(r => hasSubdomain(r, 'shape'))

  const indexByEn = (arr: NormRecord[]): Map<string, NormRecord> => {
    const m = new Map<string, NormRecord>()
    for (const r of arr) {
      const k = (r.names?.en || '').toLowerCase().trim()
      if (!k) continue
      const prev = m.get(k)
      const score = (x: NormRecord) => (x.names?.zh ? 4 : 0) + (x.names?.ru ? 2 : 0) + (x.names?.ar ? 1 : 0)
      if (!prev || score(r) > score(prev)) m.set(k, r)
    }
    return m
  }

  const landLookup = indexByEn([...wdLandform, ...envAll])
  const weatherLookup = indexByEn([...wdWeather, ...envAll])
  const colorLookup = indexByEn(wdColor)
  const shapeLookup = indexByEn(wdShape)

  const sortRecords = (arr: NormRecord[]) =>
    [...arr].sort((a, b) => {
      const sa = (a.names?.zh ? 10 : 0) + (a.names?.ru ? 5 : 0) + (a.names?.ar ? 3 : 0)
      const sb = (b.names?.zh ? 10 : 0) + (b.names?.ru ? 5 : 0) + (b.names?.ar ? 3 : 0)
      return sb - sa || (a.names?.en || '').localeCompare(b.names?.en || '')
    })

  // Helper to populate Tier 1 (seated bases + curated)
  function seedTier1(
    bases: Array<[string, string, string?, string?, string?]>,
    curated: Array<[string, string, string?, string?, string?]>,
    lookup: Map<string, NormRecord>,
    domainLabel: string,
  ): { rows: NatureOut[]; seen: Set<string> } {
    const rows: NatureOut[] = []
    const seen = new Set<string>()

    for (const [name, expr, zh, ru, ar] of bases) {
      const leaves = validateExpr(`${domainLabel}:base:${name}`, expr, true)
      claimed.add(expr)
      const k = name.toLowerCase()
      seen.add(k)
      seen.add(k.replace(/[\s\-]+/g, ''))
      const hit = lookup.get(k)
      rows.push({
        name,
        chinese: zh || hit?.names?.zh || '',
        russian: ru || hit?.names?.ru || '',
        arabic: ar || hit?.names?.ar || '',
        expression: expr,
        code: leaves.map(l => codeByName.get(l)!).join('-'),
        source: 'base-atom',
      })
    }

    for (const [name, expr, zh, ru, ar] of curated) {
      const k = name.toLowerCase()
      if (seen.has(k)) throw new Error(`Duplicate curated name "${name}" in ${domainLabel}`)
      const leaves = validateExpr(`${domainLabel}:curated:${name}`, expr, false)
      claimed.add(expr)
      seen.add(k)
      seen.add(k.replace(/[\s\-]+/g, ''))
      const hit = lookup.get(k)
      rows.push({
        name,
        chinese: zh || hit?.names?.zh || '',
        russian: ru || hit?.names?.ru || '',
        arabic: ar || hit?.names?.ar || '',
        expression: expr,
        code: leaves.map(l => codeByName.get(l)!).join('-'),
        source: 'curated',
      })
    }

    return { rows, seen }
  }

  // ---- 1. Compile landform.csv ----
  const land = seedTier1(LANDFORM_BASES, CURATED_LANDFORMS, landLookup, 'landform')
  for (const [srcLabel, pool] of [
    ['wikidata-landform', sortRecords(wdLandform)],
    ['envo-biome', sortRecords(envAll)],
  ] as const) {
    for (const rec of pool) {
      const name = (rec.names?.en || '').trim()
      const k = name.toLowerCase()
      const compact = k.replace(/[\s\-]+/g, '')
      if (!name || land.seen.has(k) || land.seen.has(compact)) continue
      const leaves = synthesizeFromName(name, LANDFORM_MOD, LANDFORM_HEAD, seated, claimed)
      if (!leaves) continue
      const expr = leaves.join('-')
      validateExpr(`landform:${name}`, expr, false)
      claimed.add(expr)
      land.seen.add(k)
      land.seen.add(compact)
      land.rows.push({
        name,
        chinese: rec.names?.zh || '',
        russian: rec.names?.ru || '',
        arabic: rec.names?.ar || '',
        expression: expr,
        code: leaves.map(l => codeByName.get(l)!).join('-'),
        source: srcLabel,
      })
    }
  }

  // ---- 2. Compile weather.csv ----
  const weather = seedTier1(WEATHER_BASES, CURATED_WEATHER, weatherLookup, 'weather')
  for (const [srcLabel, pool] of [
    ['wikidata-weather', sortRecords(wdWeather)],
    ['envo-weather', sortRecords(envAll)],
  ] as const) {
    for (const rec of pool) {
      const name = (rec.names?.en || '').trim()
      const k = name.toLowerCase()
      const compact = k.replace(/[\s\-]+/g, '')
      const stripped = k.replace(/ (cloud|wind|storm)$/, '')
      if (!name || weather.seen.has(k) || weather.seen.has(compact) || weather.seen.has(stripped)) continue
      // For ENVO, restrict strictly to weather/atmosphere/cloud/wind/rain/snow/front terms
      if (srcLabel === 'envo-weather' && !/\b(cloud|wind|breeze|storm|rain|snow|frost|hail|fog|mist|haze|front|cyclone|tornado|weather|climate|atmosphere|monsoon|thunder|lightning|squall|gale|gust|aurora|dew)\b/.test(k)) {
        continue
      }
      const leaves = synthesizeFromName(name, WEATHER_MOD, WEATHER_HEAD, seated, claimed)
      if (!leaves) continue
      const expr = leaves.join('-')
      validateExpr(`weather:${name}`, expr, false)
      claimed.add(expr)
      weather.seen.add(k)
      weather.seen.add(compact)
      weather.rows.push({
        name,
        chinese: rec.names?.zh || '',
        russian: rec.names?.ru || '',
        arabic: rec.names?.ar || '',
        expression: expr,
        code: leaves.map(l => codeByName.get(l)!).join('-'),
        source: srcLabel,
      })
    }
  }

  // ---- 3. Compile color.csv ----
  const color = seedTier1(COLOR_BASES, CURATED_COLORS, colorLookup, 'color')
  for (const rec of sortRecords(wdColor)) {
    const name = (rec.names?.en || '').trim()
    const k = name.toLowerCase()
    const compact = k.replace(/[\s\-]+/g, '')
    if (!name || color.seen.has(k) || color.seen.has(compact)) continue
    // Skip British 'colour' spelling duplicates when US spelling already exists
    const usNorm = k.replace(/colour/g, 'color').replace(/grey/g, 'gray')
    const usCompact = usNorm.replace(/[\s\-]+/g, '')
    if (color.seen.has(usNorm) || color.seen.has(usCompact)) continue
    const leaves = synthesizeFromName(name, COLOR_MOD, COLOR_HEAD, seated, claimed)
    if (!leaves) continue
    const expr = leaves.join('-')
    validateExpr(`color:${name}`, expr, false)
    claimed.add(expr)
    color.seen.add(k)
    color.seen.add(compact)
    color.seen.add(usNorm)
    color.seen.add(usCompact)
    color.rows.push({
      name,
      chinese: rec.names?.zh || '',
      russian: rec.names?.ru || '',
      arabic: rec.names?.ar || '',
      expression: expr,
      code: leaves.map(l => codeByName.get(l)!).join('-'),
      source: 'wikidata-color',
    })
  }

  // ---- 4. Compile shape.csv ----
  const SHAPE_SKIP = new Set(['heart line', 'drop line'])
  const shape = seedTier1(SHAPE_BASES, CURATED_SHAPES, shapeLookup, 'shape')
  for (const rec of sortRecords(wdShape)) {
    const name = (rec.names?.en || '').trim()
    const k = name.toLowerCase()
    const compact = k.replace(/[\s\-]+/g, '')
    if (!name || SHAPE_SKIP.has(k) || shape.seen.has(k) || shape.seen.has(compact)) continue
    const leaves = synthesizeFromName(name, SHAPE_MOD, SHAPE_HEAD, seated, claimed)
    if (!leaves) continue
    const expr = leaves.join('-')
    validateExpr(`shape:${name}`, expr, false)
    claimed.add(expr)
    shape.seen.add(k)
    shape.seen.add(compact)
    shape.rows.push({
      name,
      chinese: rec.names?.zh || '',
      russian: rec.names?.ru || '',
      arabic: rec.names?.ar || '',
      expression: expr,
      code: leaves.map(l => codeByName.get(l)!).join('-'),
      source: 'wikidata-shape',
    })
  }

  writeCsv('landform.csv', land.rows)
  writeCsv('weather.csv', weather.rows)
  writeCsv('color.csv', color.rows)
  writeCsv('shape.csv', shape.rows)

  const countBySource = (rows: NatureOut[]) => {
    const m: Record<string, number> = {}
    for (const r of rows) m[r.source] = (m[r.source] || 0) + 1
    return m
  }

  console.log(`landform.csv ${land.rows.length} unique landforms & biomes`, countBySource(land.rows))
  console.log(`weather.csv  ${weather.rows.length} unique weather & atmosphere`, countBySource(weather.rows))
  console.log(`color.csv    ${color.rows.length} unique colors & pigments`, countBySource(color.rows))
  console.log(`shape.csv    ${shape.rows.length} unique geometric shapes & patterns`, countBySource(shape.rows))
  console.log(`TOTAL        ${claimed.size} 100% unique, 0-collision, 0-preposition nature expressions`)
}

main()
