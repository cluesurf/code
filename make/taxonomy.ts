/**
 * Compile standout, biologically accurate, preposition-clean, 100% UNIQUE
 * biological taxonomy names (genera and species) built strictly from
 * `base/word/base.json`.
 *
 *   SPECIES=/abs/path/to/species.csv ASK_HARD=/abs/path/to/ask-hard.csv pnpm taxonomy
 *
 * Three-tier high-trust genus sources (zero broken Latin substring chopping):
 *   1. `base/word/taxonomy.curated.csv` — hand-verified iconic & largest genera
 *      across animals, plants, fungi, algae, protists, and bacteria (fail-closed).
 *   2. `ask-hard.csv` — hand-distilled standout diagnostic genus & epithet names.
 *   3. Clean Chinese clade genera (`*属`) whose head is a real biological clade
 *      (`moss`, `fern`, `grass`, `herb`, `flower`, `tree`, `vine`, `fungus`,
 *      `bug`, `moth`, `butterfly`, `bee`, `fly`, `ant`, `spider`, `snail`,
 *      `fish`, `bird`, `frog`, `snake`, `mouse`, etc.) and whose modifiers are
 *      concrete physical/color/habitat/body-part words (zero abstract/garbled glosses).
 *
 * Every emitted genus and species is strictly 100% unique, concrete-noun-headed,
 * preposition-free, and 2..4 base words (1 word only for explicit archetype genera).
 */

