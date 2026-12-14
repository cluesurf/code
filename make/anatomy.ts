/**
 * Compile anatomically accurate, preposition-clean, 100% UNIQUE anatomy and
 * biological cell Code expressions built strictly from `base/word/base.json`.
 *
 *   pnpm exec tsx make/anatomy.ts
 *
 * Reads `/Volumes/Data/datasets/terminology-normalized/domains/{anatomy,cells}.json`
 * and emits:
 *   - `base/word/anatomy.csv` (Uberon anatomy)
 *   - `base/word/cell.csv`    (Cell Ontology biological cell types)
 *
 * Two synthesis tiers per table (fail-closed against `base.json`, 0 collisions
 * across both tables, 0 prepositions, 1..4 seated base atoms):
 *   1. Curated major human/vertebrate organs, tissues, bones, muscles, vessels,
 *      nerves, glands, body regions, and biological cell types.
 *   2. Compositional anatomical and cellular synthesis over UBERON (`14,977` terms)
 *      and CL (`3,335` terms) using verified Latin/Greek root, directional,
 *      regional, tissue, and cell-type dictionaries.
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
  code: string
  category: string
  note?: string
}

const PREPS_AND_FUNC = new Set([
  'on', 'in', 'up', 'down', 'to', 'at', 'by', 'of', 'for', 'from', 'with',
  'out', 'off', 'over', 'under', 'after', 'before', 'between', 'through',
  'about', 'across', 'around', 'along', 'against', 'among', 'above', 'below',
  'near', 'not', 'no', 'yes', 'or', 'and', 'but', 'if', 'so', 'then', 'than',
  'as', 'all', 'any', 'some', 'each', 'every', 'other', 'same', 'very', 'too',
  'more', 'most', 'less', 'also', 'still', 'just', 'only', 'even',
])

// Tokens that are grammatical glue in Uberon / CL English labels
const STOP_GLUE = new Set([
  'the', 'a', 'an', 'anatomical', 'proper', 'general', 'typical', 'classic', 'classical',
])

// Tier 1: Curated major organs, tissues, bones, muscles, vessels, nerves, glands, and body regions.
// Tuple: [displayName, expression, zhFallback?, lookupAlias?]
const CURATED_ANATOMY: Array<[string, string, string?, string?]> = [
  // Already-seated native base body atoms (1w allowed ONLY for seated body/organ atoms)
  ['heart', 'heart', '心脏'],
  ['liver', 'liver', '肝脏'],
  ['brain', 'brain', '脑'],
  ['lung', 'lung', '肺'],
  ['kidney', 'kidney', '肾'],
  ['skin', 'skin', '皮肤'],
  ['bone', 'bone', '骨'],
  ['blood', 'blood', '血'],
  ['eye', 'eye', '眼'],
  ['ear', 'ear', '耳'],
  ['tooth', 'tooth', '牙'],
  ['tongue', 'tongue', '舌'],
  ['nerve', 'nerve', '神经'],
  ['muscle', 'muscle', '肌肉'],
  ['vein', 'vein', '静脉'],
  ['artery', 'artery', '动脉'],
  ['skull', 'skull', '颅骨'],
  ['stomach', 'stomach', '胃'],
  ['spine', 'spine', '脊柱'],
  ['rib', 'rib', '肋骨'],
  ['throat', 'throat', '咽喉'],
  ['gland', 'gland', '腺'],
  ['organ', 'organ', '器官'],
  ['tissue', 'tissue', '组织'],
  ['womb', 'womb', '子宫', 'uterus'],
  ['spleen', 'spleen', '脾'],
  ['bladder', 'bladder', '膀胱', 'urinary bladder'],
  ['intestine', 'intestine', '肠'],
  ['gut', 'gut', '消化道'],
  ['mouth', 'mouth', '口'],
  ['nose', 'nose', '鼻'],
  ['lip', 'lip', '唇'],
  ['jaw', 'jaw', '颌'],
  ['cheek', 'cheek', '颊'],
  ['chin', 'chin', '颏'],
  ['cornea', 'cornea', '角膜'],
  ['retina', 'retina', '视网膜'],
  ['pupil', 'pupil', '瞳孔'],
  ['palate', 'palate', '腭'],
  ['larynx', 'larynx', '喉'],
  ['pelvis', 'pelvis', '骨盆'],
  ['thorax', 'thorax', '胸廓'],
  ['marrow', 'marrow', '骨髓', 'bone marrow'],
  ['tendon', 'tendon', '肌腱'],
  ['cartilage', 'cartilage', '软骨'],
  ['vessel', 'vessel', '血管', 'blood vessel'],
  ['duct', 'duct', '导管'],
  ['valve', 'valve', '瓣膜'],
  ['neck', 'neck', '颈'],
  ['head', 'head', '头'],
  ['face', 'face', '面'],
  ['chest', 'chest', '胸'],
  ['belly', 'belly', '腹', 'abdomen'],
  ['waist', 'waist', '腰'],
  ['hip', 'hip', '髋'],
  ['buttock', 'buttock', '臀'],
  ['torso', 'torso', '躯干'],
  ['shoulder', 'shoulder', '肩'],
  ['arm', 'arm', '臂'],
  ['elbow', 'elbow', '肘'],
  ['wrist', 'wrist', '腕', 'wrist joint'],
  ['hand', 'hand', '手'],
  ['finger', 'finger', '指'],
  ['thumb', 'thumb', '拇指', 'manual digit 1'],
  ['palm', 'palm', '手掌'],
  ['leg', 'leg', '腿'],
  ['thigh', 'thigh', '大腿', 'upper leg bone'],
  ['knee', 'knee', '膝'],
  ['shin', 'shin', '胫'],
  ['ankle', 'ankle', '踝'],
  ['foot', 'foot', '足'],
  ['heel', 'heel', '足跟'],
  ['sole', 'sole', '足底'],
  ['toe', 'toe', '脚趾', 'pedal digit 1'],
  ['limb', 'limb', '肢'],
  ['joint', 'joint', '关节'],
  ['skeleton', 'skeleton', '骨骼'],
  ['navel', 'navel', '脐'],
  ['nipple', 'nipple', '乳头'],
  ['breast', 'breast', '乳房'],
  ['nostril', 'nostril', '鼻孔'],
  ['penis', 'penis', '阴茎'],
  ['vagina', 'vagina', '阴道'],
  ['vulva', 'vulva', '外阴'],
  ['testis', 'testicle', '睾丸'],
  ['lymph', 'lymph', '淋巴'],
  ['plasma', 'plasma', '血浆'],
  ['saliva', 'saliva', '唾液'],
  ['sweat', 'sweat', '汗'],
  ['hair', 'hair', '毛发'],
  ['nail', 'nail', '指甲'],
  ['brow', 'brow', '眉', 'eyebrow'],
  ['lash', 'lash', '睫毛', 'eyelash'],
  ['gingiva', 'gum_mouth', '牙龈'],

  // Major non-base internal organs, GI, respiratory, urinary, reproductive
  ['gallbladder', 'liver-fluid-sac', '胆囊'],
  ['aorta', 'main-heart-vessel', '主动脉'],
  ['esophagus', 'food-tube', '食管'],
  ['trachea', 'breath-wind-pipe', '气管'],
  ['diaphragm', 'breath-dome-muscle', '膈肌'],
  ['pancreas', 'sugar-digest-gland', '胰腺'],
  ['thyroid gland', 'neck-hormone-gland', '甲状腺'],
  ['adrenal gland', 'kidney-top-gland', '肾上腺'],
  ['pituitary gland', 'brain-chief-gland', '脑垂体'],
  ['pineal gland', 'brain-sleep-gland', '松果体'],
  ['thymus', 'chest-immune-gland', '胸腺'],
  ['prostate gland', 'male-bladder-gland', '前列腺'],
  ['ovary', 'egg-gland', '卵巢'],
  ['placenta', 'womb-nourish-organ', '胎盘'],
  ['umbilical cord', 'navel-nourish-cord', '脐带'],
  ['lymph node', 'lymph-filter-node', '淋巴结'],
  ['bone marrow', 'bone-blood-marrow', '骨髓'],
  ['bronchus', 'lung-air-branch', '支气管'],
  ['pulmonary alveolus', 'lung-air-sac', '肺泡'],
  ['nephron', 'kidney-filter-unit', '肾单位'],
  ['ureter', 'kidney-bladder-tube', '输尿管'],
  ['urethra', 'bladder-exit-tube', '尿道'],
  ['small intestine', 'small-intestine', '小肠'],
  ['large intestine', 'large-intestine', '大肠'],
  ['duodenum', 'stomach-exit-gut', '十二指肠'],
  ['jejunum', 'middle-small-intestine', '空肠'],
  ['ileum', 'end-small-intestine', '回肠'],
  ['cecum', 'start-large-intestine', '盲肠'],
  ['colon', 'water-absorb-intestine', '结肠'],
  ['rectum', 'straight-end-gut', '直肠'],
  ['anus', 'gut-exit', '肛门'],
  ['appendix', 'blind-gut-sac', '阑尾', 'vermiform appendix'],
  ['bile duct', 'liver-fluid-duct', '胆管'],
  ['pharynx', 'upper-throat-passage', '咽'],
  ['epiglottis', 'throat-air-flap', '会厌'],
  ['uvula', 'soft-palate-tip', '悬雍垂'],
  ['tonsil', 'throat-immune-node', '扁桃体'],
  ['salivary gland', 'saliva-gland', '唾液腺'],
  ['sweat gland', 'sweat-gland', '汗腺'],
  ['sebaceous gland', 'skin-oil-gland', '皮脂腺'],
  ['lacrimal gland', 'tear_eye-gland', '泪腺'],
  ['mammary gland', 'milk-breast-gland', '乳腺'],

  // Nervous system & sense organs
  ['cerebrum', 'upper-main-brain', '大脑'],
  ['cerebral cortex', 'brain-outer-layer', '大脑皮层'],
  ['cerebellum', 'back-balance-brain', '小脑'],
  ['brainstem', 'brain-base-stem', '脑干'],
  ['hippocampus', 'brain-memory-arch', '海马体'],
  ['amygdala', 'brain-emotion-almond', '杏仁核'],
  ['hypothalamus', 'brain-hormone-center', '下丘脑'],
  ['thalamus', 'brain-sense-hub', '丘脑', 'dorsal plus ventral thalamus'],
  ['midbrain', 'middle-brain', '中脑'],
  ['pons', 'brain-stem-bridge', '脑桥'],
  ['medulla oblongata', 'lower-brain-stem', '延髓'],
  ['corpus callosum', 'brain-half-bridge', '胼胝体'],
  ['spinal cord', 'spine-nerve-cord', '脊髓'],
  ['sciatic nerve', 'hip-leg-nerve', '坐骨神经'],
  ['vagus nerve', 'chest-gut-nerve', '迷走神经'],
  ['optic nerve', 'eye-vision-nerve', '视神经'],
  ['olfactory bulb', 'smell-nerve-bulb', '嗅球'],
  ['meninges', 'brain-cover-membrane', '脑膜'],
  ['myelin', 'nerve-fat-sheath', '髓鞘'],
  ['cochlea', 'ear-snail-spiral', '耳蜗'],
  ['eardrum', 'ear-sound-drum', '鼓膜', 'tympanic membrane'],
  ['iris', 'eye-color-ring', '虹膜'],
  ['eyelid', 'eye-skin-lid', '眼睑'],
  ['sclera', 'white-eye-coat', '巩膜'],
  ['eye lens', 'clear-eye-lens', '晶状体', 'lens of camera-type eye'],
  ['semicircular canal', 'ear-balance-loop', '半规管'],
  ['eustachian tube', 'ear-throat-tube', '咽鼓管'],
  ['vocal cord', 'voice-sound-fold', '声带'],

  // Circulatory & vascular structures
  ['carotid artery', 'neck-brain-artery', '颈动脉'],
  ['jugular vein', 'neck-brain-vein', '颈静脉'],
  ['coronary artery', 'heart-wall-artery', '冠状动脉'],
  ['vena cava', 'main-body-vein', '腔静脉'],
  ['pulmonary artery', 'lung-artery', '肺动脉'],
  ['pulmonary vein', 'lung-vein', '肺静脉'],
  ['renal artery', 'kidney-artery', '肾动脉'],
  ['hepatic portal vein', 'gut-liver-vein', '肝门静脉'],
  ['capillary', 'fine-blood-vessel', '毛细血管'],
  ['arteriole', 'small-artery', '小动脉'],
  ['venule', 'small-vein', '小静脉'],
  ['heart atrium', 'upper-heart-chamber', '心房', 'cardiac atrium'],
  ['heart ventricle', 'lower-heart-chamber', '心室', 'heart ventricle'],
  ['pericardium', 'heart-cover-sac', '心包'],
  ['pleura', 'lung-cover-membrane', '胸膜'],
  ['peritoneum', 'belly-cover-membrane', '腹膜'],

  // Skeleton, bones, joints, connective tissues, muscles
  ['femur', 'thigh-bone', '股骨'],
  ['tibia', 'main-shin-bone', '胫骨'],
  ['fibula', 'side-shin-bone', '腓骨'],
  ['humerus', 'upper-arm-bone', '肱骨'],
  ['radius', 'thumb-arm-bone', '桡骨', 'radius bone'],
  ['ulna', 'elbow-arm-bone', '尺骨'],
  ['clavicle', 'collar-shoulder-bone', '锁骨'],
  ['scapula', 'back-shoulder-blade', '肩胛骨'],
  ['sternum', 'front-chest-bone', '胸骨'],
  ['patella', 'front-knee-cap', '髌骨'],
  ['vertebra', 'spine-bone', '椎骨'],
  ['sacrum', 'lower-spine-wedge', '骶骨'],
  ['coccyx', 'tail-end-bone', '尾骨'],
  ['mandible', 'lower-jaw-bone', '下颌骨'],
  ['maxilla', 'upper-jaw-bone', '上颌骨'],
  ['ligament', 'bone-bind-band', '韧带'],
  ['meniscus', 'knee-cushion-cartilage', '半月板'],
  ['synovium', 'joint-fluid-membrane', '滑膜', 'synovial membrane'],
  ['epithelium', 'surface-tissue', '上皮'],
  ['endothelium', 'vessel-inner-layer', '内皮'],
  ['mucosa', 'wet-inner-membrane', '黏膜'],
  ['cortex', 'outer-layer', '皮质'],
  ['medulla', 'inner-core', '髓质'],
  ['hair follicle', 'hair-root-sac', '毛囊'],
  ['enamel', 'hard-tooth-coat', '牙釉质', 'enamel of tooth'],
  ['dentin', 'inner-tooth-bone', '牙本质'],
  ['hard palate', 'front-bone-palate', '硬腭'],
  ['soft palate', 'back-muscle-palate', '软腭'],
  ['nasal cavity', 'nose-air-cavity', '鼻腔'],
  ['paranasal sinus', 'skull-air-cavity', '鼻窦'],
  ['biceps', 'front-arm-muscle', '肱二头肌', 'biceps brachii'],
  ['triceps', 'back-arm-muscle', '肱三头肌', 'triceps brachii'],
  ['smooth muscle', 'smooth-organ-muscle', '平滑肌', 'smooth muscle tissue'],
  ['skeletal muscle', 'bone-move-muscle', '骨骼肌', 'skeletal muscle tissue'],
  ['cardiac muscle', 'heart-pump-muscle', '心肌', 'cardiac muscle tissue'],
]

// Tier 1: Curated major biological cell types (ALWAYS using `cell_biology`, NEVER `cell`)
// Tuple: [displayName, expression, zhFallback?, lookupAlias?]
const CURATED_CELLS: Array<[string, string, string?, string?]> = [
  ['cell', 'cell_biology', '细胞'],
  ['neuron', 'signal-nerve-cell_biology', '神经元'],
  ['erythrocyte', 'red-blood-cell_biology', '红细胞'],
  ['leukocyte', 'white-blood-cell_biology', '白细胞'],
  ['platelet', 'blood-seal-cell_biology', '血小板'],
  ['macrophage', 'large-eat-immune-cell_biology', '巨噬细胞'],
  ['neutrophil', 'fast-guard-blood-cell_biology', '中性粒细胞'],
  ['lymphocyte', 'lymph-immune-cell_biology', '淋巴细胞'],
  ['T cell', 'chest-immune-cell_biology', 'T细胞'],
  ['B cell', 'marrow-immune-cell_biology', 'B细胞'],
  ['natural killer cell', 'kill-guard-immune-cell_biology', '自然杀伤细胞'],
  ['monocyte', 'single-nucleus-immune-cell_biology', '单核细胞'],
  ['stem cell', 'origin-grow-cell_biology', '干细胞'],
  ['oocyte', 'female-egg-cell_biology', '卵母细胞'],
  ['sperm cell', 'male-sperm-cell_biology', '精子细胞', 'sperm'],
  ['astrocyte', 'star-brain-cell_biology', '星形胶质细胞'],
  ['oligodendrocyte', 'brain-sheath-nerve-cell_biology', '少突胶质细胞'],
  ['microglial cell', 'brain-immune-cell_biology', '小胶质细胞'],
  ['Schwann cell', 'outer-nerve-sheath-cell_biology', '施万细胞'],
  ['glial cell', 'nerve-support-cell_biology', '神经胶质细胞'],
  ['cardiomyocyte', 'heart-muscle-cell_biology', '心肌细胞', 'cardiac muscle cell'],
  ['hepatocyte', 'liver-cell_biology', '肝细胞'],
  ['osteoblast', 'bone-build-cell_biology', '成骨细胞'],
  ['osteoclast', 'bone-break-cell_biology', '破骨细胞'],
  ['osteocyte', 'mature-bone-cell_biology', '骨细胞'],
  ['chondrocyte', 'cartilage-cell_biology', '软骨细胞'],
  ['adipocyte', 'fat-store-cell_biology', '脂肪细胞'],
  ['melanocyte', 'dark-color-skin-cell_biology', '黑素细胞'],
  ['keratinocyte', 'tough-skin-cell_biology', '角质形成细胞'],
  ['fibroblast', 'fiber-build-cell_biology', '成纤维细胞'],
  ['endothelial cell', 'vessel-inner-cell_biology', '内皮细胞'],
  ['epithelial cell', 'surface-cover-cell_biology', '上皮细胞'],
  ['photoreceptor cell', 'light-sense-cell_biology', '光感受器细胞'],
  ['rod cell', 'dim-light-rod-cell_biology', '视杆细胞', 'retinal rod cell'],
  ['cone cell', 'color-light-cone-cell_biology', '视锥细胞', 'retinal cone cell'],
  ['hair cell', 'ear-sound-hair-cell_biology', '毛细胞', 'auditory hair cell'],
  ['mast cell', 'swell-guard-cell_biology', '肥大细胞'],
  ['basophil', 'base-grain-immune-cell_biology', '嗜碱性粒细胞'],
  ['eosinophil', 'acid-grain-immune-cell_biology', '嗜酸性粒细胞'],
  ['dendritic cell', 'branch-alert-immune-cell_biology', '树突状细胞'],
  ['plasma cell', 'shield-release-immune-cell_biology', '浆细胞'],
  ['beta cell', 'sugar-lower-gland-cell_biology', '胰岛B细胞', 'type B pancreatic cell'],
  ['alpha cell', 'sugar-raise-gland-cell_biology', '胰岛A细胞', 'glucagon secreting cell'],
  ['parietal cell', 'stomach-acid-cell_biology', '壁细胞'],
  ['goblet cell', 'wet-cup-gland-cell_biology', '杯状细胞'],
  ['ciliated cell', 'fine-hair-wave-cell_biology', '纤毛细胞'],
  ['smooth muscle cell', 'smooth-muscle-cell_biology', '平滑肌细胞'],
  ['skeletal muscle cell', 'skeleton-muscle-cell_biology', '骨骼肌细胞', 'cell of skeletal muscle'],
  ['germ cell', 'breed-seed-cell_biology', '生殖细胞'],
  ['zygote', 'prime-join-egg-cell_biology', '合子'],
  ['blastocyst', 'early-hollow-embryo-sphere', '囊胚'],
  ['trophoblast', 'outer-nourish-embryo-cell_biology', '滋养层细胞', 'trophoblast cell'],
  ['podocyte', 'kidney-foot-filter-cell_biology', '足细胞'],
  ['Kupffer cell', 'liver-eat-immune-cell_biology', '库普弗细胞'],
  ['Purkinje cell', 'back-brain-tree-cell_biology', '浦肯野细胞'],
  ['Purkinje myocyte', 'heart-beat-muscle-cell_biology', '浦肯野心肌细胞'],
  ['motor neuron', 'move-signal-nerve-cell_biology', '运动神经元'],
  ['sensory neuron', 'sense-signal-nerve-cell_biology', '感觉神经元'],
  ['interneuron', 'link-nerve-cell_biology', '中间神经元'],
  ['megakaryocyte', 'giant-marrow-nucleus-cell_biology', '巨核细胞'],
  ['pericyte', 'vessel-wrap-cell_biology', '周细胞'],
  ['enterocyte', 'intestine-absorb-cell_biology', '肠上皮细胞'],
  ['myoblast', 'young-muscle-cell_biology', '成肌细胞'],
  ['retinal ganglion cell', 'retina-send-nerve-cell_biology', '视网膜神经节细胞'],
  ['olfactory receptor cell', 'smell-sense-cell_biology', '嗅觉感受器细胞'],
  ['taste receptor cell', 'taste-sense-cell_biology', '味觉感受器细胞'],
  ['Merkel cell', 'skin-touch-sense-cell_biology', '默克尔细胞'],
  ['Langerhans cell', 'skin-guard-immune-cell_biology', '朗格汉斯细胞'],
  ['Leydig cell', 'male-hormone-cell_biology', '间质细胞'],
  ['Sertoli cell', 'sperm-nourish-cell_biology', '支持细胞'],
  ['granulosa cell', 'egg-nourish-cell_biology', '颗粒细胞'],
  ['acinar cell', 'gland-cluster-cell_biology', '腺泡细胞'],
  ['mesothelial cell', 'cavity-layer-cell_biology', '间皮细胞'],
  ['inner cell mass cell', 'embryo-core-cell_biology', '内细胞团细胞'],
]

// Anatomical & biological Latin/Greek/directional/structural dictionary -> verified seated base atoms.
// Every single target leaf is checked against `base.json` and `!PREPS_AND_FUNC` at startup!
const ANAT_DICT: Record<string, string[]> = {
  // Directional & positional
  anterior: ['front'],
  posterior: ['back'],
  dorsal: ['back'],
  ventral: ['belly'],
  superior: ['upper'],
  inferior: ['lower'],
  medial: ['inner'],
  median: ['middle'],
  lateral: ['side'],
  proximal: ['close'],
  distal: ['far'],
  cranial: ['skull'],
  caudal: ['tail'],
  rostral: ['front'],
  cephalic: ['head'],
  internal: ['inner'],
  external: ['outer'],
  interior: ['inner'],
  exterior: ['outer'],
  superficial: ['surface'],
  profundus: ['deep'],
  deep: ['deep'],
  central: ['center'],
  peripheral: ['outer'],
  apical: ['tip'],
  basal: ['base'],
  basilar: ['base'],
  marginal: ['edge'],
  terminal: ['end'],
  transverse: ['cross'],
  longitudinal: ['long'],
  horizontal: ['flat'],
  vertical: ['tall'],
  oblique: ['slant'],
  sagittal: ['middle'],
  coronal: ['crown'],
  axial: ['axis'],
  radial: ['ray'],
  left: ['left'],
  right: ['right_side'],
  upper: ['upper'],
  lower: ['lower'],
  front: ['front'],
  back: ['back'],
  middle: ['middle'],
  inner: ['inner'],
  outer: ['outer'],
  top: ['top'],
  bottom: ['bottom'],
  major: ['large'],
  minor: ['small'],
  greater: ['large'],
  lesser: ['small'],
  magna: ['large'],
  magnus: ['large'],
  parva: ['small'],
  parvus: ['small'],
  longus: ['long'],
  brevis: ['short'],
  latus: ['wide'],
  lata: ['wide'],
  rectus: ['straight'],
  ascending: ['rise'],
  descending: ['descend'],
  anteriorly: ['front'],
  posteriorly: ['back'],
  intermedia: ['middle'],
  intermediate: ['middle'],
  primary: ['main'],
  secondary: ['second'],
  tertiary: ['three'],
  accessory: ['extra'],
  principal: ['chief'],
  common: ['common'],
  true: ['true'],
  false: ['false'],
  paired: ['pair'],
  single: ['single'],
  double: ['two'],
  bilateral: ['pair'],

  // Numbers & ordinals
  first: ['one'],
  second: ['second'],
  third: ['three'],
  fourth: ['four'],
  fifth: ['five'],
  sixth: ['six'],
  seventh: ['seven'],
  eighth: ['eight'],
  ninth: ['nine'],
  tenth: ['ten'],
  eleventh: ['eleven'],
  twelfth: ['twelve'],
  '1': ['one'],
  '2': ['two'],
  '3': ['three'],
  '4': ['four'],
  '5': ['five'],
  '6': ['six'],
  '7': ['seven'],
  '8': ['eight'],
  '9': ['nine'],
  '10': ['ten'],
  '11': ['eleven'],
  '12': ['twelve'],
  i: ['one'],
  ii: ['two'],
  iii: ['three'],
  iv: ['four'],
  v: ['five'],
  vi: ['six'],
  vii: ['seven'],
  viii: ['eight'],
  ix: ['nine'],
  x: ['ten'],
  xi: ['eleven'],
  xii: ['twelve'],

  // Major organ & body-region adjectives and roots
  cardiac: ['heart'],
  coronary: ['heart'],
  pericardial: ['heart', 'sac'],
  pericardium: ['heart', 'sac'],
  myocardial: ['heart', 'muscle'],
  myocardium: ['heart', 'muscle'],
  endocardial: ['heart', 'inner'],
  endocardium: ['heart', 'inner'],
  epicardial: ['heart', 'outer'],
  epicardium: ['heart', 'outer'],
  atrial: ['heart', 'chamber'],
  atrium: ['upper', 'chamber'],
  ventricular: ['chamber'],
  ventricle: ['chamber'],
  aortic: ['main', 'artery'],
  aorta: ['main', 'artery'],
  hepatic: ['liver'],
  biliary: ['liver', 'fluid'],
  bile: ['liver', 'fluid'],
  gallbladder: ['liver', 'sac'],
  cystic: ['sac'],
  renal: ['kidney'],
  nephric: ['kidney'],
  metanephric: ['kidney'],
  mesonephric: ['early', 'kidney'],
  pronephric: ['early', 'kidney'],
  glomerular: ['kidney', 'filter'],
  glomerulus: ['kidney', 'filter'],
  nephron: ['kidney', 'unit'],
  ureteric: ['urine', 'tube'],
  ureteral: ['urine', 'tube'],
  ureter: ['urine', 'tube'],
  urethral: ['bladder', 'tube'],
  urethra: ['bladder', 'tube'],
  vesical: ['bladder'],
  urinary: ['urine'],
  pulmonary: ['lung'],
  respiratory: ['breath'],
  bronchial: ['lung', 'branch'],
  bronchus: ['lung', 'branch'],
  bronchiole: ['small', 'lung', 'tube'],
  bronchiolar: ['small', 'lung', 'tube'],
  alveolar: ['air', 'sac'],
  alveolus: ['air', 'sac'],
  tracheal: ['wind', 'pipe'],
  trachea: ['wind', 'pipe'],
  pleural: ['lung', 'membrane'],
  pleura: ['lung', 'membrane'],
  diaphragmatic: ['breath', 'muscle'],
  diaphragm: ['breath', 'muscle'],
  cerebral: ['brain'],
  cerebrum: ['upper', 'brain'],
  cerebellar: ['back', 'brain'],
  cerebellum: ['back', 'brain'],
  cortical: ['outer', 'layer'],
  cortex: ['outer', 'layer'],
  medullary: ['inner', 'core'],
  medulla: ['inner', 'core'],
  thalamic: ['sense', 'hub'],
  thalamus: ['sense', 'hub'],
  hypothalamic: ['hormone', 'brain'],
  hypothalamus: ['hormone', 'brain'],
  hippocampal: ['memory', 'brain'],
  hippocampus: ['memory', 'brain'],
  amygdaloid: ['emotion', 'brain'],
  amygdala: ['emotion', 'brain'],
  pontine: ['brain', 'bridge'],
  pons: ['brain', 'bridge'],
  midbrain: ['middle', 'brain'],
  forebrain: ['front', 'brain'],
  hindbrain: ['back', 'brain'],
  brainstem: ['brain', 'stem'],
  telencephalic: ['front', 'brain'],
  diencephalic: ['inner', 'brain'],
  mesencephalic: ['middle', 'brain'],
  rhombencephalic: ['back', 'brain'],
  spinal: ['spine'],
  vertebral: ['spine', 'bone'],
  vertebra: ['spine', 'bone'],
  meningeal: ['brain', 'membrane'],
  meninges: ['brain', 'membrane'],
  neural: ['nerve'],
  neuronal: ['nerve'],
  nervous: ['nerve'],
  axonal: ['nerve', 'cord'],
  axon: ['nerve', 'cord'],
  dendritic: ['branch'],
  synaptic: ['nerve', 'joint'],
  synapse: ['nerve', 'joint'],
  myelin: ['nerve', 'sheath'],
  myelinated: ['sheath'],
  unmyelinated: ['bare'],
  ganglion: ['nerve', 'knot'],
  ganglionic: ['nerve', 'knot'],
  plexus: ['nerve', 'web'],
  vagus: ['gut', 'nerve'],
  vagal: ['gut', 'nerve'],
  trigeminal: ['three', 'face', 'nerve'],
  sciatic: ['hip', 'nerve'],
  phrenic: ['breath', 'nerve'],
  sympathetic: ['alert', 'nerve'],
  parasympathetic: ['calm', 'nerve'],
  autonomic: ['self', 'nerve'],
  enteric: ['gut', 'nerve'],
  sensory: ['sense'],
  motor: ['motor'],
  afferent: ['enter'],
  efferent: ['exit'],
  optic: ['eye'],
  ocular: ['eye'],
  ophthalmic: ['eye'],
  orbital: ['eye', 'socket'],
  orbit: ['eye', 'socket'],
  retinal: ['retina'],
  corneal: ['cornea'],
  scleral: ['white', 'eye'],
  sclera: ['white', 'eye'],
  iris: ['eye', 'ring'],
  eyelid: ['eye', 'lid'],
  palpebral: ['eye', 'lid'],
  conjunctival: ['eye', 'membrane'],
  conjunctiva: ['eye', 'membrane'],
  lacrimal: ['tear_eye'],
  visual: ['vision'],
  auditory: ['hear'],
  acoustic: ['sound'],
  otic: ['ear'],
  aural: ['ear'],
  auricular: ['ear'],
  cochlear: ['ear', 'spiral'],
  cochlea: ['ear', 'spiral'],
  vestibular: ['balance', 'ear'],
  tympanic: ['ear', 'drum'],
  eustachian: ['ear', 'throat'],
  olfactory: ['smell'],
  nasal: ['nose'],
  rhinal: ['nose'],
  vomeronasal: ['nose', 'smell'],
  gustatory: ['taste'],
  oral: ['mouth'],
  buccal: ['cheek'],
  labial: ['lip'],
  lingual: ['tongue'],
  glossal: ['tongue'],
  sublingual: ['lower', 'tongue'],
  dental: ['tooth'],
  odontoid: ['tooth'],
  incisor: ['front', 'tooth'],
  canine: ['fang', 'tooth'],
  premolar: ['side', 'tooth'],
  molar: ['back', 'tooth'],
  enamel: ['tooth', 'coat'],
  dentin: ['tooth', 'bone'],
  gingival: ['gum_mouth'],
  gingiva: ['gum_mouth'],
  palatal: ['palate'],
  palatine: ['palate'],
  pharyngeal: ['throat'],
  pharynx: ['throat'],
  nasopharyngeal: ['nose', 'throat'],
  oropharyngeal: ['mouth', 'throat'],
  laryngeal: ['larynx'],
  esophageal: ['food', 'tube'],
  esophagus: ['food', 'tube'],
  gastric: ['stomach'],
  pyloric: ['stomach', 'exit'],
  pylorus: ['stomach', 'exit'],
  duodenal: ['upper', 'gut'],
  duodenum: ['upper', 'gut'],
  jejunal: ['middle', 'gut'],
  jejunum: ['middle', 'gut'],
  ileal: ['lower', 'gut'],
  ileum: ['lower', 'gut'],
  cecal: ['start', 'intestine'],
  cecum: ['start', 'intestine'],
  colonic: ['intestine'],
  colon: ['large', 'intestine'],
  rectal: ['end', 'gut'],
  rectum: ['end', 'gut'],
  anal: ['gut', 'exit'],
  anus: ['gut', 'exit'],
  anorectal: ['end', 'gut'],
  anorectum: ['end', 'gut'],
  intestinal: ['intestine'],
  digestive: ['digest'],
  mesenteric: ['gut', 'membrane'],
  mesentery: ['gut', 'membrane'],
  peritoneal: ['belly', 'membrane'],
  peritoneum: ['belly', 'membrane'],
  omental: ['belly', 'fold'],
  omentum: ['belly', 'fold'],
  pancreatic: ['digest', 'gland'],
  pancreas: ['digest', 'gland'],
  splenic: ['spleen'],
  thymic: ['chest', 'gland'],
  thymus: ['chest', 'gland'],
  thyroid: ['neck', 'gland'],
  thyroidal: ['neck', 'gland'],
  parathyroid: ['side', 'neck', 'gland'],
  adrenal: ['kidney', 'gland'],
  pituitary: ['brain', 'gland'],
  adenohypophysis: ['front', 'brain', 'gland'],
  neurohypophysis: ['back', 'brain', 'gland'],
  pineal: ['sleep', 'gland'],
  salivary: ['saliva'],
  parotid: ['ear', 'saliva', 'gland'],
  submandibular: ['jaw', 'saliva', 'gland'],
  sebaceous: ['oil', 'gland'],
  sudoriferous: ['sweat', 'gland'],
  mammary: ['milk', 'gland'],
  lactiferous: ['milk', 'duct'],
  endocrine: ['hormone', 'gland'],
  exocrine: ['duct', 'gland'],
  glandular: ['gland'],
  uterine: ['womb'],
  uterus: ['womb'],
  endometrial: ['womb', 'inner'],
  endometrium: ['womb', 'inner'],
  myometrial: ['womb', 'muscle'],
  myometrium: ['womb', 'muscle'],
  cervical: ['neck'],
  vaginal: ['vagina'],
  vulvar: ['vulva'],
  ovarian: ['egg', 'gland'],
  ovary: ['egg', 'gland'],
  oviduct: ['egg', 'tube'],
  fallopian: ['egg', 'tube'],
  testicular: ['testicle'],
  testis: ['testicle'],
  scrotal: ['testicle', 'sac'],
  scrotum: ['testicle', 'sac'],
  epididymal: ['sperm', 'coil'],
  epididymis: ['sperm', 'coil'],
  prostatic: ['male', 'gland'],
  prostate: ['male', 'gland'],
  penile: ['penis'],
  clitoral: ['female', 'sex'],
  clitoris: ['female', 'sex'],
  placental: ['womb', 'nourish'],
  placenta: ['womb', 'nourish'],
  umbilical: ['navel'],
  gonadal: ['sex', 'gland'],
  gonad: ['sex', 'gland'],
  genital: ['sex'],
  reproductive: ['breed'],
  cloacal: ['tail', 'exit'],
  cloaca: ['tail', 'exit'],

  // Skeleton, limbs, regions, muscles, vessels
  skeletal: ['skeleton'],
  osseous: ['bone'],
  osteal: ['bone'],
  endochondral: ['cartilage', 'bone'],
  intramembranous: ['membrane', 'bone'],
  periosteal: ['bone', 'cover'],
  periosteum: ['bone', 'cover'],
  endosteal: ['bone', 'inner'],
  cartilaginous: ['cartilage'],
  chondral: ['cartilage'],
  articular: ['joint'],
  synovial: ['joint', 'fluid'],
  ligament: ['bone', 'band'],
  ligamentous: ['bone', 'band'],
  tendinous: ['tendon'],
  muscular: ['muscle'],
  musculature: ['muscle'],
  fascial: ['muscle', 'sheet'],
  fascia: ['muscle', 'sheet'],
  aponeurosis: ['flat', 'tendon'],
  bursa: ['joint', 'sac'],
  meniscus: ['joint', 'pad'],
  epiphysis: ['bone', 'end'],
  epiphyseal: ['bone', 'end'],
  diaphysis: ['bone', 'shaft'],
  metaphysis: ['bone', 'neck'],
  ossicle: ['tiny', 'bone'],
  sesamoid: ['seed', 'bone'],
  frontal: ['front', 'skull'],
  parietal: ['wall'],
  occipital: ['back', 'skull'],
  temporal: ['temple_head'],
  sphenoid: ['wedge', 'skull'],
  ethmoid: ['sieve', 'skull'],
  zygomatic: ['cheek', 'bone'],
  maxillary: ['upper', 'jaw'],
  maxilla: ['upper', 'jaw'],
  mandibular: ['lower', 'jaw'],
  mandible: ['lower', 'jaw'],
  hyoid: ['throat', 'bone'],
  thoracic: ['chest'],
  costal: ['rib'],
  intercostal: ['rib', 'space'],
  sternal: ['chest', 'bone'],
  sternum: ['chest', 'bone'],
  pectoral: ['chest'],
  clavicular: ['collar', 'bone'],
  clavicle: ['collar', 'bone'],
  scapular: ['shoulder', 'blade'],
  scapula: ['shoulder', 'blade'],
  humeral: ['upper', 'arm'],
  humerus: ['upper', 'arm', 'bone'],
  ulnar: ['elbow', 'arm'],
  ulna: ['elbow', 'arm', 'bone'],
  brachial: ['arm'],
  antebrachial: ['lower', 'arm'],
  forearm: ['lower', 'arm'],
  forelimb: ['front', 'limb'],
  hindlimb: ['back', 'limb'],
  carpal: ['wrist'],
  carpus: ['wrist'],
  metacarpal: ['palm', 'bone'],
  manual: ['hand'],
  manus: ['hand'],
  palmar: ['palm'],
  digital: ['digit'],
  interdigital: ['digit', 'space'],
  phalanx: ['digit', 'bone'],
  phalangeal: ['digit', 'bone'],
  pollex: ['thumb'],
  abdominal: ['belly'],
  lumbar: ['waist'],
  pelvic: ['pelvis'],
  iliac: ['hip'],
  ilium: ['upper', 'hip', 'bone'],
  ischial: ['sit', 'hip'],
  ischium: ['sit', 'hip', 'bone'],
  pubic: ['front', 'pelvis'],
  pubis: ['front', 'pelvis', 'bone'],
  sacral: ['lower', 'spine'],
  sacrum: ['lower', 'spine', 'bone'],
  coccygeal: ['tail', 'bone'],
  coccyx: ['tail', 'bone'],
  gluteal: ['buttock'],
  inguinal: ['hip', 'fold'],
  perineal: ['pelvis', 'floor'],
  femoral: ['thigh'],
  femur: ['thigh', 'bone'],
  patellar: ['knee', 'cap'],
  patella: ['knee', 'cap'],
  popliteal: ['back', 'knee'],
  tibial: ['shin'],
  tibia: ['shin', 'bone'],
  fibular: ['side', 'shin'],
  fibula: ['side', 'shin', 'bone'],
  crural: ['lower', 'leg'],
  sural: ['calf_leg'],
  tarsal: ['ankle'],
  tarsus: ['ankle'],
  metatarsal: ['foot', 'arch', 'bone'],
  metapodial: ['palm', 'bone'],
  calcaneal: ['heel'],
  calcaneus: ['heel', 'bone'],
  talus: ['ankle', 'bone'],
  pedal: ['foot'],
  pes: ['foot'],
  plantar: ['sole'],
  hallux: ['big', 'toe'],
  facial: ['face'],
  dermal: ['skin'],
  cutaneous: ['skin'],
  epidermal: ['outer', 'skin'],
  epidermis: ['outer', 'skin'],
  dermis: ['inner', 'skin'],
  subcutaneous: ['deep', 'skin'],
  integument: ['skin', 'cover'],
  integumentary: ['skin', 'cover'],
  adipose: ['fat'],
  vascular: ['vessel'],
  vasculature: ['vessel'],
  microvascular: ['fine', 'vessel'],
  arterial: ['artery'],
  arteriole: ['small', 'artery'],
  venous: ['vein'],
  venule: ['small', 'vein'],
  capillary: ['fine', 'vessel'],
  carotid: ['neck', 'artery'],
  jugular: ['neck', 'vein'],
  subclavian: ['shoulder', 'vessel'],
  axillary: ['arm', 'pit'],
  celiac: ['belly', 'artery'],
  portal: ['portal'],
  lymphatic: ['lymph'],
  lymphoid: ['lymph'],
  myeloid: ['marrow'],
  hematopoietic: ['blood', 'make'],
  erythroid: ['red', 'blood'],
  blood: ['blood'],
  vascularized: ['vessel'],
  immune: ['immune'],
  tonsil: ['throat', 'node'],
  tonsillar: ['throat', 'node'],

  // Tissue, layer, cavity, structural nouns
  epithelium: ['surface', 'tissue'],
  epithelial: ['surface', 'tissue'],
  endothelium: ['vessel', 'layer'],
  endothelial: ['vessel', 'layer'],
  mesothelium: ['cavity', 'layer'],
  mesothelial: ['cavity', 'layer'],
  mucosa: ['wet', 'membrane'],
  mucosal: ['wet', 'membrane'],
  submucosa: ['deep', 'membrane'],
  submucosal: ['deep', 'membrane'],
  serosa: ['outer', 'membrane'],
  serosal: ['outer', 'membrane'],
  adventitia: ['outer', 'coat'],
  muscularis: ['muscle', 'layer'],
  lamina: ['thin', 'layer'],
  stratum: ['layer'],
  mesenchyme: ['embryo', 'mesh'],
  mesenchymal: ['embryo', 'mesh'],
  mesoderm: ['middle', 'embryo', 'layer'],
  ectoderm: ['outer', 'embryo', 'layer'],
  endoderm: ['inner', 'embryo', 'layer'],
  connective: ['bind'],
  stroma: ['support', 'mesh'],
  stromal: ['support', 'mesh'],
  parenchyma: ['work', 'tissue'],
  interstitial: ['gap'],
  lobe: ['part'],
  lobule: ['small', 'part'],
  lobular: ['part'],
  sinus: ['hollow'],
  lumen: ['inner', 'space'],
  luminal: ['inner', 'space'],
  foramen: ['bone', 'hole'],
  sulcus: ['groove'],
  gyrus: ['brain', 'ridge'],
  fossa: ['pit'],
  fissure: ['slit'],
  septum: ['wall'],
  septal: ['wall'],
  commissure: ['bridge'],
  chiasm: ['cross'],
  peduncle: ['stalk'],
  tract: ['path'],
  fasciculus: ['bundle'],
  funiculus: ['cord'],
  ramus: ['branch'],
  tubercle: ['bump'],
  tuberosity: ['bump'],
  condyle: ['joint', 'knob'],
  epicondyle: ['side', 'knob'],
  trochanter: ['thigh', 'knob'],
  malleolus: ['ankle', 'knob'],
  facet: ['flat', 'face'],
  process: ['spur'],
  suture: ['seam'],
  fontanelle: ['soft', 'skull', 'gap'],
  capsule: ['shell'],
  capsular: ['shell'],
  follicle: ['sac'],
  follicular: ['sac'],
  tubule: ['small', 'tube'],
  tubular: ['tube'],
  ductule: ['small', 'duct'],
  acinus: ['cluster'],
  acinar: ['cluster'],
  islet: ['island'],
  papilla: ['bump'],
  papillary: ['bump'],
  villus: ['finger', 'fold'],
  crypt: ['pit'],
  corpuscle: ['small', 'body'],
  nodule: ['small', 'node'],
  vesicle: ['bubble'],
  vacuole: ['bubble'],
  sphincter: ['ring', 'muscle'],
  orifice: ['exit'],
  ostium: ['mouth'],
  meatus: ['passage'],
  vestibule: ['enter', 'space'],
  ampulla: ['wide', 'sac'],
  infundibulum: ['funnel'],
  isthmus: ['narrow', 'neck'],
  fundus: ['base', 'dome'],
  hilum: ['enter', 'pit'],
  pouch: ['pocket'],
  sac: ['sac'],
  cavity: ['cavity'],
  chamber: ['chamber'],
  canal: ['canal'],
  channel: ['channel'],
  tube: ['tube'],
  duct: ['duct'],
  valve: ['valve'],
  membrane: ['membrane'],
  sheath: ['sheath'],
  wall: ['wall'],
  layer: ['layer'],
  plate: ['plate'],
  disc: ['disk'],
  disk: ['disk'],
  arch: ['arch'],
  crest: ['crest'],
  ridge: ['ridge'],
  groove: ['groove'],
  fold: ['fold'],
  notch: ['notch'],
  horn: ['horn'],
  root: ['root'],
  stem: ['stem'],
  trunk: ['trunk'],
  branch: ['branch'],
  cord: ['cord'],
  fiber: ['fiber'],
  band: ['band'],
  ring: ['ring'],
  loop: ['loop'],
  pad: ['pad'],
  bulb: ['bulb'],
  node: ['node'],
  knot: ['knot'],
  bundle: ['bundle'],
  cluster: ['cluster'],
  tuft: ['brush'],
  cone: ['cone'],
  rod: ['rod'],
  pillar: ['pillar'],
  column: ['column'],
  beam: ['beam'],
  zone: ['zone'],
  region: ['region'],
  area: ['area'],
  space: ['space'],
  segment: ['segment'],
  somite: ['embryo', 'segment'],
  myotome: ['embryo', 'muscle'],
  rhombomere: ['back', 'brain', 'segment'],
  placode: ['sense', 'plate'],
  junction: ['joint'],
  appendage: ['limb'],
  fin: ['fin'],
  wing: ['wing'],
  tail: ['tail'],
  scale: ['scale'],
  feather: ['feather'],
  claw: ['claw'],
  hoof: ['hoof'],
  beak: ['beak'],
  snout: ['snout'],
  whisker: ['whisker'],
  embryonic: ['embryo'],
  fetal: ['embryo'],
  larval: ['young'],
  adult: ['adult'],
  male: ['male'],
  female: ['female'],
  white: ['white'],
  gray: ['gray'],
  grey: ['gray'],
  red: ['red'],
  black: ['black'],
  brown: ['brown'],
  yellow: ['yellow'],
  blue: ['blue'],
  green: ['green'],
  dark: ['dark'],
  pale: ['pale'],
  clear: ['clear'],
  smooth: ['smooth'],
  rough: ['rough'],
  hard: ['hard'],
  soft: ['soft'],
  dense: ['dense'],
  loose: ['loose'],
  thin: ['thin'],
  thick: ['thick'],
  flat: ['flat'],
  round: ['round'],
  hollow: ['hollow'],
  solid: ['solid'],
  elastic: ['elastic'],
  fibrous: ['fiber'],
  spongy: ['sponge'],
  cancellous: ['sponge'],
  compact: ['dense'],
  striated: ['stripe'],
  ciliated: ['hair'],
  multiciliated: ['hair'],
  squamous: ['flat'],
  cuboidal: ['cube'],
  columnar: ['column'],
  transitional: ['shift'],
  stratified: ['layer'],
  simple: ['simple'],
  serous: ['clear', 'fluid'],
  mucous: ['wet', 'gel'],
  mucus: ['wet', 'gel'],
  secretory: ['release'],
  secreting: ['release'],
  absorptive: ['absorb'],
  collecting: ['gather'],
  intercalated: ['insert'],
  resident: ['local'],
  circulating: ['flow'],
  migratory: ['move'],
  activated: ['active'],
  resting: ['quiet'],
  naive: ['new'],
  memory: ['memory'],
  effector: ['act'],
  regulatory: ['rule'],
  helper: ['help'],
  killer: ['kill'],
  cytotoxic: ['kill'],
  phagocytic: ['eat'],
  innate: ['native'],
  adaptive: ['learn'],
  immature: ['young'],
  mature: ['mature'],
  early: ['early'],
  late: ['late'],
  proliferating: ['grow'],
  cycling: ['cycle'],
  dividing: ['divide'],
  differentiating: ['special'],
  supporting: ['support'],
  structural: ['structure'],
  contractile: ['contract'],
  conducting: ['lead'],
  projecting: ['project'],
  projection: ['project'],
  spiny: ['thorn'],
  aspiny: ['smooth'],
  pyramidal: ['triangle'],
  stellate: ['star'],
  bipolar: ['two', 'pole_axis'],
  unipolar: ['one', 'pole_axis'],
  multipolar: ['many', 'pole_axis'],
  granule: ['grain'],
  granular: ['grain'],
  basket: ['basket'],
  amacrine: ['short', 'nerve'],
  reticular: ['net'],
  chromaffin: ['hormone', 'grain'],
  myoepithelial: ['muscle', 'surface'],
  enteroendocrine: ['gut', 'hormone'],
  neuroendocrine: ['nerve', 'hormone'],
  chemoreceptor: ['smell', 'sense', 'nerve'],
  mechanoreceptor: ['touch', 'sense', 'nerve'],
  thermoreceptor: ['heat', 'sense', 'nerve'],
  nociceptor: ['pain', 'sense', 'nerve'],
  photoreceptor: ['light', 'sense', 'nerve'],
  baroreceptor: ['press', 'sense', 'nerve'],
  receptor: ['sense'],
  cholinergic: ['signal'],
  dopaminergic: ['reward', 'signal'],
  serotonergic: ['mood', 'signal'],
  adrenergic: ['alert', 'signal'],
  gabaergic: ['calm', 'signal'],
  glutamatergic: ['spark', 'signal'],
  peptidergic: ['protein', 'signal'],
  peptic: ['digest'],
  insulin: ['sugar', 'hormone'],
  glucagon: ['sugar', 'raise'],
  somatostatin: ['stop', 'hormone'],
  histamine: ['swell', 'signal'],
  melanin: ['dark', 'color'],
  keratin: ['tough', 'skin'],
  collagen: ['bind', 'fiber'],
  lipid: ['fat'],
  fat: ['fat'],
  oil: ['oil'],
  milk: ['milk'],
  acid: ['acid'],
  salt: ['salt'],
  water: ['water'],
  air: ['air'],
  gas: ['gas'],
  sound: ['sound'],
  light: ['light'],
  pigment: ['color'],
  pigmented: ['color'],
  oxygen: ['oxygen'],
  iron: ['iron'],
  calcium: ['lime'],
  hormone: ['hormone'],
  enzyme: ['spark', 'protein'],
  antibody: ['immune', 'shield'],
  antigen: ['foreign', 'mark'],
  platelet: ['blood', 'seal'],
  progenitor: ['parent'],
  precursor: ['early'],
  germ: ['breed'],
  somatic: ['body'],
  glial: ['nerve', 'support'],
  neuroblast: ['young', 'nerve'],
  glioblast: ['young', 'support'],
  myoblast: ['young', 'muscle'],
  myocyte: ['muscle'],
  cardiomyocyte: ['heart', 'muscle'],
  osteoblast: ['bone', 'build'],
  osteoclast: ['bone', 'break'],
  osteocyte: ['bone'],
  chondroblast: ['young', 'cartilage'],
  chondrocyte: ['cartilage'],
  adipocyte: ['fat'],
  melanocyte: ['dark', 'color'],
  keratinocyte: ['tough', 'skin'],
  fibroblast: ['fiber', 'build'],
  fibrocyte: ['fiber'],
  macrophage: ['eat', 'immune'],
  monocyte: ['single', 'immune'],
  lymphocyte: ['lymph', 'immune'],
  thymocyte: ['chest', 'immune'],
  leukocyte: ['white', 'blood'],
  erythrocyte: ['red', 'blood'],
  erythroblast: ['young', 'red', 'blood'],
  granulocyte: ['grain', 'immune'],
  neutrophil: ['fast', 'immune'],
  basophil: ['base', 'immune'],
  eosinophil: ['acid', 'immune'],
  mast: ['swell', 'guard'],
  megakaryocyte: ['giant', 'marrow'],
  hepatocyte: ['liver'],
  enterocyte: ['intestine'],
  podocyte: ['kidney', 'foot'],
  trophoblast: ['embryo', 'nourish'],
  astrocyte: ['star', 'brain'],
  oligodendrocyte: ['brain', 'sheath'],
  microglia: ['brain', 'immune'],
  microglial: ['brain', 'immune'],
  schwann: ['nerve', 'sheath'],
  purkinje: ['tree', 'brain'],
  kupffer: ['liver', 'immune'],
  langerhans: ['skin', 'immune'],
  merkel: ['skin', 'touch'],
  leydig: ['male', 'hormone'],
  sertoli: ['sperm', 'support'],
  granulosa: ['egg', 'support'],
  paneth: ['gut', 'guard'],
  goblet: ['wet', 'cup'],
  brush: ['brush'],
  chief: ['chief'],
  pericyte: ['vessel', 'wrap'],
  tanycyte: ['brain', 'stretch'],
  pneumocyte: ['lung', 'air'],
  cholangiocyte: ['liver', 'duct'],
  urothelial: ['urine', 'layer'],
  ameloblast: ['tooth', 'coat'],
  odontoblast: ['tooth', 'build'],
  oocyte: ['egg'],
  spermatocyte: ['sperm'],
  spermatid: ['young', 'sperm'],
  spermatogonium: ['origin', 'sperm'],
  oogonium: ['origin', 'egg'],
  neuron: ['nerve'],
  interneuron: ['link', 'nerve'],
  plasmacytoid: ['shield'],
  atrioventricular: ['heart', 'valve'],
  sinoatrial: ['heart', 'beat'],
  internodal: ['node', 'link'],
  myenteric: ['gut', 'muscle'],
  intraepithelial: ['inner', 'surface'],
  epibranchial: ['breath', 'arch'],
  pars: ['part'],
  zona: ['zone'],
  substantia: ['matter'],
  nucleus: ['nucleus'],
  matter: ['matter'],
  cell: ['cell_biology'],
  cells: ['cell_biology'],
  body: ['body'],
  organ: ['organ'],
  tissue: ['tissue'],
  system: ['system'],
  structure: ['structure'],
  element: ['part'],
  complex: ['complex'],
}

// Cell-specific concise root overrides so cell expressions stay lossless within 2..4 leaves
// (e.g. "epithelial cell" is `surface-cell_biology`, not `surface-tissue-cell_biology`)
const CELL_DICT: Record<string, string[]> = {
  epithelial: ['surface'],
  endothelial: ['vessel', 'inner'],
  mesothelial: ['cavity', 'inner'],
  myeloblast: ['young', 'marrow'],
  monoblast: ['young', 'immune'],
  lymphoblast: ['young', 'lymph'],
  megakaryoblast: ['giant', 'marrow'],
  ependymal: ['brain', 'cavity'],
  cementoblast: ['tooth', 'root', 'build'],
  cementocyte: ['tooth', 'root'],
  odontocyte: ['tooth', 'bone'],
  phagocyte: ['eat', 'immune'],
  mononuclear: ['single', 'nucleus'],
  luteal: ['yellow', 'egg'],
  apocrine: ['tip', 'release'],
  merocrine: ['clear', 'release'],
  holocrine: ['whole', 'release'],
  macroglial: ['large', 'support'],
  ectodermal: ['outer', 'embryo'],
  mesodermal: ['middle', 'embryo'],
  endodermal: ['inner', 'embryo'],
  neurectodermal: ['nerve', 'embryo'],
  peridermal: ['embryo', 'skin'],
  totipotent: ['whole', 'grow'],
  pluripotent: ['many', 'grow'],
  multipotent: ['several', 'grow'],
  unipotent: ['one', 'grow'],
  peptide: ['protein'],
  steroid: ['fat', 'hormone'],
  surfactant: ['lung', 'soap'],
  oogonial: ['origin', 'egg'],
  spermatogonial: ['origin', 'sperm'],
  branched: ['branch'],
  neutrophilic: ['fast', 'immune'],
  eosinophilic: ['acid', 'immune'],
  basophilic: ['base', 'immune'],
  cholinergic: ['send', 'signal'],
}

// Irregular & regular plural normalizer for anatomical/cellular English words
const PLURAL_IRREG: Record<string, string> = {
  arteries: 'artery',
  cavities: 'cavity',
  phalanges: 'phalanx',
  vertebrae: 'vertebra',
  ganglia: 'ganglion',
  nuclei: 'nucleus',
  alveoli: 'alveolus',
  bronchi: 'bronchus',
  villi: 'villus',
  acini: 'acinus',
  rami: 'ramus',
  gyri: 'gyrus',
  sulci: 'sulcus',
  fossae: 'fossa',
  laminae: 'lamina',
  menisci: 'meniscus',
  foramina: 'foramen',
  strata: 'stratum',
  sinuses: 'sinus',
  plexuses: 'plexus',
  processes: 'process',
  branches: 'branch',
  arches: 'arch',
  pouches: 'pouch',
  teeth: 'tooth',
  feet: 'foot',
  testes: 'testis',
  ovaries: 'ovary',
  capillaries: 'capillary',
  cilia: 'ciliated',
  bodies: 'body',
  valves: 'valve',
  nerves: 'nerve',
  veins: 'vein',
  bones: 'bone',
  muscles: 'muscle',
  glands: 'gland',
  ducts: 'duct',
  nodes: 'node',
  lobes: 'lobe',
  digits: 'digit',
  ribs: 'rib',
  membranes: 'membrane',
  cartilages: 'cartilage',
  ligaments: 'ligament',
  tendons: 'tendon',
  follicles: 'follicle',
  tubules: 'tubule',
  vessels: 'vessel',
  tissues: 'tissue',
  organs: 'organ',
  layers: 'layer',
  plates: 'plate',
  crests: 'crest',
  grooves: 'groove',
  ridges: 'ridge',
  folds: 'fold',
  canals: 'canal',
  tracts: 'tract',
  roots: 'root',
  horns: 'horn',
  wings: 'wing',
  fins: 'fin',
  rays: 'ray',
  scales: 'scale',
  feathers: 'feather',
  hairs: 'hair',
  fibers: 'fiber',
  cords: 'cord',
  chambers: 'chamber',
  sacs: 'sac',
  cells: 'cell',
  neurons: 'neuron',
  interneurons: 'interneuron',
  astrocytes: 'astrocyte',
  macrophages: 'macrophage',
  fibroblasts: 'fibroblast',
  lymphocytes: 'lymphocyte',
}

function normalizeToken(t: string): string {
  if (PLURAL_IRREG[t]) return PLURAL_IRREG[t]
  if (t.length > 4 && t.endsWith('s') && !t.endsWith('us') && !t.endsWith('is') && !t.endsWith('ss')) {
    return t.slice(0, -1)
  }
  return t
}

function csvCell(s: string): string {
  const v = s ?? ''
  if (v.includes(',') || v.includes('"') || v.includes('\n')) {
    return '"' + v.replace(/"/g, '""') + '"'
  }
  return v
}

function collapseLeaves(raw: string[], maxLen = 4, keepEnd?: string): string[] | null {
  const out: string[] = []
  for (const w of raw) {
    if (!w || PREPS_AND_FUNC.has(w)) continue
    if (out[out.length - 1] === w) continue
    if (out.includes(w)) continue
    out.push(w)
  }
  if (keepEnd) {
    const idx = out.indexOf(keepEnd)
    if (idx >= 0) out.splice(idx, 1)
    out.push(keepEnd)
  }
  if (out.length > maxLen) return null
  return out
}

function decodeToken(
  rawTok: string,
  seated: Set<string>,
  aliasMap: Map<string, string>,
  extraDict?: Record<string, string[]>,
): string[] | null {
  const t = normalizeToken(rawTok)
  if (!t || STOP_GLUE.has(t)) return []
  if (extraDict?.[t]) return extraDict[t]
  if (extraDict?.[rawTok]) return extraDict[rawTok]
  if (ANAT_DICT[t]) return ANAT_DICT[t]
  if (ANAT_DICT[rawTok]) return ANAT_DICT[rawTok]
  // Never map spatial "right" or artifact "cell" directly to seated
  if (t === 'right') return ['right_side']
  if (t === 'cell') return ['cell_biology']
  if (t === 'temple') return ['temple_head']
  if (t === 'gum') return ['gum_mouth']
  if (t === 'tear') return ['tear_eye']
  if (t === 'calf') return ['calf_leg']
  const aliased = aliasMap.get(t) || aliasMap.get(rawTok)
  if (aliased && seated.has(aliased) && !PREPS_AND_FUNC.has(aliased)) {
    return [aliased]
  }
  if (seated.has(t) && !PREPS_AND_FUNC.has(t)) {
    return [t]
  }
  if (seated.has(rawTok) && !PREPS_AND_FUNC.has(rawTok)) {
    return [rawTok]
  }
  return null
}

// Skip vague, developmental-boilerplate, or non-structural labels in Uberon
const ANAT_SKIP_RE = /\b(obsolete|deprecated|unnamed|unknown|unspecified|undifferentiated|stage|cycle|primordium|anlage|anlagen|condensation|presumptive|future|brodmann|sensu|plus|and|or|set|group|collection|entire|portion|subdivision|anatomical entity|continuant|occurrent|multicellular|organism|metazoa|bilateria|chordata|vertebrata|gnathostomata|tetrapoda|amniota|mammalia|eutheria|insect|arthropod|mollusk|echinoderm|larva|pupa|embryo stage|post-embryonic|ca1|ca2|ca3|ca4)\b/i

function synthesizeAnatomy(
  rec: NormRecord,
  seated: Set<string>,
  aliasMap: Map<string, string>,
  claimed: Set<string>,
): { leaves: string[]; source: string } | null {
  const enRaw = (rec.names?.en || '').trim()
  if (!enRaw || enRaw.length > 72) return null
  if (enRaw.includes('(') || enRaw.includes(',') || enRaw.includes('/') || enRaw.includes(':')) return null
  if (ANAT_SKIP_RE.test(enRaw)) return null

  const en = enRaw.toLowerCase().replace(/[^a-z0-9\s\-]/g, ' ').replace(/\s+/g, ' ').trim()
  if (!en) return null

  // Split on " of " and reverse prepositional clauses so English "X of Y" becomes head-final "Y X"
  const clauses = en.split(/\bof\b/).map(c => c.trim()).filter(Boolean)
  if (clauses.length === 0 || clauses.length > 3) return null
  const orderedClauses = clauses.length > 1 ? [...clauses].reverse() : clauses

  const decoded: string[] = []
  let substantiveCount = 0
  for (const clause of orderedClauses) {
    const toks = clause.split(/[\s\-]+/).filter(Boolean)
    for (const tok of toks) {
      if (STOP_GLUE.has(tok)) continue
      if (PREPS_AND_FUNC.has(tok)) return null
      const atoms = decodeToken(tok, seated, aliasMap)
      if (!atoms) return null
      if (atoms.length > 0) {
        substantiveCount++
        decoded.push(...atoms)
      }
    }
  }

  if (substantiveCount < 2) return null
  const leaves = collapseLeaves(decoded, 4)
  if (!leaves || leaves.length < 2 || leaves.length > 4) return null
  if (leaves.some(l => !seated.has(l) || PREPS_AND_FUNC.has(l))) return null

  const expr = leaves.join('-')
  if (claimed.has(expr)) return null
  return { leaves, source: 'anat-synth' }
}

// Skip species-specific, CD-marker-soup, experimental, eponym-ambiguous, or vague CL labels
const CELL_SKIP_STRICT_RE = /\b(obsolete|deprecated|unnamed|unknown|unspecified|unclassified|undifferentiated|sensu|mmus|homo|sapiens|human|mouse|rat|primate|monkey|zebrafish|drosophila|insect|cultured|line|expressing|positive|negative|dim|bright|non|and|or|plus|cd\d+[a-z]*|lamp5|sst|vip|pvalb|kit|igg|igm|iga|ige|th1|th2|th17|th9|treg|il\d+|ifn|tnf|ccr\d+|cxcr\d+|l2|l3|l4|l5|l6|d1|d2|msn|str|nt|te|nn|henle|bergmann|muller|cajal|betz|clara|purkinje|type\s+[a-z0-9]|class\s+[a-z0-9]|group\s+[a-z0-9]|stage|phase)\b/i

function synthesizeCell(
  rec: NormRecord,
  seated: Set<string>,
  aliasMap: Map<string, string>,
  claimed: Set<string>,
): { leaves: string[]; source: string } | null {
  const enRaw = (rec.names?.en || '').trim()
  if (!enRaw || enRaw.length > 72) return null
  if (enRaw.includes('(') || enRaw.includes(',') || enRaw.includes('/') || enRaw.includes(':')) return null
  if (CELL_SKIP_STRICT_RE.test(enRaw)) return null

  const en = enRaw.toLowerCase().replace(/[^a-z0-9\s\-]/g, ' ').replace(/\s+/g, ' ').trim()
  if (!en) return null

  // Reverse "X of Y" clauses so "epithelial cell of lung" -> [lung, epithelial, cell]
  const clauses = en.split(/\bof\b/).map(c => c.trim()).filter(Boolean)
  if (clauses.length === 0 || clauses.length > 3) return null
  const orderedClauses = clauses.length > 1 ? [...clauses].reverse() : clauses

  const decoded: string[] = []
  let substantiveCount = 0
  for (const clause of orderedClauses) {
    const toks = clause.split(/[\s\-]+/).filter(Boolean)
    for (const tok of toks) {
      if (STOP_GLUE.has(tok) || tok === 'cell' || tok === 'cells') continue
      if (PREPS_AND_FUNC.has(tok)) return null
      const atoms = decodeToken(tok, seated, aliasMap, CELL_DICT)
      if (!atoms) return null
      if (atoms.length > 0) {
        substantiveCount++
        decoded.push(...atoms)
      }
    }
  }

  if (substantiveCount < 1) return null
  const leaves = collapseLeaves([...decoded, 'cell_biology'], 4, 'cell_biology')
  if (!leaves || leaves.length < 2 || leaves.length > 4) return null
  if (leaves[leaves.length - 1] !== 'cell_biology') return null
  if (leaves.some(l => !seated.has(l) || PREPS_AND_FUNC.has(l))) return null

  const expr = leaves.join('-')
  if (claimed.has(expr)) return null
  return { leaves, source: 'cell-synth' }
}

function main() {
  const baseJson: WordEntry[] = JSON.parse(readFileSync(join(WORD, 'base.json'), 'utf8'))
  const seated = new Set(baseJson.map(e => e.name))
  const codeByName = new Map(baseJson.map(e => [e.name, e.code]))

  const aliasJson: AliasEntry[] = JSON.parse(readFileSync(join(WORD, 'alias.json'), 'utf8'))
  const aliasMap = new Map<string, string>()
  for (const a of aliasJson) {
    if (
      (a.category === 'science' || a.category === 'synonym' || a.category === 'pos_form') &&
      seated.has(a.target) &&
      !PREPS_AND_FUNC.has(a.target)
    ) {
      aliasMap.set(a.alias.toLowerCase(), a.target)
    }
  }

  // Fail-closed verification of ANAT_DICT and CELL_DICT against base.json on startup
  for (const [dictName, dict] of [['ANAT_DICT', ANAT_DICT], ['CELL_DICT', CELL_DICT]] as const) {
    for (const [key, atoms] of Object.entries(dict)) {
      for (const atom of atoms) {
        if (!seated.has(atom)) {
          throw new Error(`${dictName}["${key}"] references unseated base atom "${atom}"`)
        }
        if (PREPS_AND_FUNC.has(atom)) {
          throw new Error(`${dictName}["${key}"] references preposition/function word "${atom}"`)
        }
      }
    }
  }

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

  // Load normalized NAS JSONs
  const anatomyPath = join(NORM_DIR, 'anatomy.json')
  const cellsPath = join(NORM_DIR, 'cells.json')
  const allAnat: NormRecord[] = existsSync(anatomyPath) ? JSON.parse(readFileSync(anatomyPath, 'utf8')) : []
  const allCells: NormRecord[] = existsSync(cellsPath) ? JSON.parse(readFileSync(cellsPath, 'utf8')) : []

  const uberonRecords = allAnat.filter(r => r.id.startsWith('UBERON:'))
  const clRecords = allCells.filter(r => r.id.startsWith('CL:'))

  const uberonByEn = new Map<string, NormRecord>()
  const uberonByAlias = new Map<string, NormRecord>()
  for (const r of uberonRecords) {
    const k = (r.names?.en || '').toLowerCase().trim()
    if (k && !uberonByEn.has(k)) uberonByEn.set(k, r)
    for (const al of (r.aliases?.en || [])) {
      const ak = al.toLowerCase().trim()
      if (ak && !uberonByAlias.has(ak)) uberonByAlias.set(ak, r)
    }
  }

  const clByEn = new Map<string, NormRecord>()
  const clByAlias = new Map<string, NormRecord>()
  for (const r of clRecords) {
    const k = (r.names?.en || '').toLowerCase().trim()
    if (k && !clByEn.has(k)) clByEn.set(k, r)
    for (const al of (r.aliases?.en || [])) {
      const ak = al.toLowerCase().trim()
      if (ak && !clByAlias.has(ak)) clByAlias.set(ak, r)
    }
  }

  // ---- 1. Compile Anatomy (UBERON) ----
  type AnatomyOut = {
    uberon_id: string
    name: string
    chinese: string
    russian: string
    arabic: string
    expression: string
    code: string
    source: string
  }
  const anatomyRows: AnatomyOut[] = []
  const seenAnatomyName = new Set<string>()
  const seenUberonId = new Set<string>()

  // Tier 1: Curated major anatomy
  for (const [name, expr, zhFallback, lookupAlias] of CURATED_ANATOMY) {
    const allow1 = expr.split('-').length === 1 && seated.has(expr)
    const leaves = validateExpr(name, expr, allow1)
    claimed.add(expr)
    const k = name.toLowerCase()
    const alt = lookupAlias ? lookupAlias.toLowerCase() : ''
    const hit =
      uberonByEn.get(k) ||
      (alt ? uberonByEn.get(alt) : undefined) ||
      uberonByAlias.get(k) ||
      (alt ? uberonByAlias.get(alt) : undefined)
    seenAnatomyName.add(k)
    if (alt) seenAnatomyName.add(alt)
    if (hit) {
      seenAnatomyName.add((hit.names?.en || '').toLowerCase().trim())
      seenUberonId.add(hit.id)
    }
    anatomyRows.push({
      uberon_id: hit?.id || '',
      name,
      chinese: hit?.names?.zh || zhFallback || '',
      russian: hit?.names?.ru || '',
      arabic: hit?.names?.ar || '',
      expression: expr,
      code: leaves.map(l => codeByName.get(l)!).join('-'),
      source: 'curated',
    })
  }

  // Tier 2: Compositional synthesis across UBERON (prioritize multilingual + concise names)
  const sortedUberon = [...uberonRecords].sort((a, b) => {
    const sa = (a.names?.zh ? 20 : 0) + (a.names?.ru ? 5 : 0) - ((a.names?.en || '').split(/\s+/).length)
    const sb = (b.names?.zh ? 20 : 0) + (b.names?.ru ? 5 : 0) - ((b.names?.en || '').split(/\s+/).length)
    return sb - sa || (a.names?.en || '').localeCompare(b.names?.en || '')
  })

  for (const rec of sortedUberon) {
    const name = (rec.names?.en || '').trim()
    const k = name.toLowerCase()
    if (!name || seenAnatomyName.has(k) || seenUberonId.has(rec.id)) continue
    const syn = synthesizeAnatomy(rec, seated, aliasMap, claimed)
    if (!syn) continue
    const expr = syn.leaves.join('-')
    validateExpr(name, expr, false)
    claimed.add(expr)
    seenAnatomyName.add(k)
    seenUberonId.add(rec.id)
    anatomyRows.push({
      uberon_id: rec.id,
      name,
      chinese: rec.names?.zh || '',
      russian: rec.names?.ru || '',
      arabic: rec.names?.ar || '',
      expression: expr,
      code: syn.leaves.map(l => codeByName.get(l)!).join('-'),
      source: syn.source,
    })
  }

  // ---- 2. Compile Biological Cells (CL) ----
  type CellOut = {
    cl_id: string
    name: string
    chinese: string
    russian: string
    arabic: string
    expression: string
    code: string
    source: string
  }
  const cellRows: CellOut[] = []
  const seenCellName = new Set<string>()
  const seenClId = new Set<string>()

  // Tier 1: Curated major cell types
  for (const [name, expr, zhFallback, lookupAlias] of CURATED_CELLS) {
    const allow1 = expr.split('-').length === 1 && seated.has(expr)
    const leaves = validateExpr(name, expr, allow1)
    claimed.add(expr)
    const k = name.toLowerCase()
    const alt = lookupAlias ? lookupAlias.toLowerCase() : ''
    const hit =
      clByEn.get(k) ||
      (alt ? clByEn.get(alt) : undefined) ||
      clByAlias.get(k) ||
      (alt ? clByAlias.get(alt) : undefined) ||
      uberonByEn.get(k)
    seenCellName.add(k)
    if (alt) seenCellName.add(alt)
    if (hit) {
      seenCellName.add((hit.names?.en || '').toLowerCase().trim())
      seenClId.add(hit.id)
    }
    cellRows.push({
      cl_id: hit?.id || '',
      name,
      chinese: hit?.names?.zh || zhFallback || '',
      russian: hit?.names?.ru || '',
      arabic: hit?.names?.ar || '',
      expression: expr,
      code: leaves.map(l => codeByName.get(l)!).join('-'),
      source: 'curated',
    })
  }

  // Tier 2: Compositional synthesis across CL (prioritize concise canonical cell names)
  const sortedCl = [...clRecords].sort((a, b) => {
    const la = (a.names?.en || '').split(/\s+/).length
    const lb = (b.names?.en || '').split(/\s+/).length
    return la - lb || (a.names?.en || '').localeCompare(b.names?.en || '')
  })

  for (const rec of sortedCl) {
    const name = (rec.names?.en || '').trim()
    const k = name.toLowerCase()
    if (!name || seenCellName.has(k) || seenClId.has(rec.id)) continue
    const syn = synthesizeCell(rec, seated, aliasMap, claimed)
    if (!syn) continue
    const expr = syn.leaves.join('-')
    validateExpr(name, expr, false)
    claimed.add(expr)
    seenCellName.add(k)
    seenClId.add(rec.id)
    cellRows.push({
      cl_id: rec.id,
      name,
      chinese: rec.names?.zh || '',
      russian: rec.names?.ru || '',
      arabic: rec.names?.ar || '',
      expression: expr,
      code: syn.leaves.map(l => codeByName.get(l)!).join('-'),
      source: syn.source,
    })
  }

  // Write anatomy.csv and cell.csv
  const anatCsv = ['uberon_id,name,chinese,russian,arabic,expression,code,source']
  for (const r of anatomyRows) {
    anatCsv.push(
      [r.uberon_id, r.name, r.chinese, r.russian, r.arabic, r.expression, r.code, r.source].map(csvCell).join(','),
    )
  }
  writeFileSync(join(WORD, 'anatomy.csv'), anatCsv.join('\n') + '\n', 'utf8')

  const cellCsv = ['cl_id,name,chinese,russian,arabic,expression,code,source']
  for (const r of cellRows) {
    cellCsv.push(
      [r.cl_id, r.name, r.chinese, r.russian, r.arabic, r.expression, r.code, r.source].map(csvCell).join(','),
    )
  }
  writeFileSync(join(WORD, 'cell.csv'), cellCsv.join('\n') + '\n', 'utf8')

  const anatBySrc: Record<string, number> = {}
  for (const r of anatomyRows) anatBySrc[r.source] = (anatBySrc[r.source] || 0) + 1
  const cellBySrc: Record<string, number> = {}
  for (const r of cellRows) cellBySrc[r.source] = (cellBySrc[r.source] || 0) + 1

  console.log(`anatomy.csv  ${anatomyRows.length} unique anatomical structures`, anatBySrc)
  console.log(`cell.csv     ${cellRows.length} unique biological cell types`, cellBySrc)
  console.log(`TOTAL        ${claimed.size} 100% unique, 0-collision, 0-preposition anatomy & cell expressions`)
}

main()
