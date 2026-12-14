/**
 * Compile standout, functionally accurate, preposition-clean, 100% UNIQUE
 * tool, machine, vehicle, weapon, and musical instrument Code expressions
 * built strictly from `base/word/base.json`.
 *
 *   pnpm exec tsx make/artifact.ts
 *
 * Reads `/Volumes/Data/datasets/terminology-normalized/domains/wikidata-concrete.json`
 * (filtering by `subdomain` and `properties.also_subdomains` matching `tool`,
 * `machine`, `vehicle`, `weapon`, and `music`) and emits:
 *   - `base/word/tool.csv`
 *   - `base/word/machine.csv`
 *   - `base/word/vehicle.csv`
 *   - `base/word/weapon.csv`
 *   - `base/word/music.csv`
 *
 * Two synthesis tiers (fail-closed against `base.json`, 0 collisions across all
 * 5 tables, 0 prepositions, 0 digits/brands/model codes):
 *   1. Curated iconic generic concepts per domain (~80-100 each), using exact
 *      disambiguated seated atoms for 1-word entries and crisp 2-4w breakdowns.
 *   2. Lossless compositional synthesis over clean lowercase generic Wikidata
 *      classes using explicit per-domain artifact heads and seated modifiers
 *      (zero dropped unknown tokens, zero brand/model/proper-name noise).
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
}

type DomainKey = 'tool' | 'machine' | 'vehicle' | 'weapon' | 'music'

const PREPS_AND_FUNC = new Set([
  'on', 'in', 'up', 'down', 'to', 'at', 'by', 'of', 'for', 'from', 'with',
  'out', 'off', 'over', 'under', 'after', 'before', 'between', 'through',
  'about', 'across', 'around', 'along', 'against', 'among', 'above', 'below',
  'near', 'not', 'no', 'yes', 'or', 'and', 'but', 'if', 'so', 'then', 'than',
  'as', 'all', 'any', 'some', 'each', 'every', 'other', 'same', 'very', 'too',
  'more', 'most', 'less', 'also', 'still', 'just', 'only', 'even',
])

// Ambiguous English words that must never map to non-artifact homonyms in Tier 2
const DISAMBIGUATE_TOKEN: Record<string, string> = {
  nail: 'nail_pin',
  bolt: 'bolt_fastener',
  file: 'file_rasp',
  scale: 'scale_measure',
  watch: 'watch_clock',
  match: 'match_flame',
  crane: 'crane_machine',
  spring: 'spring_coil',
  plane: 'plane_aircraft',
  board: 'board_plank',
  mine: 'mine_bomb',
  horn: 'horn_music',
  organ: 'organ_music',
  tap: 'tap_valve',
  bat: 'bat_club',
  ring: 'ring_sound',
  can: 'can_container',
  chest: 'chest_box',
  mold: 'mold_cast',
  sink: 'sink_basin',
  stage: 'stage_theater',
  store: 'store_shop',
  story: 'story_floor',
  stable: 'stable_barn',
}

// ============================================================================
// Tier 1: Curated iconic generic concepts (100% seated base atoms, 0 collisions)
// Tuple: [name, expression, zhFallback?]
// ============================================================================

const CURATED_TOOLS: Array<[string, string, string?]> = [
  // Seated 1w base atoms
  ['hammer', 'hammer', '锤'],
  ['axe', 'axe', '斧'],
  ['saw', 'saw', '锯'],
  ['knife', 'knife', '刀'],
  ['drill', 'drill', '钻'],
  ['shovel', 'shovel', '铲'],
  ['spade', 'spade', '锹'],
  ['rake', 'rake', '耙'],
  ['hoe', 'hoe', '锄'],
  ['plow', 'plow', '犁'],
  ['broom', 'broom', '扫帚'],
  ['brush', 'brush', '刷'],
  ['comb', 'comb', '梳'],
  ['needle', 'needle', '针'],
  ['pin', 'pin', '大头针'],
  ['nail', 'nail_pin', '钉子'],
  ['screw', 'screw', '螺丝'],
  ['bolt', 'bolt_fastener', '螺栓'],
  ['hook', 'hook', '钩'],
  ['clamp', 'clamp', '夹具'],
  ['file', 'file_rasp', '锉'],
  ['chisel', 'chisel', '凿'],
  ['wedge', 'wedge', '楔'],
  ['lever', 'lever', '杠杆'],
  ['rope', 'rope', '绳'],
  ['chain', 'chain', '链'],
  ['net', 'net', '网'],
  ['trap', 'trap', '陷阱'],
  ['key', 'key', '钥匙'],
  ['lock', 'lock', '锁'],
  ['scale', 'scale_measure', '秤'],
  ['compass', 'compass', '指南针'],
  ['clock', 'clock', '钟'],
  ['watch', 'watch_clock', '手表'],
  ['lens', 'lens', '透镜'],
  ['prism', 'prism', '棱镜'],
  ['magnet', 'magnet', '磁铁'],
  ['pen', 'pen', '笔'],
  ['chalk', 'chalk', '粉笔'],
  ['fork', 'fork', '叉'],
  ['spoon', 'spoon', '勺'],
  ['whip', 'whip', '鞭'],
  ['anvil', 'anvil', '铁砧'],
  ['adze', 'adze', '锛'],
  ['spindle', 'spindle', '纺锤'],
  ['sieve', 'sieve', '筛'],
  ['funnel', 'funnel', '漏斗'],
  ['ladder', 'ladder', '梯'],
  ['lamp', 'lamp', '灯'],
  ['lantern', 'lantern', '灯笼'],
  ['candle', 'candle', '蜡烛'],
  ['match', 'match_flame', '火柴'],
  ['mortar', 'mortar', '研钵'],

  // Iconic 2-4w generic tool breakdowns
  ['wrench', 'turn-bolt_fastener-tool', '扳手'],
  ['vise', 'bench-clamp-tool', '台钳'],
  ['pulley', 'rope-lift-wheel', '滑轮'],
  ['ruler', 'straight-measure-bar', '尺'],
  ['pencil', 'carbon-wood-pen', '铅笔'],
  ['scissors', 'twin-blade-cut-tool', '剪刀'],
  ['ladle', 'deep-scoop-spoon', '汤勺'],
  ['mallet', 'wood-head-hammer', '木槌'],
  ['sledgehammer', 'heavy-long-hammer', '大锤'],
  ['hatchet', 'short-hand-axe', '手斧'],
  ['pickaxe', 'point-dig-axe', '镐'],
  ['crowbar', 'iron-pry-bar', '撬棍'],
  ['pliers', 'pinch-grip-tool', '钳子'],
  ['pincers', 'pull-nail_pin-tool', '拔钉钳'],
  ['tweezers', 'tiny-pinch-tool', '镊子'],
  ['shears', 'large-cut-tool', '大剪'],
  ['sickle', 'curve-grain-knife', '镰刀'],
  ['scythe', 'long-grass-blade', '大镰'],
  ['trowel', 'small-flat-shovel', '泥铲'],
  ['mattock', 'dig-chop-hoe', '鹤嘴锄'],
  ['auger', 'spiral-wood-drill', '螺旋钻'],
  ['awl', 'sharp-punch-needle', '锥子'],
  ['gimlet', 'small-twist-drill', '手摇钻'],
  ['plane', 'wood-shave-tool', '刨子'],
  ['rasp', 'coarse-tooth-file_rasp', '粗锉'],
  ['sandpaper', 'sand-coat-paper', '砂纸'],
  ['whetstone', 'blade-smooth-stone', '磨刀石'],
  ['tongs', 'long-grip-clamp', '火钳'],
  ['bellows', 'air-blow-bag', '风箱'],
  ['distaff', 'hold-fiber-staff', '纺杆'],
  ['shuttle', 'weave-thread-boat', '梭子'],
  ['thimble', 'finger-sew-cap', '顶针'],
  ['crochet hook', 'hook-yarn-needle', '钩针'],
  ['plumb bob', 'drop-weight-line', '铅垂'],
  ['spirit level', 'bubble-flat-gauge', '水平仪'],
  ['caliper', 'jaw-wide-gauge', '卡尺'],
  ['micrometer', 'tiny-screw-gauge', '千分尺'],
  ['protractor', 'arc-angle-gauge', '量角器'],
  ['abacus', 'bead-frame-count-tool', '算盘'],
  ['astrolabe', 'star-angle-disk', '星盘'],
  ['sextant', 'sea-star-angle-tool', '六分仪'],
  ['sundial', 'sun-shade-clock', '日晷'],
  ['hourglass', 'sand-flow-clock', '沙漏'],
  ['barometer', 'air-weight-gauge', '气压计'],
  ['thermometer', 'heat-degree-gauge', '温度计'],
  ['stethoscope', 'heart-sound-tube', '听诊器'],
  ['scalpel', 'fine-cut-blade', '手术刀'],
  ['syringe', 'needle-fluid-pump', '注射器'],
  ['forceps', 'doctor-pinch-clamp', '医用钳'],
  ['spatula', 'flat-turn-blade', '锅铲'],
  ['whisk', 'wire-loop-mix-tool', '打蛋器'],
  ['grater', 'tooth-scrape-plate', '擦菜板'],
  ['peeler', 'skin-shave-knife', '削皮刀'],
  ['corkscrew', 'spiral-plug-pull-tool', '开瓶器'],
  ['can opener', 'can_container-open-tool', '开罐器'],
  ['nutcracker', 'nut-crush-lever', '核桃夹'],
  ['rolling pin', 'roll-dough-cylinder', '擀面杖'],
  ['pestle', 'grind-crush-rod', '研杵'],
  ['cleaver', 'heavy-meat-knife', '菜刀'],
  ['machete', 'long-bush-knife', '砍刀'],
  ['pitchfork', 'long-hay-fork', '干草叉'],
  ['wheelbarrow', 'one-wheel-hand-cart', '独轮手推车'],
  ['scaffolding', 'build-frame-platform', '脚手架'],
  ['flashlight', 'hand-beam-lamp', '手电筒'],
  ['torch', 'flame-carry-stick', '火把'],
  ['lighter', 'pocket-spark-flame', '打火机'],
  ['screwdriver', 'turn-screw-tool', '螺丝刀'],
  ['hacksaw', 'metal-cut-saw', '钢锯'],
  ['handsaw', 'hand-wood-saw', '手锯'],
  ['tape measure', 'roll-measure-tape', '卷尺'],
  ['strainer', 'mesh-drain-bowl', '滤网'],
  ['chopsticks', 'pair-eat-stick', '筷子'],
  ['magnifying glass', 'hand-big-lens', '放大镜'],
  ['paintbrush', 'paint-hair-brush', '画笔'],
  ['mop', 'wet-floor-broom', '拖把'],
  ['plunger', 'suck-pipe-cup', '马桶吸'],
  ['stapler', 'metal-clip-press', '订书机'],
  ['soldering iron', 'heat-melt-metal-rod', '电烙铁'],
  ['blowtorch', 'gas-jet-flame-tool', '喷灯'],
]

const CURATED_MACHINES: Array<[string, string, string?]> = [
  // Seated 1w base atoms
  ['engine', 'engine', '发动机'],
  ['motor', 'motor', '电动机'],
  ['pump', 'pump', '泵'],
  ['fan', 'fan', '风扇'],
  ['wheel', 'wheel', '轮'],
  ['gear', 'gear', '齿轮'],
  ['spring', 'spring_coil', '弹簧'],
  ['valve', 'valve', '阀'],
  ['crane', 'crane_machine', '起重机'],
  ['press', 'press', '压机'],
  ['loom', 'loom', '织布机'],
  ['oven', 'oven', '烤箱'],
  ['furnace', 'furnace', '熔炉'],
  ['grill', 'grill', '烤架'],
  ['camera', 'camera', '相机'],
  ['radio', 'radio', '收音机'],
  ['screen', 'screen', '屏幕'],
  ['computer', 'computer', '计算机'],
  ['radar', 'radar', '雷达'],
  ['robot', 'robot', '机器人'],
  ['battery', 'battery', '电池'],
  ['wire', 'wire', '电线'],
  ['switch', 'switch', '开关'],
  ['forge', 'forge', '锻炉'],

  // Iconic 2-4w generic machine breakdowns
  ['mill', 'grind-machine', '磨坊'],
  ['stove', 'cook-heat-box', '炉灶'],
  ['boiler', 'steam-heat-chamber', '锅炉'],
  ['heater', 'warm-air-machine', '加热器'],
  ['cooler', 'cold-air-box', '冷却器'],
  ['fridge', 'cold-food-box', '冰箱'],
  ['refrigerator', 'cold-food-machine', '电冰箱'],
  ['washer', 'spin-wash-machine', '洗衣机'],
  ['dryer', 'warm-dry-machine', '烘干机'],
  ['mixer', 'spin-mix-machine', '搅拌机'],
  ['blender', 'blade-crush-machine', '料理机'],
  ['toaster', 'heat-bread-box', '烤面包机'],
  ['phone', 'far-voice-device', '电话'],
  ['telephone', 'wire-voice-device', '电话机'],
  ['printer', 'ink-paper-machine', '打印机'],
  ['scanner', 'light-copy-machine', '扫描仪'],
  ['speaker', 'electric-sound-cone', '扬声器'],
  ['microphone', 'sound-capture-tool', '麦克风'],
  ['laser', 'focus-light-beam', '激光器'],
  ['drone', 'fly-self-robot', '无人机'],
  ['sensor', 'signal-detect-device', '传感器'],
  ['turbine', 'flow-spin-wheel', '涡轮机'],
  ['generator', 'spin-electric-machine', '发电机'],
  ['dynamo', 'magnet-coil-machine', '直流发电机'],
  ['alternator', 'wave-electric-machine', '交流发电机'],
  ['transformer', 'coil-power-shift-box', '变压器'],
  ['capacitor', 'charge-store-plate', '电容器'],
  ['transistor', 'tiny-electric-switch', '晶体管'],
  ['compressor', 'squeeze-gas-pump', '压缩机'],
  ['condenser', 'cool-steam-coil', '冷凝器'],
  ['carburetor', 'air-fuel-mix-valve', '化油器'],
  ['piston', 'slide-push-cylinder', '活塞'],
  ['flywheel', 'heavy-spin-wheel', '飞轮'],
  ['crankshaft', 'bend-turn-shaft', '曲轴'],
  ['camshaft', 'bump-turn-shaft', '凸轮轴'],
  ['lathe', 'spin-carve-machine', '车床'],
  ['milling machine', 'spin-cut-metal-machine', '铣床'],
  ['sawmill', 'log-cut-machine', '锯木厂'],
  ['printing press', 'ink-stamp-press', '印刷机'],
  ['typewriter', 'key-letter-machine', '打字机'],
  ['sewing machine', 'stitch-cloth-machine', '缝纫机'],
  ['spinning wheel', 'yarn-twist-wheel', '纺车'],
  ['cotton gin', 'seed-clean-cotton-machine', '轧棉机'],
  ['combine harvester', 'grain-harvest-machine', '联合收割机'],
  ['thresher', 'beat-grain-machine', '脱粒机'],
  ['tractor', 'farm-pull-machine', '拖拉机'],
  ['bulldozer', 'blade-push-earth-machine', '推土机'],
  ['excavator', 'arm-dig-earth-machine', '挖掘机'],
  ['backhoe', 'back-bucket-dig-machine', '反铲挖掘机'],
  ['forklift', 'fork-lift-load-machine', '叉车'],
  ['conveyor', 'move-belt-track', '传送带'],
  ['escalator', 'move-step-stair', '自动扶梯'],
  ['elevator', 'lift-box-shaft', '电梯'],
  ['winch', 'reel-pull-machine', '绞盘'],
  ['windlass', 'drum-rope-lift-machine', '辘轳'],
  ['capstan', 'tall-rope-drum', '绞车'],
  ['catapult', 'arm-hurl-machine', '投石机'],
  ['centrifuge', 'fast-spin-split-machine', '离心机'],
  ['distiller', 'boil-pure-liquid-machine', '蒸馏器'],
  ['kiln', 'clay-bake-furnace', '窑'],
  ['smelter', 'ore-melt-furnace', '冶炼炉'],
  ['telescope', 'far-star-lens-tube', '望远镜'],
  ['microscope', 'tiny-cell-lens-tube', '显微镜'],
  ['spectrometer', 'light-color-measure-device', '光谱仪'],
  ['seismograph', 'earth-shake-record-device', '地震仪'],
  ['oscilloscope', 'electric-wave-screen', '示波器'],
  ['projector', 'beam-image-lamp', '投影仪'],
  ['phonograph', 'needle-groove-sound-machine', '留声机'],
  ['telegraph', 'wire-code-send-machine', '电报机'],
  ['metronome', 'beat-tempo-clock', '节拍器'],
  ['vending machine', 'coin-goods-box', '自动售货机'],
  ['slot machine', 'coin-spin-game-machine', '老虎机'],
  ['dishwasher', 'dish-wash-machine', '洗碗机'],
  ['vacuum cleaner', 'suck-dust-machine', '吸尘器'],
  ['lawnmower', 'grass-cut-machine', '割草机'],
  ['chainsaw', 'chain-motor-saw', '电锯'],
  ['jackhammer', 'air-pound-rock-drill', '风镐'],
  ['snowblower', 'throw-snow-machine', '扫雪机'],
  ['air conditioner', 'cool-room-air-machine', '空调'],
  ['microwave oven', 'wave-heat-oven', '微波炉'],
  ['waterwheel', 'stream-spin-wheel', '水车'],
  ['windmill', 'wind-blade-machine', '风车'],
  ['steam engine', 'steam-power-engine', '蒸汽机'],
  ['calculator', 'number-count-device', '计算器'],
  ['television', 'broadcast-picture-screen', '电视'],
  ['photocopier', 'light-page-copy-machine', '复印机'],
]

const CURATED_VEHICLES: Array<[string, string, string?]> = [
  // Seated 1w base atoms
  ['car', 'car', '汽车'],
  ['van', 'van', '厢式货车'],
  ['train', 'train', '火车'],
  ['ship', 'ship', '船'],
  ['boat', 'boat', '小船'],
  ['raft', 'raft', '木筏'],
  ['sail', 'sail', '帆'],
  ['plane', 'plane_aircraft', '飞机'],
  ['jet', 'jet', '喷气机'],
  ['rocket', 'rocket', '火箭'],
  ['cart', 'cart', '手推车'],
  ['wagon', 'wagon', '四轮马车'],
  ['sled', 'sled', '雪橇'],
  ['ferry', 'ferry', '渡轮'],

  // Iconic 2-4w generic vehicle breakdowns
  ['truck', 'truck', '卡车'],
  ['bus', 'long-passenger-vehicle', '公共汽车'],
  ['bike', 'bike', '自行车'],
  ['bicycle', 'pedal-chain-vehicle', '脚踏车'],
  ['ski', 'snow-glide-board_plank', '滑雪板'],
  ['skate', 'ice-blade-shoe', '冰鞋'],
  ['tank', 'track-shield-war-vehicle', '坦克'],
  ['taxi', 'hire-ride-car', '出租车'],
  ['yacht', 'pleasure-sail-ship', '游艇'],
  ['barge', 'flat-river-load-boat', '驳船'],
  ['canoe', 'narrow-paddle-boat', '独木舟'],
  ['kayak', 'cover-twin-paddle-boat', '皮划艇'],
  ['gondola', 'long-canal-oar-boat', '贡多拉'],
  ['sampan', 'flat-wood-river-boat', '舢板'],
  ['junk', 'rib-sail-sea-ship', '帆船'],
  ['catamaran', 'twin-hull-sail-boat', '双体船'],
  ['trimaran', 'three-hull-sail-boat', '三体船'],
  ['schooner', 'two-mast-sail-ship', '纵帆船'],
  ['frigate', 'fast-war-escort-ship', '护卫舰'],
  ['galleon', 'tall-deck-sail-ship', '大帆船'],
  ['caravel', 'light-ocean-sail-ship', '轻帆船'],
  ['galley', 'long-oar-war-ship', '桨帆船'],
  ['tugboat', 'strong-pull-harbor-boat', '拖船'],
  ['lifeboat', 'sea-rescue-boat', '救生艇'],
  ['houseboat', 'home-float-boat', '船屋'],
  ['speedboat', 'fast-motor-boat', '快艇'],
  ['motorboat', 'engine-drive-boat', '摩托艇'],
  ['hovercraft', 'air-cushion-glide-craft', '气垫船'],
  ['hydrofoil', 'wing-lift-water-boat', '水翼船'],
  ['submarine', 'deep-dive-sea-ship', '潜艇'],
  ['submersible', 'small-deep-sea-craft', '潜水器'],
  ['icebreaker', 'thick-hull-ice-ship', '破冰船'],
  ['oil tanker', 'bulk-oil-ship', '油轮'],
  ['cargo ship', 'bulk-goods-ship', '货船'],
  ['cruise ship', 'travel-sleep-ship', '邮轮'],
  ['aircraft carrier', 'fly-deck-war-ship', '航空母舰'],
  ['glider', 'glide-wing-plane_aircraft', '滑翔机'],
  ['biplane', 'twin-wing-plane_aircraft', '双翼机'],
  ['seaplane', 'water-float-plane_aircraft', '水上飞机'],
  ['helicopter', 'top-spin-wing-vehicle', '直升机'],
  ['airship', 'steer-gas-balloon', '飞艇'],
  ['zeppelin', 'frame-gas-air-ship', '齐柏林飞艇'],
  ['hot air balloon', 'heat-air-balloon', '热气球'],
  ['parachute', 'cloth-air-drop-wing', '降落伞'],
  ['spacecraft', 'space-travel-vehicle', '航天器'],
  ['satellite', 'orbit-signal-vehicle', '人造卫星'],
  ['space shuttle', 'wing-orbit-space-plane_aircraft', '航天飞机'],
  ['rover', 'wheel-planet-explore-vehicle', '漫游车'],
  ['locomotive', 'rail-pull-engine', '机车'],
  ['tram', 'street-rail-car', '有轨电车'],
  ['streetcar', 'city-wire-rail-car', '街车'],
  ['trolley', 'high-wire-passenger-vehicle', '无轨电车'],
  ['subway', 'tunnel-city-train', '地铁'],
  ['monorail', 'single-beam-train', '单轨列车'],
  ['cable car', 'rope-pull-hill-car', '缆车'],
  ['carriage', 'horse-passenger-wagon', '马车'],
  ['stagecoach', 'long-route-horse-wagon', '驿马车'],
  ['chariot', 'two-wheel-war-cart', '战车'],
  ['rickshaw', 'human-pull-wheel-cart', '人力车'],
  ['palanquin', 'pole-carry-box-chair', '轿子'],
  ['tricycle', 'three-wheel-pedal-vehicle', '三轮车'],
  ['unicycle', 'one-wheel-pedal-vehicle', '独轮车'],
  ['scooter', 'stand-two-wheel-vehicle', '滑板车'],
  ['moped', 'small-motor-pedal-vehicle', '轻便摩托车'],
  ['motorcycle', 'two-wheel-engine-vehicle', '摩托车'],
  ['ambulance', 'hospital-rescue-van', '救护车'],
  ['fire engine', 'water-pump-fire-vehicle', '消防车'],
  ['dump truck', 'tilt-bed-load-vehicle', '自卸车'],
  ['snowmobile', 'track-motor-snow-sled', '雪地摩托'],
  ['dogsled', 'dog-pull-snow-sled', '狗拉雪橇'],
  ['toboggan', 'flat-curve-snow-sled', '平底雪橇'],
  ['surfboard', 'wave-ride-board_plank', '冲浪板'],
  ['skateboard', 'wheel-ride-board_plank', '滑板'],
  ['snowboard', 'wide-snow-ride-board_plank', '单板滑雪板'],
  ['wheelchair', 'hand-wheel-chair', '轮椅'],
  ['stroller', 'push-baby-cart', '婴儿车'],
  ['battleship', 'heavy-gun-war-ship', '战列舰'],
  ['destroyer', 'fast-missile-war-ship', '驱逐舰'],
  ['cruiser', 'long-range-war-ship', '巡洋舰'],
]

const CURATED_WEAPONS: Array<[string, string, string?]> = [
  // Seated 1w base atoms
  ['sword', 'sword', '剑'],
  ['spear', 'spear', '矛'],
  ['bow', 'bow', '弓'],
  ['arrow', 'arrow', '箭'],
  ['club', 'club', '棍棒'],
  ['shield', 'shield', '盾'],
  ['gun', 'gun', '枪'],
  ['rifle', 'rifle', '步枪'],
  ['bomb', 'bomb', '炸弹'],
  ['mine', 'mine_bomb', '地雷'],
  ['missile', 'missile', '导弹'],
  ['sling', 'sling', '投石索'],
  ['dart', 'dart', '飞镖'],
  ['foil', 'foil', '花剑'],

  // Iconic 2-4w generic weapon breakdowns
  ['lance', 'long-horse-spear', '长矛'],
  ['dagger', 'short-stab-knife', '匕首'],
  ['mace', 'heavy-metal-head-club', '钉头锤'],
  ['pistol', 'one-hand-gun', '手枪'],
  ['cannon', 'heavy-tube-war-gun', '大炮'],
  ['grenade', 'hand-throw-bomb', '手榴弹'],
  ['katana', 'curve-single-edge-sword', '武士刀'],
  ['rapier', 'thin-thrust-sword', '细剑'],
  ['saber', 'curve-horse-sword', '军刀'],
  ['scimitar', 'deep-curve-blade-sword', '弯刀'],
  ['cutlass', 'short-sea-curve-sword', '短弯刀'],
  ['broad sword', 'wide-two-edge-sword', '阔剑'],
  ['longsword', 'two-hand-straight-sword', '长剑'],
  ['claymore', 'giant-two-hand-sword', '双手大剑'],
  ['epee', 'stiff-point-fight-sword', '重剑'],
  ['stiletto', 'slim-needle-knife', '细刃匕首'],
  ['dirk', 'long-belt-knife', '短剑'],
  ['bayonet', 'rifle-tip-knife', '刺刀'],
  ['halberd', 'axe-spear-pole-weapon', '戟'],
  ['pike', 'tall-foot-spear', '长枪'],
  ['glaive', 'long-pole-blade-weapon', '长柄刀'],
  ['naginata', 'curve-pole-blade-weapon', '薙刀'],
  ['javelin', 'light-throw-spear', '标枪'],
  ['harpoon', 'hook-rope-whale-spear', '鱼叉'],
  ['trident', 'three-tooth-sea-spear', '三叉戟'],
  ['tomahawk', 'light-throw-war-axe', '印第安战斧'],
  ['battleaxe', 'heavy-war-axe', '战斧'],
  ['warhammer', 'spike-shield-crush-hammer', '战锤'],
  ['flail', 'chain-swing-strike-weapon', '连枷'],
  ['morningstar', 'spike-ball-club', '流星锤'],
  ['quarterstaff', 'long-wood-fight-staff', '长棍'],
  ['nunchaku', 'chain-pair-wood-stick', '双节棍'],
  ['crossbow', 'trigger-frame-bow', '弩'],
  ['longbow', 'tall-wood-war-bow', '长弓'],
  ['recurve bow', 'twin-curve-tip-bow', '反曲弓'],
  ['blowgun', 'breath-dart-tube', '吹箭筒'],
  ['slingshot', 'fork-elastic-stone-sling', '弹弓'],
  ['boomerang', 'curve-return-throw-stick', '回旋镖'],
  ['bola', 'cord-weight-throw-trap', '流星索'],
  ['trebuchet', 'weight-arm-hurl-weapon', '配重投石机'],
  ['ballista', 'giant-bolt-war-bow', '弩炮'],
  ['battering ram', 'heavy-log-gate-break', '攻城槌'],
  ['musket', 'long-smooth-tube-gun', '火绳枪'],
  ['blunderbuss', 'wide-mouth-short-gun', '喇叭枪'],
  ['revolver', 'spin-chamber-hand-gun', '左轮手枪'],
  ['shotgun', 'scatter-pellet-gun', '霰弹枪'],
  ['carbine', 'short-barrel-rifle', '卡宾枪'],
  ['submachine gun', 'fast-hand-war-gun', '冲锋枪'],
  ['machine gun', 'fast-belt-war-gun', '机枪'],
  ['sniper rifle', 'long-lens-aim-rifle', '狙击步枪'],
  ['mortar', 'high-arc-bomb-tube', '迫击炮'],
  ['howitzer', 'medium-arc-war-gun', '榴弹炮'],
  ['bazooka', 'shoulder-rocket-tube', '火箭筒'],
  ['flamethrower', 'spray-fire-stream-weapon', '火焰喷射器'],
  ['torpedo', 'deep-water-self-missile', '鱼雷'],
  ['depth charge', 'sink-sea-water-bomb', '深水炸弹'],
  ['landmine', 'bury-ground-mine_bomb', '陆雷'],
  ['shuriken', 'flat-star-throw-blade', '手里剑'],
  ['caltrop', 'four-spike-ground-trap', '铁蒺藜'],
  ['knuckle duster', 'metal-fist-ring-weapon', '指虎'],
  ['taser', 'electric-shock-dart-gun', '电击枪'],
  ['combat knife', 'war-fight-knife', '军刀'],
  ['assault rifle', 'fast-battle-rifle', '突击步枪'],
  ['cruise missile', 'low-wing-guide-missile', '巡航导弹'],
  ['ballistic missile', 'high-arc-space-missile', '弹道导弹'],
]

const CURATED_MUSIC: Array<[string, string, string?]> = [
  // Seated 1w base atoms
  ['drum', 'drum', '鼓'],
  ['bell', 'bell', '钟'],
  ['horn', 'horn_music', '号'],
  ['flute', 'flute', '长笛'],
  ['pipe', 'pipe', '管乐器'],
  ['harp', 'harp', '竖琴'],
  ['violin', 'violin', '小提琴'],
  ['organ', 'organ_music', '管风琴'],
  ['gong', 'gong', '锣'],
  ['whistle', 'whistle', '哨'],
  ['rattle', 'rattle', '摇铃'],
  ['chime', 'chime', '编钟'],
  ['trumpet', 'trumpet', '小号'],

  // Iconic 2-4w generic music instrument breakdowns
  ['guitar', 'guitar', '吉他'],
  ['piano', 'piano', '钢琴'],
  ['viola', 'medium-bow-violin', '中提琴'],
  ['cello', 'floor-deep-violin', '大提琴'],
  ['double bass', 'giant-bass-violin', '低音提琴'],
  ['lute', 'round-back-pluck-string', '鲁特琴'],
  ['mandolin', 'small-pair-string-box', '曼陀林'],
  ['banjo', 'drum-body-pluck-string', '班卓琴'],
  ['ukulele', 'small-four-string-box', '尤克里里'],
  ['sitar', 'long-neck-echo-string', '西塔琴'],
  ['veena', 'twin-gourd-pluck-string', '维纳琴'],
  ['sarod', 'skin-face-smooth-string', '萨罗德琴'],
  ['erhu', 'two-string-bow-violin', '二胡'],
  ['pipa', 'pear-body-pluck-string', '琵琶'],
  ['guzheng', 'long-bridge-pluck-string', '古筝'],
  ['guqin', 'seven-string-flat-box', '古琴'],
  ['koto', 'long-floor-silk-string', '日本筝'],
  ['shamisen', 'three-string-skin-box', '三味线'],
  ['oud', 'short-neck-round-string', '乌德琴'],
  ['balalaika', 'three-corner-pluck-string', '巴拉莱卡琴'],
  ['zither', 'flat-box-pluck-string', '齐特琴'],
  ['dulcimer', 'hammer-strike-string-box', '扬琴'],
  ['lyre', 'horn-frame-hand-harp', '里拉琴'],
  ['harpsichord', 'key-pluck-string-box', '羽管键琴'],
  ['clavichord', 'soft-key-tangent-string', '古钢琴'],
  ['accordion', 'fold-air-key-reed', '手风琴'],
  ['concertina', 'six-side-button-reed', '六角手风琴'],
  ['harmonica', 'mouth-metal-reed-plate', '口琴'],
  ['melodica', 'blow-tube-key-reed', '口风琴'],
  ['bagpipe', 'air-bag-hum-pipe', '风笛'],
  ['recorder', 'end-blow-wood-flute', '竖笛'],
  ['piccolo', 'tiny-high-flute', '短笛'],
  ['fife', 'small-march-side-flute', '横笛'],
  ['pan flute', 'row-tube-blow-flute', '排箫'],
  ['ocarina', 'hollow-clay-vessel-flute', '陶笛'],
  ['shakuhachi', 'end-blow-bamboo-flute', '尺八'],
  ['dizi', 'membrane-side-bamboo-flute', '竹笛'],
  ['oboe', 'twin-reed-wood-pipe', '双簧管'],
  ['clarinet', 'single-reed-straight-pipe', '单簧管'],
  ['bassoon', 'long-bass-twin-reed', '巴松管'],
  ['saxophone', 'curve-metal-reed-horn_music', '萨克斯管'],
  ['didgeridoo', 'long-hollow-wood-hum', '迪吉里杜管'],
  ['cornet', 'short-valve-trumpet', '短号'],
  ['bugle', 'plain-war-horn_music', '军号'],
  ['french horn', 'coil-bell-copper-horn_music', '圆号'],
  ['trombone', 'slide-tube-horn_music', '长号'],
  ['tuba', 'giant-bass-horn_music', '大号'],
  ['euphonium', 'medium-bass-valve-horn_music', '次中音号'],
  ['shophar', 'animal-horn-ritual-trumpet', '羊角号'],
  ['vuvuzela', 'long-plastic-crowd-horn_music', '呜呜祖拉'],
  ['xylophone', 'wood-bar-strike-music', '木琴'],
  ['marimba', 'deep-wood-bar-chime', '马林巴'],
  ['vibraphone', 'metal-bar-motor-chime', '颤音琴'],
  ['glockenspiel', 'bright-iron-bar-bell', '钟琴'],
  ['celesta', 'key-metal-plate-bell', '钢片琴'],
  ['kalimba', 'thumb-metal-strip-box', '拇指琴'],
  ['steelpan', 'dent-metal-drum-melody', '钢鼓'],
  ['timpani', 'copper-bowl-pitch-drum', '定音鼓'],
  ['snare drum', 'wire-buzz-flat-drum', '小军鼓'],
  ['bass drum', 'large-deep-boom-drum', '大鼓'],
  ['bongo', 'pair-small-hand-drum', '邦戈鼓'],
  ['conga', 'tall-narrow-hand-drum', '康加鼓'],
  ['djembe', 'cup-rope-hand-drum', '非洲手鼓'],
  ['tabla', 'pair-tune-hand-drum', '塔布拉鼓'],
  ['taiko', 'giant-stick-barrel-drum', '太鼓'],
  ['bodhran', 'frame-skin-stick-drum', '爱尔兰框架鼓'],
  ['tambourine', 'frame-ring-hand-drum', '铃鼓'],
  ['cymbal', 'thin-metal-clash-disk', '钹'],
  ['triangle', 'three-side-metal-bell', '三角铁'],
  ['castanet', 'pair-click-wood-shell', '响板'],
  ['maraca', 'seed-fill-gourd-rattle', '沙锤'],
  ['claves', 'pair-strike-wood-stick', '响棒'],
  ['cowbell', 'metal-box-strike-bell', '牛铃'],
  ['theremin', 'hand-wave-antenna-music', '特雷门琴'],
  ['synthesizer', 'electric-wave-tone-machine', '合成器'],
  ['turntable', 'spin-disk-music-machine', '唱盘'],
]

// ============================================================================
// Tier 2: Strict noise filter + per-domain heads + lossless seated modifiers
// ============================================================================

// Must be strictly lowercase ASCII letters, spaces, and hyphens (zero digits,
// zero uppercase letters, zero slashes/parens/dots/apostrophes).
const CLEAN_GENERIC_RE = /^[a-z][a-z\s-]{2,48}$/

// Reject meta/catalog/instance/proper-name/plural-junk tokens
const NOISE_TOKENS = new Set([
  'class', 'series', 'model', 'mark', 'variant', 'version', 'generation',
  'prototype', 'concept', 'experimental', 'fictional', 'imaginary', 'mythical',
  'abandoned', 'former', 'used', 'broken', 'damaged', 'retired', 'stolen',
  'unidentified', 'unknown', 'unnamed', 'other', 'various', 'general',
  'miscellaneous', 'standard', 'ordinary', 'regular', 'typical', 'conventional',
  'traditional', 'modern', 'ancient', 'historic', 'historical', 'vintage',
  'antique', 'classic', 'advanced', 'improved', 'enhanced', 'modified',
  'upgraded', 'custom', 'special', 'specialized', 'specific', 'particular',
  'certain', 'dedicated', 'purpose', 'built', 'made', 'based', 'derived',
  'style', 'styled', 'form', 'kind', 'sort', 'category', 'group', 'family',
  'set', 'collection', 'list', 'system', 'equipment', 'machinery', 'hardware',
  'software', 'component', 'part', 'parts', 'piece', 'unit', 'element',
  'module', 'assembly', 'accessory', 'attachment', 'fitting', 'service',
  'provider', 'network', 'operation', 'management', 'administration',
  'department', 'corps', 'weapons', 'vehicles', 'machines', 'tools',
  'instruments', 'engines', 'propellers', 'drums', 'aircrafts', 'ships',
  'boats', 'cars', 'guns', 'rifles', 'missiles', 'bombs', 'swords', 'knives',
  'flutes', 'guitars', 'horns', 'bells', 'pipes', 'harps', 'violins',
  'organs', 'pianos', 'trumpets', 'saxophones', 'clarinets', 'trombones',
  'wagons', 'trucks', 'buses', 'trains', 'helicopters', 'submarines', 'tanks',
  'satellites', 'fingerholes', 'bore', 'soprano', 'alto', 'tenor', 'baritone',
  'mezzo', 'coloratura', 'countertenor', 'acting', 'lyric', 'dramatic',
  'spinto', 'soubrette', 'fidget', 'workstation', 'effects', 'memory',
  'buffer', 'cache', 'register', 'processor', 'instruction', 'application',
  'dependent', 'surveillance', 'autoregressive', 'adaptive', 'optics',
  'card', 'badge', 'non', 'pseudo', 'quasi', 'semi', 'sub', 'super', 'ultra',
  'mega', 'giga', 'hyper', 'inter', 'intra', 'trans', 'post', 'pre', 'pro',
  'ex', 're', 'de', 'un', 'dis', 'mis', 'over', 'under', 'out', 'all', 'any',
  'self', 'by', 'from', 'into', 'onto', 'upon', 'about', 'after', 'before',
  'between', 'through', 'without', 'within', 'against', 'among', 'around',
  'along', 'across', 'behind', 'below', 'above', 'near', 'next', 'first',
  'second', 'third', 'fourth', 'fifth', 'last', 'main', 'primary', 'secondary',
  'auxiliary', 'backup', 'spare', 'extra', 'additional', 'alternative',
  'basic', 'simple', 'complex', 'compound', 'composite', 'hybrid', 'dual',
  'multi', 'poly', 'mono', 'bi', 'tri', 'quad', 'universal', 'common',
  'commercial', 'civilian', 'private', 'public', 'national', 'international',
  'regional', 'local', 'domestic', 'foreign', 'native', 'indigenous', 'folk',
  'ethnic', 'western', 'eastern', 'northern', 'southern', 'central', 'european',
  'asian', 'african', 'american', 'chinese', 'japanese', 'indian', 'russian',
  'german', 'french', 'british', 'english', 'italian', 'spanish', 'arab',
  'arabic', 'persian', 'turkish', 'greek', 'roman', 'korean', 'vietnamese',
  'thai', 'indonesian', 'brazilian', 'mexican', 'scottish', 'irish', 'welsh',
  'celtic', 'nordic', 'slavic', 'tibetan', 'mongolian', 'australian',
  'canadian', 'swiss', 'dutch', 'swedish', 'norwegian', 'finnish', 'polish',
  'czech', 'hungarian', 'austrian', 'belgian', 'portuguese', 'soviet',
  'imperial', 'royal', 'federal', 'state', 'municipal', 'urban', 'rural',
  'professional', 'amateur', 'student', 'concert', 'orchestral', 'symphonic',
  'chamber', 'studio', 'stage', 'solo', 'ensemble', 'choral', 'operatic',
  'liturgical', 'sacred', 'secular', 'classical', 'baroque', 'renaissance',
  'medieval', 'romantic', 'contemporary', 'jazz', 'blues', 'rock', 'pop',
  'country', 'flamenco', 'gypsy', 'balkan', 'andean', 'caribbean', 'hawaiian',
  'bowie', 'kaiser', 'colt', 'mauser', 'kalashnikov', 'gatling', 'maxim',
  'browning', 'winchester', 'remington', 'beretta', 'glock', 'luger',
  'walther', 'boeing', 'airbus', 'cessna', 'ford', 'toyota', 'honda', 'bmw',
  'mercedes', 'ferrari', 'porsche', 'tesla', 'volvo', 'yamaha', 'fender',
  'gibson', 'steinway', 'stradivarius', 'hammond', 'moog', 'roland', 'korg',
])

const GLUE_TOKENS = new Set(['and', 'or', 'with', 'of', 'for', 'the', 'a', 'an', 'to', 'in', 'on'])

// Domain-specific head noun tables (rightmost token -> 1-2 seated base leaves)
const DOMAIN_HEADS: Record<DomainKey, Record<string, string[]>> = {
  tool: {
    hammer: ['hammer'],
    mallet: ['wood', 'hammer'],
    axe: ['axe'],
    hatchet: ['hand', 'axe'],
    saw: ['saw'],
    knife: ['knife'],
    blade: ['blade'],
    cutter: ['cut', 'tool'],
    shears: ['cut', 'tool'],
    scissors: ['twin', 'blade'],
    chisel: ['chisel'],
    adze: ['adze'],
    plane: ['shave', 'tool'],
    file: ['file_rasp'],
    rasp: ['file_rasp'],
    drill: ['drill'],
    auger: ['spiral', 'drill'],
    awl: ['punch', 'needle'],
    wrench: ['turn', 'tool'],
    spanner: ['turn', 'tool'],
    screwdriver: ['screw', 'tool'],
    pliers: ['pinch', 'tool'],
    pincers: ['pinch', 'tool'],
    tweezers: ['tiny', 'clamp'],
    tongs: ['grip', 'clamp'],
    clamp: ['clamp'],
    vise: ['bench', 'clamp'],
    shovel: ['shovel'],
    spade: ['spade'],
    rake: ['rake'],
    hoe: ['hoe'],
    plow: ['plow'],
    plough: ['plow'],
    trowel: ['flat', 'shovel'],
    sickle: ['curve', 'knife'],
    scythe: ['long', 'blade'],
    broom: ['broom'],
    brush: ['brush'],
    comb: ['comb'],
    needle: ['needle'],
    pin: ['pin'],
    nail: ['nail_pin'],
    screw: ['screw'],
    bolt: ['bolt_fastener'],
    hook: ['hook'],
    lever: ['lever'],
    pulley: ['rope', 'wheel'],
    wedge: ['wedge'],
    anvil: ['anvil'],
    rope: ['rope'],
    chain: ['chain'],
    net: ['net'],
    trap: ['trap'],
    key: ['key'],
    lock: ['lock'],
    scale: ['scale_measure'],
    balance: ['scale_measure'],
    ruler: ['measure', 'bar'],
    gauge: ['gauge'],
    gage: ['gauge'],
    meter: ['measure', 'gauge'],
    caliper: ['wide', 'gauge'],
    compass: ['compass'],
    clock: ['clock'],
    watch: ['watch_clock'],
    sundial: ['sun', 'clock'],
    hourglass: ['sand', 'clock'],
    thermometer: ['heat', 'gauge'],
    barometer: ['air', 'gauge'],
    hydrometer: ['fluid', 'gauge'],
    hygrometer: ['wet', 'gauge'],
    manometer: ['force', 'gauge'],
    indicator: ['signal', 'gauge'],
    lens: ['lens'],
    prism: ['prism'],
    mirror: ['mirror'],
    magnet: ['magnet'],
    pen: ['pen'],
    pencil: ['carbon', 'pen'],
    fork: ['fork'],
    spoon: ['spoon'],
    ladle: ['scoop', 'spoon'],
    spatula: ['flat', 'blade'],
    whisk: ['mix', 'tool'],
    grater: ['scrape', 'plate'],
    peeler: ['peel', 'knife'],
    sieve: ['sieve'],
    strainer: ['mesh', 'sieve'],
    funnel: ['funnel'],
    opener: ['open', 'tool'],
    pestle: ['grind', 'rod'],
    mortar: ['mortar'],
    cleaver: ['heavy', 'knife'],
    ladder: ['ladder'],
    lamp: ['lamp'],
    lantern: ['lantern'],
    torch: ['flame', 'lamp'],
    flashlight: ['beam', 'lamp'],
    candle: ['candle'],
    lighter: ['spark', 'tool'],
    bellows: ['air', 'bag'],
    spindle: ['spindle'],
    shuttle: ['weave', 'tool'],
    thimble: ['finger', 'cap'],
    scalpel: ['fine', 'knife'],
    syringe: ['needle', 'pump'],
    forceps: ['doctor', 'clamp'],
    probe: ['check', 'rod'],
    sensor: ['detect', 'device'],
    detector: ['detect', 'device'],
    filter: ['filter'],
    brake: ['brake'],
    pedal: ['foot', 'lever'],
    wheelbarrow: ['hand', 'cart'],
    scraper: ['scrape', 'tool'],
    punch: ['punch', 'tool'],
    reamer: ['hole', 'tool'],
    tap: ['thread', 'tool'],
    die: ['shape', 'tool'],
    tool: ['tool'],
    implement: ['tool'],
    utensil: ['tool'],
  },
  machine: {
    engine: ['engine'],
    motor: ['motor'],
    turbine: ['spin', 'wheel'],
    generator: ['electric', 'machine'],
    dynamo: ['magnet', 'machine'],
    alternator: ['wave', 'machine'],
    transformer: ['coil', 'device'],
    compressor: ['squeeze', 'pump'],
    condenser: ['cool', 'coil'],
    pump: ['pump'],
    fan: ['fan'],
    blower: ['blow', 'fan'],
    crane: ['crane_machine'],
    winch: ['reel', 'machine'],
    hoist: ['lift', 'machine'],
    windlass: ['rope', 'machine'],
    elevator: ['lift', 'box'],
    lift: ['lift', 'machine'],
    escalator: ['move', 'stair'],
    conveyor: ['move', 'belt'],
    press: ['press'],
    mill: ['grind', 'machine'],
    grinder: ['grind', 'machine'],
    crusher: ['crush', 'machine'],
    lathe: ['spin', 'machine'],
    loom: ['loom'],
    harvester: ['harvest', 'machine'],
    thresher: ['grain', 'machine'],
    tractor: ['pull', 'machine'],
    bulldozer: ['push', 'machine'],
    excavator: ['dig', 'machine'],
    loader: ['load', 'machine'],
    grader: ['level', 'machine'],
    roller: ['roll', 'machine'],
    mower: ['grass', 'machine'],
    saw: ['motor', 'saw'],
    oven: ['oven'],
    stove: ['heat', 'box'],
    furnace: ['furnace'],
    kiln: ['bake', 'furnace'],
    smelter: ['melt', 'furnace'],
    boiler: ['steam', 'chamber'],
    heater: ['heat', 'machine'],
    cooler: ['cool', 'machine'],
    refrigerator: ['cold', 'box'],
    freezer: ['freeze', 'box'],
    conditioner: ['air', 'machine'],
    washer: ['wash', 'machine'],
    dryer: ['dry', 'machine'],
    mixer: ['mix', 'machine'],
    blender: ['blend', 'machine'],
    toaster: ['toast', 'oven'],
    grill: ['grill'],
    centrifuge: ['spin', 'machine'],
    distiller: ['boil', 'machine'],
    telescope: ['far', 'lens'],
    microscope: ['tiny', 'lens'],
    spectrometer: ['color', 'gauge'],
    interferometer: ['wave', 'gauge'],
    seismograph: ['shake', 'device'],
    oscilloscope: ['wave', 'screen'],
    camera: ['camera'],
    projector: ['beam', 'lamp'],
    phonograph: ['sound', 'machine'],
    telegraph: ['code', 'machine'],
    telephone: ['voice', 'device'],
    phone: ['voice', 'device'],
    radio: ['radio'],
    radar: ['radar'],
    laser: ['beam', 'device'],
    computer: ['computer'],
    calculator: ['count', 'device'],
    printer: ['print', 'machine'],
    scanner: ['scan', 'machine'],
    typewriter: ['type', 'machine'],
    copier: ['copy', 'machine'],
    speaker: ['sound', 'cone'],
    microphone: ['voice', 'detect'],
    robot: ['robot'],
    thruster: ['push', 'engine'],
    propeller: ['spin', 'blade'],
    reactor: ['atom', 'furnace'],
    battery: ['battery'],
    capacitor: ['charge', 'plate'],
    transistor: ['tiny', 'switch'],
    relay: ['signal', 'switch'],
    switch: ['switch'],
    valve: ['valve'],
    piston: ['slide', 'cylinder'],
    flywheel: ['spin', 'wheel'],
    gear: ['gear'],
    clock: ['clock'],
    watch: ['watch_clock'],
    machine: ['machine'],
    device: ['device'],
    apparatus: ['apparatus'],
  },
  vehicle: {
    car: ['car'],
    automobile: ['car'],
    sedan: ['shut', 'car'],
    coupe: ['two', 'car'],
    wagon: ['wagon'],
    van: ['van'],
    truck: ['load', 'vehicle'],
    lorry: ['load', 'vehicle'],
    bus: ['passenger', 'vehicle'],
    coach: ['travel', 'vehicle'],
    taxi: ['hire', 'car'],
    cab: ['hire', 'car'],
    ambulance: ['rescue', 'van'],
    tractor: ['pull', 'vehicle'],
    trailer: ['tow', 'wagon'],
    tank: ['shield', 'vehicle'],
    carrier: ['carry', 'vehicle'],
    transporter: ['carry', 'vehicle'],
    train: ['train'],
    locomotive: ['rail', 'engine'],
    tram: ['street', 'train'],
    streetcar: ['street', 'car'],
    trolley: ['wire', 'vehicle'],
    railcar: ['rail', 'car'],
    subway: ['tunnel', 'train'],
    monorail: ['single', 'train'],
    ship: ['ship'],
    vessel: ['ship'],
    boat: ['boat'],
    craft: ['vehicle'],
    raft: ['raft'],
    canoe: ['paddle', 'boat'],
    kayak: ['cover', 'boat'],
    skiff: ['light', 'boat'],
    dinghy: ['small', 'boat'],
    gondola: ['canal', 'boat'],
    barge: ['flat', 'boat'],
    ferry: ['ferry'],
    yacht: ['sail', 'ship'],
    schooner: ['sail', 'ship'],
    frigate: ['war', 'ship'],
    cruiser: ['range', 'ship'],
    destroyer: ['fast', 'ship'],
    corvette: ['small', 'ship'],
    battleship: ['gun', 'ship'],
    galley: ['oar', 'ship'],
    galleon: ['deck', 'ship'],
    trawler: ['net', 'boat'],
    tugboat: ['pull', 'boat'],
    tug: ['pull', 'boat'],
    lifeboat: ['rescue', 'boat'],
    houseboat: ['home', 'boat'],
    motorboat: ['motor', 'boat'],
    speedboat: ['fast', 'boat'],
    catamaran: ['twin', 'boat'],
    hovercraft: ['air', 'boat'],
    hydrofoil: ['wing', 'boat'],
    submarine: ['deep', 'ship'],
    submersible: ['dive', 'boat'],
    icebreaker: ['ice', 'ship'],
    tanker: ['fluid', 'ship'],
    freighter: ['goods', 'ship'],
    liner: ['ocean', 'ship'],
    aircraft: ['plane_aircraft'],
    airplane: ['plane_aircraft'],
    aeroplane: ['plane_aircraft'],
    plane: ['plane_aircraft'],
    monoplane: ['one', 'plane_aircraft'],
    biplane: ['twin', 'plane_aircraft'],
    seaplane: ['water', 'plane_aircraft'],
    floatplane: ['float', 'plane_aircraft'],
    glider: ['glide', 'plane_aircraft'],
    sailplane: ['sail', 'plane_aircraft'],
    jet: ['jet'],
    fighter: ['fight', 'plane_aircraft'],
    bomber: ['bomb', 'plane_aircraft'],
    interceptor: ['fast', 'plane_aircraft'],
    helicopter: ['spin', 'plane_aircraft'],
    rotorcraft: ['spin', 'plane_aircraft'],
    airship: ['gas', 'ship'],
    dirigible: ['steer', 'balloon'],
    blimp: ['soft', 'balloon'],
    balloon: ['balloon'],
    aerostat: ['float', 'balloon'],
    drone: ['fly', 'robot'],
    rocket: ['rocket'],
    spacecraft: ['space', 'vehicle'],
    spaceship: ['space', 'ship'],
    shuttle: ['orbit', 'vehicle'],
    satellite: ['orbit', 'vehicle'],
    lander: ['land', 'vehicle'],
    rover: ['wheel', 'vehicle'],
    bicycle: ['pedal', 'vehicle'],
    bike: ['pedal', 'vehicle'],
    tricycle: ['three', 'vehicle'],
    motorcycle: ['motor', 'vehicle'],
    motorbike: ['motor', 'vehicle'],
    scooter: ['stand', 'vehicle'],
    cart: ['cart'],
    carriage: ['horse', 'wagon'],
    chariot: ['war', 'cart'],
    rickshaw: ['pull', 'cart'],
    sled: ['sled'],
    sledge: ['heavy', 'sled'],
    sleigh: ['horse', 'sled'],
    snowmobile: ['snow', 'vehicle'],
    ski: ['snow', 'board_plank'],
    board: ['board_plank'],
    surfboard: ['wave', 'board_plank'],
    skateboard: ['wheel', 'board_plank'],
    wheelchair: ['wheel', 'chair'],
    stroller: ['baby', 'cart'],
    vehicle: ['vehicle'],
  },
  weapon: {
    sword: ['sword'],
    blade: ['blade'],
    saber: ['curve', 'sword'],
    sabre: ['curve', 'sword'],
    rapier: ['thin', 'sword'],
    scimitar: ['curve', 'sword'],
    cutlass: ['sea', 'sword'],
    katana: ['curve', 'sword'],
    dagger: ['small', 'knife'],
    stiletto: ['needle', 'knife'],
    dirk: ['short', 'sword'],
    bayonet: ['rifle', 'knife'],
    knife: ['knife'],
    spear: ['spear'],
    lance: ['horse', 'spear'],
    pike: ['long', 'spear'],
    halberd: ['pole', 'axe'],
    glaive: ['pole', 'blade'],
    javelin: ['throw', 'spear'],
    harpoon: ['hook', 'spear'],
    trident: ['three', 'spear'],
    axe: ['axe'],
    tomahawk: ['throw', 'axe'],
    club: ['club'],
    mace: ['metal', 'club'],
    flail: ['chain', 'club'],
    hammer: ['war', 'hammer'],
    staff: ['staff'],
    baton: ['short', 'club'],
    shield: ['shield'],
    bow: ['bow'],
    longbow: ['long', 'bow'],
    crossbow: ['frame', 'bow'],
    arrow: ['arrow'],
    bolt: ['short', 'arrow'],
    dart: ['dart'],
    blowgun: ['blow', 'tube'],
    sling: ['sling'],
    slingshot: ['fork', 'sling'],
    boomerang: ['curve', 'stick'],
    catapult: ['hurl', 'weapon'],
    trebuchet: ['weight', 'weapon'],
    ballista: ['giant', 'bow'],
    ram: ['strike', 'log'],
    gun: ['gun'],
    firearm: ['fire', 'gun'],
    rifle: ['rifle'],
    carbine: ['short', 'rifle'],
    musket: ['long', 'gun'],
    shotgun: ['spray', 'gun'],
    pistol: ['hand', 'gun'],
    revolver: ['spin', 'gun'],
    handgun: ['hand', 'gun'],
    cannon: ['heavy', 'gun'],
    howitzer: ['arc', 'gun'],
    mortar: ['high', 'gun'],
    artillery: ['war', 'gun'],
    launcher: ['launch', 'weapon'],
    flamethrower: ['flame', 'weapon'],
    bomb: ['bomb'],
    grenade: ['throw', 'bomb'],
    mine: ['mine_bomb'],
    landmine: ['ground', 'mine_bomb'],
    missile: ['missile'],
    rocket: ['war', 'rocket'],
    torpedo: ['sea', 'missile'],
    shell: ['gun', 'bomb'],
    bullet: ['bullet'],
    cartridge: ['gun', 'bullet'],
    warhead: ['blast', 'head'],
    whip: ['whip'],
    weapon: ['weapon'],
  },
  music: {
    drum: ['drum'],
    timpani: ['bowl', 'drum'],
    tambourine: ['frame', 'drum'],
    cymbal: ['metal', 'disk'],
    gong: ['gong'],
    bell: ['bell'],
    chime: ['chime'],
    rattle: ['rattle'],
    maraca: ['gourd', 'rattle'],
    castanet: ['wood', 'shell'],
    triangle: ['three', 'bell'],
    xylophone: ['wood', 'chime'],
    marimba: ['deep', 'chime'],
    vibraphone: ['metal', 'chime'],
    glockenspiel: ['bright', 'chime'],
    celesta: ['key', 'chime'],
    kalimba: ['thumb', 'chime'],
    idiophone: ['strike', 'instrument'],
    membranophone: ['skin', 'drum'],
    flute: ['flute'],
    piccolo: ['tiny', 'flute'],
    fife: ['small', 'flute'],
    recorder: ['wood', 'flute'],
    ocarina: ['clay', 'flute'],
    whistle: ['whistle'],
    pipe: ['pipe'],
    bagpipe: ['bag', 'pipe'],
    oboe: ['twin', 'pipe'],
    clarinet: ['reed', 'pipe'],
    bassoon: ['bass', 'pipe'],
    saxophone: ['metal', 'horn_music'],
    reed: ['reed', 'instrument'],
    aerophone: ['air', 'instrument'],
    horn: ['horn_music'],
    trumpet: ['trumpet'],
    cornet: ['short', 'trumpet'],
    bugle: ['war', 'horn_music'],
    trombone: ['slide', 'horn_music'],
    tuba: ['bass', 'horn_music'],
    harp: ['harp'],
    lyre: ['hand', 'harp'],
    lute: ['round', 'string'],
    oud: ['short', 'string'],
    guitar: ['pluck', 'string'],
    mandolin: ['small', 'string'],
    banjo: ['drum', 'string'],
    ukulele: ['tiny', 'string'],
    sitar: ['long', 'string'],
    zither: ['flat', 'string'],
    dulcimer: ['strike', 'string'],
    koto: ['silk', 'string'],
    violin: ['violin'],
    fiddle: ['violin'],
    viola: ['medium', 'violin'],
    cello: ['deep', 'violin'],
    bass: ['bass', 'violin'],
    chordophone: ['string', 'instrument'],
    piano: ['key', 'string'],
    harpsichord: ['pluck', 'key'],
    clavichord: ['soft', 'key'],
    organ: ['organ_music'],
    accordion: ['fold', 'reed'],
    concertina: ['button', 'reed'],
    harmonica: ['mouth', 'reed'],
    melodica: ['blow', 'key'],
    keyboard: ['key', 'instrument'],
    synthesizer: ['wave', 'instrument'],
    theremin: ['antenna', 'instrument'],
    electrophone: ['electric', 'instrument'],
    instrument: ['instrument'],
  },
}

// Clean modifier normalization table -> strictly seated base atoms
const MOD_MAP: Record<string, string | string[]> = {
  // Power, energy, propulsion
  electric: 'electric', electrical: 'electric', electronic: 'electric',
  acoustic: 'sound', audio: 'sound', sonic: 'sound', ultrasonic: 'high',
  hydraulic: 'water', pneumatic: 'air', aerodynamic: 'air',
  steam: 'steam', thermal: 'heat', solar: 'sun', nuclear: 'atom', atomic: 'atom',
  magnetic: 'magnet', electromagnetic: 'magnet', optical: 'light', photonic: 'light',
  manual: 'hand', handheld: 'hand', hand: 'hand', foot: 'foot', pedal: 'pedal',
  mechanical: 'gear', motorized: 'motor', powered: 'power', driven: 'drive',
  propelled: 'push', automatic: 'self', autonomous: 'self', robotic: 'robot',
  digital: 'code', analog: 'wave', analogue: 'wave',
  wireless: 'radio', cordless: 'battery', battery: 'battery',
  diesel: 'oil', petrol: 'fuel', gasoline: 'fuel', gas: 'gas', coal: 'coal',
  wind: 'wind', water: 'water', air: 'air', jet: 'jet', rocket: 'rocket',
  turbo: 'spin', rotary: 'spin', centrifugal: 'spin', axial: 'shaft', radial: 'spoke',
  reciprocating: 'back', oscillating: 'wave', vibrating: 'shake',

  // Environments & domains
  aerial: 'air', airborne: 'air', aviation: 'air', flight: 'fly', flying: 'fly',
  naval: 'sea', marine: 'sea', maritime: 'sea', ocean: 'ocean', oceanic: 'ocean',
  sea: 'sea', coastal: 'sea', river: 'river', lake: 'lake', canal: 'canal',
  harbor: 'harbor', harbour: 'harbor', port: 'port', surface: 'surface',
  underwater: 'deep', submerged: 'deep', diving: 'dive', amphibious: ['land', 'water'],
  land: 'land', ground: 'ground', earth: 'earth', soil: 'soil', field: 'field',
  terrain: 'land', desert: 'sand', mountain: 'mountain', alpine: 'mountain',
  arctic: 'ice', polar: 'ice', snow: 'snow', ice: 'ice', forest: 'forest',
  garden: 'garden', lawn: 'grass', agricultural: 'farm', farming: 'farm', farm: 'farm',
  industrial: 'factory', factory: 'factory', workshop: 'shop', construction: 'build',
  mining: 'mine', quarry: 'rock', railway: 'rail', railroad: 'rail', rail: 'rail',
  road: 'road', highway: 'road', street: 'street', city: 'city', airport: 'plane_aircraft',
  space: 'space', orbital: 'orbit', lunar: 'moon', planetary: 'world',
  astronomical: 'star', celestial: 'star', meteorological: 'weather',
  medical: 'doctor', surgical: 'doctor', dental: 'tooth', clinical: 'hospital',
  hospital: 'hospital', rescue: 'rescue', emergency: 'rescue', ambulance: 'rescue',
  military: 'military', naval_war: 'navy', combat: 'battle', tactical: 'battle',
  strategic: 'war', assault: 'attack', attack: 'attack', defense: 'defend',
  defence: 'defend', patrol: 'guard', reconnaissance: 'inspect', scout: 'inspect',
  escort: 'guard', siege: 'fort', artillery: 'gun', infantry: 'soldier',
  cavalry: 'horse', airborne_war: 'air', anti: 'defend',
  musical: 'music', orchestral_mod: 'music', marching: 'step',
  kitchen: 'kitchen', culinary: 'cook', cooking: 'cook', baking: 'bake',
  household: 'home', home: 'home', office: 'office', school: 'school',
  laboratory: 'science', scientific: 'science', surveying: 'measure',

  // Materials
  wood: 'wood', wooden: 'wood', timber: 'timber', bamboo: 'bamboo',
  metal: 'metal', metallic: 'metal', iron: 'iron', steel: 'iron',
  copper: 'copper', bronze: 'bronze', brass: 'copper', gold: 'gold', golden: 'gold',
  silver: 'silver', tin: 'tin', lead: 'lead', aluminium: 'metal', aluminum: 'metal',
  stone: 'stone', rock: 'rock', flint: 'stone', obsidian: 'glass',
  glass: 'glass', crystal: 'crystal', ceramic: 'ceramic', clay: 'clay',
  plastic: 'plastic', rubber: 'rubber', leather: 'leather', skin: 'skin', hide: 'hide',
  bone: 'bone', horn: 'horn', shell: 'shell', gourd: 'gourd', reed: 'reed',
  paper: 'paper', cloth: 'cloth', canvas: 'canvas', silk: 'silk', wool: 'wool',
  linen: 'linen', cotton: 'cotton', rope: 'rope', wire: 'wire', chain: 'chain',
  carbon: 'carbon', silicon: 'silicon', diamond: 'gem', abrasive: 'rough',

  // Physical form, size, action, music registers
  armored: 'shield', armoured: 'shield', shielded: 'shield',
  portable: 'carry', pocket: 'pocket', miniature: 'tiny', mini: 'tiny', micro: 'tiny',
  compact: 'small', small: 'small', little: 'small', tiny: 'tiny',
  large: 'large', big: 'big', giant: 'giant', heavy: 'heavy', light: 'light',
  lightweight: 'light', long: 'long', short: 'short', tall: 'tall', high: 'high',
  low: 'low', deep: 'deep', shallow: 'shallow', wide: 'wide', narrow: 'narrow',
  thick: 'thick', thin: 'thin', flat: 'flat', round: 'round', circular: 'circle',
  curved: 'curve', bent: 'bend', straight: 'straight', sharp: 'sharp', blunt: 'blunt',
  pointed: 'point', spiked: 'spike', toothed: 'tooth', serrated: 'tooth',
  hollow: 'hollow', solid: 'solid', open: 'open', closed: 'shut',
  folding: 'fold', collapsible: 'fold', retractable: 'pull', telescopic: 'stretch',
  adjustable: 'adjust', sliding: 'slide', rotating: 'spin', revolving: 'spin',
  pivoting: 'turn', articulated: 'hinge', tracked: 'track', wheeled: 'wheel',
  double: 'twin', twin: 'twin', triple: 'three', single: 'single',
  two: 'two', three: 'three', four: 'four', six: 'six', eight: 'eight',
  bowed: 'bow', plucked: 'pluck', struck: 'strike', blown: 'blow',
  hammered: 'hammer', keyed: 'key', valved: 'valve', fretted: 'bar',
  stringed: 'string', brass_mod: 'copper', woodwind: 'wood', percussion: 'strike',
  bass: 'bass', treble: 'high', piccolo: 'tiny', contrabass: 'deep',
  cutting: 'cut', sawing: 'saw', drilling: 'drill', boring: 'drill',
  grinding: 'grind', milling: 'grind', polishing: 'polish', sanding: 'sand',
  welding: 'weld', soldering: 'melt', forging: 'forge', casting: 'mold_cast',
  lifting: 'lift', hoisting: 'lift', hauling: 'haul', towing: 'pull',
  pushing: 'push', digging: 'dig', earthmoving: 'dig', plowing: 'plow',
  sowing: 'sow', harvesting: 'harvest', reaping: 'harvest', mowing: 'mow',
  threshing: 'beat', spinning: 'spin', weaving: 'weave', sewing: 'sew',
  knitting: 'knit', printing: 'print', typing: 'write', writing: 'write',
  drawing: 'draw', painting: 'paint', measuring: 'measure', weighing: 'scale_measure',
  counting: 'count', timing: 'clock', testing: 'test', sensing: 'sense',
  washing: 'wash', cleaning: 'clean', sweeping: 'sweep', drying: 'dry',
  heating: 'heat', cooling: 'cool', freezing: 'freeze', boiling: 'boil',
  mixing: 'mix', stirring: 'stir', pumping: 'pump', blowing: 'blow',
  spraying: 'spray', filtering: 'filter', draining: 'drain',
  shooting: 'shoot', firing: 'fire', throwing: 'throw', piercing: 'pierce',
  stabbing: 'stab', slashing: 'cut', crushing: 'crush', smashing: 'smash',
  explosive: 'explode', incendiary: 'fire', chemical: 'poison', biological: 'life',
  ballistic: 'arc', guided: 'guide', homing: 'guide', unguided: 'free',
  launched: 'launch', mounted: 'fix', towed: 'pull', cooled: 'cool', heated: 'heat',
  cargo: 'load', freight: 'load', passenger: 'passenger', commuter: 'city',
  express: 'fast', rapid: 'fast', fast: 'fast', slow: 'slow',
  racing: 'race', sport: 'sport', fishing: 'fish', hunting: 'hunt',
  fighting: 'fight', fire: 'fire', police: 'police', mail: 'mail',
  postal: 'mail', tour: 'travel', sightseeing: 'view',
  utility: 'work', work: 'work', service_mod: 'work', recovery: 'rescue',
  repair: 'fix', training: 'school', trainer: 'school', research: 'science',
  survey: 'measure', weather: 'weather', communication: 'signal',
  broadcast: 'broadcast', navigation: 'guide', alarm: 'alarm', warning: 'alarm',
  signal: 'signal', traffic: 'road', safety: 'protect',
  pressure: 'press', temperature: 'heat', speed: 'speed', airspeed: 'speed',
  depth: 'deep', angle: 'angle', level: 'level', distance: 'distance',
  flow: 'flow', liquid: 'water', fluid: 'water', oil: 'oil', fuel: 'fuel',
  dust: 'dust', smoke: 'smoke', vacuum: 'suck',
  church: 'temple', temple: 'temple', ceremonial: 'ritual', ritual: 'ritual',
  animal: 'animal', horse: 'horse', dog: 'dog', ox: 'ox', bird: 'bird', fish: 'fish',
  baby: 'baby', child: 'child', human: 'human', personnel: 'person',
  tree: 'tree', bush: 'bush', grass: 'grass', hay: 'hay', grain: 'grain',
  wheat: 'wheat', rice: 'rice', meat: 'meat', bread: 'bread', dough: 'dough',
  fruit: 'fruit', nut: 'nut', cheese: 'cheese', butter: 'butter', egg: 'egg',
  coffee: 'coffee', tea: 'tea', wine: 'wine', beer: 'brew', milk: 'milk',
  soup: 'soup', ice_cream: 'ice', chocolate: 'sweet', sugar: 'sugar', salt: 'salt',
  table: 'table', bench: 'bench', wall: 'wall', floor: 'floor', roof: 'roof',
  ceiling: 'ceiling', door: 'door', gate: 'gate', window: 'window',
  bridge: 'bridge', tower: 'tower', tunnel: 'tunnel', deck: 'deck',
  hull: 'hull', wing: 'wing', mast: 'mast', sail: 'sail', oar: 'oar',
  paddle: 'paddle', anchor: 'anchor', wheel: 'wheel', tire: 'tire',
  rail_mod: 'rail', track: 'track', belt: 'belt', cable: 'rope',
  spring: 'spring_coil', coil: 'coil', screw: 'screw', gear: 'gear',
  lever: 'lever', needle: 'needle', pin: 'pin', hook: 'hook',
  blade: 'blade', barrel: 'barrel', tube: 'tube', pipe: 'pipe',
  drum: 'drum', box: 'box', bowl: 'bowl', cup: 'cup', pan: 'pan', pot: 'pot',
  bottle: 'bottle', jar: 'jar', bag: 'bag', basket: 'basket', frame: 'frame',
  plate: 'plate', sheet: 'sheet', bar: 'bar', rod: 'rod', pole: 'pole',
  stick: 'stick', staff: 'staff', ring: 'ring', disk: 'disk', disc: 'disk',
  ball: 'ball', sphere: 'ball', cone: 'cone', cylinder: 'cylinder',
  block: 'block', beam: 'beam', board: 'board_plank', plank: 'plank',
  red: 'red', blue: 'blue', green: 'green', yellow: 'yellow', black: 'black',
  white: 'white', gray: 'gray', grey: 'gray', brown: 'brown', dark: 'dark',
  bright: 'bright', clear: 'clear',
}

function csvCell(s: string): string {
  const v = s ?? ''
  if (v.includes(',') || v.includes('"') || v.includes('\n')) {
    return '"' + v.replace(/"/g, '""') + '"'
  }
  return v
}

function collapseWithHead(modLeaves: string[], headLeaves: string[], maxLen = 4): string[] {
  const head: string[] = []
  for (const w of headLeaves) {
    if (!w || PREPS_AND_FUNC.has(w)) continue
    if (!head.includes(w)) head.push(w)
  }
  const headSet = new Set(head)
  const mods: string[] = []
  for (const w of modLeaves) {
    if (!w || PREPS_AND_FUNC.has(w)) continue
    if (headSet.has(w) || mods.includes(w)) continue
    mods.push(w)
  }
  if (mods.length === 0 || head.length === 0) return []
  const maxMods = maxLen - head.length
  if (maxMods <= 0) return []
  return [...mods.slice(0, maxMods), ...head]
}

function routeDomain(rec: NormRecord): DomainKey | null {
  const en = (rec.names?.en || '').trim()
  const all = new Set<string>([rec.subdomain || '', ...(rec.properties?.also_subdomains || [])].filter(Boolean))

  // Check if record belongs to any of our 5 target subdomains
  const hasMusic = all.has('music')
  const hasWeapon = all.has('weapon')
  const hasVehicle = all.has('vehicle')
  const hasMachine = all.has('machine')
  const hasTool = all.has('tool')
  if (!hasMusic && !hasWeapon && !hasVehicle && !hasMachine && !hasTool) return null

  const toks = en.toLowerCase().split(/[\s-]+/).filter(Boolean)
  const last = toks[toks.length - 1] || ''

  // Priority routing with head-noun tiebreaking for multi-tagged records
  if (hasMusic && !hasWeapon) return 'music'
  if (hasWeapon && hasVehicle) {
    if (DOMAIN_HEADS.vehicle[last] && !DOMAIN_HEADS.weapon[last]) return 'vehicle'
    return 'weapon'
  }
  if (hasWeapon) return 'weapon'
  if (hasVehicle) {
    // Skip buildings/landforms tagged incidentally as vehicle unless genuine vehicle head
    if ((all.has('building') || all.has('landform')) && !DOMAIN_HEADS.vehicle[last]) return null
    return 'vehicle'
  }
  if (hasMachine) {
    if (all.has('landform') || all.has('building')) return null
    return 'machine'
  }
  if (hasTool) {
    // Exclude clothing, containers, furniture, buildings, landforms from pure tools
    if (
      all.has('clothing') ||
      all.has('container') ||
      all.has('furniture') ||
      all.has('building') ||
      all.has('landform') ||
      all.has('occupation') ||
      all.has('sport') ||
      all.has('law') ||
      all.has('religion')
    ) {
      return null
    }
    return 'tool'
  }
  return null
}

function synthesizeArtifact(
  domain: DomainKey,
  rec: NormRecord,
  seated: Set<string>,
  safeAlias: Map<string, string>,
  claimed: Set<string>,
): { leaves: string[]; source: string } | null {
  const raw = (rec.names?.en || '').trim()
  if (!raw || !CLEAN_GENERIC_RE.test(raw)) return null
  // Strict zero-digit and zero-uppercase guard
  if (/[0-9A-Z]/.test(raw)) return null

  const toks = raw.split(/[\s-]+/).filter(Boolean)
  if (toks.length < 2 || toks.length > 6) return null

  // Reject any token in our noise/brand/meta/plural banlist
  for (const t of toks) {
    if (t.length < 2) return null
    if (NOISE_TOKENS.has(t)) return null
  }

  // Rightmost token MUST be an explicit domain artifact head noun
  const headTok = toks[toks.length - 1]
  const headTable = DOMAIN_HEADS[domain]
  const headLeaves = headTable[headTok]
  if (!headLeaves) return null

  // Losslessly decode EVERY preceding modifier token (zero dropped unknown tokens!)
  const modLeaves: string[] = []
  for (let i = 0; i < toks.length - 1; i++) {
    const t = toks[i]
    if (GLUE_TOKENS.has(t)) continue

    let mapped: string[] | undefined
    const modVal = MOD_MAP[t]
    if (modVal) {
      const arr = Array.isArray(modVal) ? modVal : [modVal]
      if (arr.every(x => seated.has(x) && !PREPS_AND_FUNC.has(x))) mapped = arr
    } else if (DISAMBIGUATE_TOKEN[t] && seated.has(DISAMBIGUATE_TOKEN[t])) {
      mapped = [DISAMBIGUATE_TOKEN[t]]
    } else if (seated.has(t) && !PREPS_AND_FUNC.has(t)) {
      mapped = [t]
    } else if (safeAlias.has(t)) {
      mapped = [safeAlias.get(t)!]
    }

    if (!mapped || mapped.length === 0 || mapped.some(x => !seated.has(x) || PREPS_AND_FUNC.has(x))) {
      // Fail closed: never drop an unknown modifier (also blocks hidden brand/proper names)
      return null
    }
    modLeaves.push(...mapped)
  }

  if (modLeaves.length === 0) return null

  const leaves = collapseWithHead(modLeaves, headLeaves, 4)
  if (leaves.length < 2 || leaves.length > 4) return null
  if (leaves.some(l => !seated.has(l) || PREPS_AND_FUNC.has(l))) return null

  const expr = leaves.join('-')
  if (claimed.has(expr)) return null
  return { leaves, source: 'wikidata-synth' }
}

function main() {
  const baseJson: WordEntry[] = JSON.parse(readFileSync(join(WORD, 'base.json'), 'utf8'))
  const seated = new Set(baseJson.map(e => e.name))
  const codeByName = new Map(baseJson.map(e => [e.name, e.code]))

  // Load safe aliases (excluding prepositions, function words, and ambiguous homonyms)
  const aliasJson: AliasEntry[] = JSON.parse(readFileSync(join(WORD, 'alias.json'), 'utf8'))
  const safeAlias = new Map<string, string>()
  for (const a of aliasJson) {
    const target = DISAMBIGUATE_TOKEN[a.target] || a.target
    if (
      a.alias &&
      /^[a-z]{3,}$/.test(a.alias) &&
      !NOISE_TOKENS.has(a.alias) &&
      !PREPS_AND_FUNC.has(a.alias) &&
      !PREPS_AND_FUNC.has(target) &&
      seated.has(target)
    ) {
      safeAlias.set(a.alias, target)
    }
  }

  // Global collision set across ALL 5 tables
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

  // Load normalized Wikidata concrete dataset
  const concretePath = join(NORM_DIR, 'wikidata-concrete.json')
  const normRecords: NormRecord[] = existsSync(concretePath)
    ? JSON.parse(readFileSync(concretePath, 'utf8'))
    : []

  // Index richest Wikidata record per lowercase English name per domain (and fallback global)
  const richness = (r: NormRecord): number =>
    (r.names?.zh ? 10 : 0) + (r.names?.ru ? 5 : 0) + (r.names?.ar ? 3 : 0) + (r.names?.sa ? 1 : 0)

  const domainRecords: Record<DomainKey, NormRecord[]> = {
    tool: [],
    machine: [],
    vehicle: [],
    weapon: [],
    music: [],
  }
  const byEnGlobal = new Map<string, NormRecord>()
  const byEnDomain: Record<DomainKey, Map<string, NormRecord>> = {
    tool: new Map(),
    machine: new Map(),
    vehicle: new Map(),
    weapon: new Map(),
    music: new Map(),
  }

  for (const r of normRecords) {
    const en = (r.names?.en || '').trim()
    const k = en.toLowerCase()
    if (!k) continue
    const prevG = byEnGlobal.get(k)
    if (!prevG || richness(r) > richness(prevG)) byEnGlobal.set(k, r)

    const dom = routeDomain(r)
    if (!dom) continue
    domainRecords[dom].push(r)
    const dMap = byEnDomain[dom]
    const prevD = dMap.get(k)
    if (!prevD || richness(r) > richness(prevD)) dMap.set(k, r)
  }

  type ArtifactOut = {
    name: string
    chinese: string
    russian: string
    arabic: string
    expression: string
    code: string
    source: string
  }

  const curatedByDomain: Record<DomainKey, Array<[string, string, string?]>> = {
    tool: CURATED_TOOLS,
    machine: CURATED_MACHINES,
    vehicle: CURATED_VEHICLES,
    weapon: CURATED_WEAPONS,
    music: CURATED_MUSIC,
  }

  const domains: DomainKey[] = ['tool', 'machine', 'vehicle', 'weapon', 'music']
  const rowsByDomain: Record<DomainKey, ArtifactOut[]> = {
    tool: [],
    machine: [],
    vehicle: [],
    weapon: [],
    music: [],
  }
  const seenNameByDomain: Record<DomainKey, Set<string>> = {
    tool: new Set(),
    machine: new Set(),
    vehicle: new Set(),
    weapon: new Set(),
    music: new Set(),
  }

  const compactKey = (s: string) => s.toLowerCase().replace(/[\s-]+/g, '')

  // Pass 1: Claim ALL Tier 1 curated iconic items across all 5 domains first so
  // Tier 2 never steals a canonical expression from another domain's Tier 1 list.
  for (const dom of domains) {
    for (const [name, expr, zhFallback] of curatedByDomain[dom]) {
      const allow1 = expr.split('-').length === 1 && seated.has(expr)
      const leaves = validateExpr(`${dom}:${name}`, expr, allow1)
      claimed.add(expr)
      const k = name.toLowerCase()
      seenNameByDomain[dom].add(k)
      seenNameByDomain[dom].add(compactKey(k))
      const hit = byEnDomain[dom].get(k) || byEnGlobal.get(k)
      rowsByDomain[dom].push({
        name,
        chinese: hit?.names?.zh || zhFallback || '',
        russian: hit?.names?.ru || '',
        arabic: hit?.names?.ar || '',
        expression: expr,
        code: leaves.map(l => codeByName.get(l)!).join('-'),
        source: 'curated',
      })
    }
  }

  // Pass 2: Tier 2 compositional synthesis over clean generic Wikidata classes
  for (const dom of domains) {
    const sorted = [...domainRecords[dom]].sort(
      (a, b) => richness(b) - richness(a) || (a.names?.en || '').localeCompare(b.names?.en || ''),
    )
    for (const rec of sorted) {
      const name = (rec.names?.en || '').trim()
      const k = name.toLowerCase()
      const ck = compactKey(k)
      if (!name || seenNameByDomain[dom].has(k) || seenNameByDomain[dom].has(ck)) continue

      const syn = synthesizeArtifact(dom, rec, seated, safeAlias, claimed)
      if (!syn) continue
      const expr = syn.leaves.join('-')
      validateExpr(`${dom}:${name}`, expr, false)
      claimed.add(expr)
      seenNameByDomain[dom].add(k)
      seenNameByDomain[dom].add(ck)
      rowsByDomain[dom].push({
        name,
        chinese: rec.names?.zh || '',
        russian: rec.names?.ru || '',
        arabic: rec.names?.ar || '',
        expression: expr,
        code: syn.leaves.map(l => codeByName.get(l)!).join('-'),
        source: syn.source,
      })
    }
  }

  // Emit all 5 CSV tables
  const header = 'name,chinese,russian,arabic,expression,code,source'
  for (const dom of domains) {
    const rows = rowsByDomain[dom]
    const csv = [header]
    for (const r of rows) {
      csv.push([r.name, r.chinese, r.russian, r.arabic, r.expression, r.code, r.source].map(csvCell).join(','))
    }
    writeFileSync(join(WORD, `${dom}.csv`), csv.join('\n') + '\n', 'utf8')

    const bySrc: Record<string, number> = {}
    for (const r of rows) bySrc[r.source] = (bySrc[r.source] || 0) + 1
    console.log(`${(dom + '.csv').padEnd(12)} ${String(rows.length).padStart(5)} unique expressions`, bySrc)
  }
  console.log(`TOTAL        ${String(claimed.size).padStart(5)} 100% unique, 0-collision, 0-preposition artifact expressions`)
}

main()