import { createReadStream, createWriteStream, existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { createGzip } from 'node:zlib'
import type { WordEntry } from '#/code/catalog'
import { checkName, parse, readUses, serialize } from '#/code/join'
import type { AliasRow, CompoundRow } from '#/make/compose'

const HERE = new URL('..', import.meta.url).pathname
const WORD = join(HERE, 'base/word')

const SKIP_META = new Set([
  'suffix', 'prefix', 's', 'verbal', 'adjective', 'adjectival', 'pertaining',
  'diminutive', 'praenomen', 'forms', 'instrument', 'nouns', 'noun', 'verb',
  'of', 'the', 'a', 'an', 'in', 'on', 'with', 'from', 'to', 'by', 'for', 'or',
  'and', 'having', 'bearing', 'forming', 'denoting', 'like', 'one', 'who',
  'that', 'which', 'belonging', 'resembling', 'shaped', 'named', 'after',
  'literally', 'meaning', 'greek', 'latin',
])

const PREPS_AND_FUNC = new Set([
  'on', 'in', 'up', 'down', 'to', 'at', 'by', 'of', 'for', 'from', 'with',
  'out', 'off', 'over', 'under', 'after', 'before', 'between', 'through',
  'about', 'across', 'around', 'along', 'against', 'among', 'above', 'below',
  'near', 'not', 'no', 'yes', 'or', 'and', 'but', 'if', 'so', 'then', 'than',
  'as', 'all', 'any', 'some', 'each', 'every', 'other', 'same', 'very', 'too',
  'more', 'most', 'less', 'also', 'still', 'just', 'only', 'even', 'here',
  'there', 'where', 'when', 'how', 'why', 'what', 'who', 'this', 'that',
  'i', 'you', 'he', 'she', 'it', 'we', 'they', 'a', 'the', 'be', 'do', 'have',
  'can', 'will', 'may', 'must', 'should', 'would', 'could',
])

// Concrete physical/color/habitat/body-part modifiers allowed in Chinese clade genera
// and species epithets (prevents abstract/garbled glosses like `reckless`, `type`, `take`, `draft`).
const CONCRETE_MODIFIERS = new Set([
  // Colors & light
  'white', 'black', 'red', 'orange', 'yellow', 'green', 'blue', 'purple', 'pink',
  'brown', 'gray', 'gold', 'silver', 'copper', 'bronze', 'bright', 'dark', 'pale',
  'light', 'clear', 'shine', 'gloss', 'glow', 'spot', 'stripe', 'band', 'ring',
  // Size & shape
  'big', 'large', 'giant', 'small', 'tiny', 'dwarf', 'long', 'short', 'tall', 'low',
  'wide', 'narrow', 'thick', 'thin', 'flat', 'round', 'curved', 'straight', 'crooked',
  'bent', 'twist', 'coil', 'spiral', 'curl', 'fork', 'split', 'cut', 'sharp', 'blunt',
  'point', 'hook', 'comb', 'fan', 'cup', 'bell', 'hood', 'crown', 'dome', 'cone',
  'star', 'horn', 'needle', 'blade', 'sword', 'arrow', 'spear', 'wedge', 'tube',
  'pipe', 'bag', 'sac', 'pod', 'ball', 'globe', 'plate', 'disk', 'shield', 'net',
  'web', 'thread', 'rope', 'chain', 'knot', 'hollow', 'solid', 'dense', 'loose',
  'rough', 'smooth', 'soft', 'hard', 'stiff', 'brittle', 'naked', 'bare', 'hairy',
  'wool', 'silk', 'velvet', 'fuzz', 'feather', 'scale', 'thorn', 'spine', 'wax',
  // Habitat & geography & seasons
  'water', 'sea', 'ocean', 'coast', 'shore', 'river', 'stream', 'lake', 'pond',
  'marsh', 'swamp', 'bog', 'wet', 'damp', 'dry', 'rain', 'snow', 'ice', 'frost',
  'mist', 'fog', 'cloud', 'wind', 'sun', 'moon', 'night', 'dawn', 'dusk', 'shade',
  'spring', 'summer', 'autumn', 'winter', 'mountain', 'hill', 'cliff', 'rock',
  'stone', 'sand', 'mud', 'clay', 'soil', 'earth', 'ground', 'cave', 'valley',
  'plain', 'meadow', 'field', 'forest', 'wood', 'jungle', 'desert', 'island',
  'north', 'south', 'east', 'west', 'high', 'deep', 'cold', 'warm', 'hot', 'wild',
  // Anatomy & plant parts & sensory traits
  'head', 'face', 'eye', 'ear', 'nose', 'snout', 'beak', 'mouth', 'lip', 'tooth',
  'tongue', 'neck', 'throat', 'chest', 'breast', 'back', 'spine', 'belly', 'rib',
  'wing', 'tail', 'fin', 'claw', 'hoof', 'paw', 'foot', 'leg', 'arm', 'hand',
  'finger', 'hair', 'beard', 'mane', 'skin', 'bark', 'shell', 'bone', 'blood',
  'milk', 'sap', 'resin', 'oil', 'honey', 'nectar', 'venom', 'poison', 'scent',
  'sweet', 'bitter', 'sour', 'salt', 'hot', 'burn', 'itch', 'sting', 'stick',
  'leaf', 'root', 'stem', 'branch', 'twig', 'flower', 'petal', 'seed', 'nut',
  'berry', 'fruit', 'grain', 'bulb', 'spore', 'pollen', 'gland', 'heart', 'lung',
  // Ecology / motion / numbers
  'climb', 'creep', 'float', 'swim', 'dive', 'fly', 'jump', 'run', 'burrow',
  'tunnel', 'nest', 'hang', 'fold', 'roll', 'snap', 'glow', 'sing', 'roar',
  'hunt', 'suck', 'bite', 'eat', 'iron', 'ash', 'peat', 'lime', 'chalk',
  'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten',
  'twin', 'many', 'single', 'false', 'real', 'old', 'new', 'young', 'great',
  // Iconic organism cross-modifiers
  'tree', 'pine', 'moss', 'fern', 'grass', 'reed', 'vine', 'bush', 'herb',
  'bamboo', 'willow', 'oak', 'beech', 'aspen', 'fig', 'pear', 'olive', 'rose',
  'lotus', 'orchid', 'cactus', 'algae', 'lichen', 'kelp', 'mushroom', 'fang', 'antler',
  'ant', 'bee', 'wasp', 'fly', 'moth', 'butterfly', 'beetle', 'cricket', 'locust',
  'termite', 'flea', 'spider', 'worm', 'snail', 'crab', 'squid', 'jellyfish',
  'fish', 'salmon', 'frog', 'toad', 'snake', 'bird', 'hawk', 'falcon', 'eagle',
  'owl', 'crow', 'raven', 'duck', 'swan', 'pigeon', 'chicken', 'parrot', 'stork', 'heron',
  'mouse', 'rat', 'squirrel', 'dog', 'wolf', 'fox', 'cat', 'lion', 'tiger', 'bear',
  'deer', 'dolphin', 'otter', 'horse', 'cow', 'sheep', 'goat', 'pig', 'monkey', 'dragon', 'phoenix',
])

const ZH_CLADE: Record<string, string[]> = {
  苔: ['moss'], 藓: ['moss'], 蕨: ['fern'], 草: ['grass'], 菜: ['herb'],
  花: ['flower'], 兰: ['lip', 'flower'], 树: ['tree'], 木: ['tree'],
  藤: ['vine'], 竹: ['bamboo'], 松: ['pine'], 柏: ['cone', 'tree'],
  柳: ['willow'], 杉: ['needle', 'pine'], 枫: ['wing', 'tree'],
  榆: ['leaf', 'tree'], 桦: ['bark', 'tree'], 杨: ['aspen'],
  栎: ['oak'], 橡: ['oak'], 榕: ['fig'], 梨: ['pear'],
  瓜: ['gourd'], 豆: ['bean'], 麦: ['wheat'], 稻: ['rice'], 禾: ['grain'],
  葱: ['onion'], 椒: ['pepper'], 莲: ['lotus'], 菊: ['ray', 'flower'],
  莓: ['berry'], 果: ['fruit'], 菌: ['fungus'], 菇: ['mushroom'],
  藻: ['algae'], 根: ['root'], 叶: ['leaf'], 棘: ['thorn'],
  虫: ['bug'], 蛾: ['moth'], 蝶: ['butterfly'], 蜂: ['bee'], 蝇: ['fly_insect'],
  蚊: ['mosquito'], 蚁: ['ant'], 甲: ['beetle'], 蛛: ['spider'],
  虱: ['louse'], 蚤: ['flea'], 蚓: ['worm'], 蛭: ['leech'], 螺: ['snail'],
  贝: ['shell'], 蚌: ['clam'], 蟹: ['crab'], 虾: ['shrimp'], 鱼: ['fish'],
  鲨: ['shark'], 鳗: ['eel'], 鲤: ['carp'], 蛙: ['frog'], 蟾: ['toad'],
  蛇: ['snake'], 蜥: ['lizard'], 龟: ['turtle'], 鳄: ['crocodile'],
  鸟: ['bird'], 雀: ['sparrow'], 鹰: ['hawk'], 雕: ['eagle'], 鸮: ['owl'],
  鸦: ['crow'], 鸽: ['pigeon'], 鸭: ['duck'], 鹅: ['goose'], 鸥: ['gull'],
  鼠: ['mouse'], 兔: ['rabbit'], 鹿: ['deer'], 狐: ['fox'], 狼: ['wolf'],
  熊: ['bear'], 虎: ['tiger'], 狮: ['lion'], 猴: ['monkey'], 鲸: ['whale'],
  燕: ['swallow_bird'], 鹤: ['crane'], 鹭: ['heron'], 鸡: ['chicken'],
  猫: ['cat'], 豹: ['leopard'], 豚: ['dolphin'], 蝠: ['bat'], 獭: ['otter'],
  蝎: ['scorpion'], 蜈: ['centipede'], 蛤: ['clam'], 牡: ['oyster'],
  蜗: ['snail'], 蝉: ['cicada'], 蝗: ['locust'], 蟋: ['cricket'],
  胡: ['pepper'], 麻: ['hemp'], 桑: ['mulberry'], 杏: ['plum'],
  桃: ['peach'], 梅: ['plum'], 枣: ['berry'], 栗: ['nut'], 苇: ['reed'],
  芦: ['reed'], 茅: ['grass'], 蒿: ['herb'], 藜: ['herb'], 苋: ['herb'],
  葵: ['flower'], 槿: ['flower'], 荷: ['lotus'], 萍: ['water', 'fern'],
  霉: ['mold'],
}

// Verified classical Greek/Latin biological prefix stems (strictly concrete physical/color/size/habitat)
const LATIN_PREFIX: Array<[string, string]> = [
  ['leuco', 'white'], ['albi', 'white'], ['albo', 'white'], ['nivei', 'white'], ['candido', 'white'],
  ['melano', 'black'], ['nigri', 'black'], ['nigro', 'black'], ['atro', 'black'], ['fuligino', 'black'],
  ['erythro', 'red'], ['rubri', 'red'], ['rubro', 'red'], ['rufi', 'red'], ['rufo', 'red'], ['rhodo', 'red'], ['sanguini', 'blood'], ['coccinei', 'red'], ['punice', 'red'],
  ['xantho', 'yellow'], ['flavi', 'yellow'], ['flavo', 'yellow'], ['lutei', 'yellow'], ['luteo', 'yellow'], ['ochro', 'yellow'], ['citri', 'yellow'],
  ['chloro', 'green'], ['viridi', 'green'], ['virido', 'green'], ['prasi', 'green'],
  ['cyano', 'blue'], ['caerulei', 'blue'], ['coerulei', 'blue'], ['glauco', 'blue'], ['azuri', 'blue'],
  ['purpurei', 'purple'], ['porphyro', 'purple'], ['viola', 'purple'], ['amethysti', 'purple'],
  ['cinerei', 'gray'], ['grisei', 'gray'], ['polio', 'gray'], ['tephro', 'gray'],
  ['brunnei', 'brown'], ['fusci', 'brown'], ['phaeo', 'brown'], ['castanei', 'brown'], ['ferruginei', 'rust'],
  ['chryso', 'gold'], ['auri', 'gold'], ['aurei', 'gold'], ['argyro', 'silver'], ['argenti', 'silver'],
  ['macro', 'big'], ['mega', 'giant'], ['megalo', 'giant'], ['grandi', 'big'], ['magni', 'big'],
  ['micro', 'small'], ['parvi', 'small'], ['nani', 'dwarf'], ['pumili', 'dwarf'], ['pygmaei', 'dwarf'], ['minuti', 'tiny'],
  ['longi', 'long'], ['dolicho', 'long'], ['brevi', 'short'], ['brachy', 'short'],
  ['lati', 'wide'], ['platy', 'wide'], ['eury', 'wide'], ['angusti', 'narrow'], ['steno', 'narrow'],
  ['crassi', 'thick'], ['pachy', 'thick'], ['tenui', 'thin'], ['lepto', 'thin'], ['gracili', 'thin'],
  ['alti', 'tall'], ['basi', 'low'], ['rotundi', 'round'], ['cyclo', 'round'], ['sphero', 'globe'],
  ['acuti', 'sharp'], ['oxy', 'sharp'], ['obtusi', 'blunt'], ['ambly', 'blunt'],
  ['curvi', 'curved'], ['campylo', 'curved'], ['falci', 'curved'], ['recti', 'straight'], ['ortho', 'straight'], ['erecti', 'straight'],
  ['spiro', 'spiral'], ['strepto', 'twist'], ['gyri', 'curl'], ['clino', 'bend'],
  ['spinosi', 'thorn'], ['acantho', 'thorn'], ['echino', 'spine'], ['hystrici', 'spine'],
  ['tricho', 'hair'], ['pili', 'hair'], ['pilo', 'hair'], ['hirsuti', 'hair'], ['villosi', 'hair'], ['dasy', 'hair'], ['lasio', 'hair'], ['chaeto', 'hair'],
  ['glabri', 'bare'], ['gymno', 'bare'], ['nudi', 'bare'], ['leio', 'smooth'], ['laevi', 'smooth'], ['psilo', 'bare'],
  ['scabri', 'rough'], ['trachy', 'rough'], ['asperi', 'rough'], ['rugosi', 'wrinkle'],
  ['sclero', 'hard'], ['duri', 'hard'], ['malaco', 'soft'], ['molli', 'soft'],
  ['lepido', 'scale'], ['squami', 'scale'], ['dermato', 'skin'], ['osteo', 'bone'], ['cerato', 'horn'], ['corni', 'horn'],
  ['poly', 'many'], ['multi', 'many'], ['pleio', 'many'], ['oligo', 'few'], ['pauci', 'few'],
  ['mono', 'one'], ['uni', 'one'], ['di', 'two'], ['bi', 'two'], ['tri', 'three'], ['tetra', 'four'], ['quadri', 'four'],
  ['penta', 'five'], ['quinque', 'five'], ['hexa', 'six'], ['hepta', 'seven'], ['octo', 'eight'], ['deca', 'ten'],
  ['pseudo', 'false'], ['hemi', 'half'], ['semi', 'half'], ['hetero', 'other'], ['homo', 'same'], ['iso', 'equal'],
  ['hydro', 'water'], ['aqua', 'water'], ['limno', 'lake'], ['potamo', 'river'], ['thalasso', 'sea'], ['pelago', 'sea'],
  ['oreo', 'mountain'], ['monti', 'mountain'], ['petro', 'rock'], ['litho', 'stone'], ['saxi', 'rock'],
  ['psammo', 'sand'], ['areni', 'sand'], ['hylo', 'forest'], ['sylvi', 'forest'], ['nemori', 'forest'],
  ['xero', 'dry'], ['hygro', 'wet'], ['cryo', 'ice'], ['chiono', 'snow'], ['helio', 'sun'], ['nycti', 'night'], ['nocti', 'night'],
  ['myrmeco', 'ant'], ['melisso', 'bee'], ['arachno', 'spider'], ['ophio', 'snake'], ['sauro', 'lizard'], ['ornitho', 'bird'], ['ichthyo', 'fish'],
  ['stict', 'spot'], ['maculi', 'spot'], ['guttati', 'spot'], ['striati', 'stripe'], ['linei', 'stripe'], ['taeni', 'band'], ['zonati', 'band'],
  ['rhyncho', 'beak'], ['rostri', 'beak'], ['odonto', 'tooth'], ['denti', 'tooth'], ['serri', 'tooth'],
  ['ptero', 'wing'], ['ali', 'wing'], ['caudi', 'tail'], ['uro', 'tail'], ['podi', 'foot'], ['pedi', 'foot'],
  ['cephalo', 'head'], ['capiti', 'head'], ['ophthalmo', 'eye'], ['oculi', 'eye'], ['oto', 'ear'], ['auri', 'ear'],
  ['stomato', 'mouth'], ['gnatho', 'jaw'], ['glosso', 'tongue'], ['gastro', 'belly'], ['noto', 'back'], ['dorsi', 'back'],
  ['phyllo', 'leaf'], ['folii', 'leaf'], ['antho', 'flower'], ['flori', 'flower'], ['carpo', 'fruit'], ['spermo', 'seed'], ['rhizo', 'root'], ['dendro', 'tree'], ['xylo', 'wood'],
  ['melli', 'honey'], ['lacti', 'milk'], ['olei', 'oil'], ['ceri', 'wax'], ['odori', 'scent'], ['aroma', 'scent'], ['toxico', 'poison'], ['veneni', 'poison'],
  ['stellati', 'star'], ['astro', 'star'], ['campanuli', 'bell'], ['cordi', 'heart'], ['ovi', 'egg'], ['lancei', 'spear'], ['gladii', 'sword'], ['sagitti', 'arrow'],
]

// Verified biological compound suffixes for epithets (`PREFIX + SUFFIX`)
const LATIN_EPITHET_SUFFIX: Array<[string, string]> = [
  ['phylla', 'leaf'], ['phyllum', 'leaf'], ['phyllus', 'leaf'], ['folia', 'leaf'], ['folium', 'leaf'], ['folius', 'leaf'],
  ['flora', 'flower'], ['florum', 'flower'], ['florus', 'flower'], ['antha', 'flower'], ['anthum', 'flower'], ['anthus', 'flower'],
  ['carpa', 'fruit'], ['carpum', 'fruit'], ['carpus', 'fruit'], ['fructa', 'fruit'], ['fructus', 'fruit'],
  ['sperma', 'seed'], ['spermum', 'seed'], ['spermus', 'seed'], ['semina', 'seed'],
  ['rhiza', 'root'], ['rhizum', 'root'], ['rhizus', 'root'], ['radicata', 'root'], ['radicatus', 'root'],
  ['caulis', 'stem'], ['caula', 'stem'], ['stachya', 'stem'], ['stachys', 'stem'], ['clada', 'branch'], ['cladus', 'branch'],
  ['cephala', 'head'], ['cephalum', 'head'], ['cephalus', 'head'], ['caput', 'head'], ['capitis', 'head'],
  ['ptera', 'wing'], ['pterum', 'wing'], ['pterus', 'wing'], ['pteryx', 'wing'], ['alata', 'wing'], ['alatus', 'wing'], ['alatum', 'wing'], ['alis', 'wing'],
  ['poda', 'foot'], ['podum', 'foot'], ['podus', 'foot'], ['pes', 'foot'], ['pedis', 'foot'], ['pedata', 'foot'],
  ['cauda', 'tail'], ['caudata', 'tail'], ['caudatus', 'tail'], ['caudatum', 'tail'], ['ura', 'tail'], ['urum', 'tail'], ['urus', 'tail'],
  ['rostris', 'beak'], ['rostrata', 'beak'], ['rostratus', 'beak'], ['rostrum', 'beak'], ['rhyncha', 'beak'], ['rhynchus', 'beak'],
  ['donta', 'tooth'], ['dontus', 'tooth'], ['odon', 'tooth'], ['dentata', 'tooth'], ['dentatus', 'tooth'], ['dentatum', 'tooth'],
  ['glossa', 'tongue'], ['glossus', 'tongue'], ['glossum', 'tongue'], ['lingua', 'tongue'],
  ['stoma', 'mouth'], ['stomus', 'mouth'], ['gnatha', 'jaw'], ['gnathus', 'jaw'],
  ['derma', 'skin'], ['dermus', 'skin'], ['dermis', 'skin'], ['cutis', 'skin'],
  ['lepis', 'scale'], ['squama', 'scale'], ['squamosa', 'scale'], ['squamosus', 'scale'],
  ['nota', 'back'], ['notus', 'back'], ['notum', 'back'], ['dorsalis', 'back'], ['dorsata', 'back'],
  ['gaster', 'belly'], ['gastra', 'belly'], ['ventris', 'belly'], ['ventralis', 'belly'],
  ['ophthalma', 'eye'], ['ophthalmus', 'eye'], ['oculata', 'eye'], ['oculatus', 'eye'], ['ops', 'eye'],
  ['aurita', 'ear'], ['auritus', 'ear'], ['otis', 'ear'],
  ['cornis', 'horn'], ['cornuta', 'horn'], ['cornutus', 'horn'], ['ceras', 'horn'], ['ceros', 'horn'],
  ['spina', 'thorn'], ['spinosa', 'thorn'], ['spinosus', 'thorn'], ['acantha', 'thorn'], ['acanthus', 'thorn'],
  ['tricha', 'hair'], ['trichus', 'hair'], ['trichum', 'hair'], ['coma', 'hair'], ['comata', 'hair'], ['pilosa', 'hair'],
  ['maculata', 'spot'], ['maculatus', 'spot'], ['maculatum', 'spot'], ['sticta', 'spot'], ['stictus', 'spot'],
  ['striata', 'stripe'], ['striatus', 'stripe'], ['lineata', 'stripe'], ['lineatus', 'stripe'], ['taeniata', 'band'],
  ['color', 'color'], ['chroma', 'color'], ['spora', 'spore'], ['sporus', 'spore'], ['sporum', 'spore'],
  ['dendron', 'tree'], ['xylon', 'wood'], ['soma', 'body'], ['branchia', 'fin'], ['branchus', 'fin'],
]

// Verified single-word classical Latin/Greek descriptive epithets (strictly zero patronyms/toponyms)
const LATIN_EPITHET_EXACT: Record<string, string[]> = {
  albus: ['white'], alba: ['white'], album: ['white'], albidus: ['white'], albida: ['white'], albidum: ['white'],
  candidus: ['white'], candida: ['white'], candidum: ['white'], niveus: ['snow', 'white'], nivea: ['snow', 'white'], niveum: ['snow', 'white'],
  niger: ['black'], nigra: ['black'], nigrum: ['black'], nigricans: ['black'], ater: ['black'], atra: ['black'], atrum: ['black'],
  ruber: ['red'], rubra: ['red'], rubrum: ['red'], rubens: ['red'], rufus: ['red'], rufa: ['red'], rufum: ['red'],
  coccineus: ['red'], coccinea: ['red'], coccineum: ['red'], puniceus: ['red'], roseus: ['pink'], rosea: ['pink'], roseum: ['pink'],
  flavus: ['yellow'], flava: ['yellow'], flavum: ['yellow'], flavescens: ['yellow'], luteus: ['yellow'], lutea: ['yellow'], luteum: ['yellow'],
  viridis: ['green'], viride: ['green'], virescens: ['green'], chlorus: ['green'],
  caeruleus: ['blue'], caerulea: ['blue'], caeruleum: ['blue'], coeruleus: ['blue'], azureus: ['blue'], glaucus: ['blue', 'gray'], glauca: ['blue', 'gray'],
  purpureus: ['purple'], purpurea: ['purple'], purpureum: ['purple'], violaceus: ['purple'], violacea: ['purple'], violaceum: ['purple'],
  cinereus: ['gray'], cinerea: ['gray'], cinereum: ['gray'], griseus: ['gray'], grisea: ['gray'], griseum: ['gray'], canus: ['gray'], cana: ['gray'],
  brunneus: ['brown'], brunnea: ['brown'], brunneum: ['brown'], fuscus: ['brown'], fusca: ['brown'], fuscum: ['brown'],
  castaneus: ['brown'], ferrugineus: ['rust', 'brown'], ferruginea: ['rust', 'brown'], fulvus: ['brown'], fulva: ['brown'],
  aureus: ['gold'], aurea: ['gold'], aureum: ['gold'], argenteus: ['silver'], argentea: ['silver'], argenteum: ['silver'], cupreus: ['copper'],
  maculatus: ['spot'], maculata: ['spot'], maculatum: ['spot'], punctatus: ['spot'], punctata: ['spot'], punctatum: ['spot'],
  guttatus: ['spot'], guttata: ['spot'], ocellatus: ['eye', 'spot'], ocellata: ['eye', 'spot'],
  striatus: ['stripe'], striata: ['stripe'], striatum: ['stripe'], lineatus: ['stripe'], lineata: ['stripe'], lineatum: ['stripe'],
  fasciatus: ['band'], fasciata: ['band'], fasciatum: ['band'], vittatus: ['band'], vittata: ['band'], zonatus: ['band'],
  annulatus: ['ring'], annulata: ['ring'], annulatum: ['ring'], cinctus: ['ring'], cincta: ['ring'],
  variegatus: ['spot', 'color'], variegata: ['spot', 'color'], bicolor: ['two', 'color'], tricolor: ['three', 'color'],
  major: ['great'], majus: ['great'], maximus: ['giant'], maxima: ['giant'], maximum: ['giant'],
  giganteus: ['giant'], gigantea: ['giant'], giganteum: ['giant'], grandis: ['big'], grande: ['big'], magnus: ['big'], magna: ['big'], magnum: ['big'],
  minor: ['small'], minus: ['small'], minimus: ['tiny'], minima: ['tiny'], minimum: ['tiny'],
  parvus: ['small'], parva: ['small'], parvum: ['small'], minutus: ['tiny'], minuta: ['tiny'], minutum: ['tiny'],
  nanus: ['dwarf'], nana: ['dwarf'], nanum: ['dwarf'], pumilus: ['dwarf'], pumila: ['dwarf'], pumilum: ['dwarf'],
  pygmaeus: ['dwarf'], pygmaea: ['dwarf'], pygmaeum: ['dwarf'], humilis: ['low'], humile: ['low'], exiguus: ['tiny'], exigua: ['tiny'],
  longus: ['long'], longa: ['long'], longum: ['long'], elongatus: ['long'], elongata: ['long'], elongatum: ['long'],
  brevis: ['short'], breve: ['short'], curtus: ['short'], curta: ['short'],
  latus: ['wide'], lata: ['wide'], latum: ['wide'], angustus: ['narrow'], angusta: ['narrow'], angustum: ['narrow'],
  crassus: ['thick'], crassa: ['thick'], crassum: ['thick'], obesus: ['thick'], pinguis: ['thick'],
  tenuis: ['thin'], tenue: ['thin'], gracilis: ['thin'], gracile: ['thin'], filiformis: ['thread'],
  altus: ['tall'], alta: ['tall'], altum: ['tall'], elatus: ['tall'], elata: ['tall'], procera: ['tall'], procerus: ['tall'],
  rotundus: ['round'], rotunda: ['round'], rotundatum: ['round'], orbicularis: ['round'], orbiculare: ['round'],
  globosus: ['globe'], globosa: ['globe'], globosum: ['globe'], sphaericus: ['globe'],
  cylindricus: ['tube'], cylindrica: ['tube'], tubulosus: ['tube'], conicus: ['cone'], conica: ['cone'],
  campanulatus: ['bell'], campanulata: ['bell'], cordatus: ['heart'], cordata: ['heart'], cordatum: ['heart'],
  ovatus: ['egg'], ovata: ['egg'], ovatum: ['egg'], lanceolatus: ['spear'], lanceolata: ['spear'],
  linearis: ['line'], lineare: ['line'], stellatus: ['star'], stellata: ['star'],
  acutus: ['sharp'], acuta: ['sharp'], acutum: ['sharp'], acuminatus: ['sharp'], acuminata: ['sharp'], pungens: ['sharp'],
  obtusus: ['blunt'], obtusa: ['blunt'], obtusum: ['blunt'], muticus: ['blunt'], mutica: ['blunt'],
  curvatus: ['curved'], curvata: ['curved'], falcatus: ['curved'], falcata: ['curved'], arcuatus: ['curved'], uncinatus: ['hook'],
  rectus: ['straight'], recta: ['straight'], rectum: ['straight'], erectus: ['straight'], erecta: ['straight'], erectum: ['straight'],
  flexuosus: ['crooked'], flexuosa: ['crooked'], tortuosus: ['twist'], tortuosa: ['twist'], spiralis: ['spiral'],
  spinosus: ['thorn'], spinosa: ['thorn'], spinosum: ['thorn'], aculeatus: ['thorn'], aculeata: ['thorn'], armatus: ['spine'], armata: ['spine'],
  serratus: ['tooth'], serrata: ['tooth'], dentatus: ['tooth'], dentata: ['tooth'], crenatus: ['tooth'],
  pilosus: ['hair'], pilosa: ['hair'], pilosum: ['hair'], hirsutus: ['hair'], hirsuta: ['hair'], hirsutum: ['hair'],
  villosus: ['hair'], villosa: ['hair'], villosum: ['hair'], pubescens: ['hair'], hispidus: ['hair'], hispida: ['hair'],
  tomentosus: ['wool'], tomentosa: ['wool'], lanatus: ['wool'], lanata: ['wool'], barbatus: ['beard'], barbata: ['beard'],
  glaber: ['bare'], glabra: ['bare'], glabrum: ['bare'], nudus: ['bare'], nuda: ['bare'], nudum: ['bare'],
  laevis: ['smooth'], laeve: ['smooth'], levis: ['smooth'], nitidus: ['gloss'], nitida: ['gloss'], nitidum: ['gloss'],
  lucidus: ['bright'], lucida: ['bright'], splendens: ['shine'], fulgens: ['glow'],
  scaber: ['rough'], scabra: ['rough'], scabrum: ['rough'], asper: ['rough'], aspera: ['rough'], asperum: ['rough'],
  rugosus: ['wrinkle'], rugosa: ['wrinkle'], reticulatus: ['net'], reticulata: ['net'],
  mollis: ['soft'], molle: ['soft'], durus: ['hard'], dura: ['hard'], durum: ['hard'],
  fragilis: ['brittle'], fragile: ['brittle'], rigidus: ['stiff'], rigida: ['stiff'],
  squamatus: ['scale'], squamata: ['scale'], squamosus: ['scale'], cristatus: ['crown'], cristata: ['crown'],
  cornutus: ['horn'], cornuta: ['horn'], cornutum: ['horn'], rostratus: ['beak'], rostrata: ['beak'],
  alatus: ['wing'], alata: ['wing'], alatum: ['wing'], caudatus: ['tail'], caudata: ['tail'],
  montanus: ['mountain'], montana: ['mountain'], montanum: ['mountain'], alpinus: ['mountain'], alpina: ['mountain'], alpinum: ['mountain'],
  sylvestris: ['forest'], sylvestre: ['forest'], sylvaticus: ['forest'], sylvatica: ['forest'], nemoralis: ['forest'], nemorosus: ['forest'],
  pratensis: ['meadow'], pratense: ['meadow'], campestris: ['field'], campestre: ['field'], arvensis: ['field'], arvense: ['field'],
  aquaticus: ['water'], aquatica: ['water'], aquaticum: ['water'], fluviatilis: ['river'], riparius: ['river'], riparia: ['river'],
  marinus: ['sea'], marina: ['sea'], marinum: ['sea'], maritimus: ['coast'], maritima: ['coast'],
  pelagicus: ['ocean'], littoralis: ['shore'], littorale: ['shore'],
  palustris: ['marsh'], palustre: ['marsh'], paludosus: ['marsh'], paludosa: ['marsh'], paludosum: ['marsh'], uliginosus: ['bog'],
  arenarius: ['sand'], arenaria: ['sand'], arenarium: ['sand'], sabulosus: ['sand'],
  saxatilis: ['rock'], saxatile: ['rock'], rupestris: ['cliff'], rupestre: ['cliff'], petraeus: ['rock'], petraea: ['rock'],
  desertorum: ['desert'], xerophilus: ['dry'], cavernicola: ['cave'], insularis: ['island'], insulare: ['island'],
  borealis: ['north'], boreale: ['north'], arcticus: ['north'], arctica: ['north'],
  australis: ['south'], australe: ['south'], antarcticus: ['south'],
  orientalis: ['east'], orientale: ['east'], occidentalis: ['west'], occidentale: ['west'],
  vernalis: ['spring'], vernum: ['spring'], aestivus: ['summer'], aestiva: ['summer'],
  autumnalis: ['autumn'], hibernus: ['winter'], hiemalis: ['winter'], nocturnus: ['night'], nocturna: ['night'],
  sanguineus: ['blood'], sanguinea: ['blood'], sanguineum: ['blood'], lacteus: ['milk'], lactea: ['milk'],
  mellitus: ['honey'], mellifera: ['honey'], odorus: ['scent'], odoratus: ['scent'], odorata: ['scent'],
  aromaticus: ['scent'], aromatica: ['scent'], fragrans: ['scent'], foetidus: ['foul', 'scent'], foetida: ['foul', 'scent'],
  dulcis: ['sweet'], dulce: ['sweet'], amarus: ['bitter'], amara: ['bitter'], acidus: ['sour'], salinus: ['salt'],
  toxicus: ['poison'], toxica: ['poison'], venenatus: ['poison'], urens: ['burn'],
  vulgaris: ['common'], vulgare: ['common'], communis: ['common'], commune: ['common'], rarus: ['rare'], rara: ['rare'],
  verus: ['real'], vera: ['real'], verum: ['real'], spurius: ['false'], spuria: ['false'],
  novus: ['new'], nova: ['new'], antiquus: ['old'], antiqua: ['old'],
  repens: ['creep'], prostratus: ['creep'], prostrata: ['creep'], procumbens: ['creep'],
  scandens: ['climb'], volubilis: ['climb'], natans: ['swim'], fluitans: ['float'], volans: ['fly'],
  fossor: ['burrow'], ferox: ['fierce'], horridus: ['spine'], horrida: ['spine'],
  elegans: ['bright'], pulcher: ['bright'], pulchra: ['bright'], bellus: ['bright'],
  obscurus: ['dark'], obscura: ['dark'], obscurum: ['dark'], pallidus: ['pale'], pallida: ['pale'], pallidum: ['pale'],
  densiflorus: ['dense', 'flower'], densiflora: ['dense', 'flower'], multiflorus: ['many', 'flower'], multiflora: ['many', 'flower'],
  grandiflorus: ['big', 'flower'], grandiflora: ['big', 'flower'], parviflorus: ['small', 'flower'], parviflora: ['small', 'flower'],
  longifolius: ['long', 'leaf'], longifolia: ['long', 'leaf'], brevifolius: ['short', 'leaf'], brevifolia: ['short', 'leaf'],
  latifolius: ['wide', 'leaf'], latifolia: ['wide', 'leaf'], angustifolius: ['narrow', 'leaf'], angustifolia: ['narrow', 'leaf'],
  rotundifolius: ['round', 'leaf'], rotundifolia: ['round', 'leaf'], tenuifolius: ['thin', 'leaf'], tenuifolia: ['thin', 'leaf'],
  crassifolius: ['thick', 'leaf'], crassifolia: ['thick', 'leaf'], acutifolius: ['sharp', 'leaf'], acutifolia: ['sharp', 'leaf'],
  macrophyllus: ['big', 'leaf'], macrophylla: ['big', 'leaf'], microphyllus: ['small', 'leaf'], microphylla: ['small', 'leaf'],
  macrocarpus: ['big', 'fruit'], macrocarpa: ['big', 'fruit'], microcarpus: ['small', 'fruit'], microcarpa: ['small', 'fruit'],
  longipes: ['long', 'foot'], brevipes: ['short', 'foot'], crassipes: ['thick', 'foot'],
  longicornis: ['long', 'horn'], brevicornis: ['short', 'horn'], bicornis: ['two', 'horn'], tricornis: ['three', 'horn'],
  longicaudus: ['long', 'tail'], longicauda: ['long', 'tail'], brevicauda: ['short', 'tail'],
  leucopterus: ['white', 'wing'], leucoptera: ['white', 'wing'], melanopterus: ['black', 'wing'], melanoptera: ['black', 'wing'],
  macropterus: ['big', 'wing'], macroptera: ['big', 'wing'], micropterus: ['small', 'wing'], microptera: ['small', 'wing'],
  brachypterus: ['short', 'wing'], brachyptera: ['short', 'wing'], longipennis: ['long', 'wing'], brevipennis: ['short', 'wing'],
  melanocephalus: ['black', 'head'], melanocephala: ['black', 'head'], erythrocephalus: ['red', 'head'], leucocephalus: ['white', 'head'],
}

// Verified biological clade suffixes for Tier 4 Latin/Greek genus decoding
const LATIN_GENUS_CLADE: Array<[string, string[]]> = [
  ['phyllum', ['leaf']], ['phylla', ['leaf']], ['phyllus', ['leaf']],
  ['anthus', ['flower']], ['antha', ['flower']], ['anthemum', ['flower']], ['flora', ['flower']],
  ['carpus', ['fruit']], ['carpa', ['fruit']], ['carpum', ['fruit']],
  ['spermum', ['seed']], ['sperma', ['seed']], ['spermus', ['seed']],
  ['rhiza', ['root']], ['rhizum', ['root']], ['rhizus', ['root']],
  ['stachys', ['grain', 'stem']], ['clada', ['branch']], ['cladus', ['branch']],
  ['dendron', ['tree']], ['dendrum', ['tree']], ['xylon', ['wood', 'tree']], ['xylum', ['wood', 'tree']],
  ['myces', ['fungus']], ['spora', ['spore', 'fungus']], ['sporum', ['spore', 'fungus']], ['sporus', ['spore', 'fungus']],
  ['pteris', ['fern']], ['bryum', ['moss']], ['muscus', ['moss']], ['phytum', ['plant']], ['phyton', ['plant']],
  ['ptera', ['wing', 'bug']], ['pterus', ['wing', 'bug']], ['pteron', ['wing', 'bug']], ['pteryx', ['wing']],
  ['cephala', ['head', 'bug']], ['cephalus', ['head', 'bug']], ['gnathus', ['jaw']], ['gnatha', ['jaw']],
  ['stoma', ['mouth']], ['stomus', ['mouth']], ['stomat', ['mouth']],
  ['poda', ['foot']], ['pus', ['foot']], ['pes', ['foot']],
  ['ura', ['tail']], ['urus', ['tail']], ['cauda', ['tail']],
  ['derma', ['skin']], ['dermus', ['skin']], ['lepis', ['scale']],
  ['rhynchus', ['beak']], ['rhyncha', ['beak']], ['rostris', ['beak']],
  ['glossa', ['tongue']], ['glossus', ['tongue']], ['branchus', ['fin']], ['branchia', ['fin']],
  ['gaster', ['belly']], ['soma', ['body']], ['ceras', ['horn']], ['odon', ['tooth']], ['odont', ['tooth']],
  ['therium', ['mammal']], ['saurus', ['lizard']], ['ornis', ['bird']], ['ichthys', ['fish']], ['batrachus', ['frog']], ['ophis', ['snake']],
]

function decodeLatinEpithet(epithet: string, seated: Set<string>): string[] | null {
  const e = epithet.toLowerCase().replace(/[^a-z]/g, '')
  if (e.length < 4) return null
  if (Object.hasOwn(LATIN_EPITHET_EXACT, e)) {
    const out = LATIN_EPITHET_EXACT[e].filter(l => seated.has(l))
    return out.length ? out : null
  }
  if (/(?:ii|orum|arum|ensis|iensis|stanica|stanicus|chinensis|sinensis|japonica|japonicus|americana|americanus|europaea|europaeus|africana|africanus|indica|indicus|australiana|brasiliensis|mexicana|canadensis)$/.test(e)) {
    return null
  }
  for (const [pref, mod] of LATIN_PREFIX) {
    if (!e.startsWith(pref) || !seated.has(mod)) continue
    const rest = e.slice(pref.length)
    for (const [suf, head] of LATIN_EPITHET_SUFFIX) {
      if (!seated.has(head)) continue
      if (rest === suf || (rest.length === suf.length + 1 && /^[oia]/.test(rest) && rest.slice(1) === suf)) {
        return mod === head ? [head] : [mod, head]
      }
    }
  }
  return null
}

function decodeLatinGenus(genus: string, seated: Set<string>): string[] | null {
  const g = genus.toLowerCase().replace(/[^a-z]/g, '')
  if (g.length < 6) return null
  for (const [pref, mod] of LATIN_PREFIX) {
    if (!g.startsWith(pref) || !seated.has(mod)) continue
    const rest = g.slice(pref.length)
    for (const [suf, heads] of LATIN_GENUS_CLADE) {
      if (!heads.every(h => seated.has(h))) continue
      if (rest === suf || (rest.length === suf.length + 1 && /^[oia]/.test(rest) && rest.slice(1) === suf)) {
        const leaves = collapseLeaves([mod, ...heads], 3)
        if (leaves.length >= 2) return leaves
      }
    }
  }
  return null
}

// Clean physical/color/habitat/part Chinese modifier characters for genus decoding
const ZH_MOD: Record<string, string> = {
  白: 'white', 黑: 'black', 红: 'red', 赤: 'red', 朱: 'red', 紫: 'purple',
  黄: 'yellow', 金: 'gold', 银: 'silver', 绿: 'green', 青: 'green', 蓝: 'blue',
  灰: 'gray', 褐: 'brown', 斑: 'spot', 纹: 'stripe', 彩: 'color', 光: 'bright',
  大: 'big', 巨: 'giant', 小: 'small', 微: 'tiny', 细: 'thin', 粗: 'thick',
  长: 'long', 短: 'short', 高: 'tall', 矮: 'dwarf', 宽: 'wide', 阔: 'wide',
  狭: 'narrow', 窄: 'narrow', 圆: 'round', 扁: 'flat', 尖: 'sharp', 钝: 'blunt',
  弯: 'curved', 曲: 'curved', 直: 'straight', 卷: 'curl', 旋: 'spiral', 叉: 'fork',
  裂: 'split', 缺: 'cut', 钩: 'hook', 刺: 'thorn', 棘: 'thorn', 针: 'needle',
  剑: 'sword', 箭: 'arrow', 矛: 'spear', 刀: 'blade', 扇: 'fan', 钟: 'bell',
  杯: 'cup', 囊: 'sac', 球: 'ball', 盘: 'disk', 盾: 'shield', 盔: 'hood',
  冠: 'crown', 管: 'tube', 筒: 'tube', 网: 'net', 丝: 'silk', 线: 'thread',
  绒: 'velvet', 棉: 'cotton', 毛: 'hair', 羽: 'feather', 鳞: 'scale', 壳: 'shell',
  角: 'horn', 齿: 'tooth', 唇: 'lip', 舌: 'tongue', 喙: 'beak', 鼻: 'nose',
  眼: 'eye', 耳: 'ear', 头: 'head', 颈: 'neck', 背: 'back', 腹: 'belly',
  尾: 'tail', 翼: 'wing', 翅: 'wing', 足: 'foot', 脚: 'foot', 爪: 'claw',
  蹄: 'hoof', 手: 'hand', 指: 'finger', 心: 'heart', 骨: 'bone', 血: 'blood',
  乳: 'milk', 蜜: 'honey', 油: 'oil', 蜡: 'wax', 毒: 'poison', 香: 'scent',
  甜: 'sweet', 苦: 'bitter', 酸: 'sour', 辣: 'heat', 咸: 'salt', 铁: 'iron',
  铜: 'copper', 石: 'stone', 岩: 'rock', 沙: 'sand', 泥: 'mud', 土: 'soil',
  水: 'water', 海: 'sea', 滨: 'coast', 河: 'river', 溪: 'stream', 湖: 'lake',
  池: 'pond', 沼: 'marsh', 泽: 'marsh', 旱: 'dry', 雨: 'rain', 雪: 'snow',
  冰: 'ice', 霜: 'frost', 雾: 'fog', 云: 'cloud', 风: 'wind', 日: 'sun',
  阳: 'sun', 月: 'moon', 星: 'star', 夜: 'night', 阴: 'shade', 山: 'mountain',
  岭: 'hill', 崖: 'cliff', 谷: 'valley', 原: 'plain', 野: 'wild', 田: 'field',
  林: 'forest', 岛: 'island', 洞: 'cave', 穴: 'cave',
  春: 'spring', 夏: 'summer', 秋: 'autumn', 冬: 'winter',
  东: 'east', 西: 'west', 南: 'south', 北: 'north',
  二: 'two', 双: 'twin', 三: 'three', 四: 'four', 五: 'five', 六: 'six',
  七: 'seven', 八: 'eight', 九: 'nine', 十: 'ten', 多: 'many', 单: 'single',
  叶: 'leaf', 根: 'root', 茎: 'stem', 枝: 'branch', 花: 'flower', 瓣: 'petal',
  籽: 'seed', 仁: 'seed', 实: 'fruit', 果: 'fruit', 核: 'nut', 荚: 'pod',
  苞: 'hood', 腺: 'gland', 树: 'tree', 木: 'wood', 松: 'pine', 柳: 'willow',
  竹: 'bamboo', 苔: 'moss', 蕨: 'fern', 草: 'grass', 藤: 'vine', 莲: 'lotus',
  兰: 'orchid', 玫: 'rose', 梅: 'plum', 桃: 'peach', 梨: 'pear', 枣: 'berry',
  马: 'horse', 牛: 'cow', 羊: 'sheep', 猪: 'pig', 狗: 'dog', 犬: 'dog',
  狼: 'wolf', 狐: 'fox', 猫: 'cat', 虎: 'tiger', 狮: 'lion', 熊: 'bear',
  鹿: 'deer', 兔: 'rabbit', 鼠: 'mouse', 猴: 'monkey', 龙: 'dragon',
  鸟: 'bird', 鹰: 'hawk', 鹤: 'crane', 燕: 'swallow', 鸦: 'crow', 鸽: 'pigeon',
  鸭: 'duck', 鹅: 'goose', 鸡: 'chicken', 蛇: 'snake', 龟: 'turtle', 蛙: 'frog',
  鱼: 'fish', 虾: 'shrimp', 蟹: 'crab', 螺: 'snail', 蜂: 'bee', 蚁: 'ant',
  蝶: 'butterfly', 蛾: 'moth', 蝇: 'fly_insect', 蛛: 'spider', 虫: 'bug', 蝉: 'cicada',
  空: 'hollow', 软: 'soft', 硬: 'hard', 脆: 'brittle', 粘: 'stick',
  滑: 'smooth', 糙: 'rough', 裸: 'bare', 爬: 'climb', 浮: 'float', 飞: 'fly',
  跳: 'jump', 鸣: 'sing', 睡: 'sleep',
}

function splitCsv(line: string): string[] {
  const out: string[] = []
  let cur = ''
  let q = false
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]
    if (ch === '"') {
      if (q && line[i + 1] === '"') { cur += '"'; i++ }
      else q = !q
    } else if (ch === ',' && !q) { out.push(cur); cur = '' }
    else cur += ch
  }
  out.push(cur)
  return out
}

