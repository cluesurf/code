/**
 * Compile standout, culturally accurate, preposition-clean, 100% UNIQUE
 * Culture Code expressions across four domains built strictly from
 * `base/word/base.json`:
 *   - `base/word/occupation.csv` (Occupations, Trades, Professions, Roles)
 *   - `base/word/law.csv`        (Law, Governance, Rights, Money & Finance)
 *   - `base/word/religion.csv`   (Religion, Ritual, Myth, Spirit & Beings)
 *   - `base/word/sport.csv`      (Sports, Athletics, Martial Arts & Games)
 *
 *   pnpm exec tsx make/culture.ts
 *
 * Reads `/Volumes/Data/datasets/terminology-normalized/domains/wikidata-concrete.json`
 * (filtering subdomains `occupation`, `law`, `money`, `religion`, `spirit`, `sport`).
 *
 * Two synthesis tiers (fail-closed against `base.json`, 0 cross-table collisions,
 * 0 prepositions, 0 proper-noun/dated noise, 0 dropped unknown tokens):
 *   1. Curated iconic generic concepts (~95-125 per table) with seated base atoms
 *      and vivid 2-4 atom breakdowns.
 *   2. Lossless compositional synthesis over clean lowercase generic Wikidata
 *      classes in each subdomain.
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

type AliasEntry = {
  alias: string
  target: string
  code: string
  category: string
}

const PREPS_AND_FUNC = new Set([
  'on', 'in', 'up', 'down', 'to', 'at', 'by', 'of', 'for', 'from', 'with',
  'out', 'off', 'over', 'under', 'after', 'before', 'between', 'through',
  'about', 'across', 'around', 'along', 'against', 'among', 'above', 'below',
  'near', 'not', 'no', 'yes', 'or', 'and', 'but', 'if', 'so', 'then', 'than',
  'as', 'all', 'any', 'some', 'each', 'every', 'other', 'same', 'very', 'too',
  'more', 'most', 'less', 'also', 'still', 'just', 'only', 'even',
])

// Pure grammar glue words allowed to be skipped when parsing English multi-word labels
const GLUE_WORDS = new Set(['of', 'the', 'a', 'an', 'for', 'in', 'on', 'to', 'by', 'with'])

// Proper-noun, nationality, sect, currency, tournament, and non-generic noise words
const NOISE_TOKENS = new Set([
  'list', 'category', 'index', 'template', 'stub', 'wikipedia', 'portal',
  'league', 'championship', 'championships', 'tournament', 'tournaments',
  'olympics', 'olympic', 'paralympic', 'paralympics', 'grand', 'prix',
  'trophy', 'derby', 'invitational', 'open', 'masters', 'classic', 'series',
  'national', 'international', 'world', 'global', 'federal', 'provincial',
  'municipal', 'regional', 'statewide', 'continental', 'european', 'american',
  'british', 'english', 'french', 'german', 'spanish', 'italian', 'dutch',
  'russian', 'chinese', 'japanese', 'korean', 'indian', 'greek', 'roman',
  'egyptian', 'arabic', 'arab', 'persian', 'iranian', 'turkish', 'hebrew',
  'jewish', 'christian', 'islamic', 'muslim', 'catholic', 'protestant',
  'anglican', 'orthodox', 'buddhist', 'hindu', 'sikh', 'shinto', 'taoist',
  'african', 'asian', 'australian', 'canadian', 'brazilian', 'mexican',
  'polish', 'swedish', 'norwegian', 'danish', 'finnish', 'irish', 'scottish',
  'welsh', 'celtic', 'norse', 'viking', 'aztec', 'mayan', 'inca', 'czech',
  'hungarian', 'belgian', 'swiss', 'austrian', 'portuguese', 'argentine',
  'chilean', 'colombian', 'venezuelan', 'peruvian', 'cuban', 'vietnamese',
  'thai', 'indonesian', 'malay', 'filipino', 'tibetan', 'mongolian',
  'taiwanese', 'cantonese', 'mandarin', 'sanskrit', 'latin', 'byzantine',
  'ottoman', 'soviet', 'nazi', 'communist', 'fascist', 'marxist', 'socialist',
  'zionist', 'apartheid', 'christianity', 'islam', 'judaism', 'hinduism',
  'buddhism', 'catholicism', 'protestantism', 'anglicanism', 'mormon',
  'lutheran', 'calvinist', 'methodist', 'baptist', 'presbyterian',
  'pentecostal', 'quaker', 'shia', 'sunni', 'sufi', 'zen', 'mahayana',
  'theravada', 'vajrayana', 'kabbalah', 'talmud', 'torah', 'quran', 'bible',
  'biblical', 'apostolic', 'papal', 'vatican', 'jesuit', 'franciscan',
  'benedictine', 'dominican', 'satanic', 'wiccan', 'voodoo', 'santeria',
  'rastafari', 'scientology', 'bahai', 'jain', 'zoroastrian', 'confucian',
  'baiting', 'pornography', 'pornographic', 'erotic', 'fetish', 'prostitution',
  'abortion', 'nude', 'naked', 'suicide', 'terrorism', 'terrorist', 'genocide',
  'holocaust', 'slavery', 'racial', 'racist', 'miscegenation', 'circumvention',
  'euro', 'dollar', 'peso', 'ruble', 'dinar', 'dirham', 'yuan', 'yen', 'won',
  'rupee', 'franc', 'lira', 'krone', 'krona', 'shilling', 'penny', 'pence',
  'escudo', 'guilder', 'florin', 'ducat', 'drachma', 'solidus', 'aureus',
  'denarius', 'sestertius', 'obol', 'shekel', 'bitcoin', 'ethereum',
  'cryptocurrency', 'meme', 'fungible', 'non', 'anti', 'pseudo', 'crypto',
  'proto', 'neo', 'quasi', 'inter', 'intra', 'pan', 'multi', 'poly', 'mono',
  'arms', 'toilet', 'smallpox', 'condo', 'liquor', 'barrel', 'torricellian',
  'black', 'evil', // avoid noise phrases like "men in black", "evil farming game"
])

// Wait: allow 'black' as modifier in legitimate contexts only via curated list; in Tier 2
// block 'men in black' / 'evil farming' by phrase check rather than banning 'black'/'evil' globally.
NOISE_TOKENS.delete('black')
NOISE_TOKENS.delete('evil')

const NOISE_PHRASES = [
  'men in black',
  'arms race',
  'evil farming',
  'liquor store',
  'condo hotel',
  'barrel organ',
  'torricellian',
  'artist and repertoire',
  'people wearing',
  'parody religion',
  'toilet deity',
  'smallpox demon',
  'large-group awareness',
]

// ============================================================================
// TIER 1: CURATED ICONIC GENERIC CONCEPTS (100% seated, 0 collisions across 4 tables)
// Format: [name, expression, zhFallback]
// ============================================================================

const CURATED_OCCUPATIONS: Array<[string, string, string]> = [
  // Seated 1-word native base atoms (verified in base.json)
  ['doctor', 'doctor', '医生'],
  ['nurse', 'nurse', '护士'],
  ['judge', 'judge', '法官'],
  ['priest', 'priest', '祭司'],
  ['soldier', 'soldier', '士兵'],
  ['guard', 'guard', '卫兵'],
  ['pilot', 'pilot', '飞行员'],
  ['captain', 'captain', '船长'],
  ['cook', 'cook', '厨师'],
  ['author', 'author', '作者'],
  ['spy', 'spy', '间谍'],
  ['slave', 'slave', '奴隶'],
  ['clerk', 'clerk', '职员'],
  ['boss', 'boss', '老板'],
  ['chief', 'chief', '首领'],
  ['guide', 'guide', '向导'],
  ['expert', 'expert', '专家'],
  ['scholar', 'scholar', '学者'],
  ['student', 'student', '学生'],
  ['butcher', 'butcher', '屠夫'],
  ['tutor', 'tutor', '导师'],
  ['elder', 'elder', '长老'],
  ['minister', 'minister', '部长'],
  ['steward', 'steward', '管家'],
  ['delegate', 'delegate', '代表'],

  // Core social, civic & everyday roles
  ['teacher', 'teach-agent', '教师'],
  ['lawyer', 'law-defend-agent', '律师'],
  ['king', 'male-rule-agent', '国王'],
  ['queen', 'female-rule-agent', '女王'],
  ['prince', 'young-crown-heir', '王子'],
  ['monk', 'vow-temple-person', '僧侣'],
  ['sailor', 'ship-sail-agent', '水手'],
  ['farmer', 'farm-crop-agent', '农民'],
  ['hunter', 'wild-hunt-agent', '猎人'],
  ['fisher', 'fish-catch-agent', '渔夫'],
  ['chef', 'chief-cook', '主厨'],
  ['baker', 'bread-bake-agent', '面包师'],
  ['tailor', 'cloth-sew-agent', '裁缝'],
  ['barber', 'hair-cut-agent', '理发师'],
  ['artist', 'art-create-agent', '艺术家'],
  ['poet', 'verse-write-agent', '诗人'],
  ['singer', 'voice-sing-agent', '歌手'],
  ['dancer', 'dance-perform-agent', '舞者'],
  ['actor', 'stage_theater-person', '演员'],
  ['clown', 'amuse-fool-person', '小丑'],
  ['thief', 'steal-agent', '小偷'],
  ['servant', 'house-serve-agent', '仆人'],
  ['merchant', 'goods-trade-agent', '商人'],
  ['leader', 'lead-agent', '领导者'],
  ['coach', 'sport-train_teach-agent', '教练'],
  ['worker', 'labor-work-agent', '工人'],
  ['maker', 'craft-make-agent', '制造者'],
  ['builder', 'house-build-agent', '建筑工人'],
  ['driver', 'vehicle-drive-agent', '司机'],
  ['rider', 'horse-ride-agent', '骑手'],

  // Traditional crafts & skilled trades
  ['blacksmith', 'iron-forge-agent', '铁匠'],
  ['goldsmith', 'gold-forge-agent', '金匠'],
  ['silversmith', 'silver-forge-agent', '银匠'],
  ['carpenter', 'wood-build-agent', '木匠'],
  ['mason', 'stone-brick-build-agent', '石匠'],
  ['potter', 'clay-pot-agent', '陶工'],
  ['weaver', 'loom-cloth-agent', '织布工'],
  ['spinner', 'thread-spin-agent', '纺纱工'],
  ['dyer', 'cloth-dye-agent', '染工'],
  ['tanner', 'hide_skin-leather-agent', '制革工'],
  ['cobbler', 'shoe-repair-agent', '鞋匠'],
  ['brewer', 'beer-ferment-agent', '酿酒师'],
  ['miller', 'grain-grind-agent', '磨坊主'],
  ['miner', 'mine-ore-agent', '矿工'],
  ['logger', 'forest-timber-cut-agent', '伐木工'],
  ['shepherd', 'sheep-herd-agent', '牧羊人'],
  ['herder', 'animal-herd-agent', '牧民'],
  ['beekeeper', 'bee-hive-agent', '养蜂人'],
  ['gardener', 'garden-plant-agent', '园丁'],
  ['forester', 'forest-care-agent', '林务员'],

  // Engineering, technical & artisan trades
  ['architect', 'structure-design-agent', '建筑师'],
  ['engineer', 'machine-design-agent', '工程师'],
  ['mechanic', 'machine-repair-agent', '机械师'],
  ['plumber', 'water-pipe-repair-agent', '水管工'],
  ['electrician', 'electric-wire-agent', '电工'],
  ['welder', 'metal-weld-agent', '焊工'],
  ['machinist', 'metal-cut-machine-agent', '机械加工工'],
  ['printer', 'type-print-agent', '印刷工'],
  ['bookbinder', 'book-bind-agent', '装订工'],
  ['watchmaker', 'watch_clock-make-agent', '制表师'],
  ['jeweler', 'gem-jewel-agent', '珠宝商'],
  ['glassblower', 'melt-glass-blow-agent', '玻璃吹制工'],
  ['sculptor', 'stone-carve-agent', '雕塑家'],
  ['painter', 'color-paint-agent', '画家'],
  ['composer', 'music-compose-agent', '作曲家'],
  ['conductor', 'music-band-lead-agent', '指挥家'],
  ['musician', 'music-perform-agent', '音乐家'],
  ['photographer', 'camera-image-agent', '摄影师'],
  ['journalist', 'press_news-report-agent', '记者'],
  ['editor', 'text-edit-agent', '编辑'],
  ['librarian', 'book-collection-agent', '图书管理员'],

  // Sciences, humanities & medicine
  ['historian', 'history-study-scholar', '历史学家'],
  ['philosopher', 'wise-think-scholar', '哲学家'],
  ['mathematician', 'math-study-scholar', '数学家'],
  ['physicist', 'force-matter-scholar', '物理学家'],
  ['chemist', 'molecule-substance-scholar', '化学家'],
  ['biologist', 'life-organism-scholar', '生物学家'],
  ['botanist', 'plant-study-scholar', '植物学家'],
  ['zoologist', 'animal-study-scholar', '动物学家'],
  ['geologist', 'earth-rock-scholar', '地质学家'],
  ['astronomer', 'star-sky-scholar', '天文学家'],
  ['surgeon', 'surgery-cut-doctor', '外科医生'],
  ['dentist', 'tooth-doctor', '牙医'],
  ['pharmacist', 'medicine-drug-agent', '药剂师'],
  ['midwife', 'birth-help-nurse', '助产士'],
  ['veterinarian', 'animal-heal-doctor', '兽医'],
  ['psychologist', 'mind-study-scholar', '心理学家'],

  // Governance, law, finance & service
  ['diplomat', 'diplomatic-treaty-agent', '外交官'],
  ['ambassador', 'foreign-nation-delegate', '大使'],
  ['senator', 'law-council-member', '参议员'],
  ['mayor', 'city-govern-chief', '市长'],
  ['governor', 'region-govern-chief', '州长'],
  ['sheriff', 'local-law-guard', '警长'],
  ['detective', 'crime-search-agent', '侦探'],
  ['bailiff', 'court-order-guard', '法警'],
  ['notary', 'formal-deed-witness', '公证员'],
  ['accountant', 'money-record-agent', '会计师'],
  ['auditor', 'money-audit-agent', '审计师'],
  ['banker', 'bank-money-agent', '银行家'],
  ['broker', 'trade-deal-agent', '经纪人'],
  ['insurer', 'risk-cover-agent', '保险商'],
  ['auctioneer', 'bid-sell-agent', '拍卖师'],
  ['courier', 'fast-message-carry-agent', '快递员'],
  ['porter', 'load-carry-agent', '搬运工'],
  ['waiter', 'meal-table-serve-agent', '服务员'],
  ['bartender', 'drink-mix-serve-agent', '调酒师'],
  ['housekeeper', 'house-clean-care-agent', '家政员'],
  ['janitor', 'hall-clean-agent', '清洁工'],
  ['firefighter', 'fire-extinguish-agent', '消防员'],
  ['lifeguard', 'water-swim-guard', '救生员'],
  ['paramedic', 'crisis-health-agent', '急救员'],
  ['astronaut', 'space-ship-pilot', '宇航员'],
  ['referee', 'match_game-rule-judge', '裁判'],
  ['umpire', 'play-score-judge', '主审裁判'],
  ['acrobat', 'agile-flip-perform-agent', '杂技演员'],
  ['magician', 'magic-trick-perform-agent', '魔术师'],
]

const CURATED_LAW: Array<[string, string, string]> = [
  // Seated 1-word native base atoms (verified in base.json; zero overlap with occupation/religion/sport)
  ['law', 'law', '法律'],
  ['rule', 'rule', '规则'],
  ['right', 'right', '权利'],
  ['duty', 'duty', '义务'],
  ['crime', 'crime', '犯罪'],
  ['court', 'court', '法院'],
  ['fine', 'fine_fee', '罚款'],
  ['tax', 'tax', '税'],
  ['toll', 'toll', '通行费'],
  ['fee', 'fee', '费用'],
  ['debt', 'debt', '债务'],
  ['loan', 'loan', '贷款'],
  ['rent', 'rent', '租金'],
  ['wage', 'wage', '工资'],
  ['price', 'price', '价格'],
  ['cost', 'cost', '成本'],
  ['profit', 'profit', '利润'],
  ['credit', 'credit', '信用'],
  ['bank', 'bank', '银行'],
  ['coin', 'coin', '硬币'],
  ['cash', 'cash', '现金'],
  ['mint', 'mint_coin', '铸币'],
  ['stock', 'stock_share', '股票'],
  ['share', 'share', '股份'],
  ['trade', 'trade', '贸易'],
  ['market', 'market', '市场'],
  ['treaty', 'treaty', '条约'],
  ['contract', 'contract', '合同'],
  ['covenant', 'covenant', '契约'],
  ['license', 'license', '许可证'],
  ['warrant', 'warrant', '逮捕令'],
  ['verdict', 'verdict', '裁决'],
  ['pardon', 'pardon', '赦免'],
  ['grant', 'grant', '拨款'],
  ['audit', 'audit', '审计'],
  ['receipt', 'receipt', '收据'],
  ['currency', 'currency', '货币'],
  ['monopoly', 'monopoly', '垄断'],
  ['union', 'union', '工会'],
  ['trust', 'trust', '信托'],
  ['arson', 'arson', '纵火罪'],
  ['assault', 'assault', '袭击罪'],
  ['slander', 'slander', '口头诽谤'],
  ['oath', 'oath', '誓言'],
  ['vow', 'vow', '誓约'],
  ['vote', 'vote', '投票'],
  ['poll', 'poll', '民意调查'],
  ['ban', 'ban', '禁令'],
  ['guilt', 'guilt', '有罪'],
  ['blame', 'blame', '责备'],
  ['claim', 'claim', '主张'],
  ['suit', 'suit_law', '诉讼'],
  ['deed', 'deed', '契据'],
  ['seal', 'seal', '印章'],
  ['badge', 'badge', '徽章'],
  ['flag', 'flag', '旗帜'],
  ['witness', 'witness', '证人'],
  ['bribe', 'bribe', '贿赂'],
  ['ransom', 'ransom', '赎金'],
  ['tribute', 'tribute', '贡品'],
  ['pledge', 'pledge', '质押'],
  ['fund', 'fund', '基金'],
  ['property', 'property', '财产'],
  ['wealth', 'wealth', '财富'],
  ['prison', 'prison', '监狱'],
  ['jail', 'jail', '看守所'],
  ['council', 'council', '议会'],
  ['parliament', 'parliament', '国会'],
  ['police', 'police', '警察'],

  // Constitutional, statutory & procedural law
  ['trial', 'court-judge-event', '审判'],
  ['jury', 'citizen-verdict-group', '陪审团'],
  ['proof', 'fact-evidence-prove', '证据'],
  ['will', 'death-property-deed', '遗嘱'],
  ['bond', 'debt-promise-note', '债券'],
  ['loss', 'money-lose-amount', '亏损'],
  ['gold bullion', 'gold-bar-wealth', '金条'],
  ['constitution', 'base-state_polity-law', '宪法'],
  ['statute', 'write-formal-law', '成文法'],
  ['ordinance', 'city-local-law', '地方法令'],
  ['decree', 'chief-command-law', '法令'],
  ['edict', 'public-official-order', '敕令'],
  ['charter', 'found-right-deed', '宪章'],
  ['lease', 'time-rent-contract', '租约'],
  ['mortgage', 'house-pledge-loan', '抵押贷款'],
  ['patent', 'invent-right', '专利'],
  ['copyright', 'copy-right', '版权'],
  ['trademark', 'trade-mark-right', '商标'],
  ['permit', 'official-allow-paper', '许可'],
  ['subpoena', 'court-witness-command', '传票'],
  ['summons', 'court-appear-order', '法院传唤'],
  ['indictment', 'formal-crime-accuse', '起诉书'],
  ['sentence', 'court-punish-order', '判决'],
  ['parole', 'early-prison-release', '假释'],
  ['amnesty', 'group-crime-pardon', '大赦'],
  ['appeal', 'high-court-check', '上诉'],
  ['bail', 'release-pledge-money', '保释金'],
  ['custody', 'law-guard-hold', '拘留'],
  ['exile', 'nation-expel-punish', '流放'],
  ['asylum', 'foreign-safe-shelter', '庇护'],
  ['citizenship', 'nation-citizen-status', '公民身份'],
  ['sovereignty', 'top-state_polity-power', '主权'],
  ['jurisdiction', 'court-law-domain', '管辖权'],
  ['embargo', 'nation-trade-ban', '禁运'],
  ['sanction', 'state_polity-penalty-ban', '制裁'],

  // Trade, taxation, banking & finance
  ['tariff', 'border-goods-tax', '关税'],
  ['customs', 'border-trade-check', '海关'],
  ['subsidy', 'public-support-grant', '补贴'],
  ['pension', 'retire-wage-fund', '养老金'],
  ['stipend', 'regular-study-wage', '津贴'],
  ['royalty', 'use-right-fee', '版税'],
  ['dividend', 'stock_share-profit-share', '股息'],
  ['interest', 'loan-rate-fee', '利息'],
  ['collateral', 'loan-pledge-property', '抵押品'],
  ['equity', 'net-own-share', '股权'],
  ['ledger', 'money-account-book', '总账'],
  ['budget', 'spend-money-plan', '预算'],
  ['invoice', 'goods-pay-bill', '发票'],
  ['banknote', 'bank-pay-paper', '纸币'],
  ['treasury', 'state_polity-money-vault', '国库'],
  ['cartel', 'price-fix-group', '卡特尔'],
  ['guild', 'craft-trade-union', '行会'],
  ['bankruptcy', 'debt-pay-fail', '破产'],

  // Crimes & civil wrongs
  ['fraud', 'deceive-money-crime', '欺诈'],
  ['bribery', 'bribe-corrupt-crime', '贿赂罪'],
  ['forgery', 'fake-sign-crime', '伪造罪'],
  ['perjury', 'oath-lie-crime', '伪证罪'],
  ['treason', 'betray-nation-crime', '叛国罪'],
  ['piracy', 'sea-ship-rob', '海盗行为'],
  ['smuggling', 'secret-border-smuggle', '走私'],
  ['burglary', 'house-break-steal', '入室盗窃'],
  ['robbery', 'force-property-rob', '抢劫'],
  ['theft', 'property-steal-crime', '盗窃'],
  ['libel', 'print-false-blame', '书面诽谤'],
]

const CURATED_RELIGION: Array<[string, string, string]> = [
  // Seated 1-word native base atoms (verified in base.json; zero overlap with other 3 tables)
  ['god', 'god', '神'],
  ['spirit', 'spirit', '灵'],
  ['soul', 'soul', '灵魂'],
  ['ghost', 'ghost', '鬼魂'],
  ['angel', 'angel', '天使'],
  ['demon', 'demon', '恶魔'],
  ['devil', 'devil', '魔鬼'],
  ['prophet', 'prophet', '先知'],
  ['oracle', 'oracle', '神谕者'],
  ['wizard', 'wizard', '巫师'],
  ['witch', 'witch', '女巫'],
  ['myth', 'myth', '神话'],
  ['faith', 'faith', '信仰'],
  ['belief', 'belief', '信念'],
  ['worship', 'worship', '崇拜'],
  ['pray', 'pray', '祈祷'],
  ['bless', 'bless', '祝福'],
  ['curse', 'curse', '诅咒'],
  ['sin', 'sin', '罪孽'],
  ['grace', 'grace', '恩典'],
  ['fate', 'fate', '命运'],
  ['omen', 'omen', '征兆'],
  ['miracle', 'miracle', '奇迹'],
  ['spell', 'spell_magic', '咒语'],
  ['magic', 'magic', '魔法'],
  ['ritual', 'ritual', '仪式'],
  ['rite', 'rite', '礼仪'],
  ['mass', 'mass_ritual', '弥撒'],
  ['feast', 'feast', '圣宴'],
  ['fast', 'fast_abstain', '斋戒'],
  ['altar', 'altar', '祭坛'],
  ['shrine', 'shrine', '神社'],
  ['temple', 'temple', '寺庙'],
  ['heaven', 'heaven', '天堂'],
  ['hell', 'hell', '地狱'],
  ['paradise', 'paradise', '乐园'],
  ['sacred', 'sacred', '神圣'],
  ['holy', 'holy', '圣洁'],
  ['divine', 'divine', '神性'],
  ['pure', 'pure', '纯净'],
  ['evil', 'evil', '邪恶'],
  ['chant', 'chant', '诵经'],
  ['prophecy', 'prophecy', '预言'],
  ['vision', 'vision', '异象'],
  ['trance', 'trance', '出神'],
  ['ecstasy', 'ecstasy', '狂喜'],
  ['sacrifice', 'sacrifice', '献祭'],
  ['incense', 'incense', '香'],
  ['idol', 'idol', '偶像'],
  ['icon', 'icon', '圣像'],
  ['taboo', 'taboo', '禁忌'],
  ['sect', 'sect', '教派'],
  ['halo', 'halo', '光环'],
  ['dragon', 'dragon', '龙'],
  ['dwarf', 'dwarf', '矮人'],
  ['giant', 'giant', '巨人'],
  ['fairy', 'fairy', '仙子'],

  // Roles, scripture, doctrine & contemplation
  ['saint', 'holy-pure-person', '圣人'],
  ['sage', 'deep-wise-elder', '圣贤'],
  ['karma', 'deed-fate-balance', '业力'],
  ['meditation', 'calm-mind-focus', '冥想'],
  ['contemplation', 'quiet-deep-think', '沉思'],
  ['hymn', 'sacred-praise-sing', '圣歌'],
  ['psalm', 'holy-verse-chant', '诗篇'],
  ['mantra', 'repeat-sacred-sound', '真言'],
  ['sutra', 'wise-thread-text', '经文'],
  ['scripture', 'sacred-holy-book', '经典'],
  ['gospel', 'good-faith-message', '福音'],
  ['creed', 'formal-faith-belief', '信条'],
  ['dogma', 'firm-belief-rule', '教义'],
  ['heresy', 'opposite-faith-belief', '异端'],
  ['schism', 'sect-belief-split', '教会分裂'],
  ['church', 'worship-house', '教堂'],
  ['monastery', 'vow-temple-house', '修道院'],

  // Rites, sacraments & spiritual paths
  ['pilgrimage', 'sacred-place-journey', '朝圣'],
  ['crusade', 'holy-faith-war', '圣战'],
  ['baptism', 'water-clean-rite', '洗礼'],
  ['communion', 'sacred-bread-wine-rite', '圣餐'],
  ['confession', 'sin-admit-rite', '忏悔'],
  ['penance', 'sin-repent-act', '苦修'],
  ['absolution', 'sin-forgive-bless', '赦罪'],
  ['ordination', 'priest-office-rite', '按立'],
  ['consecration', 'sacred-holy-make-rite', '祝圣'],
  ['blessing', 'grace-bless-act', '赐福'],
  ['exorcism', 'demon-expel-rite', '驱魔'],
  ['divination', 'omen-future-read', '占卜'],
  ['nirvana', 'desire-calm-peace', '涅槃'],
  ['enlightenment', 'full-aware-wake', '觉悟'],
  ['reincarnation', 'soul-again-birth', '轮回'],
  ['resurrection', 'death-life-rise', '复活'],
  ['salvation', 'soul-save-grace', '救赎'],
  ['redemption', 'sin-redeem-act', '赎罪'],
  ['atonement', 'harm-mend-repent', '赎愆'],
  ['offering', 'altar-sacred-offer', '供品'],

  // Sacred objects, calendar & realms
  ['relic', 'holy-bone-trace', '圣物'],
  ['talisman', 'mark-magic-charm', '护身符'],
  ['amulet', 'harm-guard-charm', '辟邪物'],
  ['totem', 'clan-animal-symbol', '图腾'],
  ['sabbath', 'holy-rest-day', '安息日'],
  ['solstice', 'sun-turn-day', '至日'],
  ['equinox', 'equal-day-night', '分日'],
  ['pantheon', 'god-group-order', '万神殿'],
  ['cosmos', 'order-world-whole', '宇宙'],
  ['underworld', 'deep-death-world', '冥界'],
  ['purgatory', 'soul-clean-realm', '炼狱'],

  // Mythic beings & creatures
  ['phoenix', 'fire-ash-bird', '凤凰'],
  ['unicorn', 'one-horn-horse', '独角兽'],
  ['griffin', 'eagle-lion-beast', '狮鹫'],
  ['mermaid', 'fish-tail-woman', '美人鱼'],
  ['centaur', 'horse-body-man', '半人马'],
  ['sphinx', 'lion-human-riddle-beast', '斯芬克斯'],
  ['goblin', 'small-cave-monster', '哥布林'],
  ['elf', 'forest-magic-person', '精灵'],
  ['troll', 'stone-bridge-monster', '巨魔'],
  ['vampire', 'blood-drink-ghost', '吸血鬼'],
  ['werewolf', 'wolf-shift-man', '狼人'],
  ['nymph', 'water-nature-spirit', '宁芙'],
  ['sprite', 'air-small-spirit', '小精灵'],
  ['djinn', 'smoke-fire-spirit', '灯神'],
  ['golem', 'clay-magic-figure', '魔像'],
  ['chimera', 'lion-goat-snake-beast', '奇美拉'],
]

const CURATED_SPORT: Array<[string, string, string]> = [
  // Seated 1-word native base atoms (verified in base.json; zero overlap with other 3 tables)
  ['sport', 'sport', '体育'],
  ['game', 'game', '游戏'],
  ['race', 'race', '竞速赛'],
  ['match', 'match_game', '比赛'],
  ['team', 'team', '球队'],
  ['score', 'score', '得分'],
  ['goal', 'goal', '球门'],
  ['win', 'win', '胜利'],
  ['lose', 'lose', '失败'],
  ['tie', 'tie_draw', '平局'],
  ['swim', 'swim', '游泳'],
  ['run', 'run', '跑步'],
  ['jump', 'jump', '跳跃'],
  ['throw', 'throw', '投掷'],
  ['catch', 'catch', '接球'],
  ['kick', 'kick', '踢'],
  ['hit', 'hit', '击打'],
  ['climb', 'climb', '攀爬'],
  ['ride', 'ride', '骑行'],
  ['sail', 'sail', '帆船'],
  ['row', 'row_oar', '划船'],
  ['dive', 'dive', '跳水'],
  ['hunt', 'hunt', '狩猎'],
  ['dance', 'dance', '舞蹈'],
  ['chess', 'chess', '国际象棋'],
  ['card', 'card', '纸牌'],
  ['ball', 'ball', '球'],
  ['bat', 'bat_club', '球棒'],
  ['club', 'club', '球杆'],
  ['net', 'net', '球网'],
  ['ring', 'ring', '擂台'],
  ['track', 'track', '跑道'],
  ['field', 'field', '赛场'],
  ['pool', 'pool', '泳池'],
  ['arena', 'arena', '竞技场'],
  ['racket', 'racket', '球拍'],
  ['paddle', 'paddle', '桨'],
  ['oar', 'oar', '船桨'],
  ['bow', 'bow', '弓'],
  ['arrow', 'arrow', '箭'],
  ['dart', 'dart', '飞镖'],
  ['athlete', 'athlete', '运动员'],
  ['champion', 'champion', '冠军'],
  ['rival', 'rival', '对手'],
  ['foul', 'foul', '犯规'],
  ['penalty', 'penalty', '罚球'],
  ['whistle', 'whistle', '哨子'],
  ['lap', 'lap', '圈'],
  ['vault', 'vault_leap', '撑杆跳'],
  ['pitch', 'pitch_throw', '投球'],

  // Combat, martial & target sports
  ['archery', 'bow-arrow-target-sport', '射箭'],
  ['fencing', 'foil-sword-sport', '击剑'],
  ['wrestling', 'grip-throw-mat-sport', '摔跤'],
  ['judo', 'gentle-throw-mat-sport', '柔道'],
  ['karate', 'empty-hand-strike-sport', '空手道'],
  ['kung fu', 'skill-form-fight-art', '功夫'],
  ['taekwondo', 'foot-kick-fight-sport', '跆拳道'],
  ['boxing', 'fist-punch-ring-sport', '拳击'],
  ['kickboxing', 'kick-punch-ring-sport', '自由搏击'],
  ['sumo', 'heavy-push-ring-sport', '相扑'],

  // Gymnastics, strength & track-and-field
  ['gymnastics', 'bar-mat-flip-sport', '体操'],
  ['acrobatics', 'balance-flip-body-art', '杂技'],
  ['weightlifting', 'heavy-bar-lift-sport', '举重'],
  ['powerlifting', 'peak-iron-lift-sport', '力量举'],
  ['sprint', 'short-fast-run-race', '短跑'],
  ['marathon', 'long-road-run-race', '马拉松'],
  ['hurdles', 'bar-jump-run-race', '跨栏'],
  ['relay', 'pass-stick-team-race', '接力赛'],
  ['long jump', 'far-sand-jump-sport', '跳远'],
  ['high jump', 'high-bar-jump-sport', '跳高'],
  ['pole vault', 'pole-vault_leap-sport', '撑杆跳高'],
  ['shot put', 'iron-ball-push-throw', '铅球'],
  ['discus', 'flat-disk-spin-throw', '铁饼'],
  ['javelin', 'long-spear-throw-sport', '标枪'],
  ['decathlon', 'ten-event-track-contest', '十项全能'],
  ['triathlon', 'swim-wheel-run-race', '铁人三项'],

  // Cycling, water & wind sports
  ['cycling', 'two-wheel-pedal-sport', '自行车运动'],
  ['rowing', 'boat-row_oar-race', '赛艇'],
  ['canoeing', 'open-boat-paddle-sport', '划独木舟'],
  ['kayaking', 'close-boat-paddle-sport', '皮划艇'],
  ['sailing', 'wind-sail-boat-sport', '帆船运动'],
  ['surfing', 'ocean-wave-board-sport', '冲浪'],
  ['windsurfing', 'sail-wave-board-sport', '帆板运动'],
  ['swimming', 'water-stroke-swim-sport', '游泳运动'],
  ['diving', 'high-board-dive-sport', '跳水运动'],
  ['water polo', 'pool-swim-ball-sport', '水球'],
  ['fishing', 'hook-line-fish-sport', '钓鱼'],

  // Ice & snow winter sports
  ['skate', 'ice-blade-glide-shoe', '冰鞋'],
  ['ski', 'snow-glide-board', '滑雪板'],
  ['ice skating', 'ice-blade-glide-sport', '滑冰'],
  ['figure skating', 'ice-dance-spin-sport', '花样滑冰'],
  ['speed skating', 'ice-track-speed-race', '速度滑冰'],
  ['ice hockey', 'ice-stick-disk-sport', '冰球'],
  ['curling', 'ice-slide-stone-sport', '冰壶'],
  ['skiing', 'snow-slope-glide-sport', '滑雪'],
  ['snowboarding', 'snow-wide-board-sport', '单板滑雪'],
  ['bobsled', 'ice-track-team-sled', '有舵雪橇'],
  ['luge', 'flat-ice-sled-race', '无舵雪橇'],
  ['biathlon', 'snow-glide-shoot_fire-race', '冬季两项'],

  // Ball, bat, racket & stick sports
  ['football', 'foot-ball', '美式橄榄球'],
  ['soccer', 'foot-kick-ball-sport', '足球'],
  ['rugby', 'carry-oval-ball-sport', '英式橄榄球'],
  ['basketball', 'basket-ball', '篮球'],
  ['volleyball', 'net-hand-hit-ball', '排球'],
  ['handball', 'hand-ball', '手球'],
  ['baseball', 'base-ball', '棒球'],
  ['softball', 'soft-ball', '垒球'],
  ['cricket', 'flat-bat_club-ball-sport', '板球'],
  ['tennis', 'net-racket-ball-sport', '网球'],
  ['badminton', 'feather-racket-net-sport', '羽毛球'],
  ['squash', 'wall-racket-ball-sport', '壁球'],
  ['table tennis', 'table-paddle-ball-sport', '乒乓球'],
  ['golf', 'club-hole-field-sport', '高尔夫球'],
  ['polo', 'horse-stick-ball-sport', '马球'],
  ['lacrosse', 'net-stick-ball-sport', '长曲棍球'],
  ['field hockey', 'grass-stick-ball-sport', '曲棍球'],
  ['bowling', 'lane-roll-pin-sport', '保龄球'],
  ['billiards', 'table-stick-ball-game', '台球'],
  ['snooker', 'color-table-ball-game', '斯诺克'],
  ['darts', 'throw-dart-target-game', '飞镖运动'],
  ['horse racing', 'horse-track-speed-race', '赛马'],
  ['motor racing', 'motor-car-track-race', '赛车'],

  // Classic board, tile, card & folk games
  ['dice', 'dot-chance-cube', '骰子'],
  ['go', 'black-white-stone-game', '围棋'],
  ['checkers', 'diagonal-jump-board-game', '西洋跳棋'],
  ['backgammon', 'cube-race-board-game', '双陆棋'],
  ['mahjong', 'four-draw-tile-game', '麻将'],
  ['dominoes', 'dot-match-tile-game', '多米诺骨牌'],
  ['poker', 'bluff-bet-card-game', '扑克'],
  ['bridge', 'pair-bid-card-game', '桥牌'],
  ['hide and seek', 'hide-search-child-game', '捉迷藏'],
  ['tag', 'chase-touch-run-game', '抓人游戏'],
  ['tug of war', 'rope-pull-team-game', '拔河'],
  ['hopscotch', 'grid-hop-stone-game', '跳房子'],
  ['kite flying', 'wind-kite-fly-sport', '放风筝'],
]

// ============================================================================
// TIER 2: DOMAIN HEAD & MODIFIER MAPS FOR LOSSLESS WIKIDATA SYNTHESIS
// ============================================================================

const OCC_HEAD: Record<string, string[]> = {
  player: ['play', 'agent'],
  teacher: ['teach', 'agent'],
  instructor: ['teach', 'agent'],
  educator: ['educate', 'agent'],
  trainer: ['train_teach', 'agent'],
  tutor: ['tutor'],
  coach: ['train_teach', 'guide'],
  worker: ['work', 'agent'],
  laborer: ['labor', 'agent'],
  manager: ['manage', 'agent'],
  director: ['direct', 'chief'],
  executive: ['manage', 'chief'],
  administrator: ['administer', 'agent'],
  supervisor: ['supervise', 'agent'],
  officer: ['office', 'agent'],
  official: ['official', 'agent'],
  agent: ['agent'],
  artist: ['art', 'agent'],
  painter: ['paint', 'agent'],
  sculptor: ['carve', 'agent'],
  illustrator: ['draw', 'agent'],
  drawer: ['draw', 'agent'],
  engraver: ['carve', 'print', 'agent'],
  writer: ['write', 'agent'],
  author: ['author'],
  poet: ['verse', 'agent'],
  novelist: ['story', 'author'],
  playwright: ['stage_theater', 'author'],
  journalist: ['press_news', 'agent'],
  reporter: ['report', 'agent'],
  columnist: ['press_news', 'write', 'agent'],
  editor: ['edit', 'agent'],
  critic: ['critic'],
  translator: ['language', 'convert', 'agent'],
  interpreter: ['speak', 'convert', 'agent'],
  scribe: ['hand', 'write', 'agent'],
  engineer: ['machine', 'design', 'agent'],
  technician: ['tech', 'agent'],
  mechanic: ['repair', 'agent'],
  operator: ['operate', 'agent'],
  driver: ['drive', 'agent'],
  pilot: ['pilot'],
  captain: ['captain'],
  navigator: ['route', 'guide'],
  sailor: ['sail', 'agent'],
  rider: ['ride', 'agent'],
  singer: ['sing', 'agent'],
  vocalist: ['voice', 'agent'],
  musician: ['music', 'agent'],
  composer: ['compose', 'agent'],
  conductor: ['music', 'lead', 'agent'],
  drummer: ['drum', 'agent'],
  violinist: ['violin', 'agent'],
  flutist: ['flute', 'agent'],
  harpist: ['harp', 'agent'],
  organist: ['organ_music', 'agent'],
  dancer: ['dance', 'agent'],
  actor: ['stage_theater', 'agent'],
  performer: ['perform', 'agent'],
  entertainer: ['entertain', 'agent'],
  magician: ['magic', 'agent'],
  collector: ['collection', 'agent'],
  curator: ['care', 'collection', 'agent'],
  librarian: ['book', 'guard', 'agent'],
  archivist: ['record', 'agent'],
  historian: ['history', 'scholar'],
  scientist: ['science', 'scholar'],
  researcher: ['research', 'scholar'],
  scholar: ['scholar'],
  theorist: ['theory', 'scholar'],
  analyst: ['analyze', 'agent'],
  mathematician: ['math', 'scholar'],
  biologist: ['life', 'scholar'],
  chemist: ['molecule', 'scholar'],
  physicist: ['matter', 'scholar'],
  geologist: ['rock', 'scholar'],
  botanist: ['plant', 'scholar'],
  zoologist: ['animal', 'scholar'],
  astronomer: ['star', 'scholar'],
  economist: ['wealth', 'scholar'],
  linguist: ['language', 'scholar'],
  student: ['student'],
  apprentice: ['young', 'learn', 'agent'],
  designer: ['design', 'agent'],
  architect: ['structure', 'design', 'agent'],
  builder: ['build', 'agent'],
  maker: ['make', 'agent'],
  smith: ['forge', 'agent'],
  founder: ['cast', 'metal', 'agent'],
  carpenter: ['wood', 'build', 'agent'],
  mason: ['stone', 'build', 'agent'],
  potter: ['clay', 'pot', 'agent'],
  weaver: ['weave', 'agent'],
  tailor: ['sew', 'agent'],
  miner: ['mine', 'agent'],
  farmer: ['farm', 'agent'],
  gardener: ['garden', 'agent'],
  breeder: ['breed', 'agent'],
  herder: ['herd', 'agent'],
  shepherd: ['sheep', 'herd', 'agent'],
  hunter: ['hunt', 'agent'],
  fisher: ['fish', 'agent'],
  fisherman: ['fish', 'catch', 'agent'],
  cook: ['cook'],
  baker: ['bake', 'agent'],
  brewer: ['ferment', 'agent'],
  butcher: ['butcher'],
  doctor: ['doctor'],
  physician: ['medicine', 'doctor'],
  surgeon: ['surgery', 'doctor'],
  nurse: ['nurse'],
  therapist: ['therapy', 'agent'],
  dentist: ['tooth', 'doctor'],
  healer: ['heal', 'agent'],
  pharmacist: ['drug', 'agent'],
  lawyer: ['law', 'agent'],
  attorney: ['court', 'law', 'agent'],
  advocate: ['defend', 'agent'],
  judge: ['judge'],
  magistrate: ['local', 'judge'],
  notary: ['deed', 'witness'],
  detective: ['crime', 'search', 'agent'],
  inspector: ['inspect', 'agent'],
  investigator: ['search', 'fact', 'agent'],
  guard: ['guard'],
  warden: ['prison', 'guard'],
  watchman: ['watch', 'guard'],
  soldier: ['soldier'],
  warrior: ['battle', 'soldier'],
  archer: ['bow', 'soldier'],
  scout: ['search', 'guide'],
  spy: ['spy'],
  pirate: ['rob', 'agent'],
  thief: ['steal', 'agent'],
  smuggler: ['smuggle', 'agent'],
  merchant: ['trade', 'agent'],
  trader: ['exchange', 'agent'],
  dealer: ['deal', 'agent'],
  broker: ['trade', 'proxy'],
  banker: ['bank', 'agent'],
  investor: ['invest', 'agent'],
  accountant: ['money', 'record', 'agent'],
  auditor: ['audit', 'agent'],
  clerk: ['clerk'],
  assistant: ['help', 'agent'],
  consultant: ['advise', 'expert'],
  adviser: ['advise', 'agent'],
  advisor: ['advise', 'agent'],
  specialist: ['special', 'expert'],
  owner: ['own', 'agent'],
  proprietor: ['property', 'own', 'agent'],
  producer: ['produce', 'agent'],
  publisher: ['publish', 'agent'],
  seller: ['sell', 'agent'],
  vendor: ['market', 'sell', 'agent'],
  salesperson: ['sell', 'person'],
  buyer: ['buy', 'agent'],
  leader: ['lead', 'agent'],
  chief: ['chief'],
  boss: ['boss'],
  master: ['master'],
  head: ['head', 'agent'],
  minister: ['minister'],
  delegate: ['delegate'],
  representative: ['represent', 'agent'],
  envoy: ['diplomatic', 'agent'],
  diplomat: ['treaty', 'delegate'],
  activist: ['cause', 'act', 'agent'],
  reformer: ['change', 'improve', 'agent'],
  planner: ['plan', 'agent'],
  photographer: ['camera', 'agent'],
  filmmaker: ['image', 'story', 'agent'],
  model: ['pose', 'person'],
  courier: ['message', 'carry', 'agent'],
  messenger: ['message', 'agent'],
  carrier: ['carry', 'agent'],
  porter: ['load', 'carry', 'agent'],
  servant: ['serve', 'agent'],
  waiter: ['meal', 'serve', 'agent'],
  cleaner: ['clean', 'agent'],
  caretaker: ['care', 'agent'],
  keeper: ['keep', 'agent'],
  guide: ['guide'],
  observer: ['observe', 'agent'],
  monitor: ['monitor'],
  controller: ['control', 'agent'],
  installer: ['install', 'agent'],
  tester: ['test', 'agent'],
  developer: ['develop', 'agent'],
  programmer: ['program', 'agent'],
  scientist_role: ['science', 'agent'],
  runner: ['run', 'athlete'],
  swimmer: ['swim', 'athlete'],
  climber: ['climb', 'athlete'],
  diver: ['dive', 'athlete'],
  skier: ['snow', 'glide', 'athlete'],
  skater: ['ice', 'glide', 'athlete'],
  wrestler: ['grip', 'fight', 'athlete'],
  boxer: ['fist', 'fight', 'athlete'],
  fencer: ['foil', 'fight', 'athlete'],
  cyclist: ['wheel', 'ride', 'athlete'],
  rower: ['row_oar', 'athlete'],
  gymnast: ['flip', 'bar', 'athlete'],
  golfer: ['club', 'ball', 'athlete'],
  bowler: ['lane', 'roll', 'athlete'],
  surfer: ['wave', 'board', 'athlete'],
  referee: ['rule', 'judge'],
  umpire: ['score', 'judge'],
  person: ['person'],
  priest: ['priest'],
  monk: ['vow', 'priest'],
  minister_clergy: ['worship', 'guide'],
}

const LAW_HEAD: Record<string, string[]> = {
  law: ['law'],
  laws: ['law'],
  legislation: ['formal', 'law'],
  statute: ['write', 'law'],
  code: ['law', 'code'],
  regulation: ['regulate', 'rule'],
  rule: ['rule'],
  rules: ['rule'],
  order: ['formal', 'order'],
  decree: ['command', 'law'],
  edict: ['official', 'order'],
  constitution: ['base', 'law'],
  amendment: ['modify', 'law'],
  act: ['formal', 'law', 'act'],
  bill: ['draft', 'law'],
  charter: ['found', 'deed'],
  right: ['right'],
  rights: ['right'],
  suffrage: ['vote', 'right'],
  voting: ['vote', 'act'],
  election: ['elect', 'event'],
  treaty: ['treaty'],
  agreement: ['agree', 'contract'],
  contract: ['contract'],
  covenant: ['covenant'],
  pact: ['pledge', 'treaty'],
  convention: ['formal', 'treaty'],
  ban: ['ban'],
  prohibition: ['forbid', 'ban'],
  restriction: ['restrict', 'rule'],
  exemption: ['free', 'duty', 'rule'],
  immunity: ['free', 'punish', 'right'],
  privilege: ['special', 'right'],
  license: ['license'],
  permit: ['allow', 'paper'],
  warrant: ['warrant'],
  notice: ['formal', 'notice'],
  claim: ['claim'],
  claims: ['claim'],
  suit: ['suit_law'],
  litigation: ['court', 'suit_law'],
  trial: ['court', 'judge', 'event'],
  verdict: ['verdict'],
  judgment: ['judge', 'result'],
  decision: ['decide', 'result'],
  sentence: ['punish', 'order'],
  penalty: ['penalty'],
  fine: ['fine_fee'],
  pardon: ['pardon'],
  amnesty: ['group', 'pardon'],
  custody: ['guard', 'hold'],
  bail: ['release', 'pledge'],
  parole: ['early', 'release'],
  witness: ['witness'],
  evidence: ['evidence'],
  proof: ['prove', 'fact'],
  oath: ['oath'],
  vow: ['vow'],
  crime: ['crime'],
  offense: ['law', 'violate'],
  felony: ['grave_serious', 'crime'],
  theft: ['steal', 'crime'],
  robbery: ['rob', 'crime'],
  fraud: ['deceive', 'crime'],
  bribery: ['bribe', 'crime'],
  smuggling: ['smuggle', 'crime'],
  treason: ['nation', 'betray', 'crime'],
  sovereignty: ['top', 'state_polity', 'rule'],
  jurisdiction: ['law', 'domain'],
  authority: ['govern', 'power'],
  procedure: ['law', 'method'],
  easement: ['land', 'use', 'right'],
  deed: ['deed'],
  title: ['own', 'deed'],
  property: ['property'],
  tax: ['tax'],
  tariff: ['border', 'tax'],
  toll: ['toll'],
  duty: ['duty'],
  fee: ['fee'],
  currency: ['currency'],
  currencies: ['currency'],
  money: ['money'],
  coin: ['coin'],
  coinage: ['coin', 'system'],
  banknote: ['bank', 'paper'],
  cheque: ['bank', 'pay', 'note'],
  check: ['bank', 'pay', 'note'],
  token: ['token'],
  credit: ['credit'],
  credits: ['credit'],
  debt: ['debt'],
  loan: ['loan'],
  bond: ['debt', 'note'],
  stock: ['stock_share'],
  share: ['share'],
  fund: ['fund'],
  reserve: ['reserve', 'fund'],
  bank: ['bank'],
  banking: ['bank', 'trade'],
  exchange: ['money', 'exchange'],
  trade: ['trade'],
  market: ['market'],
  unit: ['money', 'unit'],
  subunit: ['small', 'money', 'unit'],
  grant: ['grant'],
  subsidy: ['public', 'grant'],
  pension: ['retire', 'fund'],
  wage: ['wage'],
  rent: ['rent'],
  price: ['price'],
  cost: ['cost'],
  profit: ['profit'],
  audit: ['audit'],
  budget: ['money', 'plan'],
  receipt: ['receipt'],
  system: ['law', 'system'],
}

const REL_HEAD: Record<string, string[]> = {
  deity: ['god'],
  deities: ['god'],
  god: ['god'],
  goddess: ['female', 'god'],
  spirit: ['spirit'],
  spirits: ['spirit'],
  ghost: ['ghost'],
  soul: ['soul'],
  angel: ['angel'],
  demon: ['demon'],
  devil: ['devil'],
  monster: ['monster'],
  dragon: ['dragon'],
  fairy: ['fairy'],
  religion: ['sacred', 'belief'],
  faith: ['faith'],
  belief: ['belief'],
  worship: ['worship'],
  cult: ['close', 'worship', 'sect'],
  sect: ['sect'],
  movement: ['faith', 'group'],
  theism: ['god', 'belief'],
  deism: ['reason', 'god', 'belief'],
  monotheism: ['one', 'god', 'belief'],
  polytheism: ['many', 'god', 'belief'],
  pantheism: ['whole', 'god', 'belief'],
  paganism: ['nature', 'god', 'belief'],
  animism: ['nature', 'spirit', 'belief'],
  theology: ['god', 'study'],
  myth: ['myth'],
  mythology: ['myth', 'collection'],
  ritual: ['ritual'],
  rite: ['rite'],
  ceremony: ['sacred', 'ceremony'],
  prayer: ['pray', 'act'],
  chant: ['chant'],
  magic: ['magic'],
  witchcraft: ['witch', 'magic'],
  divination: ['omen', 'read'],
  reading: ['omen', 'read'],
  gazing: ['vision', 'watch'],
  prophecy: ['prophecy'],
  revelation: ['divine', 'reveal'],
  vision: ['vision'],
  dreaming: ['sacred', 'dream'],
  conversion: ['faith', 'convert'],
  sacrifice: ['sacrifice'],
  offering: ['sacred', 'offer'],
  blessing: ['bless', 'act'],
  curse: ['curse'],
  feast: ['feast'],
  fast: ['fast_abstain'],
  shrine: ['shrine'],
  temple: ['temple'],
  altar: ['altar'],
  sanctuary: ['sacred', 'shelter'],
  teaching: ['sacred', 'teach'],
  school: ['belief', 'school'],
  experience: ['sacred', 'experience'],
  meditation: ['calm', 'focus'],
  trance: ['trance'],
  ecstasy: ['ecstasy'],
  pilgrimage: ['sacred', 'journey'],
  salvation: ['soul', 'save'],
  redemption: ['sin', 'redeem'],
  syncretism: ['blend', 'belief'],
  monism: ['one', 'essence', 'belief'],
  universalism: ['whole', 'grace', 'belief'],
  humanism: ['human', 'worth', 'belief'],
}

const SPT_HEAD: Record<string, string[]> = {
  sport: ['sport'],
  sports: ['sport'],
  game: ['game'],
  games: ['game'],
  race: ['race'],
  racing: ['race'],
  match: ['match_game'],
  contest: ['contest'],
  trial: ['skill', 'test', 'sport'],
  climbing: ['climb', 'sport'],
  diving: ['dive', 'sport'],
  swimming: ['swim', 'sport'],
  running: ['run', 'sport'],
  jogging: ['slow', 'run', 'sport'],
  walking: ['walk', 'sport'],
  hiking: ['trail', 'walk', 'sport'],
  skating: ['glide', 'sport'],
  skiing: ['snow', 'glide', 'sport'],
  snowboarding: ['snow', 'board', 'sport'],
  sledding: ['sled', 'race'],
  cycling: ['wheel', 'ride', 'sport'],
  biking: ['wheel', 'ride', 'sport'],
  riding: ['ride', 'sport'],
  rowing: ['row_oar', 'sport'],
  paddling: ['paddle', 'sport'],
  canoeing: ['open', 'boat', 'paddle', 'sport'],
  kayaking: ['boat', 'paddle', 'sport'],
  sailing: ['sail', 'sport'],
  surfing: ['wave', 'board', 'sport'],
  boating: ['boat', 'sport'],
  flying: ['air', 'fly', 'sport'],
  gliding: ['air', 'glide', 'sport'],
  wrestling: ['grip', 'mat', 'sport'],
  boxing: ['fist', 'ring', 'sport'],
  fighting: ['fight', 'sport'],
  fencing: ['sword', 'sport'],
  archery: ['bow', 'arrow', 'sport'],
  shooting: ['shoot_fire', 'sport'],
  gymnastics: ['flip', 'bar', 'sport'],
  acrobatics: ['agile', 'flip', 'sport'],
  aerobics: ['breath', 'move', 'sport'],
  dance: ['dance'],
  dancing: ['dance', 'sport'],
  chess: ['chess'],
  checkers: ['jump', 'board', 'game'],
  poker: ['bluff', 'card', 'game'],
  billiards: ['stick', 'table', 'game'],
  bowling: ['lane', 'roll', 'sport'],
  football: ['foot', 'ball', 'sport'],
  soccer: ['kick', 'ball', 'sport'],
  basketball: ['basket', 'ball', 'sport'],
  volleyball: ['net', 'ball', 'sport'],
  handball: ['hand', 'ball', 'sport'],
  baseball: ['base', 'ball', 'sport'],
  softball: ['soft', 'ball', 'sport'],
  cricket: ['bat_club', 'ball', 'sport'],
  rugby: ['carry', 'ball', 'sport'],
  hockey: ['stick', 'ball', 'sport'],
  tennis: ['racket', 'ball', 'sport'],
  badminton: ['feather', 'racket', 'sport'],
  squash: ['wall', 'racket', 'sport'],
  golf: ['club', 'ball', 'sport'],
  polo: ['ball', 'goal', 'sport'],
  lacrosse: ['net', 'stick', 'sport'],
  ball: ['ball', 'sport'],
  jump: ['jump', 'sport'],
  jumping: ['jump', 'sport'],
  vault: ['vault_leap', 'sport'],
  throw: ['throw', 'sport'],
  throwing: ['throw', 'sport'],
  lifting: ['weight', 'lift', 'sport'],
  weightlifting: ['heavy', 'lift', 'sport'],
  relay: ['team', 'pass', 'race'],
  sprint: ['short', 'fast', 'race'],
  marathon: ['long', 'run', 'race'],
  slalom: ['gate', 'curve', 'race'],
  pentathlon: ['five', 'event', 'sport'],
  triathlon: ['three', 'event', 'sport'],
  decathlon: ['ten', 'event', 'sport'],
  biathlon: ['two', 'event', 'sport'],
  orienteering: ['map', 'compass', 'race'],
  training: ['train_teach', 'practice'],
  maneuver: ['skill', 'move'],
  roll: ['spin', 'roll'],
  hunting: ['hunt', 'sport'],
  fishing: ['fish', 'sport'],
  darts: ['dart', 'game'],
  curling: ['ice', 'stone', 'sport'],
  tag: ['chase', 'touch', 'game'],
  pull: ['pull', 'contest'],
}

// Shared modifier normalization map -> seated base atoms (zero prepositions!)
const MOD_MAP: Record<string, string> = {
  // General domain adjectives & stems
  agricultural: 'farm', agrarian: 'farm', farming: 'farm', rural: 'farm',
  animal: 'animal', wildlife: 'wild', livestock: 'herd', cattle: 'cow', horse: 'horse',
  equestrian: 'horse', canine: 'dog', dog: 'dog', bird: 'bird', fish: 'fish',
  marine: 'sea', maritime: 'sea', naval: 'navy', nautical: 'ship', oceanic: 'ocean',
  ocean: 'ocean', sea: 'sea', coastal: 'coast', river: 'river', aquatic: 'water',
  underwater: 'deep', water: 'water', lake: 'lake', pond: 'pond', surf: 'wave',
  aerial: 'air', aviation: 'plane_aircraft', air: 'air', sky: 'sky', space: 'space',
  flight: 'fly', flying: 'fly', solar: 'sun', sun: 'sun', lunar: 'moon', moon: 'moon',
  celestial: 'sky', stellar: 'star', star: 'star', earth: 'earth', terrestrial: 'land',
  land: 'land', mountain: 'mountain', alpine: 'mountain', hill: 'hill', rock: 'rock',
  cave: 'cave', ice: 'ice', snow: 'snow', winter: 'winter', summer: 'summer',
  spring: 'spring', autumn: 'autumn', sand: 'sand', beach: 'beach', desert: 'desert',
  forest: 'forest', woodland: 'forest', tree: 'tree', plant: 'plant', botanical: 'plant',
  vegetation: 'plant', floral: 'flower', flower: 'flower', grass: 'grass', turf: 'grass',
  field: 'field', garden: 'garden', soil: 'soil', mud: 'mud', clay: 'clay',
  stone: 'stone', wood: 'wood', timber: 'timber', glass: 'glass', metal: 'metal',
  iron: 'iron', steel: 'iron', gold: 'gold', golden: 'gold', silver: 'silver',
  copper: 'copper', bronze: 'bronze', paper: 'paper', cloth: 'cloth', textile: 'cloth',
  silk: 'silk', wool: 'wool', leather: 'leather', rubber: 'rubber',
  fire: 'fire', flame: 'flame', heat: 'heat', storm: 'storm', thunder: 'thunder',
  lightning: 'lightning', wind: 'wind', rain: 'rain', cloud: 'cloud', weather: 'weather',
  climate: 'climate', environmental: 'nature', natural: 'nature', nature: 'nature',
  energy: 'energy', electric: 'electric', electrical: 'electric', power: 'power',
  nuclear: 'nucleus', radio: 'radio', digital: 'digit', virtual: 'simulate',
  data: 'data', computer: 'compute', software: 'program', web: 'web',
  network: 'network', video: 'image', film: 'image', cinema: 'image',
  television: 'screen', media: 'press_news', press: 'press_news', news: 'press_news',
  print: 'print', printing: 'print', book: 'book', literary: 'book', literature: 'book',
  poetry: 'verse', poetic: 'verse', story: 'story', comic: 'humor', drama: 'stage_theater',
  dramatic: 'stage_theater', theater: 'stage_theater', theatre: 'stage_theater',
  theatrical: 'stage_theater', stage: 'stage_theater', acting: 'perform',
  music: 'music', musical: 'music', vocal: 'voice', voice: 'voice', choral: 'choir',
  choral_music: 'choir', opera: 'sing', folk: 'folk', street: 'street',
  art: 'art', arts: 'art', artistic: 'art', visual: 'see', graphic: 'draw',
  design: 'design', architectural: 'structure', architecture: 'structure',
  fashion: 'garment', costume: 'garment', jewelry: 'jewel', craft: 'craft', crafts: 'craft',
  ceramic: 'ceramic', pottery: 'pot', bell: 'bell', clock: 'clock', watch: 'watch_clock',
  map: 'map', chart: 'chart',
  // Science & health
  science: 'science', scientific: 'science', research: 'research', academic: 'academy',
  educational: 'educate', education: 'educate', school: 'school', college: 'college',
  university: 'college', medical: 'medicine', medicine: 'medicine', health: 'health',
  clinical: 'health', surgical: 'surgery', surgery: 'surgery', dental: 'tooth',
  mental: 'mind', psychological: 'mind', therapy: 'therapy', nursing: 'nurse',
  hospital: 'hospital', drug: 'drug', pharmaceutical: 'drug', nutrition: 'food',
  food: 'food', culinary: 'cook', cooking: 'cook', kitchen: 'kitchen', wine: 'wine',
  beer: 'beer', tea: 'tea', coffee: 'coffee', bread: 'bread', meat: 'meat',
  milk: 'milk', dairy: 'milk', sugar: 'sugar', salt: 'salt', fruit: 'fruit',
  grain: 'grain',
  // Society, governance, law & finance
  public: 'public', private: 'private', civil: 'citizen', civic: 'citizen',
  social: 'society', cultural: 'culture', culture: 'culture', community: 'community',
  family: 'family', marriage: 'marry', marital: 'marry', child: 'child',
  children: 'child', youth: 'young', adult: 'adult', elder: 'elder',
  human: 'human', people: 'people', person: 'person', personal: 'person',
  individual: 'individual', group: 'group', team: 'team', collective: 'group',
  pair: 'pair', double: 'two', dual: 'two', single: 'single', solo: 'single',
  mixed: 'mix', female: 'female', women: 'woman', woman: 'woman',
  male: 'male', men: 'man', man: 'man',
  political: 'state_polity', politics: 'state_polity', state: 'state_polity',
  government: 'govern', governmental: 'govern', administrative: 'administer',
  constitutional: 'base', legal: 'law', judicial: 'judge', statutory: 'law',
  criminal: 'crime', penal: 'punish', procedural: 'method', military: 'military',
  army: 'army', war: 'war', combat: 'fight', battle: 'battle', defense: 'defend',
  peace: 'peace', diplomatic: 'diplomatic', foreign: 'foreign', domestic: 'home',
  local: 'local', city: 'city', urban: 'city', town: 'town', village: 'village',
  border: 'border', customs: 'border', royal: 'crown', imperial: 'empire',
  parliamentary: 'parliament', presidential: 'chief', electoral: 'elect',
  election: 'elect', voting: 'vote', ballot: 'vote', secret: 'secret',
  commercial: 'trade', business: 'trade', corporate: 'company', company: 'company',
  industrial: 'industry', industry: 'industry', economic: 'wealth', economy: 'wealth',
  financial: 'money', finance: 'money', monetary: 'money', fiscal: 'tax',
  tax: 'tax', tax_law: 'tax', banking: 'bank', bank: 'bank', credit: 'credit',
  debt: 'debt', asset: 'property', property: 'property', estate: 'property',
  landlord: 'land', commodity: 'goods', goods: 'goods', market: 'market',
  trade: 'trade', labor: 'labor', labour: 'labor', employment: 'employ',
  work: 'work', service: 'serve', retail: 'store_shop', insurance: 'risk',
  investment: 'invest', accounting: 'record', bankruptcy: 'debt',
  central: 'center', reserve: 'reserve', hard: 'hard', soft: 'soft',
  fiat: 'command', complementary: 'extra', alternative: 'spare',
  blank: 'empty', certified: 'prove', decimal: 'ten', collectible: 'collection',
  bilateral: 'two', multilateral: 'many', balanced: 'balance',
  emergency: 'crisis', safety: 'safe', security: 'guard', protection: 'protect',
  traffic: 'traffic', transport: 'transport', railway: 'train', rail: 'rail',
  road: 'road', highway: 'road', street_law: 'street', harbor: 'harbor',
  port: 'port', ship: 'ship', boat: 'boat', car: 'car', auto: 'car',
  motor: 'motor', motorcycle: 'motor', vehicle: 'vehicle', bicycle: 'wheel',
  cycle: 'wheel', wheel: 'wheel', wheelchair: 'wheel',
  // Religion & spirit
  religious: 'sacred', sacred: 'sacred', holy: 'holy', divine: 'divine',
  spiritual: 'spirit', ritual: 'ritual', ceremonial: 'ceremony',
  mystic: 'mystery', mystical: 'mystery', occult: 'secret',
  ancient: 'old', antique: 'old', traditional: 'habit', modern: 'new',
  contemporary: 'present', new: 'new', early: 'early',
  ethical: 'moral', moral: 'moral', philosophical: 'wise', wisdom: 'wise',
  truth: 'true', justice: 'fair', mercy: 'mercy', love: 'love', beauty: 'beauty',
  fertility: 'fertile', harvest: 'crop', wealth: 'wealth', fortune: 'fortune',
  luck: 'luck', fate: 'fate', death: 'death', life: 'life', birth: 'birth',
  dawn: 'dawn', dusk: 'dusk', night: 'night', day: 'day', light: 'light',
  dark: 'dark', shadow: 'shadow', chaos: 'chaos', order: 'order',
  direction: 'direct', threshold: 'gate', liminal: 'gate', hearth: 'fire',
  home: 'home', house: 'house', guardian: 'guard', healing: 'heal',
  hunting: 'hunt', fishing: 'fish', weaving: 'weave', smithing: 'forge',
  dance: 'dance', singing: 'sing', dream: 'dream', crystal: 'crystal',
  leaf: 'leaf', tea_leaf: 'tea', palm: 'palm', cold: 'cold', warm: 'warm',
  direct: 'direct', general: 'general', natural_rel: 'nature',
  forced: 'force', gradual: 'gradual', sudden: 'sudden',
  elite: 'high', ethnic: 'tribe', indigenous: 'native', native: 'native',
  organized: 'order', liberal: 'free', radical: 'extreme',
  agnostic: 'doubt', ecstatic: 'ecstasy',
  // Sport & game modifiers
  sport: 'sport', sports: 'sport', sporting: 'sport', athletic: 'athlete',
  athletics: 'athlete', competitive: 'compete', competition: 'compete',
  amateur: 'free', professional: 'trade', adaptive: 'adapt', adapted: 'adapt',
  indoor: 'inside', outdoor: 'outside', arena: 'arena', court: 'court',
  track: 'track', lane: 'lane', rink: 'ice', pool: 'pool', ring: 'ring',
  table: 'table', board: 'board', card: 'card', tile: 'tile', dice: 'cube',
  ball: 'ball', bat: 'bat_club', stick: 'stick', club: 'club', net: 'net',
  racket: 'racket', paddle: 'paddle', oar: 'oar', rope: 'rope', bar: 'bar',
  beam: 'beam', pole: 'pole', kite: 'kite', sled: 'sled', ski: 'snow',
  roller: 'roll', inline: 'line', skate: 'glide', speed: 'speed',
  fast: 'fast', rapid: 'fast', quick: 'quick', slow: 'slow',
  short: 'short', long: 'long', high: 'high', low: 'low', deep: 'deep',
  far: 'far', distance: 'distance', endurance: 'endure', extreme: 'extreme',
  free: 'free', freestyle: 'free', rhythmic: 'rhythm', acrobatic: 'agile',
  aerobic: 'breath', synchronized: 'sync', artistic_sport: 'art',
  cross: 'cross', country: 'land', trail: 'trail', adventure: 'quest',
  obstacle: 'block', hurdle: 'bar', target: 'target', clay_target: 'clay',
  trap: 'trap', skeet: 'disk', pistol: 'gun', rifle: 'gun', bow: 'bow',
  sword: 'sword', foil: 'foil', saber: 'blade', sabre: 'blade',
  arm: 'arm', hand: 'hand', foot: 'foot', head: 'head', body: 'body',
  finger: 'finger', knee: 'knee', back: 'back', breast: 'chest',
  butterfly: 'butterfly', side: 'side', front: 'front',
  abstract: 'abstract', strategy: 'plan', tactical: 'plan', blind: 'blind',
  blindfold: 'blind', blitz: 'fast', bullet: 'fast', correspondence: 'letter_mail',
  three: 'three', four: 'four', five: 'five', six: 'six', seven: 'seven',
  eight: 'eight', nine: 'nine', ten: 'ten',
  first: 'one', second: 'second', third: 'three',
  heavy: 'heavy', lightweight: 'light_weight', middle: 'middle', fan: 'fan_admirer',
  full: 'full', half: 'half', mini: 'small', small: 'small', big: 'big',
  large: 'large', giant: 'giant', super: 'great', great: 'great',
  real: 'real', pure: 'pure', open: 'open', closed: 'close',
  aid: 'help', lead: 'lead', top: 'top', boulder: 'rock',
  wall: 'wall', tower: 'tower', bridge: 'bridge',
  altitude: 'high', breath: 'breath', dive: 'dive', swim: 'swim',
  run: 'run', jump: 'jump', throw: 'throw', catch: 'catch', kick: 'kick',
  hit: 'hit', strike: 'strike', punch: 'punch', hold: 'hold',
  spin: 'spin', flip: 'flip', slide: 'slide', glide: 'glide',
  combat_sport: 'fight', martial: 'battle', self: 'self',
  chief: 'chief', senior: 'elder', junior: 'young', assistant: 'help',
  acting_role: 'brief', additional: 'extra', master: 'master',
  analytical: 'analyze', applied: 'use', theoretical: 'theory',
  experimental: 'test', clinical_occ: 'health',
  advertising: 'promote', marketing: 'market', sales: 'sell',
  account: 'money', stock: 'stock_share',
  angel: 'angel', activist: 'cause',
  accordion: 'music', guitar: 'string', piano: 'key_music', drum: 'drum',
  flute: 'flute', violin: 'violin', harp: 'harp', horn: 'horn_music',
  organ: 'organ_music', trumpet: 'horn_music', jazz: 'rhythm',
  classical: 'formal', opera_music: 'sing', rock_music: 'loud',
  adobe: 'clay', brick: 'brick', stone_craft: 'stone', wood_craft: 'wood',
  iron_craft: 'iron', gold_craft: 'gold', silver_craft: 'silver',
  glass_craft: 'glass', cloth_craft: 'cloth', leather_craft: 'leather',
  shoe: 'shoe', hat: 'hat', coat: 'coat', dress: 'dress',
  paint: 'paint', oil: 'oil', ink: 'ink', dye: 'dye',
  camera: 'camera', photo: 'image', portrait: 'face', landscape: 'land',
  editorial: 'edit', technical: 'tech', scientific_occ: 'science',
  advice: 'advise', travel: 'travel', sports_occ: 'sport',
  game: 'game', chess: 'chess', poker: 'bluff',
  fire_occ: 'fire', forest_occ: 'forest', park: 'park',
  prison: 'prison', court_occ: 'court', police: 'police',
  tax_occ: 'tax', customs_occ: 'border', postal: 'post_mail',
  mail: 'post_mail', library: 'book', museum: 'display',
  theater_occ: 'stage_theater', circus: 'trick', magic: 'magic',
  wedding: 'marry', funeral: 'grave',
  water_occ: 'water', gas: 'gas', fuel: 'fuel', coal: 'coal',
  oil_occ: 'oil', mining: 'mine', quarry: 'stone',
  fishing_occ: 'fish', hunting_occ: 'hunt', bee: 'bee',
  sheep: 'sheep', horse_occ: 'horse', dog_occ: 'dog',
  plant_occ: 'plant', seed: 'seed', crop: 'crop', tree_occ: 'tree',
}

function csvCell(s: string): string {
  const v = s ?? ''
  if (v.includes(',') || v.includes('"') || v.includes('\n')) {
    return '"' + v.replace(/"/g, '""') + '"'
  }
  return v
}

function sanitizeLabel(s: string | undefined): string {
  const v = (s || '').trim()
  if (!v) return ''
  if (/列表|模板|Category:|\bList of\b|Список|قائمة/i.test(v)) return ''
  return v
}

function collapseLeaves(raw: string[], maxLen = 4): string[] | null {
  const out: string[] = []
  for (const w of raw) {
    if (!w || PREPS_AND_FUNC.has(w)) continue
    if (out[out.length - 1] === w) continue
    if (out.includes(w)) continue
    out.push(w)
  }
  if (out.length > maxLen) return null
  return out
}

function isCleanGenericLabel(en: string): boolean {
  if (!en || en.length < 4 || en.length > 48) return false
  // Strictly lowercase ASCII letters, spaces, hyphens (excludes proper nouns, dates, digits, acronyms, statutes, leagues)
  if (!/^[a-z][a-z\s\-]+$/.test(en)) return false
  for (const bad of NOISE_PHRASES) {
    if (en.includes(bad)) return false
  }
  const toks = en.split(/[\s\-]+/).filter(Boolean)
  if (toks.length < 2 || toks.length > 4) return false
  // Skip essay-style "X and Y" / "X or Y" conjunction titles
  if (toks.includes('and') || toks.includes('or')) return false
  for (const t of toks) {
    if (t.length === 1 && t !== 'a') return false
    if (NOISE_TOKENS.has(t)) return false
  }
  return true
}

function resolveMod(
  token: string,
  seated: Set<string>,
  aliasToBase: Map<string, string>,
): string | null {
  const mapped = MOD_MAP[token]
  if (mapped && seated.has(mapped) && !PREPS_AND_FUNC.has(mapped)) return mapped
  const aliased = aliasToBase.get(token)
  if (aliased && seated.has(aliased) && !PREPS_AND_FUNC.has(aliased)) return aliased
  if (seated.has(token) && !PREPS_AND_FUNC.has(token)) return token
  // Basic plural singularization (e.g. "sports" -> "sport", "games" -> "game", "laws" -> "law")
  if (token.endsWith('s') && token.length > 3 && !token.endsWith('ss')) {
    const sing = token.slice(0, -1)
    if (MOD_MAP[sing] && seated.has(MOD_MAP[sing])) return MOD_MAP[sing]
    if (seated.has(sing) && !PREPS_AND_FUNC.has(sing)) return sing
  }
  return null
}

function synthesizeCulture(
  en: string,
  headMap: Record<string, string[]>,
  seated: Set<string>,
  aliasToBase: Map<string, string>,
  claimed: Set<string>,
): string[] | null {
  if (!isCleanGenericLabel(en)) return null
  const toks = en.split(/[\s\-]+/).filter(Boolean)

  let headLeaves: string[] | null = null
  let modTokens: string[] = []

  // Pattern A: "<head> of <mod...>" (e.g. "deity of wisdom", "act of parliament")
  const ofIdx = toks.indexOf('of')
  if (ofIdx === 1 && headMap[toks[0]] && toks.length >= 3 && toks.length <= 4) {
    headLeaves = headMap[toks[0]]
    modTokens = toks.slice(2)
  } else {
    // Pattern B: "<mod...> <head>" (standard English head-final compound)
    const last = toks[toks.length - 1]
    if (!headMap[last]) return null
    headLeaves = headMap[last]
    modTokens = toks.slice(0, -1)
  }

  // Decode EVERY substantive modifier token strictly (0 dropped unknown tokens!)
  const modLeaves: string[] = []
  for (const t of modTokens) {
    if (GLUE_WORDS.has(t)) continue
    const atom = resolveMod(t, seated, aliasToBase)
    if (!atom) return null
    modLeaves.push(atom)
  }

  if (modLeaves.length === 0) return null

  // Validate head atoms are seated & non-preposition
  const validHead = headLeaves.filter(h => seated.has(h) && !PREPS_AND_FUNC.has(h))
  if (validHead.length !== headLeaves.length) return null

  const leaves = collapseLeaves([...modLeaves, ...validHead], 4)
  if (!leaves || leaves.length < 2 || leaves.length > 4) return null
  for (const l of leaves) {
    if (!seated.has(l) || PREPS_AND_FUNC.has(l) || checkName(l)) return null
  }
  const expr = leaves.join('-')
  if (claimed.has(expr)) return null
  return leaves
}

type CultureRow = {
  name: string
  chinese: string
  russian: string
  arabic: string
  expression: string
  code: string
  source: string
}

function main() {
  const baseJson: WordEntry[] = JSON.parse(readFileSync(join(WORD, 'base.json'), 'utf8'))
  const seated = new Set(baseJson.map(e => e.name))
  const codeByName = new Map(baseJson.map(e => [e.name, e.code]))

  const aliasJson: AliasEntry[] = JSON.parse(readFileSync(join(WORD, 'alias.json'), 'utf8'))
  const aliasToBase = new Map<string, string>()
  for (const a of aliasJson) {
    if (seated.has(a.target) && !PREPS_AND_FUNC.has(a.target)) {
      aliasToBase.set(a.alias.toLowerCase(), a.target)
    }
  }

  // Fail-closed validator shared across ALL 4 tables (0 cross-table collisions!)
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

  // Load normalized Wikidata concrete domain records
  const wikiPath = join(NORM_DIR, 'wikidata-concrete.json')
  const wikiAll: NormRecord[] = existsSync(wikiPath) ? JSON.parse(readFileSync(wikiPath, 'utf8')) : []

  const filterSubdomains = (subs: string[]): NormRecord[] => {
    const set = new Set(subs)
    return wikiAll.filter(r => {
      const s = r.subdomain || ''
      if (set.has(s)) return true
      const also: string[] = r.properties?.also_subdomains || []
      return also.some(x => set.has(x))
    })
  }

  const indexByEn = (recs: NormRecord[]): Map<string, NormRecord> => {
    const m = new Map<string, NormRecord>()
    const score = (r: NormRecord) =>
      (r.names?.zh ? 10 : 0) + (r.names?.ru ? 5 : 0) + (r.names?.ar ? 5 : 0)
    for (const r of recs) {
      const k = (r.names?.en || '').toLowerCase().trim()
      if (!k) continue
      const prev = m.get(k)
      if (!prev || score(r) > score(prev)) m.set(k, r)
    }
    return m
  }

  const compileDomain = (
    domainLabel: string,
    curated: Array<[string, string, string]>,
    records: NormRecord[],
    headMap: Record<string, string[]>,
  ): CultureRow[] => {
    const rows: CultureRow[] = []
    const seenName = new Set<string>()
    const normByEn = indexByEn(records)

    // Tier 1: Curated iconic generic concepts
    for (const [name, expr, zhFallback] of curated) {
      const allow1 = expr.split('-').length === 1 && seated.has(expr)
      const leaves = validateExpr(`${domainLabel}:${name}`, expr, allow1)
      claimed.add(expr)
      const k = name.toLowerCase()
      seenName.add(k)
      const hit = normByEn.get(k)
      rows.push({
        name,
        chinese: sanitizeLabel(hit?.names?.zh) || zhFallback || '',
        russian: sanitizeLabel(hit?.names?.ru),
        arabic: sanitizeLabel(hit?.names?.ar),
        expression: expr,
        code: leaves.map(l => codeByName.get(l)!).join('-'),
        source: 'curated',
      })
    }

    // Tier 2: Lossless compositional synthesis over clean lowercase generic Wikidata items
    // Prioritize records with richer multilingual coverage (zh/ru/ar) first
    const sorted = [...records].sort((a, b) => {
      const sa = (a.names?.zh ? 10 : 0) + (a.names?.ru ? 5 : 0) + (a.names?.ar ? 5 : 0)
      const sb = (b.names?.zh ? 10 : 0) + (b.names?.ru ? 5 : 0) + (b.names?.ar ? 5 : 0)
      return sb - sa || (a.names?.en || '').localeCompare(b.names?.en || '')
    })

    for (const rec of sorted) {
      const name = (rec.names?.en || '').trim()
      const k = name.toLowerCase()
      if (!name || seenName.has(k)) continue
      const leaves = synthesizeCulture(name, headMap, seated, aliasToBase, claimed)
      if (!leaves) continue
      const expr = leaves.join('-')
      validateExpr(`${domainLabel}:${name}`, expr, false)
      claimed.add(expr)
      seenName.add(k)
      rows.push({
        name,
        chinese: sanitizeLabel(rec.names?.zh),
        russian: sanitizeLabel(rec.names?.ru),
        arabic: sanitizeLabel(rec.names?.ar),
        expression: expr,
        code: leaves.map(l => codeByName.get(l)!).join('-'),
        source: 'wikidata-synth',
      })
    }

    return rows
  }

  const occRecs = filterSubdomains(['occupation'])
  const lawRecs = filterSubdomains(['law', 'money'])
  const relRecs = filterSubdomains(['religion', 'spirit'])
  const sptRecs = filterSubdomains(['sport'])

  const occRows = compileDomain('occupation', CURATED_OCCUPATIONS, occRecs, OCC_HEAD)
  const lawRows = compileDomain('law', CURATED_LAW, lawRecs, LAW_HEAD)
  const relRows = compileDomain('religion', CURATED_RELIGION, relRecs, REL_HEAD)
  const sptRows = compileDomain('sport', CURATED_SPORT, sptRecs, SPT_HEAD)

  const writeTable = (filename: string, rows: CultureRow[]) => {
    const out = ['name,chinese,russian,arabic,expression,code,source']
    for (const r of rows) {
      out.push(
        [r.name, r.chinese, r.russian, r.arabic, r.expression, r.code, r.source]
          .map(csvCell)
          .join(','),
      )
    }
    writeFileSync(join(WORD, filename), out.join('\n') + '\n', 'utf8')
  }

  writeTable('occupation.csv', occRows)
  writeTable('law.csv', lawRows)
  writeTable('religion.csv', relRows)
  writeTable('sport.csv', sptRows)

  const tally = (rows: CultureRow[]) => {
    const bySrc: Record<string, number> = {}
    for (const r of rows) bySrc[r.source] = (bySrc[r.source] || 0) + 1
    return bySrc
  }

  console.log(`occupation.csv ${occRows.length} unique occupations`, tally(occRows))
  console.log(`law.csv        ${lawRows.length} unique law & finance concepts`, tally(lawRows))
  console.log(`religion.csv   ${relRows.length} unique religion & spirit concepts`, tally(relRows))
  console.log(`sport.csv      ${sptRows.length} unique sports & games`, tally(sptRows))
  console.log(`TOTAL          ${claimed.size} 100% unique, 0-collision, 0-preposition culture expressions`)
}

main()
