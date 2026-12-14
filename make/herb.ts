/**
 * Compile standout, botanically & culinarily accurate, preposition-clean,
 * 100% UNIQUE medicinal herb and food & drink Code expressions built strictly
 * from `base/word/base.json`.
 *
 *   pnpm exec tsx make/herb.ts
 *
 * Reads `/Volumes/Data/datasets/terminology-normalized/domains/{herbs-medicine,foods-drinks}.json`
 * and emits:
 *   - `base/word/herb.csv`
 *   - `base/word/food.csv`
 *
 * Synthesis tiers (fail-closed against `base.json`, 0 collisions across BOTH
 * files, 0 prepositions, 1w ONLY for seated base atoms):
 *   1. Curated iconic global medicinal herbs, spices, botanicals (~95) and
 *      iconic global foods & drinks (~175).
 *   2. Systematic Latin pharmaceutical organ + Chinese botanical character +
 *      Ayurvedic English/preview synthesis over `herbs-medicine.json`.
 *   3. Clean compositional culinary synthesis over `foods-drinks.json`
 *      (filtering out USDA brand/SKU/nutrient noise and wine appellations).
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

// ============================================================================
// TIER 1: CURATED MEDICINAL HERBS, SPICES & BOTANICALS
// [name, expression, latinFallback, chineseFallback, sanskritFallback]
// ============================================================================
const CURATED_HERBS: Array<[string, string, string, string?, string?]> = [
  // Seated 1w herb base atoms
  ['basil', 'basil', 'Ocimum basilicum', '罗勒', 'Barbari'],
  ['mint', 'mint', 'Mentha', '薄荷', 'Pudina'],
  ['sage', 'sage_herb', 'Salvia officinalis', '鼠尾草', ''],
  ['lotus', 'lotus', 'Nelumbo nucifera', '莲', 'Kamala'],
  ['rose', 'rose', 'Rosa damascena', '玫瑰', 'Shatapatri'],

  // Ayurvedic & South Asian iconic medicinal herbs
  ['holy basil', 'holy-basil', 'Ocimum sanctum', '圣罗勒', 'Tulsi'],
  ['ashwagandha', 'calm-vital-root', 'Withania somnifera', '睡茄', 'Ashwagandha'],
  ['turmeric', 'yellow-spice-root', 'Curcuma longa', '姜黄', 'Haridra'],
  ['ginger', 'warm-spice-root', 'Zingiber officinale', '生姜', 'Ardraka'],
  ['amla', 'sour-vital-berry', 'Emblica officinalis', '余甘子', 'Amla'],
  ['brahmi', 'mind-water-herb', 'Bacopa monnieri', '假马齿苋', 'Brahmi'],
  ['gotu kola', 'mind-leaf-vine', 'Centella asiatica', '积雪草', 'Mandukparni'],
  ['shatavari', 'hundred-root-herb', 'Asparagus racemosus', '天门冬', 'Shatavari'],
  ['triphala', 'three-fruit-remedy', 'Terminalia chebula / bellirica / Emblica', '三果宝', 'Triphala'],
  ['guduchi', 'heart-leaf-vine', 'Tinospora cordifolia', '宽筋藤', 'Giloy'],
  ['neem', 'bitter-clean-tree', 'Azadirachta indica', '印楝', 'Nimba'],
  ['moringa', 'rich-pod-tree', 'Moringa oleifera', '辣木', 'Shigru'],
  ['haritaki', 'gut-clean-fruit', 'Terminalia chebula', '诃子', 'Haritaki'],
  ['bibhitaki', 'lung-clean-fruit', 'Terminalia bellirica', '毛诃子', 'Bibhitaki'],
  ['arjuna', 'heart-shield-bark', 'Terminalia arjuna', '榄仁树皮', 'Arjuna'],
  ['guggulu', 'joint-heal-resin', 'Commiphora mukul', '印度没药', 'Guggulu'],
  ['punarnava', 'kidney-vital-herb', 'Boerhavia diffusa', '黄细心', 'Punarnava'],
  ['bhringraj', 'hair-dark-herb', 'Eclipta alba', '墨旱莲', 'Bhringraj'],
  ['jatamansi', 'calm-mind-root', 'Nardostachys jatamansi', '甘松', 'Jatamansi'],
  ['manjistha', 'red-blood-root', 'Rubia cordifolia', '茜草', 'Manjistha'],
  ['vasaka', 'breath-clear-leaf', 'Adhatoda vasica', '鸭嘴花', 'Vasaka'],
  ['kutki', 'bitter-liver-root', 'Picrorhiza kurroa', '胡黄连', 'Katuki'],
  ['chiretta', 'bitter-fever-herb', 'Swertia chirata', '当药', 'Kiratatikta'],
  ['vetiver', 'cool-scent-root', 'Chrysopogon zizanioides', '岩兰草', 'Ushira'],
  ['asafoetida', 'sharp-gut-resin', 'Ferula assa-foetida', '阿魏', 'Hingu'],
  ['long pepper', 'long-heat-pepper', 'Piper longum', '荜茇', 'Pippali'],
  ['black pepper', 'black-spice-berry', 'Piper nigrum', '黑胡椒', 'Maricha'],

  // Classic global culinary-medicinal spices & resins
  ['cinnamon', 'sweet-spice-bark', 'Cinnamomum verum', '桂皮', 'Twak'],
  ['cardamom', 'fragrant-spice-pod', 'Elettaria cardamomum', '小豆蔻', 'Ela'],
  ['clove', 'nail-spice-bud', 'Syzygium aromaticum', '丁香', 'Lavanga'],
  ['nutmeg', 'warm-spice-seed', 'Myristica fragrans', '肉豆蔻', 'Jatiphala'],
  ['saffron', 'red-thread-spice', 'Crocus sativus', '藏红花', 'Kumkuma'],
  ['fennel', 'sweet-fragrant-seed', 'Foeniculum vulgare', '茴香', 'Mishreya'],
  ['cumin', 'earth-spice-seed', 'Cuminum cyminum', '孜然', 'Jeeraka'],
  ['coriander', 'cool-citrus-seed', 'Coriandrum sativum', '芫荽', 'Dhanyaka'],
  ['fenugreek', 'bitter-gold-seed', 'Trigonella foenum-graecum', '胡芦巴', 'Methi'],
  ['anise', 'sweet-scent-seed', 'Pimpinella anisum', '茴芹', ''],
  ['star anise', 'star-spice-pod', 'Illicium verum', '八角', ''],
  ['galangal', 'sharp-spice-root', 'Alpinia galanga', '高良姜', 'Rasna'],
  ['lemongrass', 'lemon-scent-grass', 'Cymbopogon citratus', '柠檬草', 'Bhustrina'],
  ['garlic', 'sharp-white-bulb', 'Allium sativum', '大蒜', 'Rasona'],
  ['aloe vera', 'cool-gel-leaf', 'Aloe vera', '芦荟', 'Kumari'],
  ['frankincense', 'holy-tree-resin', 'Boswellia sacra', '乳香', 'Shallaki'],
  ['myrrh', 'bitter-red-resin', 'Commiphora myrrha', '没药', 'Bola'],
  ['sandalwood', 'fragrant-calm-wood', 'Santalum album', '檀香', 'Chandana'],
  ['camphor', 'sharp-cool-resin', 'Cinnamomum camphora', '樟脑', 'Karpura'],
  ['mustard seed', 'sharp-yellow-seed', 'Brassica juncea', '芥子', 'Rajika'],
  ['sesame', 'rich-oil-seed', 'Sesamum indicum', '芝麻', 'Tila'],
  ['flaxseed', 'smooth-oil-seed', 'Linum usitatissimum', '亚麻籽', 'Atasi'],
  ['cayenne', 'fire-red-pepper', 'Capsicum annuum', '辣椒', ''],
  ['allspice', 'blend-spice-berry', 'Pimenta dioica', '多香果', ''],
  ['juniper berry', 'pine-blue-berry', 'Juniperus communis', '杜松子', ''],
  ['caraway', 'crescent-spice-seed', 'Carum carvi', '葛缕子', ''],
  ['dill', 'feather-leaf-herb', 'Anethum graveolens', '莳萝', 'Shatapushpa'],

  // Traditional Chinese & East Asian materia medica
  ['ginseng', 'human-vital-root', 'Panax ginseng', '人参', ''],
  ['licorice', 'sweet-herb-root', 'Glycyrrhiza glabra', '甘草', 'Yastimadhu'],
  ['astragalus', 'yellow-shield-root', 'Astragalus membranaceus', '黄芪', ''],
  ['angelica', 'blood-warm-root', 'Angelica sinensis', '当归', 'Granthiparni'],
  ['ginkgo', 'fan-leaf-tree', 'Ginkgo biloba', '银杏', ''],
  ['ephedra', 'joint-stem-herb', 'Ephedra sinica', '麻黄', ''],
  ['rhubarb', 'big-yellow-root', 'Rheum palmatum', '大黄', 'Amlaparni'],
  ['peony', 'white-soothe-root', 'Paeonia lactiflora', '白芍', ''],
  ['schisandra', 'five-flavor-berry', 'Schisandra chinensis', '五味子', ''],
  ['goji', 'bright-eye-berry', 'Lycium barbarum', '枸杞', ''],
  ['jujube', 'red-sweet-date_fruit', 'Ziziphus jujuba', '大枣', 'Badara'],
  ['reishi', 'spirit-red-mushroom', 'Ganoderma lucidum', '灵芝', ''],
  ['cordyceps', 'winter-bug-fungus', 'Ophiocordyceps sinensis', '冬虫夏草', ''],
  ['coptis', 'gold-thread-root', 'Coptis chinensis', '黄连', ''],
  ['bupleurum', 'liver-ease-root', 'Bupleurum chinense', '柴胡', ''],
  ['salvia root', 'red-heart-root', 'Salvia miltiorrhiza', '丹参', ''],
  ['eucommia', 'thread-bark-tree', 'Eucommia ulmoides', '杜仲', ''],
  ['magnolia bark', 'thick-scent-bark', 'Magnolia officinalis', '厚朴', ''],
  ['poria', 'pine-root-fungus', 'Poria cocos', '茯苓', ''],
  ['chrysanthemum', 'cool-eye-flower', 'Chrysanthemum morifolium', '菊花', ''],
  ['honeysuckle', 'gold-silver-flower', 'Lonicera japonica', '金银花', ''],
  ['mulberry leaf', 'silk-tree-leaf', 'Morus alba', '桑叶', ''],
  ['notoginseng', 'wound-stop-root', 'Panax notoginseng', '三七', ''],
  ['chaga', 'black-bark-fungus', 'Inonotus obliquus', '桦褐孔菌', ''],
  ['lion mane', 'white-nerve-mushroom', 'Hericium erinaceus', '猴头菇', ''],

  // Western & Mediterranean herbalism
  ['chamomile', 'apple-calm-flower', 'Matricaria chamomilla', '洋甘菊', ''],
  ['lavender', 'purple-scent-flower', 'Lavandula angustifolia', '薰衣草', ''],
  ['rosemary', 'sea-dew-herb', 'Salvia rosmarinus', '迷迭香', ''],
  ['thyme', 'bold-scent-herb', 'Thymus vulgaris', '百里香', ''],
  ['oregano', 'mountain-spice-herb', 'Origanum vulgare', '牛至', ''],
  ['peppermint', 'sharp-cool-mint', 'Mentha piperita', '胡椒薄荷', ''],
  ['spearmint', 'sweet-leaf-mint', 'Mentha spicata', '留兰香', ''],
  ['valerian', 'deep-sleep-root', 'Valeriana officinalis', '缬草', 'Tagar'],
  ['echinacea', 'purple-cone-flower', 'Echinacea purpurea', '紫锥菊', ''],
  ['elderberry', 'dark-immune-berry', 'Sambucus nigra', '接骨木果', ''],
  ['hawthorn', 'heart-thorn-berry', 'Crataegus monogyna', '山楂', ''],
  ['nettle', 'sting-leaf-herb', 'Urtica dioica', '荨麻', ''],
  ['yarrow', 'wound-heal-herb', 'Achillea millefolium', '蓍草', ''],
  ['calendula', 'gold-skin-flower', 'Calendula officinalis', '金盏花', ''],
  ['comfrey', 'bone-knit-root', 'Symphytum officinale', '聚合草', ''],
  ['hibiscus', 'sour-red-flower', 'Hibiscus rosa-sinensis', '木槿', 'Japa'],
  ['mugwort', 'dream-silver-herb', 'Artemisia vulgaris', '艾草', 'Damanaka'],
  ['wormwood', 'bitter-silver-herb', 'Artemisia absinthium', '苦艾', ''],
  ['dandelion', 'yellow-bitter-root', 'Taraxacum officinale', '蒲公英', ''],
  ['burdock', 'deep-earth-root', 'Arctium lappa', '牛蒡', ''],
  ['milk thistle', 'liver-thorn-seed', 'Silybum marianum', '水飞蓟', ''],
  ['lemon balm', 'lemon-calm-leaf', 'Melissa officinalis', '香蜂草', ''],
  ['passionflower', 'calm-vine-flower', 'Passiflora incarnata', '西番莲', ''],
  ['skullcap', 'blue-nerve-herb', 'Scutellaria lateriflora', '黄芩', ''],
  ['kava', 'calm-island-root', 'Piper methysticum', '卡瓦胡椒', ''],
  ['marshmallow root', 'soothe-marsh-root', 'Althaea officinalis', '药蜀葵', ''],
  ['goldenseal', 'gold-bitter-root', 'Hydrastis canadensis', '白毛茛', ''],
  ['gentian', 'blue-bitter-root', 'Gentiana lutea', '龙胆', ''],
  ['horsetail', 'silicon-stem-herb', 'Equisetum arvense', '问荆', ''],
  ['st john wort', 'sun-mood-flower', 'Hypericum perforatum', '贯叶连翘', ''],
  ['marigold', 'orange-petal-flower', 'Tagetes erecta', '万寿菊', 'Tagetes'],
  ['jasmine', 'night-scent-flower', 'Jasminum grandiflorum', '茉莉', 'Jati'],
  ['opium poppy', 'sleep-milk-pod', 'Papaver somniferum', '罂粟', 'Ahiphena'],
  ['cannabis', 'resin-leaf-herb', 'Cannabis sativa', '大麻', 'Bhanga'],
  ['castor', 'thick-oil-bean', 'Ricinus communis', '蓖麻', 'Eranda'],
]

// ============================================================================
// TIER 1: CURATED GLOBAL FOODS & DRINKS
// [name, expression, subdomain, chineseFallback?, russianFallback?, arabicFallback?]
// ============================================================================
const CURATED_FOODS: Array<[string, string, 'food' | 'drink', string?, string?, string?]> = [
  // Seated 1w base foods & drinks (ONLY seated base atoms!)
  ['bread', 'bread', 'food', '面包', 'хлеб', 'خبز'],
  ['milk', 'milk', 'drink', '牛奶', 'молоко', 'حليب'],
  ['cheese', 'cheese', 'food', '奶酪', 'сыр', 'جبن'],
  ['butter', 'butter', 'food', '黄油', 'масло', 'زبدة'],
  ['egg', 'egg', 'food', '蛋', 'яйцо', 'بيض'],
  ['meat', 'meat', 'food', '肉', 'мясо', 'لحم'],
  ['fish', 'fish', 'food', '鱼', 'рыба', 'سمك'],
  ['rice', 'rice', 'food', '米', 'рис', 'أرز'],
  ['wheat', 'wheat', 'food', '小麦', 'пшеница', 'قمح'],
  ['corn', 'corn', 'food', '玉米', 'кукуруза', 'ذرة'],
  ['oat', 'oat', 'food', '燕麦', 'овёс', 'شوفان'],
  ['barley', 'barley', 'food', '大麦', 'ячмень', 'شعير'],
  ['rye', 'rye', 'food', '黑麦', 'рожь', 'جاودار'],
  ['millet', 'millet', 'food', '小米', 'просо', 'دخن'],
  ['bean', 'bean', 'food', '豆', 'фасоль', 'فاصوليا'],
  ['pea', 'pea', 'food', '豌豆', 'горох', 'بازلاء'],
  ['nut', 'nut', 'food', '坚果', 'орех', 'جوز'],
  ['almond', 'almond', 'food', '杏仁', 'миндаль', 'لوز'],
  ['apple', 'apple', 'food', '苹果', 'яблоко', 'تفاح'],
  ['pear', 'pear', 'food', '梨', 'груша', 'كمثرى'],
  ['peach', 'peach', 'food', '桃', 'персик', 'خوخ'],
  ['lemon', 'lemon', 'food', '柠檬', 'лимон', 'ليمون'],
  ['lime', 'lime_fruit', 'food', '青柠', 'лайм', 'ليمون حامض'],
  ['grape', 'grape', 'food', '葡萄', 'виноград', 'عنب'],
  ['berry', 'berry', 'food', '浆果', 'ягода', 'توت'],
  ['fig', 'fig', 'food', '无花果', 'инжир', 'تين'],
  ['date', 'date_fruit', 'food', '椰枣', 'финик', 'تمر'],
  ['banana', 'banana', 'food', '香蕉', 'банан', 'موز'],
  ['olive', 'olive', 'food', '橄榄', 'олива', 'زيتون'],
  ['onion', 'onion', 'food', '洋葱', 'лук', 'بصل'],
  ['cabbage', 'cabbage', 'food', '卷心菜', 'капуста', 'ملفوف'],
  ['beet', 'beet', 'food', '甜菜', 'свёкла', 'شمندر'],
  ['potato', 'potato', 'food', '土豆', 'картофель', 'بطاطس'],
  ['cucumber', 'cucumber', 'food', '黄瓜', 'огурец', 'خيار'],
  ['squash', 'squash_plant', 'food', '南瓜', 'тыква', 'قرع'],
  ['honey', 'honey', 'food', '蜂蜜', 'мёд', 'عسل'],
  ['sugar', 'sugar', 'food', '糖', 'сахар', 'سكر'],
  ['salt', 'salt', 'food', '盐', 'соль', 'ملح'],
  ['oil', 'oil', 'food', '油', 'масло', 'زيت'],
  ['soup', 'soup', 'food', '汤', 'суп', 'حساء'],
  ['broth', 'broth', 'food', '清汤', 'бульон', 'مرق'],
  ['stew', 'stew', 'food', '炖菜', 'рагу', 'يخنة'],
  ['salad', 'salad', 'food', '沙拉', 'салат', 'سلطة'],
  ['cake', 'cake', 'food', '蛋糕', 'торт', 'كعكة'],
  ['cream', 'cream', 'food', '奶油', 'сливки', 'قشدة'],
  ['chocolate', 'chocolate', 'food', '巧克力', 'шоколад', 'شوكولاتة'],
  ['jam', 'jam_fruit', 'food', '果酱', 'варенье', 'مربى'],
  ['jelly', 'jelly', 'food', '果冻', 'желе', 'هلام'],
  ['bun', 'bun', 'food', '小圆面包', 'булочка', 'كعكة صغيرة'],
  ['loaf', 'loaf', 'food', '长条面包', 'буханка', 'رغيف'],
  ['toast', 'toast', 'food', '吐司', 'тост', 'خبز محمص'],
  ['tea', 'tea', 'drink', '茶', 'чай', 'شاي'],
  ['coffee', 'coffee', 'drink', '咖啡', 'кофе', 'قهوة'],
  ['wine', 'wine', 'drink', '葡萄酒', 'вино', 'نبيذ'],
  ['beer', 'beer', 'drink', '啤酒', 'пиво', 'بيرة'],
  ['juice', 'juice', 'drink', '果汁', 'сок', 'عصير'],
  ['water', 'water', 'drink', '水', 'вода', 'ماء'],

  // Iconic fruits, vegetables, nuts, meats & seafood (2-4w breakdowns)
  ['orange', 'sweet-orange-citrus', 'food', '橙子', 'апельсин', 'برتقال'],
  ['strawberry', 'red-seed-berry', 'food', '草莓', 'клубника', 'فراولة'],
  ['blueberry', 'blue-berry', 'food', '蓝莓', 'черника', 'توت أزرق'],
  ['blackberry', 'black-berry', 'food', '黑莓', 'ежевика', 'توت العليق الأسود'],
  ['raspberry', 'hollow-red-berry', 'food', '覆盆子', 'малина', 'توت العليق'],
  ['cherry', 'red-pit-fruit', 'food', '樱桃', 'вишня', 'كرز'],
  ['plum', 'purple-pit-fruit', 'food', '李子', 'слива', 'برقوق'],
  ['apricot', 'velvet-orange-fruit', 'food', '杏', 'абрикос', 'مشمش'],
  ['mango', 'sweet-tropical-fruit', 'food', '芒果', 'манго', 'مانجو'],
  ['pineapple', 'crown-tropical-fruit', 'food', '菠萝', 'ананас', 'أناناس'],
  ['coconut', 'hard-shell-palm_tree-nut', 'food', '椰子', 'кокос', 'جوز الهند'],
  ['avocado', 'butter-green-fruit', 'food', '牛油果', 'авокадо', 'أفوكادو'],
  ['watermelon', 'sweet-water-squash_plant', 'food', '西瓜', 'арбуз', 'بطيخ'],
  ['tomato', 'red-juice-fruit', 'food', '番茄', 'помидор', 'طماطم'],
  ['carrot', 'orange-sweet-root', 'food', '胡萝卜', 'морковь', 'جزر'],
  ['spinach', 'dark-green-leaf', 'food', '菠菜', 'шпинат', 'سبانخ'],
  ['lettuce', 'crisp-salad-leaf', 'food', '生菜', 'латук', 'خس'],
  ['broccoli', 'green-tree-vegetable', 'food', '西兰花', 'брокколи', 'بروكلي'],
  ['pumpkin', 'big-orange-squash_plant', 'food', '大南瓜', 'тыква', 'يقطين'],
  ['peanut', 'earth-pod-nut', 'food', '花生', 'арахис', 'فول سوداني'],
  ['walnut', 'brain-shell-nut', 'food', '核桃', 'грецкий орех', 'جوز'],
  ['cashew', 'kidney-curve-nut', 'food', '腰果', 'кешью', 'كاجو'],
  ['pistachio', 'green-split-nut', 'food', '开心果', 'фисташка', 'فستق'],
  ['hazelnut', 'round-sweet-nut', 'food', '榛子', 'фундук', 'بندق'],
  ['chestnut', 'roast-brown-nut', 'food', '板栗', 'каштан', 'كستناء'],
  ['beef', 'cow-meat', 'food', '牛肉', 'говядина', 'لحم بقر'],
  ['pork', 'pig-meat', 'food', '猪肉', 'свинина', 'لحم خنزير'],
  ['lamb meat', 'lamb-meat', 'food', '羊肉', 'баранина', 'لحم ضأن'],
  ['chicken meat', 'chicken-meat', 'food', '鸡肉', 'курица', 'لحم دجاج'],
  ['duck meat', 'duck-meat', 'food', '鸭肉', 'утка', 'لحم بط'],
  ['turkey meat', 'turkey-meat', 'food', '火鸡肉', 'индейка', 'لحم ديك رومي'],
  ['venison', 'deer-meat', 'food', '鹿肉', 'оленина', 'لحم غزال'],

  // Fermented dairy, soy, grains, staples, oils & fats
  ['yogurt', 'sour-ferment-milk', 'food', '酸奶', 'йогурт', 'زبادي'],
  ['kefir', 'fizz-ferment-milk', 'drink', '开菲尔', 'кефир', 'كفير'],
  ['tofu', 'press-bean-milk-block', 'food', '豆腐', 'тофу', 'توفو'],
  ['miso', 'ferment-bean-paste', 'food', '味噌', 'мисо', 'ميسو'],
  ['soy sauce', 'ferment-bean-sauce', 'food', '酱油', 'соевый соус', 'صلصة الصويا'],
  ['tempeh', 'ferment-bean-cake', 'food', '天贝', 'темпе', 'تيمبيه'],
  ['seitan', 'wheat-protein-meat', 'food', '面筋', 'сейтан', 'سيتان'],
  ['vinegar', 'sour-ferment-wine', 'food', '醋', 'уксус', 'خل'],
  ['ghee', 'clear-melt-butter', 'food', '酥油', 'гхи', 'سمن'],
  ['lard', 'render-pig-fat', 'food', '猪油', 'смалец', 'شحم الخنزير'],
  ['tallow', 'render-cow-fat', 'food', '牛油', 'говяжий жир', 'شحم البقر'],

  // Breads, pastas, dumplings, baked goods & breakfast
  ['pie', 'bake-crust-dish', 'food', '派', 'пирог', 'فطيرة'],
  ['pasta', 'wheat-dough-shape', 'food', '意大利面', 'паста', 'معكرونة'],
  ['noodle', 'long-dough-strip', 'food', '面条', 'лапша', 'نودلز'],
  ['dumpling', 'stuff-dough-bundle', 'food', '饺子', 'пельмень', 'زلابية'],
  ['tortilla', 'flat-corn-bread', 'food', '玉米饼', 'тортилья', 'تورتيلا'],
  ['pancake', 'flat-pan-cake', 'food', '煎饼', 'блин', 'فطيرة محلاة'],
  ['waffle', 'grid-crisp-cake', 'food', '华夫饼', 'вафля', 'وافل'],
  ['crepe', 'thin-pan-cake', 'food', '可丽饼', 'тонкий блин', 'كريب'],
  ['porridge', 'boil-grain-meal', 'food', '粥', 'каша', 'عصيدة'],
  ['oatmeal', 'boil-oat-meal', 'food', '燕麦粥', 'овсянка', 'دقيق الشوفان'],
  ['cereal', 'crisp-grain-flake', 'food', '谷物麦片', 'хлопья', 'حبوب الإفطار'],
  ['cracker', 'thin-crisp-bread', 'food', '苏打饼干', 'крекер', 'بسكويت مملح'],
  ['biscuit', 'soft-bake-bun', 'food', '松软小饼', 'бисквит', 'بسكويت'],
  ['cookie', 'sweet-bake-disk', 'food', '曲奇饼干', 'печенье', 'كعكة محلاة'],
  ['muffin', 'cup-bake-cake', 'food', '玛芬蛋糕', 'маффин', 'مافن'],
  ['bagel', 'boil-ring-bread', 'food', '贝果', 'бейгл', 'بيجل'],
  ['pretzel', 'twist-salt-bread', 'food', '椒盐卷饼', 'крендель', 'بريتزل'],
  ['croissant', 'crescent-butter-bread', 'food', '羊角面包', 'круассан', 'كرواسون'],
  ['sourdough', 'ferment-yeast-bread', 'food', '酸面包', 'хлеб на закваске', 'خبز العجين المخمر'],
  ['naan', 'oven-flat-bread', 'food', '馕', 'наан', 'نان'],
  ['pita', 'pocket-flat-bread', 'food', '皮塔饼', 'пита', 'خبز بيتا'],
  ['brioche', 'rich-egg-bread', 'food', '布里欧修', 'бриошь', 'بريوش'],
  ['donut', 'fry-sweet-ring', 'food', '甜甜圈', 'пончик', 'دونات'],
  ['brownie', 'dense-chocolate-cake', 'food', '布朗尼', 'брауни', 'براوني'],
  ['baklava', 'honey-nut-layer-cake', 'food', '果仁蜜饼', 'пахлава', 'بقلاوة'],
  ['mochi', 'pound-rice-cake', 'food', '麻糬', 'моти', 'موتشي'],
  ['couscous', 'steam-wheat-grain', 'food', '库斯库斯', 'кускус', 'كسكس'],
  ['quinoa', 'small-mountain-grain', 'food', '藜麦', 'киноа', 'كينوا'],
  ['polenta', 'boil-corn-paste', 'food', '玉米糊', 'полента', 'بولينتا'],
  ['risotto', 'cream-broth-rice', 'food', '意大利烩饭', 'ризотто', 'ريزوتو'],

  // Meats, dishes & world classics
  ['sausage', 'spice-meat-tube', 'food', '香肠', 'колбаса', 'سجق'],
  ['bacon', 'smoke-pig-strip', 'food', '培根', 'бекон', 'لحم مقدد'],
  ['ham', 'cure-pig-thigh', 'food', '火腿', 'ветчина', 'هام'],
  ['steak', 'thick-grill-meat', 'food', '牛排', 'стейк', 'ستيك'],
  ['roast', 'oven-roast-meat', 'food', '烤肉', 'жаркое', 'لحم مشوي'],
  ['curry', 'spice-sauce-stew', 'food', '咖喱', 'карри', 'كاري'],
  ['sushi', 'sour-rice-fish-roll', 'food', '寿司', 'суши', 'سوشي'],
  ['ramen', 'rich-broth-strip-soup', 'food', '拉面', 'рамэн', 'رامن'],
  ['pho', 'herb-cow-broth-soup', 'food', '越南河粉', 'фо', 'فو'],
  ['taco', 'fold-corn-bread-meal', 'food', '塔可', 'тако', 'تاكو'],
  ['burrito', 'wrap-bean-meat-roll', 'food', '墨西哥卷饼', 'буррито', 'بوريتو'],
  ['pizza', 'bake-cheese-flat-bread', 'food', '披萨', 'пицца', 'بيتزا'],
  ['sandwich', 'bread-fill-meal', 'food', '三明治', 'сэндвич', 'شطيرة'],
  ['burger', 'bun-meat-disk-meal', 'food', '汉堡', 'бургер', 'برجر'],
  ['omelet', 'fold-fry-egg', 'food', '煎蛋卷', 'омлет', 'عجة'],
  ['frittata', 'bake-vegetable-egg', 'food', '意式烘蛋', 'фриттата', 'فريتاتا'],
  ['falafel', 'fry-spice-bean-ball', 'food', '炸豆丸子', 'фалафель', 'فلافل'],
  ['kebab', 'grill-stick-meat', 'food', '烤肉串', 'кебаб', 'كباب'],
  ['paella', 'spice-rice-sea-dish', 'food', '西班牙海鲜饭', 'паэлья', 'باييلا'],
  ['biryani', 'fragrant-spice-rice-dish', 'food', '印度香饭', 'бирьяни', 'برياني'],
  ['lasagna', 'bake-layer-dough-dish', 'food', '千层面', 'лазанья', 'لازانيا'],
  ['ravioli', 'stuff-dough-pocket', 'food', '意式饺子', 'равиоли', 'رافيولي'],
  ['gnocchi', 'soft-potato-dough-lump', 'food', '马铃薯团子', 'ньокки', 'نيوكي'],
  ['ceviche', 'citrus-cure-raw-fish', 'food', '酸橘汁腌鱼', 'севиче', 'سيفيتشي'],

  // Condiments, ferments, dips & spreads
  ['pickle', 'salt-sour-cucumber', 'food', '酸黄瓜', 'солёный огурец', 'مخلل'],
  ['kimchi', 'spice-ferment-cabbage', 'food', '泡菜', 'кимчи', 'كيمتشي'],
  ['sauerkraut', 'sour-ferment-cabbage', 'food', '德国酸菜', 'квашеная капуста', 'ملفوف مخلل'],
  ['mayonnaise', 'whip-egg-oil-sauce', 'food', '蛋黄酱', 'майонез', 'مايونيز'],
  ['mustard', 'sharp-seed-paste', 'food', '芥末酱', 'горчица', 'خردل'],
  ['ketchup', 'sweet-red-sauce', 'food', '番茄酱', 'кетчуп', 'كاتشب'],
  ['salsa', 'chop-pepper-onion-sauce', 'food', '莎莎酱', 'сальса', 'صلصة'],
  ['hummus', 'smooth-bean-oil-paste', 'food', '鹰嘴豆泥', 'хумус', 'حمص'],
  ['tahini', 'grind-oil-seed-paste', 'food', '芝麻酱', 'тахини', 'طحينة'],
  ['pesto', 'crush-basil-nut-sauce', 'food', '青酱', 'песто', 'بيستو'],
  ['guacamole', 'crush-green-fruit-dip', 'food', '牛油果酱', 'гуакамоле', 'جواكامولي'],
  ['chutney', 'sweet-spice-fruit-sauce', 'food', '酸辣酱', 'чатни', 'تشاتني'],

  // Sweets, syrups & desserts
  ['syrup', 'thick-sweet-liquid', 'food', '糖浆', 'сироп', 'شراب محلى'],
  ['cocoa', 'roast-bitter-bean-powder', 'food', '可可粉', 'какао', 'كاكاو'],
  ['caramel', 'burn-melt-sugar', 'food', '焦糖', 'карамель', 'كراميل'],
  ['ice cream', 'freeze-sweet-cream', 'food', '冰淇淋', 'мороженое', 'آيس كريم'],
  ['sorbet', 'freeze-sweet-fruit-ice', 'food', '雪葩', 'сорбет', 'سوربيه'],
  ['custard', 'cook-egg-milk-cream', 'food', '卡仕达酱', 'заварной крем', 'كاسترد'],
  ['pudding', 'soft-sweet-milk-dessert', 'food', '布丁', 'пудинг', 'بودينغ'],
  ['marmalade', 'bitter-citrus-peel-jam_fruit', 'food', '柑橘果酱', 'мармелад', 'مربى الحمضيات'],
  ['cheesecake', 'sweet-cheese-cake', 'food', '芝士蛋糕', 'чизкейк', 'تشيز كيك'],
  ['meringue', 'whip-egg-sugar-foam', 'food', '蛋白霜', 'безе', 'مرينغ'],
  ['fudge', 'soft-butter-sugar-treat', 'food', '软糖块', 'фадж', 'فادج'],
  ['toffee', 'hard-butter-sugar-treat', 'food', '太妃糖', 'ирис', 'توفي'],
  ['marzipan', 'sweet-almond-paste', 'food', '杏仁糖膏', 'марципан', 'مرزبان'],

  // Spirits, fermented & brewed drinks
  ['whiskey', 'barrel-grain-liquor', 'drink', '威士忌', 'виски', 'ويسكي'],
  ['vodka', 'clear-grain-liquor', 'drink', '伏特加', 'водка', 'فودكا'],
  ['rum', 'sugar-ferment-liquor', 'drink', '朗姆酒', 'ром', 'رم'],
  ['gin', 'herb-berry-liquor', 'drink', '金酒', 'джин', 'جن'],
  ['brandy', 'fruit-wine-liquor', 'drink', '白兰地', 'бренди', 'براندي'],
  ['tequila', 'cactus-roast-liquor', 'drink', '龙舌兰酒', 'текила', 'تيكيلا'],
  ['absinthe', 'green-bitter-herb-liquor', 'drink', '苦艾酒', 'абсент', 'أفسنتين'],
  ['sake', 'ferment-rice-wine', 'drink', '清酒', 'саке', 'ساكي'],
  ['mead', 'ferment-honey-wine', 'drink', '蜂蜜酒', 'медовуха', 'شراب العسل المخمر'],
  ['cider', 'ferment-apple-juice', 'drink', '苹果酒', 'сидр', 'سايدر'],
  ['champagne', 'fizz-white-wine', 'drink', '香槟', 'шампанское', 'شمبانيا'],
  ['ale', 'warm-ferment-beer', 'drink', '艾尔啤酒', 'эль', 'إيل'],
  ['lager', 'cold-ferment-beer', 'drink', '拉格啤酒', 'лагер', 'لاغر'],
  ['stout', 'dark-roast-beer', 'drink', '世涛黑啤', 'стаут', 'ستاوت'],
  ['vermouth', 'herb-spice-wine', 'drink', '苦艾葡萄酒', 'вермут', 'فيرموث'],
  ['sherry', 'age-nut-wine', 'drink', '雪莉酒', 'херес', 'شيري'],
  ['port wine', 'sweet-strong-red-wine', 'drink', '波特酒', 'портвейн', 'نبيذ بورت'],

  // Coffee, tea & non-alcoholic drinks
  ['espresso', 'press-strong-coffee', 'drink', '意式浓缩', 'эспрессо', 'إسبريسو'],
  ['latte', 'steam-milk-coffee', 'drink', '拿铁', 'латте', 'لاتيه'],
  ['cappuccino', 'foam-milk-coffee', 'drink', '卡布奇诺', 'капучино', 'كابتشينو'],
  ['mocha', 'chocolate-milk-coffee', 'drink', '摩卡', 'мокко', 'موكا'],
  ['matcha', 'stone-grind-green-tea', 'drink', '抹茶', 'матча', 'ماتشا'],
  ['green tea', 'fresh-green-tea', 'drink', '绿茶', 'зелёный чай', 'شاي أخضر'],
  ['black tea', 'dark-roast-tea', 'drink', '红茶', 'чёрный чай', 'شاي أسود'],
  ['oolong', 'half-ferment-tea', 'drink', '乌龙茶', 'улун', 'شاي أولونغ'],
  ['chai', 'spice-milk-tea', 'drink', '香料奶茶', 'масала чай', 'شاي ماسالا'],
  ['herbal tea', 'steep-herb-drink', 'drink', '花草茶', 'травяной чай', 'شاي أعشاب'],
  ['lemonade', 'sweet-lemon-water', 'drink', '柠檬水', 'лимонад', 'عصير ليمون'],
  ['smoothie', 'blend-cold-fruit-drink', 'drink', '果昔', 'смузи', 'سموذي'],
  ['kombucha', 'fizz-ferment-tea', 'drink', '康普茶', 'комбуча', 'كومبوتشا'],
  ['hot chocolate', 'warm-milk-chocolate-drink', 'drink', '热巧克力', 'горячий шоколад', 'شوكولاتة ساخنة'],
  ['milkshake', 'whip-cold-milk-treat', 'drink', '奶昔', 'молочный коктейль', 'ميلك شيك'],
  ['lassi', 'blend-sour-milk-drink', 'drink', '拉西', 'ласси', 'لاسي'],
  ['horchata', 'sweet-rice-spice-milk', 'drink', '欧洽塔', 'орчата', 'أورشاتا'],
  ['kvass', 'ferment-rye-bread-drink', 'drink', '格瓦斯', 'квас', 'كفاس'],
  ['ginger beer', 'fizz-spice-root-drink', 'drink', '姜汁啤酒', 'имбирное пиво', 'بيرة الزنجبيل'],
  ['root beer', 'sweet-root-bark-drink', 'drink', '沙士汽水', 'корневое пиво', 'رووت بير'],
  ['soda', 'fizz-sweet-water', 'drink', '汽水', 'газировка', 'صودا'],
  ['sparkling water', 'fizz-clear-water', 'drink', '气泡水', 'газированная вода', 'مياه فوارة'],
  ['coconut water', 'clear-palm_tree-nut-water', 'drink', '椰子水', 'кокосовая вода', 'ماء جوز الهند'],
  ['almond milk', 'press-almond-milk', 'drink', '杏仁奶', 'миндальное молоко', 'حليب اللوز'],
  ['oat milk', 'press-oat-milk', 'drink', '燕麦奶', 'овсяное молоко', 'حليب الشوفان'],
  ['soy milk', 'press-bean-milk', 'drink', '豆浆', 'соевое молоко', 'حليب الصويا'],

  // Everyday global culinary staples, cheeses, produce & dishes
  ['olive oil', 'press-olive-oil', 'food', '橄榄油', 'оливковое масло', 'زيت الزيتون'],
  ['sesame oil', 'roast-seed-oil', 'food', '芝麻油', 'кунжутное масло', 'زيت السمسم'],
  ['coconut oil', 'press-palm_tree-oil', 'food', '椰子油', 'кокосовое масло', 'زيت جوز الهند'],
  ['peanut butter', 'grind-earth-nut-paste', 'food', '花生酱', 'арахисовая паста', 'زبدة الفول السوداني'],
  ['maple syrup', 'boil-tree-sap-liquid', 'food', '枫糖浆', 'кленовый сироп', 'شراب القيقب'],
  ['molasses', 'dark-thick-sugar-liquid', 'food', '糖蜜', 'патока', 'دبس السكر'],
  ['brown sugar', 'dark-raw-sugar', 'food', '红糖', 'коричневый сахар', 'سكر بني'],
  ['sea salt', 'dry-sea-salt', 'food', '海盐', 'морская соль', 'ملح البحر'],
  ['cheddar', 'sharp-age-cheese', 'food', '切达奶酪', 'чеддер', 'شيدر'],
  ['mozzarella', 'soft-stretch-cheese', 'food', '马苏里拉奶酪', 'моцарелла', 'موزاريلا'],
  ['parmesan', 'hard-grain-cheese', 'food', '帕玛森奶酪', 'пармезан', 'بارميزان'],
  ['feta', 'salt-sheep-cheese', 'food', '羊乳酪', 'фета', 'فيتا'],
  ['brie', 'soft-white-crust-cheese', 'food', '布里奶酪', 'бри', 'بري'],
  ['ricotta', 'soft-sweet-milk-cheese', 'food', '里科塔奶酪', 'рикотта', 'ريكوتا'],
  ['blue cheese', 'mold-vein-cheese', 'food', '蓝纹奶酪', 'сыр с плесенью', 'جبن أزرق'],
  ['cream cheese', 'smooth-spread-cheese', 'food', '奶油奶酪', 'сливочный сыр', 'جبن كريمي'],
  ['sour cream', 'ferment-thick-cream', 'food', '酸奶油', 'сметана', 'قشدة حامضة'],
  ['whipped cream', 'whip-foam-cream', 'food', '鲜奶油', 'взбитые сливки', 'قشدة مخفوقة'],
  ['buttermilk', 'sour-butter-milk', 'drink', '酪乳', 'пахта', 'لبن مخيض'],
  ['cornbread', 'bake-corn-bread', 'food', '玉米面包', 'кукурузный хлеб', 'خبز الذرة'],
  ['flatbread', 'thin-flat-bread', 'food', '大饼', 'лепёшка', 'خبز مسطح'],
  ['shortbread', 'crisp-butter-disk', 'food', '黄油酥饼', 'песочное печенье', 'بسكويت الزبدة'],
  ['gingerbread', 'sweet-spice-root-cake', 'food', '姜饼', 'пряник', 'خبز الزنجبيل'],
  ['apple pie', 'bake-apple-crust-dish', 'food', '苹果派', 'яблочный пирог', 'فطيرة التفاح'],
  ['pumpkin pie', 'bake-squash_plant-crust-dish', 'food', '南瓜派', 'тыквенный пирог', 'فطيرة اليقطين'],
  ['chicken soup', 'warm-chicken-broth-soup', 'food', '鸡汤', 'куриный суп', 'حساء الدجاج'],
  ['tomato soup', 'smooth-red-fruit-soup', 'food', '番茄汤', 'томатный суп', 'حساء الطماطم'],
  ['miso soup', 'ferment-bean-broth-soup', 'food', '味噌汤', 'мисо суп', 'حساء الميسو'],
  ['fried rice', 'pan-fry-rice-dish', 'food', '炒饭', 'жареный рис', 'أرز مقلي'],
  ['spring roll', 'crisp-wrap-vegetable-roll', 'food', '春卷', 'спринг-ролл', 'لفائف الربيع'],
  ['scrambled egg', 'stir-pan-fry-egg', 'food', '炒蛋', 'яичница-болтунья', 'بيض مخفوق'],
  ['boiled egg', 'boil-shell-egg', 'food', '水煮蛋', 'варёное яйцо', 'بيض مسلوق'],
  ['fried egg', 'pan-fry-egg', 'food', '煎蛋', 'жареное яйцо', 'بيض مقلي'],
  ['mashed potato', 'crush-butter-potato', 'food', '土豆泥', 'картофельное пюре', 'بطاطس مهروسة'],
  ['baked potato', 'oven-bake-potato', 'food', '烤土豆', 'печёный картофель', 'بطاطس مشوية'],
  ['french fry', 'crisp-fry-potato-strip', 'food', '炸薯条', 'картофель фри', 'بطاطس مقلية'],
  ['chickpea', 'round-nut-bean', 'food', '鹰嘴豆', 'нут', 'حمص'],
  ['lentil', 'flat-lens-bean', 'food', '扁豆', 'чечевица', 'عدس'],
  ['black bean', 'dark-black-bean', 'food', '黑豆', 'чёрная фасоль', 'فاصوليا سوداء'],
  ['sweet potato', 'sweet-orange-root', 'food', '红薯', 'батат', 'بطاطا حلوة'],
  ['eggplant', 'purple-shine-fruit', 'food', '茄子', 'баклажан', 'باذنجان'],
  ['zucchini', 'green-soft-squash_plant', 'food', '西葫芦', 'кабачок', 'كوسا'],
  ['cauliflower', 'white-head-cabbage', 'food', '花椰菜', 'цветная капуста', 'قرنبيط'],
  ['asparagus', 'green-spring-shoot', 'food', '芦笋', 'спаржа', 'هليون'],
  ['celery', 'crisp-green-stalk', 'food', '芹菜', 'сельдерей', 'كرفس'],
  ['radish', 'sharp-red-root', 'food', '小萝卜', 'редис', 'فجل'],
  ['turnip', 'white-round-root', 'food', '芜菁', 'репа', 'لفت'],
  ['kale', 'curl-dark-leaf', 'food', '羽衣甘蓝', 'кейл', 'كرنب أجعد'],
  ['cranberry', 'sour-marsh-berry', 'food', '蔓越莓', 'клюква', 'توت بري'],
  ['pomegranate', 'red-seed-crown-fruit', 'food', '石榴', 'гранат', 'رمان'],
  ['persimmon', 'sweet-orange-autumn-fruit', 'food', '柿子', 'хурма', 'كاكا'],
  ['guava', 'pink-seed-tropical-fruit', 'food', '番石榴', 'гуава', 'جوافة'],
  ['papaya', 'soft-orange-tropical-fruit', 'food', '木瓜', 'папайя', 'بابايا'],
  ['kiwi', 'fuzz-green-sour-fruit', 'food', '猕猴桃', 'киви', 'كيوي'],
  ['grapefruit', 'bitter-pink-citrus', 'food', '西柚', 'грейпфрут', 'جريب فروت'],
  ['cantaloupe', 'net-skin-orange-squash_plant', 'food', '哈密瓜', 'дыня', 'شمام'],
  ['pecan', 'sweet-brown-shell-nut', 'food', '碧根果', 'пекан', 'بيكان'],
  ['pine nut', 'sweet-pine-cone-seed', 'food', '松子', 'кедровый орех', 'صنوبر'],
  ['oyster', 'rough-shell-sea-clam', 'food', '生蚝', 'устрица', 'محار'],
  ['mussel', 'dark-oval-sea-clam', 'food', '青口贝', 'мидия', 'بلح البحر'],
  ['scallop', 'fan-shell-sea-clam', 'food', '扇贝', 'морской гребешок', 'اسكالوب'],
  ['caviar', 'salt-fish-egg', 'food', '鱼子酱', 'икра', 'كافيار'],
]

// ============================================================================
// TIER 2 HERB SYNTHESIS TABLES
// ============================================================================

// Latin pharmaceutical organ -> seated base leaf/leaves
const LATIN_ORGAN: Record<string, string[]> = {
  radix: ['root'],
  cortex: ['bark'],
  folium: ['leaf'],
  flos: ['flower'],
  corolla: ['flower'],
  fructus: ['fruit'],
  semen: ['seed'],
  rhizoma: ['root', 'stem'],
  herba: ['herb'],
  bulbus: ['bulb'],
  tuber: ['root', 'lump'],
  resina: ['resin'],
  balsamum: ['resin'],
  lignum: ['wood'],
  pericarpium: ['fruit', 'peel'],
  exocarpium: ['fruit', 'peel'],
  endocarpium: ['fruit', 'shell'],
  testa: ['seed', 'skin'],
  arillus: ['seed', 'cover'],
  spica: ['spike'],
  caulis: ['stem'],
  ramulus: ['twig'],
  medulla: ['heart', 'stem'],
  pollen: ['pollen'],
  oleum: ['oil'],
  stigma: ['flower', 'tip'],
  stamen: ['flower', 'thread'],
  calyx: ['flower', 'cup'],
  cacumen: ['shoot', 'tip'],
  sclerotium: ['fungus'],
  fungi: ['fungus'],
  fungus: ['fungus'],
  thallus: ['lichen'],
  lichen: ['lichen'],
  galla: ['lump'],
  concha: ['shell'],
  cornu: ['horn'],
  os: ['bone'],
  periostracum: ['bug', 'shell'],
}

// Chinese botanical/TCM character -> seated base atom
const ZH_HERB_CHAR: Record<string, string> = {
  // Colors
  红: 'red', 紅: 'red', 赤: 'red', 朱: 'red', 丹: 'red', 绯: 'red',
  黄: 'yellow', 黃: 'yellow', 金: 'gold',
  白: 'white', 银: 'silver', 銀: 'silver', 素: 'white',
  黑: 'black', 乌: 'black', 烏: 'black', 玄: 'dark', 墨: 'black',
  青: 'green', 绿: 'green', 綠: 'green', 翠: 'green', 苍: 'pale', 蒼: 'pale',
  紫: 'purple', 蓝: 'blue', 藍: 'blue', 灰: 'gray', 褐: 'brown', 棕: 'brown',
  // Tastes, qualities & preparation
  苦: 'bitter', 甘: 'sweet', 甜: 'sweet', 酸: 'sour', 辛: 'sharp', 辣: 'sharp',
  香: 'fragrant', 臭: 'foul', 毒: 'poison',
  凉: 'cool', 寒: 'cold', 冰: 'ice', 温: 'warm', 热: 'heat', 火: 'fire',
  生: 'raw', 熟: 'cook', 炙: 'roast', 制: 'cure', 製: 'cure', 炒: 'fry', 干: 'dry', 鮮: 'fresh', 鲜: 'fresh',
  大: 'big', 巨: 'giant', 小: 'small', 细: 'fine', 細: 'fine',
  长: 'long', 長: 'long', 短: 'short', 圆: 'round', 扁: 'flat', 厚: 'thick', 薄: 'thin',
  硬: 'hard', 软: 'soft', 野: 'wild', 真: 'true', 老: 'old', 嫩: 'young', 空: 'hollow',
  独: 'single', 獨: 'single', 双: 'twin', 三: 'three', 五: 'five', 七: 'seven', 九: 'nine', 百: 'hundred', 千: 'thousand', 万: 'many', 半: 'half', 两: 'two',
  // Nature, habitat & seasons
  山: 'mountain', 川: 'river', 河: 'river', 海: 'sea', 水: 'water', 泽: 'marsh', 溪: 'stream',
  土: 'soil', 地: 'earth', 石: 'stone', 岩: 'rock', 沙: 'sand', 砂: 'sand',
  风: 'wind', 風: 'wind', 云: 'cloud', 雪: 'snow', 霜: 'frost', 露: 'dew',
  天: 'sky', 日: 'sun', 月: 'moon', 星: 'star',
  春: 'spring', 夏: 'summer', 秋: 'autumn', 冬: 'winter',
  南: 'south', 北: 'north', 东: 'east', 東: 'east', 西: 'west',
  // Botanical organs & plant archetypes
  草: 'herb', 根: 'root', 皮: 'bark', 叶: 'leaf', 葉: 'leaf', 花: 'flower',
  果: 'fruit', 子: 'seed', 仁: 'seed', 核: 'seed', 实: 'fruit',
  藤: 'vine', 蔓: 'vine', 木: 'wood', 树: 'tree', 枝: 'twig', 茎: 'stem', 芽: 'sprout', 穗: 'spike', 刺: 'thorn',
  竹: 'bamboo', 松: 'pine', 柏: 'pine', 桑: 'berry', 柳: 'willow', 榆: 'tree', 槐: 'tree', 椿: 'tree', 桐: 'tree',
  桂: 'spice', 姜: 'root', 麻: 'fiber', 莲: 'lotus', 蓮: 'lotus', 荷: 'lotus',
  菊: 'flower', 兰: 'flower', 蘭: 'flower', 梅: 'fruit', 桃: 'peach', 杏: 'fruit', 梨: 'pear', 枣: 'date_fruit', 棗: 'date_fruit',
  瓜: 'squash_plant', 豆: 'bean', 麦: 'wheat', 麥: 'wheat', 米: 'rice', 谷: 'grain',
  葱: 'onion', 蒜: 'bulb', 椒: 'pepper', 茶: 'tea', 芝: 'mushroom', 菇: 'mushroom',
  苔: 'moss', 藓: 'moss', 藻: 'algae', 芦: 'reed', 蘆: 'reed', 苇: 'reed', 蒲: 'reed',
  葛: 'vine', 胶: 'resin', 脂: 'resin', 膏: 'balm', 油: 'oil', 粉: 'powder', 炭: 'charcoal', 药: 'medicine', 藥: 'medicine',
  参: 'root', 參: 'root', 苓: 'fungus', 术: 'root', 朮: 'root', 芩: 'root', 芪: 'root', 芷: 'root', 归: 'root', 歸: 'root',
  葵: 'flower', 艾: 'herb', 蔻: 'pod', 蔲: 'pod', 姜黄: 'root', 桔: 'citrus', 橘: 'citrus', 橙: 'citrus', 柚: 'citrus', 枳: 'citrus',
  // Animals, body & vivid imagery in TCM herb names
  龙: 'dragon', 龍: 'dragon', 虎: 'tiger', 牛: 'cow', 马: 'horse', 馬: 'horse', 羊: 'sheep', 猪: 'pig', 豬: 'pig',
  狗: 'dog', 犬: 'dog', 鸡: 'chicken', 鷄: 'chicken', 鸭: 'duck', 鹤: 'bird', 鶴: 'bird', 凤: 'bird', 雀: 'bird', 鹰: 'hawk', 燕: 'bird',
  蛇: 'snake', 龟: 'turtle', 龜: 'turtle', 鳖: 'turtle', 鱼: 'fish', 蝉: 'bug', 虫: 'bug', 蟲: 'bug', 蜂: 'bee', 蝎: 'scorpion', 蚓: 'worm',
  鹿: 'deer', 熊: 'bear', 猴: 'monkey', 鼠: 'mouse', 兔: 'rabbit', 猫: 'cat', 狼: 'wolf', 象: 'elephant', 狐: 'fox',
  骨: 'bone', 血: 'blood', 肉: 'meat', 心: 'heart', 肝: 'liver', 肾: 'kidney', 肺: 'lung', 脑: 'brain', 腦: 'brain',
  目: 'eye', 眼: 'eye', 耳: 'ear', 舌: 'tongue', 牙: 'tooth', 齿: 'tooth', 膝: 'knee', 须: 'hair', 毛: 'hair',
  尾: 'tail', 角: 'horn', 甲: 'shell', 壳: 'shell', 殼: 'shell', 羽: 'feather', 爪: 'claw', 筋: 'tendon', 腹: 'belly',
  首: 'head', 头: 'head', 頭: 'head', 手: 'hand', 足: 'foot', 脚: 'foot', 掌: 'palm', 乳: 'milk',
  母: 'mother', 仙: 'spirit', 神: 'divine', 女: 'female', 男: 'male', 童: 'child', 人: 'person', 佛: 'holy',
  玉: 'gem', 珠: 'pearl', 钱: 'coin', 铃: 'bell', 灯: 'lamp', 伞: 'umbrella', 扇: 'fan', 钩: 'hook', 针: 'needle',
  刀: 'knife', 剑: 'sword', 箭: 'arrow', 鞭: 'whip', 带: 'band', 衣: 'cloth', 船: 'boat', 车: 'cart', 门: 'door',
  铁: 'iron', 铜: 'copper', 铅: 'lead_metal', 硫: 'sulfur', 盐: 'salt', 蜜: 'honey', 酒: 'wine', 醋: 'sour',
  通: 'open', 活: 'vital', 续: 'join', 断: 'break', 穿: 'pierce', 破: 'break', 益: 'good', 智: 'wise', 决: 'clear', 明: 'bright',
  防: 'guard', 镇: 'calm', 安: 'calm', 宁: 'calm', 欢: 'happy', 合: 'join', 连: 'link', 远: 'far', 志: 'will',
  威: 'strong', 灵: 'spirit', 覆: 'cover', 盆: 'bowl', 车前: 'plant', 泽泻: 'marsh', 枸: 'berry', 杞: 'berry',
  补: 'heal', 续断: 'join', 益母: 'mother', 伸: 'stretch', 舒: 'ease', 宽: 'wide', 清: 'clear', 降: 'calm',
}

// English botanical & Ayurvedic modifier words -> seated base atom
const HERB_EN_WORD: Record<string, string> = {
  // Colors
  red: 'red', crimson: 'red', scarlet: 'red', ruby: 'red', blood: 'blood',
  yellow: 'yellow', golden: 'gold', gold: 'gold', amber: 'amber',
  white: 'white', silver: 'silver', pale: 'pale', snow: 'snow', ivory: 'white',
  black: 'black', dark: 'dark', dusky: 'dark', night: 'night',
  green: 'green', blue: 'blue', purple: 'purple', violet: 'purple', pink: 'pink', rose: 'rose',
  brown: 'brown', orange: 'orange', gray: 'gray', grey: 'gray',
  // Tastes, scents, traits
  sweet: 'sweet', bitter: 'bitter', sour: 'sour', sharp: 'sharp', spicy: 'spice', hot: 'heat',
  fragrant: 'fragrant', aromatic: 'fragrant', scented: 'scent', musk: 'scent', stinking: 'foul',
  wild: 'wild', true: 'true', common: 'common', false: 'false', sacred: 'sacred', holy: 'holy',
  great: 'great', giant: 'giant', big: 'big', large: 'large', small: 'small', little: 'small', tiny: 'tiny', dwarf: 'small',
  long: 'long', short: 'short', broad: 'wide', wide: 'wide', narrow: 'narrow', fine: 'fine', thin: 'thin', thick: 'thick',
  round: 'round', flat: 'flat', pointed: 'sharp', spiked: 'spike', thorny: 'thorn', spiny: 'spine', prickly: 'thorn',
  hairy: 'hair', woolly: 'hair', velvet: 'velvet', velvety: 'velvet', silk: 'silk', silky: 'silk', smooth: 'smooth', rough: 'rough',
  sticky: 'glue', gum: 'gum', resin: 'resin', milk: 'milk', milky: 'milk', wax: 'wax', waxy: 'wax', oil: 'oil', oily: 'oil',
  fresh: 'fresh', dry: 'dry', dried: 'dry', raw: 'raw', prepared: 'cure', roasted: 'roast', cooked: 'cook',
  // Habitats & geography (physical biomes only)
  water: 'water', marsh: 'marsh', swamp: 'swamp', river: 'river', sea: 'sea', beach: 'coast', coast: 'coast',
  mountain: 'mountain', hill: 'hill', rock: 'rock', stone: 'stone', sand: 'sand', desert: 'desert',
  forest: 'forest', wood: 'wood', meadow: 'meadow', field: 'field', garden: 'garden', country: 'field',
  spring: 'spring', summer: 'summer', autumn: 'autumn', winter: 'winter',
  // Animals & imagery
  horse: 'horse', cow: 'cow', ox: 'ox', bull: 'bull', goat: 'goat', sheep: 'sheep', pig: 'pig', hog: 'pig',
  dog: 'dog', wolf: 'wolf', fox: 'fox', cat: 'cat', tiger: 'tiger', lion: 'lion', bear: 'bear', deer: 'deer',
  elephant: 'elephant', monkey: 'monkey', mouse: 'mouse', rat: 'rat', rabbit: 'rabbit', hare: 'hare',
  bird: 'bird', crow: 'crow', raven: 'raven', dove: 'dove', duck: 'duck', goose: 'goose', chicken: 'chicken',
  snake: 'snake', serpent: 'snake', dragon: 'dragon', turtle: 'turtle', frog: 'frog', fish: 'fish',
  bee: 'bee', butterfly: 'butterfly', spider: 'spider', worm: 'worm', bug: 'bug', flea: 'flea',
  // Body & structure
  heart: 'heart', eye: 'eye', ear: 'ear', tongue: 'tongue', tooth: 'tooth', head: 'head', foot: 'foot', hand: 'hand',
  bone: 'bone', horn: 'horn', claw: 'claw', wing: 'wing', tail: 'tail', hair: 'hair', beard: 'beard',
  moon: 'moon', sun: 'sun', star: 'star', fire: 'fire', flame: 'flame', sky: 'sky', wind: 'wind', rain: 'rain',
  iron: 'iron', copper: 'copper', lead: 'lead_metal', pearl: 'pearl', coral: 'coral', crystal: 'crystal',
  bell: 'bell', trumpet: 'horn', drum: 'drum', drumstick: 'drum', umbrella: 'umbrella', fan: 'fan',
  bottle: 'bottle', cup: 'cup', crown: 'crown', globe: 'sphere', ball: 'ball', arrow: 'arrow', sword: 'sword',
  king: 'chief', queen: 'chief', mother: 'mother', maiden: 'young', maidenhair: 'hair',
  // Botanical words
  herb: 'herb', plant: 'herb', weed: 'weed', wort: 'herb', grass: 'grass', sedge: 'grass', reed: 'reed', rush: 'reed',
  vine: 'vine', creeper: 'vine', climber: 'vine', bush: 'bush', shrub: 'bush', tree: 'tree',
  root: 'root', rhizome: 'root', tuber: 'lump', bulb: 'bulb', corm: 'bulb',
  bark: 'bark', stem: 'stem', stalk: 'stalk', twig: 'twig', branch: 'twig', shoot: 'shoot',
  leaf: 'leaf', leaves: 'leaf', leaved: 'leaf', needle: 'needle', frond: 'leaf',
  flower: 'flower', flowers: 'flower', flowering: 'flower', blossom: 'blossom', bud: 'bud', petal: 'petal',
  fruit: 'fruit', berry: 'berry', berried: 'berry', nut: 'nut', seed: 'seed', seeds: 'seed', kernel: 'seed',
  pod: 'pod', bean: 'bean', pea: 'pea', grain: 'grain', peel: 'peel', rind: 'peel', husk: 'husk', shell: 'shell',
  fern: 'fern', moss: 'moss', lichen: 'lichen', algae: 'algae', kelp: 'kelp', mushroom: 'mushroom', fungus: 'fungus',
  // Specific common plant names in English herb titles
  basil: 'basil', mint: 'mint', sage: 'sage_herb', lotus: 'lotus', lily: 'flower', daisy: 'flower',
  jasmine: 'flower', iris: 'iris', orchid: 'flower', tulip: 'flower', poppy: 'flower',
  gourd: 'squash_plant', melon: 'squash_plant', cucumber: 'cucumber', pumpkin: 'squash_plant', squash: 'squash_plant',
  pepper: 'pepper', ginger: 'root', turmeric: 'root', garlic: 'bulb', onion: 'onion', leek: 'onion',
  mustard: 'spice', celery: 'stalk', fennel: 'herb', cumin: 'seed', coriander: 'herb', parsley: 'herb',
  apple: 'apple', pear: 'pear', peach: 'peach', plum: 'fruit', cherry: 'fruit', fig: 'fig', date: 'date_fruit',
  grape: 'grape', lemon: 'lemon', lime: 'lime_fruit', citron: 'citrus', citrus: 'citrus',
  pomegranate: 'fruit', persimmon: 'fruit', gooseberry: 'berry', mulberry: 'berry', banana: 'banana',
  olive: 'olive', almond: 'almond', walnut: 'nut', chestnut: 'nut', coconut: 'nut',
  barley: 'barley', wheat: 'wheat', rice: 'rice', oat: 'oat', corn: 'corn', millet: 'millet', gram: 'bean', lentil: 'bean',
  pine: 'pine', cedar: 'pine', fir: 'pine', cypress: 'pine', oak: 'oak', beech: 'beech', willow: 'willow',
  aspen: 'aspen', bamboo: 'bamboo', palm: 'palm_tree', teak: 'wood', ebony: 'wood', sandalwood: 'wood',
  cactus: 'cactus', cotton: 'cotton', flax: 'flax', hemp: 'fiber', jute: 'fiber', cane: 'stalk', sugarcane: 'sugar',
  mallow: 'herb', thistle: 'thorn', nettle: 'herb', nightshade: 'herb', yam: 'root', potato: 'potato',
  cabbage: 'cabbage', beet: 'beet', radish: 'root', turnip: 'root', carrot: 'root',
  spikenard: 'root', valerian: 'root', ginseng: 'root', aconite: 'poison', rhubarb: 'root',
  cinnamon: 'bark', cardamom: 'pod', clove: 'bud', nutmeg: 'seed', saffron: 'spice',
  camphor: 'resin', myrrh: 'resin', frankincense: 'resin', olibanum: 'resin', bdellium: 'resin', lac: 'resin',
  pitch: 'pitch_tar', mineral: 'mineral',
  stonebreaker: 'stone', breaker: 'break', puncture: 'pierce', spreading: 'wide', climbing: 'vine', walking: 'walk',
  intellect: 'mind', touch: 'touch', brand: 'ember', marking: 'mark', physic: 'medicine',
  five: 'five', three: 'three', four: 'four', two: 'two', one: 'one', seven: 'seven', nine: 'nine',
}

// Medicinal action hints from Amidha preview text -> seated base atom
const PREVIEW_HINTS: Array<[RegExp, string]> = [
  [/\b(brain|memory|intellect|mental|cognitive|mind)\b/i, 'mind'],
  [/\b(sleep|insomnia|sedative|calm|stress|anxiety)\b/i, 'calm'],
  [/\b(heart|cardio|cardiotonic)\b/i, 'heart'],
  [/\b(liver|hepat|jaundice|spleen)\b/i, 'liver'],
  [/\b(kidney|urinary|diuretic|bladder)\b/i, 'kidney'],
  [/\b(asthma|cough|bronch|respiratory|lung|throat)\b/i, 'lung'],
  [/\b(fever|antipyretic|cooling|burning)\b/i, 'cool'],
  [/\b(skin|leucoderma|vitiligo|eczema|acne|itch|complexion)\b/i, 'skin'],
  [/\b(wound|bleeding|hemostatic|ulcer|fracture|bone)\b/i, 'wound'],
  [/\b(hair|scalp)\b/i, 'hair'],
  [/\b(eye|vision|eyesight)\b/i, 'eye'],
  [/\b(joint|arthritis|swelling|inflammation|pain)\b/i, 'joint'],
  [/\b(blood|purif|detox)\b/i, 'blood'],
  [/\b(worm|parasite|helminth)\b/i, 'worm'],
  [/\b(digestion|digestive|stomach|gut|diarrhea|constipation|bloating|appetite)\b/i, 'gut'],
  [/\b(immunity|rejuvenat|vitality|strength|tonic|energy)\b/i, 'vital'],
  [/\b(nerve|nervous)\b/i, 'nerve'],
  [/\b(sugar|diabetes|metabolism)\b/i, 'sugar'],
  [/\b(tooth|dental|gum)\b/i, 'tooth'],
  [/\b(fertility|reproductive|uterine|lactation)\b/i, 'fertile'],
]

// ============================================================================
// TIER 2 FOOD & DRINK SYNTHESIS TABLES
// ============================================================================

// Culinary head words recognized at the head of clean food & drink names
const FOOD_HEAD: Record<string, { leaves: string[]; sub: 'food' | 'drink' }> = {
  // Drinks
  tea: { leaves: ['tea'], sub: 'drink' },
  coffee: { leaves: ['coffee'], sub: 'drink' },
  wine: { leaves: ['wine'], sub: 'drink' },
  beer: { leaves: ['beer'], sub: 'drink' },
  ale: { leaves: ['beer'], sub: 'drink' },
  lager: { leaves: ['cold', 'beer'], sub: 'drink' },
  stout: { leaves: ['dark', 'beer'], sub: 'drink' },
  porter: { leaves: ['dark', 'beer'], sub: 'drink' },
  pilsner: { leaves: ['pale', 'beer'], sub: 'drink' },
  cider: { leaves: ['apple', 'wine'], sub: 'drink' },
  mead: { leaves: ['honey', 'wine'], sub: 'drink' },
  juice: { leaves: ['juice'], sub: 'drink' },
  nectar: { leaves: ['nectar'], sub: 'drink' },
  milk: { leaves: ['milk'], sub: 'drink' },
  water: { leaves: ['water'], sub: 'drink' },
  soda: { leaves: ['fizz', 'drink'], sub: 'drink' },
  cola: { leaves: ['dark', 'fizz', 'drink'], sub: 'drink' },
  drink: { leaves: ['drink'], sub: 'drink' },
  beverage: { leaves: ['drink'], sub: 'drink' },
  punch: { leaves: ['fruit', 'drink'], sub: 'drink' },
  cocktail: { leaves: ['mix', 'liquor'], sub: 'drink' },
  liqueur: { leaves: ['sweet', 'liquor'], sub: 'drink' },
  liquor: { leaves: ['liquor'], sub: 'drink' },
  spirit: { leaves: ['liquor'], sub: 'drink' },
  spirits: { leaves: ['liquor'], sub: 'drink' },
  vodka: { leaves: ['clear', 'liquor'], sub: 'drink' },
  whiskey: { leaves: ['grain', 'liquor'], sub: 'drink' },
  whisky: { leaves: ['grain', 'liquor'], sub: 'drink' },
  bourbon: { leaves: ['corn', 'liquor'], sub: 'drink' },
  rum: { leaves: ['sugar', 'liquor'], sub: 'drink' },
  gin: { leaves: ['herb', 'liquor'], sub: 'drink' },
  brandy: { leaves: ['fruit', 'liquor'], sub: 'drink' },
  tequila: { leaves: ['cactus', 'liquor'], sub: 'drink' },
  sake: { leaves: ['rice', 'wine'], sub: 'drink' },
  sherry: { leaves: ['age', 'wine'], sub: 'drink' },
  vermouth: { leaves: ['herb', 'wine'], sub: 'drink' },
  champagne: { leaves: ['fizz', 'wine'], sub: 'drink' },
  latte: { leaves: ['milk', 'coffee'], sub: 'drink' },
  espresso: { leaves: ['strong', 'coffee'], sub: 'drink' },
  cappuccino: { leaves: ['foam', 'coffee'], sub: 'drink' },
  lemonade: { leaves: ['lemon', 'drink'], sub: 'drink' },
  limeade: { leaves: ['lime_fruit', 'drink'], sub: 'drink' },
  smoothie: { leaves: ['blend', 'drink'], sub: 'drink' },
  shake: { leaves: ['milk', 'shake'], sub: 'drink' },
  milkshake: { leaves: ['milk', 'shake'], sub: 'drink' },
  kombucha: { leaves: ['ferment', 'tea'], sub: 'drink' },
  kefir: { leaves: ['ferment', 'milk'], sub: 'drink' },
  tonic: { leaves: ['bitter', 'water'], sub: 'drink' },
  bitters: { leaves: ['bitter', 'extract'], sub: 'drink' },
  cooler: { leaves: ['cool', 'drink'], sub: 'drink' },
  fizz: { leaves: ['fizz', 'drink'], sub: 'drink' },
  sour: { leaves: ['sour', 'liquor'], sub: 'drink' },
  martini: { leaves: ['dry', 'liquor'], sub: 'drink' },
  eggnog: { leaves: ['egg', 'milk', 'drink'], sub: 'drink' },
  cocoa: { leaves: ['chocolate', 'drink'], sub: 'drink' },

  // Foods: breads, pastries, grains
  bread: { leaves: ['bread'], sub: 'food' },
  breads: { leaves: ['bread'], sub: 'food' },
  loaf: { leaves: ['loaf'], sub: 'food' },
  bun: { leaves: ['bun'], sub: 'food' },
  buns: { leaves: ['bun'], sub: 'food' },
  roll: { leaves: ['bread', 'roll'], sub: 'food' },
  rolls: { leaves: ['bread', 'roll'], sub: 'food' },
  toast: { leaves: ['toast'], sub: 'food' },
  bagel: { leaves: ['ring', 'bread'], sub: 'food' },
  bagels: { leaves: ['ring', 'bread'], sub: 'food' },
  biscuit: { leaves: ['soft', 'bun'], sub: 'food' },
  biscuits: { leaves: ['soft', 'bun'], sub: 'food' },
  muffin: { leaves: ['cup', 'cake'], sub: 'food' },
  muffins: { leaves: ['cup', 'cake'], sub: 'food' },
  pancake: { leaves: ['pan', 'cake'], sub: 'food' },
  pancakes: { leaves: ['pan', 'cake'], sub: 'food' },
  waffle: { leaves: ['grid', 'cake'], sub: 'food' },
  waffles: { leaves: ['grid', 'cake'], sub: 'food' },
  cracker: { leaves: ['crisp', 'bread'], sub: 'food' },
  crackers: { leaves: ['crisp', 'bread'], sub: 'food' },
  cookie: { leaves: ['sweet', 'disk'], sub: 'food' },
  cookies: { leaves: ['sweet', 'disk'], sub: 'food' },
  cake: { leaves: ['cake'], sub: 'food' },
  cakes: { leaves: ['cake'], sub: 'food' },
  pie: { leaves: ['crust', 'dish'], sub: 'food' },
  pies: { leaves: ['crust', 'dish'], sub: 'food' },
  tart: { leaves: ['open', 'cake'], sub: 'food' },
  pastry: { leaves: ['flake', 'cake'], sub: 'food' },
  dough: { leaves: ['dough'], sub: 'food' },
  crust: { leaves: ['crust'], sub: 'food' },
  flour: { leaves: ['flour'], sub: 'food' },
  meal: { leaves: ['coarse', 'flour'], sub: 'food' },
  bran: { leaves: ['grain', 'husk'], sub: 'food' },
  starch: { leaves: ['starch'], sub: 'food' },
  pasta: { leaves: ['wheat', 'dough'], sub: 'food' },
  noodle: { leaves: ['dough', 'strip'], sub: 'food' },
  noodles: { leaves: ['dough', 'strip'], sub: 'food' },
  macaroni: { leaves: ['tube', 'dough'], sub: 'food' },
  spaghetti: { leaves: ['long', 'dough'], sub: 'food' },
  dumpling: { leaves: ['stuff', 'dough'], sub: 'food' },
  dumplings: { leaves: ['stuff', 'dough'], sub: 'food' },
  tortilla: { leaves: ['flat', 'bread'], sub: 'food' },
  tortillas: { leaves: ['flat', 'bread'], sub: 'food' },
  pretzel: { leaves: ['twist', 'bread'], sub: 'food' },
  pretzels: { leaves: ['twist', 'bread'], sub: 'food' },
  chip: { leaves: ['crisp', 'chip'], sub: 'food' },
  chips: { leaves: ['crisp', 'chip'], sub: 'food' },
  popcorn: { leaves: ['foam', 'corn'], sub: 'food' },
  cereal: { leaves: ['grain', 'flake'], sub: 'food' },
  porridge: { leaves: ['boil', 'grain'], sub: 'food' },
  oatmeal: { leaves: ['oat', 'meal'], sub: 'food' },
  granola: { leaves: ['toast', 'oat'], sub: 'food' },
  rice: { leaves: ['rice'], sub: 'food' },
  wheat: { leaves: ['wheat'], sub: 'food' },
  oats: { leaves: ['oat'], sub: 'food' },
  oat: { leaves: ['oat'], sub: 'food' },
  barley: { leaves: ['barley'], sub: 'food' },
  rye: { leaves: ['rye'], sub: 'food' },
  corn: { leaves: ['corn'], sub: 'food' },
  millet: { leaves: ['millet'], sub: 'food' },
  grain: { leaves: ['grain'], sub: 'food' },
  grains: { leaves: ['grain'], sub: 'food' },

  // Dairy, eggs, oils, fats
  cheese: { leaves: ['cheese'], sub: 'food' },
  butter: { leaves: ['butter'], sub: 'food' },
  cream: { leaves: ['cream'], sub: 'food' },
  yogurt: { leaves: ['sour', 'milk'], sub: 'food' },
  egg: { leaves: ['egg'], sub: 'food' },
  eggs: { leaves: ['egg'], sub: 'food' },
  omelet: { leaves: ['fry', 'egg'], sub: 'food' },
  oil: { leaves: ['oil'], sub: 'food' },
  fat: { leaves: ['fat'], sub: 'food' },
  grease: { leaves: ['grease'], sub: 'food' },
  shortening: { leaves: ['solid', 'fat'], sub: 'food' },
  margarine: { leaves: ['plant', 'butter'], sub: 'food' },

  // Soups, sauces, dishes, salads
  soup: { leaves: ['soup'], sub: 'food' },
  broth: { leaves: ['broth'], sub: 'food' },
  stock: { leaves: ['meat', 'broth'], sub: 'food' },
  stew: { leaves: ['stew'], sub: 'food' },
  chili: { leaves: ['pepper', 'stew'], sub: 'food' },
  curry: { leaves: ['spice', 'stew'], sub: 'food' },
  salad: { leaves: ['salad'], sub: 'food' },
  sauce: { leaves: ['sauce'], sub: 'food' },
  gravy: { leaves: ['meat', 'sauce'], sub: 'food' },
  dressing: { leaves: ['salad', 'sauce'], sub: 'food' },
  dip: { leaves: ['thick', 'dip'], sub: 'food' },
  paste: { leaves: ['paste'], sub: 'food' },
  spread: { leaves: ['spread'], sub: 'food' },
  glaze: { leaves: ['glaze'], sub: 'food' },
  salsa: { leaves: ['pepper', 'sauce'], sub: 'food' },
  relish: { leaves: ['chop', 'sauce'], sub: 'food' },
  chutney: { leaves: ['fruit', 'sauce'], sub: 'food' },
  vinegar: { leaves: ['sour', 'wine'], sub: 'food' },
  mustard: { leaves: ['sharp', 'paste'], sub: 'food' },
  pizza: { leaves: ['cheese', 'bread'], sub: 'food' },
  sandwich: { leaves: ['bread', 'meal'], sub: 'food' },
  burger: { leaves: ['bun', 'meat'], sub: 'food' },
  taco: { leaves: ['fold', 'meal'], sub: 'food' },
  burrito: { leaves: ['wrap', 'meal'], sub: 'food' },

  // Sweets & desserts
  candy: { leaves: ['sugar', 'treat'], sub: 'food' },
  candies: { leaves: ['sugar', 'treat'], sub: 'food' },
  chocolate: { leaves: ['chocolate'], sub: 'food' },
  fudge: { leaves: ['soft', 'treat'], sub: 'food' },
  caramel: { leaves: ['burn', 'sugar'], sub: 'food' },
  syrup: { leaves: ['sweet', 'liquid'], sub: 'food' },
  honey: { leaves: ['honey'], sub: 'food' },
  sugar: { leaves: ['sugar'], sub: 'food' },
  jam: { leaves: ['jam_fruit'], sub: 'food' },
  jelly: { leaves: ['jelly'], sub: 'food' },
  marmalade: { leaves: ['citrus', 'jam_fruit'], sub: 'food' },
  preserves: { leaves: ['fruit', 'conserve'], sub: 'food' },
  pudding: { leaves: ['soft', 'dessert'], sub: 'food' },
  puddings: { leaves: ['soft', 'dessert'], sub: 'food' },
  custard: { leaves: ['egg', 'dessert'], sub: 'food' },
  gelatin: { leaves: ['sweet', 'gel'], sub: 'food' },
  sorbet: { leaves: ['fruit', 'ice'], sub: 'food' },
  sherbet: { leaves: ['cream', 'ice'], sub: 'food' },
  frosting: { leaves: ['sugar', 'glaze'], sub: 'food' },
  icing: { leaves: ['sugar', 'glaze'], sub: 'food' },
  dessert: { leaves: ['dessert'], sub: 'food' },
  snack: { leaves: ['snack'], sub: 'food' },
  snacks: { leaves: ['snack'], sub: 'food' },

  // Meats, poultry & seafood
  meat: { leaves: ['meat'], sub: 'food' },
  beef: { leaves: ['cow', 'meat'], sub: 'food' },
  veal: { leaves: ['young', 'cow', 'meat'], sub: 'food' },
  pork: { leaves: ['pig', 'meat'], sub: 'food' },
  ham: { leaves: ['cure', 'pig', 'meat'], sub: 'food' },
  bacon: { leaves: ['smoke', 'pig', 'meat'], sub: 'food' },
  lamb: { leaves: ['lamb', 'meat'], sub: 'food' },
  mutton: { leaves: ['sheep', 'meat'], sub: 'food' },
  chicken: { leaves: ['chicken', 'meat'], sub: 'food' },
  turkey: { leaves: ['turkey', 'meat'], sub: 'food' },
  duck: { leaves: ['duck', 'meat'], sub: 'food' },
  goose: { leaves: ['goose', 'meat'], sub: 'food' },
  quail: { leaves: ['quail', 'meat'], sub: 'food' },
  pheasant: { leaves: ['pheasant', 'meat'], sub: 'food' },
  venison: { leaves: ['deer', 'meat'], sub: 'food' },
  rabbit: { leaves: ['rabbit', 'meat'], sub: 'food' },
  sausage: { leaves: ['meat', 'tube'], sub: 'food' },
  sausages: { leaves: ['meat', 'tube'], sub: 'food' },
  salami: { leaves: ['dry', 'meat', 'tube'], sub: 'food' },
  steak: { leaves: ['thick', 'meat'], sub: 'food' },
  roast: { leaves: ['roast', 'meat'], sub: 'food' },
  chop: { leaves: ['rib', 'meat'], sub: 'food' },
  cutlet: { leaves: ['thin', 'meat'], sub: 'food' },
  jerky: { leaves: ['dry', 'meat'], sub: 'food' },
  patty: { leaves: ['meat', 'disk'], sub: 'food' },
  meatball: { leaves: ['meat', 'ball'], sub: 'food' },
  fish: { leaves: ['fish'], sub: 'food' },
  salmon: { leaves: ['salmon'], sub: 'food' },
  tuna: { leaves: ['tuna'], sub: 'food' },
  cod: { leaves: ['cod'], sub: 'food' },
  herring: { leaves: ['herring'], sub: 'food' },
  carp: { leaves: ['carp'], sub: 'food' },
  eel: { leaves: ['eel'], sub: 'food' },
  shark: { leaves: ['shark'], sub: 'food' },
  crab: { leaves: ['crab'], sub: 'food' },
  lobster: { leaves: ['lobster'], sub: 'food' },
  shrimp: { leaves: ['shrimp'], sub: 'food' },
  clam: { leaves: ['clam'], sub: 'food' },
  clams: { leaves: ['clam'], sub: 'food' },
  squid: { leaves: ['squid'], sub: 'food' },
  octopus: { leaves: ['octopus'], sub: 'food' },
  snail: { leaves: ['snail'], sub: 'food' },

  // Fruits, vegetables, legumes, nuts, fungi, spices
  apple: { leaves: ['apple'], sub: 'food' },
  apples: { leaves: ['apple'], sub: 'food' },
  applesauce: { leaves: ['apple', 'sauce'], sub: 'food' },
  pear: { leaves: ['pear'], sub: 'food' },
  pears: { leaves: ['pear'], sub: 'food' },
  peach: { leaves: ['peach'], sub: 'food' },
  peaches: { leaves: ['peach'], sub: 'food' },
  grape: { leaves: ['grape'], sub: 'food' },
  grapes: { leaves: ['grape'], sub: 'food' },
  raisin: { leaves: ['dry', 'grape'], sub: 'food' },
  raisins: { leaves: ['dry', 'grape'], sub: 'food' },
  berry: { leaves: ['berry'], sub: 'food' },
  berries: { leaves: ['berry'], sub: 'food' },
  lemon: { leaves: ['lemon'], sub: 'food' },
  lemons: { leaves: ['lemon'], sub: 'food' },
  lime: { leaves: ['lime_fruit'], sub: 'food' },
  limes: { leaves: ['lime_fruit'], sub: 'food' },
  orange: { leaves: ['orange', 'citrus'], sub: 'food' },
  oranges: { leaves: ['orange', 'citrus'], sub: 'food' },
  citrus: { leaves: ['citrus'], sub: 'food' },
  fig: { leaves: ['fig'], sub: 'food' },
  figs: { leaves: ['fig'], sub: 'food' },
  date: { leaves: ['date_fruit'], sub: 'food' },
  dates: { leaves: ['date_fruit'], sub: 'food' },
  banana: { leaves: ['banana'], sub: 'food' },
  bananas: { leaves: ['banana'], sub: 'food' },
  olive: { leaves: ['olive'], sub: 'food' },
  olives: { leaves: ['olive'], sub: 'food' },
  fruit: { leaves: ['fruit'], sub: 'food' },
  fruits: { leaves: ['fruit'], sub: 'food' },
  cherry: { leaves: ['pit', 'fruit'], sub: 'food' },
  cherries: { leaves: ['pit', 'fruit'], sub: 'food' },
  plum: { leaves: ['purple', 'fruit'], sub: 'food' },
  plums: { leaves: ['purple', 'fruit'], sub: 'food' },
  prune: { leaves: ['dry', 'fruit'], sub: 'food' },
  prunes: { leaves: ['dry', 'fruit'], sub: 'food' },
  apricot: { leaves: ['orange', 'fruit'], sub: 'food' },
  apricots: { leaves: ['orange', 'fruit'], sub: 'food' },
  melon: { leaves: ['sweet', 'squash_plant'], sub: 'food' },
  melons: { leaves: ['sweet', 'squash_plant'], sub: 'food' },
  squash: { leaves: ['squash_plant'], sub: 'food' },
  pumpkin: { leaves: ['orange', 'squash_plant'], sub: 'food' },
  cucumber: { leaves: ['cucumber'], sub: 'food' },
  cucumbers: { leaves: ['cucumber'], sub: 'food' },
  pickle: { leaves: ['sour', 'cucumber'], sub: 'food' },
  pickles: { leaves: ['sour', 'cucumber'], sub: 'food' },
  onion: { leaves: ['onion'], sub: 'food' },
  onions: { leaves: ['onion'], sub: 'food' },
  cabbage: { leaves: ['cabbage'], sub: 'food' },
  beet: { leaves: ['beet'], sub: 'food' },
  beets: { leaves: ['beet'], sub: 'food' },
  potato: { leaves: ['potato'], sub: 'food' },
  potatoes: { leaves: ['potato'], sub: 'food' },
  pepper: { leaves: ['pepper'], sub: 'food' },
  peppers: { leaves: ['pepper'], sub: 'food' },
  tomato: { leaves: ['red', 'fruit'], sub: 'food' },
  tomatoes: { leaves: ['red', 'fruit'], sub: 'food' },
  carrot: { leaves: ['orange', 'root'], sub: 'food' },
  carrots: { leaves: ['orange', 'root'], sub: 'food' },
  bean: { leaves: ['bean'], sub: 'food' },
  beans: { leaves: ['bean'], sub: 'food' },
  pea: { leaves: ['pea'], sub: 'food' },
  peas: { leaves: ['pea'], sub: 'food' },
  lentil: { leaves: ['flat', 'bean'], sub: 'food' },
  lentils: { leaves: ['flat', 'bean'], sub: 'food' },
  soybean: { leaves: ['oil', 'bean'], sub: 'food' },
  soybeans: { leaves: ['oil', 'bean'], sub: 'food' },
  tofu: { leaves: ['bean', 'block'], sub: 'food' },
  nut: { leaves: ['nut'], sub: 'food' },
  nuts: { leaves: ['nut'], sub: 'food' },
  almond: { leaves: ['almond'], sub: 'food' },
  almonds: { leaves: ['almond'], sub: 'food' },
  peanut: { leaves: ['earth', 'nut'], sub: 'food' },
  peanuts: { leaves: ['earth', 'nut'], sub: 'food' },
  walnut: { leaves: ['shell', 'nut'], sub: 'food' },
  walnuts: { leaves: ['shell', 'nut'], sub: 'food' },
  seed: { leaves: ['seed'], sub: 'food' },
  seeds: { leaves: ['seed'], sub: 'food' },
  mushroom: { leaves: ['mushroom'], sub: 'food' },
  mushrooms: { leaves: ['mushroom'], sub: 'food' },
  vegetable: { leaves: ['vegetable'], sub: 'food' },
  vegetables: { leaves: ['vegetable'], sub: 'food' },
  greens: { leaves: ['green', 'leaf'], sub: 'food' },
  leaves: { leaves: ['leaf'], sub: 'food' },
  leaf: { leaves: ['leaf'], sub: 'food' },
  sprout: { leaves: ['sprout'], sub: 'food' },
  sprouts: { leaves: ['sprout'], sub: 'food' },
  shoot: { leaves: ['shoot'], sub: 'food' },
  shoots: { leaves: ['shoot'], sub: 'food' },
  root: { leaves: ['root'], sub: 'food' },
  roots: { leaves: ['root'], sub: 'food' },
  spice: { leaves: ['spice'], sub: 'food' },
  spices: { leaves: ['spice'], sub: 'food' },
  herb: { leaves: ['herb'], sub: 'food' },
  herbs: { leaves: ['herb'], sub: 'food' },
  salt: { leaves: ['salt'], sub: 'food' },
  yeast: { leaves: ['yeast'], sub: 'food' },
  powder: { leaves: ['powder'], sub: 'food' },
  extract: { leaves: ['extract'], sub: 'food' },
}

// Culinary modifier vocabulary -> seated base atom
const FOOD_MOD: Record<string, string> = {
  // Cooking & preparation methods
  raw: 'raw', fresh: 'fresh', ripe: 'ripe', unripe: 'young', green: 'green',
  cooked: 'cook', cook: 'cook', cooking: 'cook', boiled: 'boil', boil: 'boil',
  baked: 'bake', bake: 'bake', baking: 'bake', roasted: 'roast', roast: 'roast',
  fried: 'fry', fry: 'fry', grilled: 'grill', grill: 'grill', broiled: 'grill',
  steamed: 'steam', steam: 'steam', stewed: 'stew', braised: 'stew', simmered: 'boil',
  toasted: 'toast', toast: 'toast', smoked: 'smoke', smoke: 'smoke',
  dried: 'dry', dry: 'dry', cured: 'cure', pickled: 'sour', fermented: 'ferment',
  brewed: 'brew', steeped: 'steep', pressed: 'press', squeezed: 'squeeze',
  ground: 'grind', crushed: 'crush', chopped: 'chop', diced: 'chop', minced: 'chop',
  sliced: 'slice', shredded: 'shred', grated: 'grate', shaved: 'shave',
  whipped: 'whip', beaten: 'beat', stirred: 'stir', blended: 'blend', mixed: 'mix',
  stuffed: 'stuff', filled: 'fill', wrapped: 'wrap', rolled: 'roll', folded: 'fold',
  braided: 'braid', twisted: 'twist', glazed: 'glaze', coated: 'coat', dusted: 'dust',
  frozen: 'freeze', iced: 'ice', chilled: 'cold', cold: 'cold', cool: 'cool',
  hot: 'heat', warm: 'warm', melted: 'melt', clarified: 'clear', condensed: 'dense',
  evaporated: 'thick', powdered: 'powder', strained: 'strain', filtered: 'filter',
  aged: 'old', old: 'old', young: 'young', new: 'new', mature: 'mature',
  salted: 'salt', seasoned: 'season', spiced: 'spice', spicy: 'spice',
  sweetened: 'sweet', candied: 'sugar', honeyed: 'honey', buttered: 'butter', creamed: 'cream',
  sprouted: 'sprout', puffed: 'foam', popped: 'foam', cracked: 'crack', split: 'split',
  peeled: 'peel', shelled: 'shell', pitted: 'pit', boned: 'bone', boneless: 'meat',
  whole: 'whole', half: 'half', single: 'single', pure: 'pure', natural: 'pure',
  sparkling: 'fizz', carbonated: 'fizz', fizzy: 'fizz', still: 'still',
  distilled: 'pure', fortified: 'strong', craft: 'art',

  // Tastes, textures & visual qualities
  sweet: 'sweet', sour: 'sour', bitter: 'bitter', tart: 'sour', sharp: 'sharp',
  mild: 'mild', bland: 'bland', rich: 'rich', strong: 'strong', weak: 'weak',
  light: 'light', heavy: 'heavy', dark: 'dark', pale: 'pale', bright: 'bright',
  clear: 'clear', thick: 'thick', thin: 'thin', dense: 'dense', soft: 'soft',
  hard: 'hard', firm: 'firm', crisp: 'crisp', crispy: 'crisp', crunchy: 'crunch',
  chewy: 'chew', smooth: 'smooth', creamy: 'cream', velvety: 'velvet', coarse: 'coarse',
  fine: 'fine', flaky: 'flake', crumbly: 'crumb', sticky: 'glue', juicy: 'juice',
  flat: 'flat', round: 'round', long: 'long', short: 'short', wide: 'wide',
  big: 'big', large: 'large', small: 'small', mini: 'small', tiny: 'tiny', giant: 'giant',
  baby: 'young', wild: 'wild', local: 'local', domestic: 'domestic', tropical: 'tropical',
  red: 'red', yellow: 'yellow', golden: 'gold', gold: 'gold', amber: 'amber',
  orange: 'orange', blue: 'blue', purple: 'purple', violet: 'purple', pink: 'pink',
  rose: 'rose', white: 'white', black: 'black', brown: 'brown', blonde: 'pale', blond: 'pale',
  silver: 'silver', gray: 'gray', grey: 'gray', ruby: 'red', crimson: 'red',

  // Ingredients & flavors
  apple: 'apple', pear: 'pear', peach: 'peach', grape: 'grape', berry: 'berry',
  lemon: 'lemon', lime: 'lime_fruit', citrus: 'citrus', fig: 'fig', date: 'date_fruit',
  banana: 'banana', olive: 'olive', almond: 'almond', plum: 'fruit', cherry: 'fruit',
  apricot: 'fruit', mango: 'tropical', coconut: 'palm_tree', melon: 'squash_plant',
  pumpkin: 'squash_plant', squash: 'squash_plant', cucumber: 'cucumber',
  onion: 'onion', cabbage: 'cabbage', beet: 'beet', potato: 'potato', pepper: 'pepper',
  tomato: 'red', carrot: 'root', garlic: 'bulb', ginger: 'spice', cinnamon: 'spice',
  vanilla: 'fragrant', nutmeg: 'spice', clove: 'spice', cardamom: 'spice', anise: 'spice',
  fennel: 'herb', cumin: 'spice', mint: 'mint', peppermint: 'mint', spearmint: 'mint',
  basil: 'basil', sage: 'sage_herb', rosemary: 'herb', thyme: 'herb', oregano: 'herb',
  herb: 'herb', herbal: 'herb', spice: 'spice', lotus: 'lotus', jasmine: 'flower',
  chamomile: 'flower', hibiscus: 'flower', lavender: 'flower', elderflower: 'flower',
  flower: 'flower', floral: 'flower', leaf: 'leaf', root: 'root', bark: 'bark',
  pine: 'pine', oak: 'oak', maple: 'sap', bamboo: 'bamboo', palm: 'palm_tree',
  cactus: 'cactus', kelp: 'kelp', algae: 'algae', seaweed: 'kelp', mushroom: 'mushroom',
  wheat: 'wheat', rice: 'rice', corn: 'corn', oat: 'oat', barley: 'barley',
  rye: 'rye', millet: 'millet', grain: 'grain', multigrain: 'grain', flour: 'flour',
  bread: 'bread', dough: 'dough', yeast: 'yeast', malt: 'barley', malted: 'barley',
  bean: 'bean', beans: 'bean', pea: 'pea', peas: 'pea', soy: 'bean', lentil: 'bean',
  nut: 'nut', nuts: 'nut', nutty: 'nut', peanut: 'nut', walnut: 'nut', hazelnut: 'nut',
  seed: 'seed', seeds: 'seed', sesame: 'seed', flax: 'flax',
  milk: 'milk', dairy: 'milk', cream: 'cream', butter: 'butter', buttermilk: 'butter',
  cheese: 'cheese', yogurt: 'milk', egg: 'egg', eggs: 'egg',
  honey: 'honey', sugar: 'sugar', caramel: 'sugar', cocoa: 'chocolate', chocolate: 'chocolate',
  coffee: 'coffee', espresso: 'coffee', mocha: 'coffee', tea: 'tea', matcha: 'tea',
  wine: 'wine', beer: 'beer', ale: 'beer', cider: 'apple', rum: 'liquor', brandy: 'liquor',
  whiskey: 'liquor', vodka: 'liquor', gin: 'liquor', alcohol: 'alcohol', alcoholic: 'alcohol',
  water: 'water', ice: 'ice', snow: 'snow', juice: 'juice', broth: 'broth', soup: 'soup',
  sauce: 'sauce', oil: 'oil', fat: 'fat', salt: 'salt', vinegar: 'sour',
  meat: 'meat', beef: 'cow', cow: 'cow', veal: 'cow', pork: 'pig', pig: 'pig',
  bacon: 'smoke', ham: 'pig', lamb: 'lamb', sheep: 'sheep', goat: 'goat',
  chicken: 'chicken', turkey: 'turkey', duck: 'duck', goose: 'goose', deer: 'deer',
  rabbit: 'rabbit', bird: 'bird', game: 'wild',
  fish: 'fish', salmon: 'salmon', tuna: 'tuna', cod: 'cod', herring: 'herring',
  carp: 'carp', eel: 'eel', crab: 'crab', lobster: 'lobster', shrimp: 'shrimp',
  clam: 'clam', squid: 'squid', octopus: 'octopus', snail: 'snail', seafood: 'sea',
  // Meat cuts / body parts
  breast: 'breast', thigh: 'thigh', wing: 'wing', leg: 'leg', rib: 'rib',
  shoulder: 'shoulder', neck: 'neck', belly: 'belly', cheek: 'cheek', tongue: 'tongue',
  liver: 'liver', kidney: 'kidney', heart: 'heart', bone: 'bone', marrow: 'marrow',
  skin: 'skin', tail: 'tail', head: 'head', foot: 'foot',
  // Meal times / contexts
  morning: 'morning', breakfast: 'morning', afternoon: 'day', evening: 'evening', night: 'night',
  summer: 'summer', winter: 'winter', spring: 'spring', autumn: 'autumn',
  mountain: 'mountain', sea: 'sea', river: 'river', lake: 'lake', forest: 'forest',
  field: 'field', garden: 'garden', meadow: 'meadow', island: 'island', coast: 'coast',
  fire: 'fire', wood: 'wood', stone: 'stone', barrel: 'barrel',
  pot: 'pot', pan: 'pan', oven: 'oven', cup: 'cup', bowl: 'bowl', jar: 'jar', bottle: 'bottle',
  fruit: 'fruit', vegetable: 'vegetable', veggie: 'vegetable', plant: 'herb',
  animal: 'animal', sponge: 'sponge', velvet: 'velvet',
  abbey: 'holy', monk: 'holy', royal: 'noble', imperial: 'great', double: 'two', triple: 'three',
  blackcurrant: 'black', blueberry: 'blue', strawberry: 'red', raspberry: 'red',
  blackberry: 'black', cranberry: 'sour', gooseberry: 'green', elderberry: 'dark',
  grapefruit: 'citrus', tangerine: 'citrus', mandarin: 'citrus', pomelo: 'citrus',
  watermelon: 'water', cantaloupe: 'orange', honeydew: 'green', pineapple: 'tropical',
  avocado: 'butter', artichoke: 'bud', asparagus: 'shoot', broccoli: 'green',
  cauliflower: 'white', celery: 'stalk', spinach: 'leaf', lettuce: 'leaf', kale: 'leaf',
  leek: 'onion', shallot: 'onion', chive: 'onion', radish: 'root', turnip: 'root',
  parsnip: 'root', yam: 'root', cassava: 'root', taro: 'root',
  raisin: 'grape', prune: 'dry', cheddar: 'sharp', swiss: 'hollow', mozzarella: 'soft',
  parmesan: 'hard', brie: 'soft', feta: 'salt', ricotta: 'soft', cottage: 'lump',
  cheesecake: 'cheese', sourdough: 'ferment', pumpernickel: 'dark', brioche: 'rich',
  focaccia: 'flat', ciabatta: 'flat', baguette: 'long', croissant: 'crescent',
  noodle: 'strip', noodles: 'strip', pasta: 'dough', macaroni: 'tube', spaghetti: 'long',
  sausage: 'tube', salami: 'cure', pepperoni: 'spice', jerky: 'dry',
  salad: 'salad', sandwich: 'bread', pizza: 'cheese', taco: 'fold', burger: 'meat',
  jelly: 'jelly', jam: 'jam_fruit', syrup: 'sweet', molasses: 'dark',
  gingerbread: 'spice', shortbread: 'butter', cornbread: 'corn', flatbread: 'flat',
  skim: 'thin',
}

// Filler words safely skipped inside clean culinary phrases
const FOOD_FILLER = new Set([
  'and', 'or', 'with', 'of', 'in', 'from', 'on', 'the', 'a', 'an', 'for', 'to', 'by',
  'style', 'type', 'kind', 'plain', 'regular', 'all', 'made', 'prepared', 'served',
  'flavored', 'flavoured', 'flavor', 'flavour', 'infused', 'based', 'blend',
  'original', 'classic', 'traditional', 'standard', 'grade', 'cut', 'cuts',
  'piece', 'pieces', 'part', 'parts', 'variety', 'varieties', 'assorted',
])

// Hard noise rejection for USDA & Wikidata food/drink strings
const FOOD_NOISE_RE = new RegExp([
  '\\d', '%', '\\/',
  'NFY', 'CY0', '\\([A-Z]{2}\\d?\\)',
  '\\b(?:AOC|DOC|DOCG|IGP|PDO|DOP|AVA|IGT|VQA|VDQS|QbA)\\b',
  '\\b(?:or|alcoholic\\s+beverage|alcoholic\\s+beverages|skin\\s+raw|meat\\s+and\\s+skin)\\b',
  '\\b(?:impact|history|culture|industry|production|consumption|festival|museum|regulation|health|allergy|intolerance|poisoning|abuse|addiction|brand|trademark|company)\\b',
  '\\b(?:babyfood|infant|formula|formulated|toddler|gerber|similac|enfamil|pediasure)\\b',
  '\\b(?:restaurant|fast\\s+foods|commodity|school|vending|cafeteria|canteen)\\b',
  '\\b(?:proximates|minerals|vitamins?|cholesterol|niacin|riboflavin|selenium|thiamin|folate|retinol|carotene|tocopherol|fatty\\s+acids|amino\\s+acids|ash|moisture)\\b',
  '\\b(?:unprepared|enriched|fortified|unenriched|unfortified|reconstituted|concentrate|commly|commercially|commercial)\\b',
  '\\b(?:nonfat|fat\\s+free|low\\s+fat|reduced\\s+fat|lowfat|reduced\\s+sodium|low\\s+sodium|no\\s+salt|without\\s+salt|with\\s+salt|sodium\\s+added|sugar\\s+free|unsweetened|diet|lite|gluten\\s+free|meatless|imitation|substitute|artificial)\\b',
  '\\b(?:drained|solids|packed|pack|canned|microwave|microwaved|refrigerated|shelf\\s+stable|ready\\s+to\\s+eat|ready\\s+to\\s+serve|dry\\s+mix|home\\s+prepared|from\\s+recipe|ns\\s+as\\s+to|all\\s+grades|retail\\s+cuts|separable|trimmed|untrimmed|choice|select|prime|table|proof|sulfured|unsulfured|added|pitted|unpitted|peeled|unpeeled|with\\s+skin|without\\s+skin|bone\\s+in|boneless)\\b',
  '\\b(?:polish|turkish|french|italian|spanish|german|irish|scottish|english|british|american|mexican|chinese|japanese|korean|indian|thai|vietnamese|russian|arabic|persian|dutch|belgian|austrian|swedish|norwegian|danish|finnish|brazilian|cuban|jamaican|australian|canadian|algerian|albanian|alabama|alaska|alsace|anjou|bavarian|burgundy|bordeaux|kentucky|boston|manhattan|chicago|london|vienna|munich)\\b',
  '\\b(?:store\\s+brand|great\\s+value|kraft|heinz|campbell|kellogg|nabisco|nestle|hershey|quaker|pillsbury|stouffer|hormel|tyson|perdue|dannon|yoplait|chobani|mcdonald|wendy|burger\\s+king|taco\\s+bell|subway|domino|pizza\\s+hut|kfc|budweiser|absolut|pepsi|coca|archway|alexia|blue\\s+diamond|albertsons|post|general\\s+mills|betty\\s+crocker|duncan\\s+hines|pepperidge|sara\\s+lee|keebler|frito|doritos|cheetos|oreo|ritz|triscuit|cheerios|kikkoman|barilla|prego|ragu|hellmann|progresso|swanson|oscar\\s+mayer|hillshire|jimmy\\s+dean|tillamook|sargento|philadelphia|velveeta|breyers|haagen|talenti|alaska\\s+native|southwest|apache|navajo|hopi|shoshone|inuit)\\b',
].join('|'), 'i')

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

// ============================================================================
// HERB SYNTHESIZER (Tier 2 over herbs-medicine.json)
// ============================================================================
function extractLatinOrgans(la: string): string[] {
  const out: string[] = []
  const toks = (la || '').toLowerCase().replace(/[^a-z\s]/g, ' ').split(/\s+/).filter(Boolean)
  for (const t of toks) {
    const mapped = LATIN_ORGAN[t]
    if (mapped) {
      for (const m of mapped) {
        if (!out.includes(m)) out.push(m)
      }
    }
  }
  return out
}

function extractZhAtoms(zh: string, seated: Set<string>): string[] {
  const out: string[] = []
  const chars = [...(zh || '')]
  for (const c of chars) {
    const m = ZH_HERB_CHAR[c]
    if (m && seated.has(m) && !out.includes(m)) {
      out.push(m)
    }
  }
  return out
}

function extractEnHerbAtoms(en: string, seated: Set<string>): string[] {
  // Strip possessive proper-name tokens like "Job's" or "St. John's"
  const noPoss = (en || '').replace(/\b[A-Za-z]+['’]s\b/g, ' ')
  const clean = noPoss.toLowerCase().replace(/\([^)]*\)/g, ' ').replace(/[^a-z\s\-]/g, ' ').trim()
  if (!clean) return []
  const toks = clean.split(/[\s\-]+/).filter(Boolean)
  const out: string[] = []
  for (const t of toks) {
    if (FOOD_FILLER.has(t) || t === 'indian' || t === 'chinese' || t === 'korean' || t === 'east' || t === 'west' || t === 'asian' || t === 'american' || t === 'european' || t === 'himalayan' || t === 'malabar' || t === 'bengal' || t === 'assam' || t === 'java' || t === 'spanish' || t === 'arabian' || t === 'african') {
      continue
    }
    const m = HERB_EN_WORD[t]
    if (m && seated.has(m)) {
      out.push(m)
    }
  }
  return out
}

function extractPreviewHints(preview: string, seated: Set<string>): string[] {
  if (!preview) return []
  const out: string[] = []
  for (const [re, atom] of PREVIEW_HINTS) {
    if (re.test(preview) && seated.has(atom) && !out.includes(atom)) {
      out.push(atom)
      if (out.length >= 3) break
    }
  }
  return out
}

function synthesizeHerb(
  rec: NormRecord,
  seated: Set<string>,
  claimed: Set<string>,
): { leaves: string[]; source: string } | null {
  const la = rec.names?.la || ''
  const zh = rec.names?.zh || ''
  const en = rec.names?.en || ''
  const preview = String(rec.properties?.preview || '')

  const organs = extractLatinOrgans(la)
  const zhAtoms = extractZhAtoms(zh, seated)
  const enAtoms = extractEnHerbAtoms(en, seated)
  const hints = extractPreviewHints(preview, seated)

  const tryCand = (raw: string[], source: string): { leaves: string[]; source: string } | null => {
    const leaves = collapseLeaves(raw, 4)
    if (leaves.length < 2 || leaves.length > 4) return null
    if (leaves.some(l => !seated.has(l) || PREPS_AND_FUNC.has(l))) return null
    const expr = leaves.join('-')
    if (claimed.has(expr)) return null
    return { leaves, source }
  }

  // Strategy 1: Chinese botanical chars + Latin pharmaceutical organ (TM-MC gold standard)
  if (zhAtoms.length >= 1 && organs.length >= 1) {
    const zhMods = zhAtoms.filter(a => !organs.includes(a))
    if (zhMods.length >= 1) {
      const hit1 = tryCand([...zhMods.slice(0, 2), ...organs], 'zh-organ-synth')
      if (hit1) return hit1
      const hit2 = tryCand([...zhMods.slice(0, 3), organs[0]], 'zh-organ-synth')
      if (hit2) return hit2
      const hit3 = tryCand([...zhMods.slice(0, 2), 'medicine', organs[0]], 'zh-organ-synth')
      if (hit3) return hit3
      const hit4 = tryCand([...zhMods.slice(0, 2), 'herb', organs[0]], 'zh-organ-synth')
      if (hit4) return hit4
    }
    if (zhAtoms.length >= 2) {
      const hit5 = tryCand([...zhAtoms, ...organs], 'zh-organ-synth')
      if (hit5) return hit5
    }
  }

  // Strategy 2: Pure crisp Chinese botanical compound (2-4 concrete chars)
  if (zhAtoms.length >= 2) {
    const hit1 = tryCand(zhAtoms, 'zh-botanical')
    if (hit1) return hit1
    const hit2 = tryCand([...zhAtoms.slice(0, 3), 'herb'], 'zh-botanical')
    if (hit2) return hit2
    const hit3 = tryCand([...zhAtoms.slice(0, 2), 'medicine', zhAtoms[zhAtoms.length - 1]], 'zh-botanical')
    if (hit3) return hit3
  }

  // Strategy 3: English botanical name + Latin organ or Ayurvedic medicinal hint
  if (enAtoms.length >= 2) {
    const hit1 = tryCand(enAtoms, 'en-botanical')
    if (hit1) return hit1
    if (organs.length >= 1) {
      const hit2 = tryCand([...enAtoms.slice(0, 2), ...organs], 'en-organ-synth')
      if (hit2) return hit2
    }
    if (hints.length >= 1) {
      const hit3 = tryCand([hints[0], ...enAtoms.slice(0, 3)], 'ayurveda-synth')
      if (hit3) return hit3
      const hit4 = tryCand([...enAtoms.slice(0, 2), hints[0], 'herb'], 'ayurveda-synth')
      if (hit4) return hit4
    }
    const hit5 = tryCand([...enAtoms.slice(0, 2), 'herb'], 'en-botanical')
    if (hit5) return hit5
    const hit6 = tryCand([...enAtoms.slice(0, 2), 'medicine', 'herb'], 'en-botanical')
    if (hit6) return hit6
  }

  // Strategy 4: 1 English botanical atom + Ayurvedic preview hints (2+ real signals)
  if (enAtoms.length === 1 && hints.length >= 1) {
    const a = enAtoms[0]
    const head = organs[0] || (['tree', 'herb', 'root', 'bark', 'leaf', 'flower', 'fruit', 'seed', 'vine', 'grass', 'wood', 'resin', 'nut', 'bean', 'pea', 'berry'].includes(a) ? a : 'herb')
    const mod = head === a ? '' : a
    for (const h1 of hints) {
      const hit1 = tryCand([mod, h1, head].filter(Boolean), 'ayurveda-synth')
      if (hit1) return hit1
      for (const h2 of hints) {
        if (h2 === h1) continue
        const hit2 = tryCand([mod, h1, h2, head].filter(Boolean), 'ayurveda-synth')
        if (hit2) return hit2
      }
    }
  }

  // Strategy 5: 1 English botanical modifier (NOT already the organ itself!) + Latin organ
  if (enAtoms.length === 1 && organs.length >= 1 && !organs.includes(enAtoms[0])) {
    const hit1 = tryCand([enAtoms[0], ...organs], 'en-organ-synth')
    if (hit1) return hit1
    const hit2 = tryCand([enAtoms[0], 'medicine', ...organs], 'en-organ-synth')
    if (hit2) return hit2
  }

  // Strategy 6: 2+ distinct Ayurvedic preview hints + botanical family/herb head
  if (hints.length >= 2) {
    const hit1 = tryCand([hints[0], hints[1], 'herb'], 'ayurveda-synth')
    if (hit1) return hit1
    if (hints.length >= 3) {
      const hit2 = tryCand([hints[0], hints[1], hints[2], 'herb'], 'ayurveda-synth')
      if (hit2) return hit2
    }
    const hit3 = tryCand([hints[0], hints[1], 'remedy', 'herb'], 'ayurveda-synth')
    if (hit3) return hit3
  }

  return null
}

// ============================================================================
// FOOD & DRINK SYNTHESIZER (Tier 2 over foods-drinks.json)
// ============================================================================

/**
 * Clean USDA comma-inverted names ("Cheese, cheddar" -> "cheddar cheese",
 * "Soup, chicken noodle" -> "chicken noodle soup") and reject noisy brand/SKU rows.
 */