function csvCell(v: string): string {
  return /[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v
}

function collapseLeaves(leaves: string[], maxLen: number): string[] {
  // Remove any repeated base word (keep the rightmost/head occurrence on conflict
  // or first modifier occurrence) so expressions never say `horn-leaf-horn-moss`.
  const dedup: string[] = []
  const seen = new Set<string>()
  for (const leaf of leaves) {
    if (!seen.has(leaf)) {
      seen.add(leaf)
      dedup.push(leaf)
    }
  }
  if (dedup.length <= maxLen) return dedup
  return [...dedup.slice(0, maxLen - 1), dedup[dedup.length - 1]]
}

async function main() {
  const speciesPath = process.env.SPECIES
  if (!speciesPath || !existsSync(speciesPath)) {
    console.log('SPECIES env var not set or file missing; pass SPECIES=/abs/path/to/species.csv')
    process.exit(1)
  }

  const words = JSON.parse(readFileSync(join(WORD, 'base.json'), 'utf8')) as WordEntry[]
  const aliases = JSON.parse(readFileSync(join(WORD, 'alias.json'), 'utf8')) as AliasRow[]
  const compounds = JSON.parse(readFileSync(join(WORD, 'compound.json'), 'utf8')) as CompoundRow[]

  const seated = new Set(words.map(w => w.name))
  const codeByName = new Map(words.map(w => [w.name, w.code]))
  const aliasMap = new Map(aliases.map(a => [a.alias, a.target]))
  const compMap = new Map(compounds.map(c => [c.name, c.expression.split('-')]))

  // Expand Chinese concrete modifiers from curated `chinese.char.csv` (strictly
  // filtered to CONCRETE_MODIFIERS so abstract glosses never pollute taxonomy).
  const zhCharMod = new Map<string, string>(Object.entries(ZH_MOD))
  const zhCharPath = join(WORD, 'chinese.char.csv')
  if (existsSync(zhCharPath)) {
    for (const line of readFileSync(zhCharPath, 'utf8').trim().split('\n').slice(1)) {
      const [ch, , , , expr] = splitCsv(line)
      if (!ch || !expr || zhCharMod.has(ch)) continue
      if (!expr.includes('-') && CONCRETE_MODIFIERS.has(expr) && seated.has(expr)) {
        zhCharMod.set(ch, expr)
      }
    }
  }

  const tokenCache = new Map<string, string[] | null>()
  function resolveEpithetToken(raw: string): string[] | null {
    const cached = tokenCache.get(raw)
    if (cached !== undefined) return cached

    const cleaned = raw.trim().toLowerCase()
    if (/^named\s+after\b/.test(cleaned) || /^after\s+/.test(cleaned)) {
      tokenCache.set(raw, null)
      return null
    }
    const w = cleaned.replace(/^to\s+/, '').replace(/[^a-z0-9\s-]/g, ' ').trim()
    let result: string[] | null = null
    if (!w || SKIP_META.has(w)) {
      result = []
    } else if (seated.has(w) && CONCRETE_MODIFIERS.has(w)) {
      result = [w]
    } else if (aliasMap.has(w) && CONCRETE_MODIFIERS.has(aliasMap.get(w)!)) {
      result = [aliasMap.get(w)!]
    } else if (compMap.has(w)) {
      const leaves = compMap.get(w)!.filter(l => CONCRETE_MODIFIERS.has(l))
      if (leaves.length) result = leaves.slice(0, 2)
    } else if (w.endsWith('s') && w.length > 3 && CONCRETE_MODIFIERS.has(w.slice(0, -1)) && seated.has(w.slice(0, -1))) {
      result = [w.slice(0, -1)]
    } else if (w.endsWith('ed') && w.length > 4) {
      for (const s of [w.slice(0, -2), w.slice(0, -1), w.slice(0, -3)]) {
        if (seated.has(s) && CONCRETE_MODIFIERS.has(s)) { result = [s]; break }
      }
    } else if (w.endsWith('y') && w.length > 4) {
      for (const s of [w.slice(0, -1), w.slice(0, -1) + 'e', w.slice(0, -2)]) {
        if (seated.has(s) && CONCRETE_MODIFIERS.has(s)) { result = [s]; break }
      }
    } else if (w.endsWith('ness') && w.length > 6 && seated.has(w.slice(0, -4)) && CONCRETE_MODIFIERS.has(w.slice(0, -4))) {
      result = [w.slice(0, -4)]
    } else if (/[\s-]/.test(w)) {
      const parts = w.split(/[\s-]+/).filter(p => p && !SKIP_META.has(p))
      if (parts.length && parts.length <= 2) {
        const acc: string[] = []
        let ok = true
        for (const p of parts) {
          const sub = resolveEpithetToken(p)
          if (!sub) { ok = false; break }
          acc.push(...sub)
        }
        if (ok) result = acc
      }
    }

    tokenCache.set(raw, result)
    return result
  }

  function resolveEpithetSegment(seg: string): string[] | null {
    const toks = seg.split('+').map(s => s.trim()).filter(Boolean)
    const acc: string[] = []
    for (const t of toks) {
      const r = resolveEpithetToken(t)
      if (r === null) return null
      for (const leaf of r) {
        if (!PREPS_AND_FUNC.has(leaf) && seated.has(leaf)) acc.push(leaf)
      }
    }
    if (!acc.length) return null
    return collapseLeaves(acc, 2)
  }

  function resolveChineseGenus(zhGenus: string): string[] | null {
    const stem = zhGenus.replace(/属$/, '').trim()
    if (!stem || stem.length < 2 || stem.length > 4) return null
    const chars = [...stem]
    const headChar = chars[chars.length - 1]
    const headLeaves = ZH_CLADE[headChar]
    if (!headLeaves || !headLeaves.every(l => seated.has(l))) return null

    const modLeaves: string[] = []
    for (const ch of chars.slice(0, -1)) {
      const m = zhCharMod.get(ch)
      if (!m || !seated.has(m)) return null
      modLeaves.push(m)
    }
    if (!modLeaves.length) return null
    const combined = collapseLeaves([...modLeaves, ...headLeaves], 3)
    if (combined.length < 2 || combined.some(l => PREPS_AND_FUNC.has(l))) return null
    return combined
  }

  // 1. Load & fail-closed validate `taxonomy.curated.csv`
  const curatedMap = new Map<string, { kingdom: string; leaves: string[]; expression: string; note: string }>()
  const curatedErrors: string[] = []
  const curatedPath = join(WORD, 'taxonomy.curated.csv')
  if (existsSync(curatedPath)) {
    const seenExpr = new Map<string, string>()
    for (const line of readFileSync(curatedPath, 'utf8').trim().split('\n').slice(1)) {
      const [genus, kingdom, expr, note] = splitCsv(line)
      if (!genus || !expr) continue
      const phrase = parse(expr, checkName)
      const canon = serialize(phrase, 'unicode')
      if (canon !== expr) curatedErrors.push(`curated ${genus}: non-canonical "${expr}"`)
      const leaves = readUses(phrase).map(u => u.name)
      if (leaves.length < 1 || leaves.length > 3) curatedErrors.push(`curated ${genus}: "${expr}" has ${leaves.length} leaves (expected 1..3)`)
      const missing = leaves.filter(l => !seated.has(l))
      if (missing.length) curatedErrors.push(`curated ${genus}: "${expr}" unseated leaf(s): ${missing.join(', ')}`)
      const badPrep = leaves.filter(l => PREPS_AND_FUNC.has(l))
      if (badPrep.length) curatedErrors.push(`curated ${genus}: "${expr}" preposition/func leaf(s): ${badPrep.join(', ')}`)
      if (seenExpr.has(expr)) curatedErrors.push(`curated ${genus}: duplicate expression "${expr}" (already ${seenExpr.get(expr)})`)
      seenExpr.set(expr, genus)
      curatedMap.set(genus, { kingdom, leaves, expression: expr, note })
    }
  }
  if (curatedErrors.length) {
    console.error(`taxonomy.curated.csv has ${curatedErrors.length} problem(s):`)
    for (const e of curatedErrors) console.error(`  ${e}`)
    process.exit(1)
  }

  // 2. Load hand-distilled `ask-hard.csv` (Priority 2)
  const askHardGenus = new Map<string, string[]>()
  const askHardEpithet = new Map<string, string[]>()
  const askHardPath = process.env.ASK_HARD
  if (askHardPath && existsSync(askHardPath)) {
    for (const line of readFileSync(askHardPath, 'utf8').trim().split('\n').slice(1)) {
      const [word, kind, , , name] = splitCsv(line)
      if (!word || !name) continue
      const toks = name.split('+').map(s => s.trim().toLowerCase()).filter(Boolean)
      const leaves: string[] = []
      let ok = true
      for (const t of toks) {
        if (seated.has(t) && !PREPS_AND_FUNC.has(t)) leaves.push(t)
        else if (aliasMap.has(t) && !PREPS_AND_FUNC.has(aliasMap.get(t)!)) leaves.push(aliasMap.get(t)!)
        else if (compMap.has(t)) {
          const c = compMap.get(t)!.filter(l => !PREPS_AND_FUNC.has(l))
          if (c.length) leaves.push(...c)
          else { ok = false; break }
        } else { ok = false; break }
      }
      if (!ok || !leaves.length) continue
      const clean = collapseLeaves(leaves, 3)
      if (kind === 'genus' && clean.length >= 2 && clean.length <= 3) {
        askHardGenus.set(word, clean)
      } else if (kind === 'epithet') {
        askHardEpithet.set(word.toLowerCase(), clean.slice(0, 2))
      }
    }
  }

  // Pass 1: Collect genus counts, Chinese names, and clean biological literal segments across species.csv
  const BIO_CLADE_HEADS = new Set([
    'moss', 'fern', 'grass', 'reed', 'herb', 'flower', 'tree', 'pine', 'vine', 'bush',
    'bamboo', 'willow', 'oak', 'beech', 'aspen', 'fig', 'pear', 'olive', 'rose', 'lotus',
    'cactus', 'algae', 'lichen', 'kelp', 'fungus', 'mushroom', 'mold', 'yeast',
    'leaf', 'root', 'stem', 'branch', 'twig', 'petal', 'seed', 'nut', 'berry', 'fruit', 'grain', 'bulb', 'pod', 'spore', 'thorn', 'spine',
    'bug', 'ant', 'bee', 'wasp', 'fly_insect', 'mosquito', 'moth', 'butterfly', 'beetle', 'cricket', 'locust', 'termite', 'flea', 'louse', 'cicada',
    'spider', 'scorpion', 'centipede', 'worm', 'leech', 'snail', 'clam', 'oyster', 'shell', 'crab', 'shrimp', 'squid', 'jellyfish',
    'fish', 'shark', 'eel', 'carp', 'salmon', 'frog', 'toad', 'snake', 'lizard', 'turtle', 'crocodile',
    'bird', 'sparrow', 'hawk', 'eagle', 'owl', 'crow', 'raven', 'pigeon', 'duck', 'goose', 'swan', 'gull', 'heron', 'crane', 'swallow_bird', 'parrot', 'chicken',
    'mouse', 'rat', 'rabbit', 'hare', 'squirrel', 'bat', 'dog', 'wolf', 'fox', 'cat', 'lion', 'tiger', 'leopard', 'bear', 'otter', 'deer', 'horse', 'cow', 'sheep', 'goat', 'pig', 'monkey', 'whale', 'dolphin', 'mammal',
    'head', 'eye', 'ear', 'nose', 'snout', 'beak', 'mouth', 'lip', 'tooth', 'tongue', 'jaw', 'neck', 'back', 'belly', 'wing', 'tail', 'fin', 'claw', 'hoof', 'foot', 'leg', 'hair', 'feather', 'scale', 'skin', 'horn', 'bone', 'body',
  ])

  type GenusRec = { genus: string; chinese: string; count: number; zh?: string[]; lit?: string[] }
  const genusRecs = new Map<string, GenusRec>()
  {
    const rl = createInterface({ input: createReadStream(speciesPath), crlfDelay: Infinity })
    let header = true
    for await (const line of rl) {
      if (header) { header = false; continue }
      const cols = splitCsv(line)
      const latin = cols[1] || ''
      const chinese = cols[2] || ''
      const literal = cols[4] || ''
      if (!latin) continue
      const genus = latin.split(' ')[0]
      if (!genus) continue
      let rec = genusRecs.get(genus)
      if (!rec) {
        const zhGenus = chinese.includes('属') ? chinese.slice(0, chinese.indexOf('属') + 1) : ''
        rec = { genus, chinese: zhGenus, count: 0 }
        if (zhGenus) {
          const z = resolveChineseGenus(zhGenus)
          if (z) rec.zh = z
        }
        if (!rec.zh && literal) {
          const seg0 = literal.split('|')[0]?.trim() || ''
          if (seg0) {
            const toks = seg0.split('+').map(s => s.trim()).filter(Boolean)
            const acc: string[] = []
            let ok = toks.length >= 2
            for (const t of toks) {
              const r = resolveEpithetToken(t)
              if (r === null) { ok = false; break }
              for (const leaf of r) {
                if (!PREPS_AND_FUNC.has(leaf) && seated.has(leaf)) acc.push(leaf)
              }
            }
            if (ok && acc.length >= 2) {
              const clean = collapseLeaves(acc, 3)
              if (clean.length >= 2 && clean.length <= 3 && BIO_CLADE_HEADS.has(clean[clean.length - 1])) {
                rec.lit = clean
              }
            }
          }
        }
        genusRecs.set(genus, rec)
      }
      rec.count++
    }
  }

  // Ensure every curated genus is included even if rare in species.csv
  for (const [g] of curatedMap.entries()) {
    if (!genusRecs.has(g)) genusRecs.set(g, { genus: g, chinese: '', count: 1 })
  }

  // Assign 100% UNIQUE standout expressions (curated -> ask-hard -> clean Chinese clade)
  const claimedGenusExpr = new Set<string>()
  const genusFinal = new Map<string, { chinese: string; leaves: string[]; expression: string; code: string; count: number; source: string }>()

  // Tier 1: curated genera ALWAYS claim their exact hand-verified expression first
  for (const [g, cur] of curatedMap.entries()) {
    const rec = genusRecs.get(g)!
    claimedGenusExpr.add(cur.expression)
    genusFinal.set(g, {
      chinese: rec.chinese,
      leaves: cur.leaves,
      expression: cur.expression,
      code: cur.leaves.map(l => codeByName.get(l)!).join('-'),
      count: rec.count,
      source: 'curated',
    })
  }

  // Tier 2, 3, and 4: ask-hard -> clean Chinese clade -> verified Latin/Greek clade genus
  const remaining = [...genusRecs.values()]
    .filter(r => !genusFinal.has(r.genus))
    .sort((a, b) => b.count - a.count || (a.genus < b.genus ? -1 : 1))

  for (const rec of remaining) {
    const tries: Array<[string, string[] | undefined]> = [
      ['ask-hard', askHardGenus.get(rec.genus)],
      ['chinese', rec.zh],
      ['latin-clade', decodeLatinGenus(rec.genus, seated) ?? undefined],
      ['literal-bio', rec.lit],
    ]
    for (const [source, leaves] of tries) {
      if (!leaves || leaves.length < 2 || leaves.length > 3) continue
      const expr = leaves.join('-')
      if (claimedGenusExpr.has(expr)) continue
      claimedGenusExpr.add(expr)
      genusFinal.set(rec.genus, {
        chinese: rec.chinese,
        leaves,
        expression: expr,
        code: leaves.map(l => codeByName.get(l)!).join('-'),
        count: rec.count,
        source,
      })
      break
    }
  }

  const genusRows = [...genusFinal.entries()].sort(
    (a, b) => b[1].count - a[1].count || (a[0] < b[0] ? -1 : 1),
  )
  const genusCsv: string[] = ['genus,chinese,expression,code,species_count,source']
  for (const [g, info] of genusRows) {
    genusCsv.push([g, info.chinese, info.expression, info.code, String(info.count), info.source].map(csvCell).join(','))
  }
  writeFileSync(join(WORD, 'taxonomy.genus.csv'), genusCsv.join('\n') + '\n', 'utf8')

  // Pass 2: Emit ONLY standout, concrete, 2..4 word, 100% UNIQUE species
  const gz = createGzip({ level: 6 })
  const outStream = createWriteStream(join(WORD, 'taxonomy.species.tsv.gz'))
  gz.pipe(outStream)
  gz.write('name_code\tlatin\tchinese\texpression\tcode\n')

  const claimedSpeciesExpr = new Set<string>()
  let total = 0
  let speciesResolved = 0
  const byLen: Record<number, number> = { 2: 0, 3: 0, 4: 0 }

  {
    const rl = createInterface({ input: createReadStream(speciesPath), crlfDelay: Infinity })
    let header = true
    for await (const line of rl) {
      if (header) { header = false; continue }
      total++
      const cols = splitCsv(line)
      const nameCode = cols[0] || ''
      const latin = cols[1] || ''
      const chinese = cols[2] || ''
      const literal = cols[4] || ''
      if (!latin) continue

      const parts = latin.split(' ')
      const genusName = parts[0]
      const epithetName = (parts[1] || '').toLowerCase()
      const gInfo = genusFinal.get(genusName)
      if (!gInfo) continue

      const segs = literal ? literal.split('|').map(s => s.trim()).filter(Boolean) : []
      // Priority 1: verified classical Latin/Greek biological epithet (fixes `-ptera -> wing`
      // and unlocks compound epithets like `macrophylla`, `leucoptera`, `longicauda`)
      let epLeaves: string[] | null = decodeLatinEpithet(epithetName, seated)
      // Priority 2: hand-distilled ask-hard epithet
      if (!epLeaves) {
        epLeaves = askHardEpithet.get(epithetName) ?? null
      }
      // Priority 3: curated literal epithet segment
      if (!epLeaves && segs.length >= 2) {
        epLeaves = resolveEpithetSegment(segs[1])
      }
      // Priority 4: Chinese species epithet modifier before genus Chinese stem
      if (!epLeaves && chinese && gInfo.chinese) {
        const gStem = gInfo.chinese.replace(/属$/, '')
        const spPart = chinese.includes('属') ? chinese.slice(chinese.indexOf('属') + 1) : chinese
        if (gStem && spPart.endsWith(gStem) && spPart.length > gStem.length) {
          const prefix = [...spPart.slice(0, spPart.length - gStem.length)]
          if (prefix.length >= 1 && prefix.length <= 2) {
            const mods = prefix.map(c => zhCharMod.get(c)).filter((m): m is string => Boolean(m && seated.has(m)))
            if (mods.length === prefix.length) epLeaves = mods
          }
        }
      }
      if (!epLeaves || !epLeaves.length) continue
      epLeaves = epLeaves.filter(l => !PREPS_AND_FUNC.has(l) && seated.has(l))
      if (!epLeaves.length) continue

      // Head-final: concrete epithet(1..2) + unique genus(1..3), capped tightly at 2..4 words.
      const maxGenus = Math.max(1, 4 - epLeaves.length)
      const gSlice = collapseLeaves(gInfo.leaves, maxGenus)
      const leaves = collapseLeaves([...epLeaves, ...gSlice], 4)
      if (leaves.length < 2 || leaves.length > 4) continue
      if (leaves.some(l => PREPS_AND_FUNC.has(l))) continue

      const expr = leaves.join('-')
      if (claimedSpeciesExpr.has(expr) || claimedGenusExpr.has(expr)) continue
      claimedSpeciesExpr.add(expr)

      const code = leaves.map(l => codeByName.get(l)!).join('-')
      speciesResolved++
      byLen[leaves.length] = (byLen[leaves.length] || 0) + 1
      gz.write(`${nameCode}\t${latin}\t${chinese}\t${expr}\t${code}\n`)
    }
  }

  await new Promise<void>((resolve, reject) => {
    outStream.on('finish', resolve)
    outStream.on('error', reject)
    gz.end()
  })

  const bySrc: Record<string, number> = {}
  for (const [, info] of genusRows) bySrc[info.source] = (bySrc[info.source] || 0) + 1
  console.log(`taxonomy.genus.csv       ${genusRows.length} high-trust unique genera`, bySrc)
  console.log(`taxonomy.species.tsv.gz  ${speciesResolved} high-trust unique species of ${total} total [2w=${byLen[2]}, 3w=${byLen[3]}, 4w=${byLen[4]}]`)
}

main()