function normalizeFoodCandidate(rec: NormRecord): { displayName: string; toks: string[]; sub: 'food' | 'drink' } | null {
  const rawEn = (rec.names?.en || '').trim()
  if (!rawEn || rawEn.length < 3 || rawEn.length > 52) return null
  // Skip ALL-CAPS brand strings (4+ consecutive uppercase letters)
  if (/[A-Z]{4,}/.test(rawEn)) return null
  if (FOOD_NOISE_RE.test(rawEn)) return null
  // Reject non-ASCII-letter junk or possessive brand names ("Andrea's")
  if (/['’`@#$^*_=+\\|<>]/.test(rawEn)) return null

  const sub: 'food' | 'drink' = rec.subdomain === 'drink' ? 'drink' : 'food'

  // Handle USDA comma-inverted names: "Head, mod1, mod2"
  let displayName = rawEn
  if (rawEn.includes(',')) {
    const parts = rawEn.split(',').map(p => p.trim()).filter(Boolean)
    if (parts.length < 2 || parts.length > 3) return null
    // Strip parenthetical clarifications
    const cleaned = parts.map(p => p.replace(/\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim()).filter(Boolean)
    if (cleaned.length < 2) return null
    // Reorder "Category, sub1, sub2" -> "sub2 sub1 category" when Category is a recognized head
    const headRaw = cleaned[0].toLowerCase()
    const headToks = headRaw.split(/[\s\-]+/).filter(Boolean)
    if (headToks.length > 2) return null
    const lastHead = headToks[headToks.length - 1]
    if (!FOOD_HEAD[lastHead]) return null
    const mods = cleaned.slice(1).reverse()
    displayName = [...mods, cleaned[0]].join(' ').toLowerCase().replace(/\s+/g, ' ').trim()
  } else {
    displayName = rawEn.replace(/\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase()
  }

  if (!/^[a-z\s\-]+$/.test(displayName)) return null
  const toks = displayName.split(/[\s\-]+/).filter(Boolean)
  if (toks.length < 2 || toks.length > 5) return null
  return { displayName, toks, sub }
}

function synthesizeFood(
  rec: NormRecord,
  seated: Set<string>,
  claimed: Set<string>,
): { displayName: string; leaves: string[]; sub: 'food' | 'drink'; source: string } | null {
  const norm = normalizeFoodCandidate(rec)
  if (!norm) return null
  const { displayName, toks, sub } = norm

  // Recognize culinary head from the right end of the phrase
  let headIdx = -1
  let headInfo: { leaves: string[]; sub: 'food' | 'drink' } | null = null
  for (let i = toks.length - 1; i >= 0; i--) {
    if (FOOD_HEAD[toks[i]]) {
      headIdx = i
      headInfo = FOOD_HEAD[toks[i]]
      break
    }
  }
  if (!headInfo) return null

  // Decode EVERY substantive modifier cleanly through FOOD_MOD (zero random non-culinary words!)
  const modLeaves: string[] = []
  let unknownMods = 0
  for (let i = 0; i < toks.length; i++) {
    if (i === headIdx) continue
    const t = toks[i]
    if (FOOD_FILLER.has(t)) continue
    if (FOOD_MOD[t] && seated.has(FOOD_MOD[t])) {
      modLeaves.push(FOOD_MOD[t])
    } else {
      unknownMods++
    }
  }
  if (!modLeaves.length || unknownMods > 0) return null

  // Context-aware latte: "matcha latte" / "chai latte" / "tea latte" has milk, not coffee
  let headLeaves = headInfo.leaves
  if (toks[headIdx] === 'latte' && modLeaves.some(m => m === 'tea' || m === 'spice' || m === 'herb' || m === 'chocolate')) {
    headLeaves = ['milk']
  }

  const leaves = collapseLeaves([...modLeaves, ...headLeaves], 4)
  if (leaves.length < 2 || leaves.length > 4) return null
  if (leaves.some(l => !seated.has(l) || PREPS_AND_FUNC.has(l))) return null

  const expr = leaves.join('-')
  if (claimed.has(expr)) return null

  const outSub: 'food' | 'drink' = sub === 'drink' || headInfo.sub === 'drink' ? 'drink' : 'food'
  const source = rec.subdomain === 'drink' ? 'drink-synth' : 'food-synth'
  return { displayName, leaves, sub: outSub, source }
}

// ============================================================================
// MAIN COMPILER
// ============================================================================
function main() {
  const baseJson: WordEntry[] = JSON.parse(readFileSync(join(WORD, 'base.json'), 'utf8'))
  const seated = new Set(baseJson.map(e => e.name))
  const codeByName = new Map(baseJson.map(e => [e.name, e.code]))

  // Shared fail-closed expression set across BOTH herb.csv and food.csv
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
  const herbsPath = join(NORM_DIR, 'herbs-medicine.json')
  const foodsPath = join(NORM_DIR, 'foods-drinks.json')
  const normHerbs: NormRecord[] = existsSync(herbsPath) ? JSON.parse(readFileSync(herbsPath, 'utf8')) : []
  const normFoods: NormRecord[] = existsSync(foodsPath) ? JSON.parse(readFileSync(foodsPath, 'utf8')) : []

  // Index herbs-medicine.json by exact la, exact en, exact sa, and aliases (highest specificity first)
  const normHerbByLa = new Map<string, NormRecord>()
  const normHerbByEn = new Map<string, NormRecord>()
  const normHerbBySa = new Map<string, NormRecord>()
  const normHerbByAlias = new Map<string, NormRecord>()
  for (const r of normHerbs) {
    if (r.names?.la) {
      const k = r.names.la.toLowerCase().trim()
      if (k && !normHerbByLa.has(k)) normHerbByLa.set(k, r)
    }
    if (r.names?.en) {
      const k = r.names.en.toLowerCase().trim()
      if (k && !normHerbByEn.has(k)) normHerbByEn.set(k, r)
    }
    if (r.names?.sa) {
      const saClean = r.names.sa.replace(/\s*\([^)]*\)\s*/g, '').toLowerCase().trim()
      if (saClean && !normHerbBySa.has(saClean)) normHerbBySa.set(saClean, r)
    }
    for (const al of (r.aliases?.sa || [])) {
      const k = al.toLowerCase().trim()
      if (k && !normHerbByAlias.has(k)) normHerbByAlias.set(k, r)
    }
  }

  // Index foods-drinks.json by lowercased en for curated multilingual enrichment
  const normFoodByEn = new Map<string, NormRecord>()
  for (const r of normFoods) {
    const k = (r.names?.en || '').toLowerCase().trim()
    if (!k) continue
    const prev = normFoodByEn.get(k)
    const score = (x: NormRecord) => (x.names?.zh ? 4 : 0) + (x.names?.ru ? 2 : 0) + (x.names?.ar ? 2 : 0)
    if (!prev || score(r) > score(prev)) normFoodByEn.set(k, r)
  }

  // ---- 1. Compile Herbs ----
  type HerbOut = {
    name: string; latin: string; chinese: string; sanskrit: string
    expression: string; code: string; source: string
  }
  const herbRows: HerbOut[] = []
  const seenHerbName = new Set<string>()
  const seenHerbId = new Set<string>()

  // Tier 1: Curated iconic medicinal herbs, spices & botanicals
  for (const [name, expr, laFallback, zhFallback, saFallback] of CURATED_HERBS) {
    const allow1 = expr.split('-').length === 1 && seated.has(expr)
    const leaves = validateExpr(`herb:${name}`, expr, allow1)
    claimed.add(expr)
    const k = name.toLowerCase()
    seenHerbName.add(k)

    const hit =
      normHerbByLa.get(laFallback.toLowerCase()) ||
      normHerbByEn.get(k) ||
      (saFallback ? normHerbBySa.get(saFallback.toLowerCase()) : undefined) ||
      normHerbBySa.get(k) ||
      normHerbByAlias.get(k)
    if (hit) seenHerbId.add(hit.id)

    const cleanSa = (hit?.names?.sa || saFallback || '').replace(/\s*\([^)]*\)\s*/g, '').trim()
    herbRows.push({
      name,
      latin: hit?.names?.la || laFallback || '',
      chinese: hit?.names?.zh || zhFallback || '',
      sanskrit: cleanSa,
      expression: expr,
      code: leaves.map(l => codeByName.get(l)!).join('-'),
      source: 'curated',
    })
  }

  // Tier 2: Systematic Latin organ + Chinese botanical + Ayurvedic synthesis over herbs-medicine.json
  // Prioritize entries with richer multilingual & Latin organ signals
  const sortedHerbs = [...normHerbs].sort((a, b) => {
    const sa = (a.names?.zh ? 8 : 0) + (a.names?.en ? 4 : 0) + (a.names?.sa ? 4 : 0) + (extractLatinOrgans(a.names?.la || '').length ? 3 : 0)
    const sb = (b.names?.zh ? 8 : 0) + (b.names?.en ? 4 : 0) + (b.names?.sa ? 4 : 0) + (extractLatinOrgans(b.names?.la || '').length ? 3 : 0)
    return sb - sa || (a.names?.en || a.names?.la || '').localeCompare(b.names?.en || b.names?.la || '')
  })

  const FOOD_STAPLES = new Set([
    'rice', 'wheat', 'barley', 'banana', 'almond', 'grape', 'honey', 'fig',
    'peach', 'pear', 'apple', 'onion', 'cabbage', 'beet', 'potato', 'cucumber',
    'olive', 'bean', 'pea', 'corn', 'oat', 'millet', 'milk', 'butter', 'salt', 'sugar',
  ])

  for (const rec of sortedHerbs) {
    if (seenHerbId.has(rec.id)) continue
    const rawName = (rec.names?.en || rec.names?.la || '').trim()
    const displayName = rawName.toLowerCase()
    if (!displayName || seenHerbName.has(displayName) || FOOD_STAPLES.has(displayName) || displayName.length > 60) continue

    const syn = synthesizeHerb(rec, seated, claimed)
    if (!syn) continue
    const expr = syn.leaves.join('-')
    validateExpr(`herb:${displayName}`, expr, false)
    claimed.add(expr)
    seenHerbName.add(displayName)
    seenHerbId.add(rec.id)

    const cleanSa = (rec.names?.sa || '').replace(/\s*\([^)]*\)\s*/g, '').trim()
    herbRows.push({
      name: rawName.toLowerCase(),
      latin: rec.names?.la || '',
      chinese: rec.names?.zh || '',
      sanskrit: cleanSa,
      expression: expr,
      code: syn.leaves.map(l => codeByName.get(l)!).join('-'),
      source: syn.source,
    })
  }

  // ---- 2. Compile Foods & Drinks ----
  type FoodOut = {
    name: string; chinese: string; russian: string; arabic: string
    subdomain: 'food' | 'drink'; expression: string; code: string; source: string
  }
  const foodRows: FoodOut[] = []
  const seenFoodName = new Set<string>()

  const pickNonAscii = (v?: string, fb?: string): string => {
    const s = (v || '').trim()
    if (s && /[^\x00-\x7F]/.test(s)) return s
    return fb || s || ''
  }

  // Tier 1: Curated iconic global foods & drinks
  for (const [name, expr, sub, zhFallback, ruFallback, arFallback] of CURATED_FOODS) {
    const allow1 = expr.split('-').length === 1 && seated.has(expr)
    const leaves = validateExpr(`food:${name}`, expr, allow1)
    claimed.add(expr)
    const k = name.toLowerCase()
    seenFoodName.add(k)
    const hit = normFoodByEn.get(k)
    foodRows.push({
      name,
      chinese: pickNonAscii(hit?.names?.zh, zhFallback),
      russian: pickNonAscii(hit?.names?.ru, ruFallback),
      arabic: pickNonAscii(hit?.names?.ar, arFallback),
      subdomain: sub,
      expression: expr,
      code: leaves.map(l => codeByName.get(l)!).join('-'),
      source: 'curated',
    })
  }

  // Tier 2: Clean compositional culinary synthesis over foods-drinks.json
  // Prioritize multilingual Wikidata drinks & clean concise culinary foods first
  const sortedFoods = [...normFoods].sort((a, b) => {
    const sa =
      (a.names?.zh ? 12 : 0) +
      (a.names?.ru ? 6 : 0) +
      (a.names?.ar ? 4 : 0) +
      (a.subdomain === 'drink' ? 3 : 0) +
      ((a.names?.en || '').length <= 24 ? 2 : 0)
    const sb =
      (b.names?.zh ? 12 : 0) +
      (b.names?.ru ? 6 : 0) +
      (b.names?.ar ? 4 : 0) +
      (b.subdomain === 'drink' ? 3 : 0) +
      ((b.names?.en || '').length <= 24 ? 2 : 0)
    return sb - sa || (a.names?.en || '').localeCompare(b.names?.en || '')
  })

  for (const rec of sortedFoods) {
    const syn = synthesizeFood(rec, seated, claimed)
    if (!syn) continue
    if (seenFoodName.has(syn.displayName)) continue
    // Skip redundant "raw <X>" when "<X>" (or its singular) is already seated/curated
    if (syn.displayName.startsWith('raw ')) {
      const rest = syn.displayName.slice(4).trim()
      const singular = rest.endsWith('ies') ? rest.slice(0, -3) + 'y' : rest.endsWith('es') ? rest.slice(0, -2) : rest.endsWith('s') ? rest.slice(0, -1) : rest
      if (seenFoodName.has(rest) || seenFoodName.has(singular)) continue
    }
    const expr = syn.leaves.join('-')
    validateExpr(`food:${syn.displayName}`, expr, false)
    claimed.add(expr)
    seenFoodName.add(syn.displayName)
    foodRows.push({
      name: syn.displayName,
      chinese: rec.names?.zh || '',
      russian: rec.names?.ru || '',
      arabic: rec.names?.ar || '',
      subdomain: syn.sub,
      expression: expr,
      code: syn.leaves.map(l => codeByName.get(l)!).join('-'),
      source: syn.source,
    })
  }

  // Write herb.csv and food.csv
  const herbCsv = ['name,latin,chinese,sanskrit,expression,code,source']
  for (const r of herbRows) {
    herbCsv.push([r.name, r.latin, r.chinese, r.sanskrit, r.expression, r.code, r.source].map(csvCell).join(','))
  }
  writeFileSync(join(WORD, 'herb.csv'), herbCsv.join('\n') + '\n', 'utf8')

  const foodCsv = ['name,chinese,russian,arabic,subdomain,expression,code,source']
  for (const r of foodRows) {
    foodCsv.push([r.name, r.chinese, r.russian, r.arabic, r.subdomain, r.expression, r.code, r.source].map(csvCell).join(','))
  }
  writeFileSync(join(WORD, 'food.csv'), foodCsv.join('\n') + '\n', 'utf8')

  const herbBySrc: Record<string, number> = {}
  for (const r of herbRows) herbBySrc[r.source] = (herbBySrc[r.source] || 0) + 1
  const foodBySrc: Record<string, number> = {}
  for (const r of foodRows) foodBySrc[r.source] = (foodBySrc[r.source] || 0) + 1
  const foodBySub: Record<string, number> = {}
  for (const r of foodRows) foodBySub[r.subdomain] = (foodBySub[r.subdomain] || 0) + 1

  console.log(`herb.csv  ${herbRows.length} unique medicinal herbs & botanicals`, herbBySrc)
  console.log(`food.csv  ${foodRows.length} unique foods & drinks`, foodBySrc, foodBySub)
  console.log(`TOTAL     ${claimed.size} 100% unique, 0-collision, 0-preposition herb & food expressions`)
}

main()
