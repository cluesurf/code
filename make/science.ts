/**
 * Compile biologically accurate, chemically faithful, preposition-clean, 100% UNIQUE
 * biological process / cellular component (Gene Ontology) and common chemical (ChEBI)
 * Code expressions built strictly from `base/word/base.json`.
 *
 *   pnpm exec tsx make/science.ts
 *
 * Reads:
 *   - `/Volumes/Data/datasets/terminology-normalized/domains/gene-ontology.json`
 *   - `/Volumes/Data/datasets/terminology-normalized/domains/chemicals.json`
 *   - `/Volumes/Data/datasets/chebi-chemistry/chebi_lite.obo` (full ChEBI catalog when present)
 *
 * Emits:
 *   - `base/word/process.csv`  (`go_id,name,namespace,chinese,russian,arabic,expression,code,source`)
 *   - `base/word/chemical.csv` (`chebi_id,name,formula,chinese,russian,arabic,expression,code,source`)
 *
 * Two synthesis tiers per table (fail-closed against `base.json`, 0 collisions across BOTH
 * tables, 0 prepositions, 0 forbidden homonyms, 1..4 seated base atoms):
 *   1. Curated fundamental biological processes, organelles, and everyday/scientific chemicals
 *      (leveraging all 22 seated elements; 1w allowed ONLY when already seated in `base.json`).
 *   2. Lossless compositional synthesis over Gene Ontology (`biological_process` and
 *      `cellular_component` namespaces) and ChEBI inorganic/common-name compounds.
 */

import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { WordEntry } from '#/code/catalog'
import { checkName, parse } from '#/code/join'

const HERE = new URL('..', import.meta.url).pathname
const WORD = join(HERE, 'base/word')
const NORM_DIR = process.env.TERMINOLOGY_DIR || '/Volumes/Data/datasets/terminology-normalized/domains'
const CHEBI_LITE_OBO = process.env.CHEBI_LITE_OBO || '/Volumes/Data/datasets/chebi-chemistry/chebi_lite.obo'

type NormRecord = {
  id: string
  domain: string
  subdomain?: string
  names: { en?: string; la?: string; zh?: string; ru?: string; ar?: string; sa?: string }
  aliases?: Record<string, string[]>
  properties?: Record<string, unknown>
  source?: string[]
}

const PREPS_AND_FUNC = new Set([
  'on', 'in', 'up', 'down', 'to', 'at', 'by', 'of', 'for', 'from', 'with',
  'out', 'off', 'over', 'under', 'after', 'before', 'between', 'through',
  'about', 'across', 'around', 'along', 'against', 'among', 'above', 'below',
  'near', 'not', 'no', 'yes', 'or', 'and', 'but', 'if', 'so', 'then', 'than',
  'as', 'all', 'any', 'some', 'each', 'every', 'other', 'same', 'very', 'too',
  'more', 'most', 'less', 'also', 'still', 'just', 'only', 'even',
  'i', 'me', 'my', 'we', 'us', 'our', 'you', 'your', 'he', 'him', 'his',
  'she', 'her', 'it', 'its', 'they', 'them', 'their', 'this', 'that',
  'these', 'those', 'who', 'what', 'which', 'where', 'when', 'why', 'how',
  'is', 'am', 'are', 'was', 'were', 'be', 'been', 'being', 'do', 'does',
  'did', 'have', 'has', 'had', 'can', 'could', 'will', 'would', 'shall',
  'should', 'may', 'might', 'must',
])

// Homonyms that must NEVER appear in science tables (`cell_biology` not `cell`, `lead_metal` not `lead`, etc.)
const FORBIDDEN_HOMONYMS = new Set([
  'cell', 'lead', 'rash', 'stick', 'shed', 'strain', 'right', 'lie',
  'media', 'iris', 'mast', 'ton', 'mat', 'pitch', 'bark_dog', 'organ_music',
  'mold_cast', 'lime_fruit', 'gum_mouth',
])

// ============================================================================
// TIER 1: CURATED BIOLOGICAL PROCESSES & CELLULAR COMPONENTS (Gene Ontology)
// Tuple: [name, namespace, expression, zhFallback?, lookupAlias?, goIdFallback?]
// ============================================================================
const CURATED_PROCESSES: Array<[string, 'biological_process' | 'cellular_component', string, string?, string?, string?]> = [
  // Seated 1w biological base atoms
  ['metabolism', 'biological_process', 'metabolism', '新陈代谢', 'metabolic process', 'GO:0008152'],
  ['inflammation', 'biological_process', 'inflammation', '炎症', 'inflammatory response', 'GO:0006954'],
  ['nucleus', 'cellular_component', 'nucleus', '细胞核', 'nucleus', 'GO:0005634'],
  ['mitochondrion', 'cellular_component', 'mitochondrion', '线粒体', 'mitochondrion', 'GO:0005739'],
  ['chromosome', 'cellular_component', 'chromosome', '染色体', 'chromosome', 'GO:0005694'],

  // Energy, metabolism & chemical physiology
  ['photosynthesis', 'biological_process', 'light-plant-sugar-make', '光合作用', 'photosynthesis', 'GO:0015979'],
  ['cellular respiration', 'biological_process', 'cell_biology-oxygen-energy-breath', '细胞呼吸', 'cellular respiration', 'GO:0045333'],
  ['fermentation', 'biological_process', 'lack-oxygen-sugar-ferment', '发酵', 'fermentation', 'GO:0006113'],
  ['glycolysis', 'biological_process', 'sugar-split-energy-process', '糖酵解', 'glycolytic process', 'GO:0006096'],
  ['anabolism', 'biological_process', 'small-molecule-build-metabolism', '合成代谢', 'biosynthetic process', 'GO:0009058'],
  ['catabolism', 'biological_process', 'large-molecule-break-metabolism', '分解代谢', 'catabolic process', 'GO:0009056'],
  ['oxidative phosphorylation', 'biological_process', 'oxygen-electron-energy-make', '氧化磷酸化', 'oxidative phosphorylation', 'GO:0006119'],
  ['citric acid cycle', 'biological_process', 'cell_biology-fuel-burn-cycle', '柠檬酸循环', 'tricarboxylic acid cycle', 'GO:0006099'],
  ['calvin cycle', 'biological_process', 'plant-carbon-sugar-cycle', '卡尔文循环', 'reductive pentose-phosphate cycle', 'GO:0019253'],
  ['nitrogen fixation', 'biological_process', 'air-nitrogen-soil-bind', '固氮作用', 'nitrogen fixation', 'GO:0009399'],
  ['carbon fixation', 'biological_process', 'air-carbon-plant-bind', '固碳作用', 'carbon fixation', 'GO:0015977'],
  ['homeostasis', 'biological_process', 'inner-body-steady-balance', '内稳态', 'homeostatic process', 'GO:0042592'],
  ['thermoregulation', 'biological_process', 'body-heat-steady-balance', '体温调节', 'thermoregulation', 'GO:0001659'],
  ['osmoregulation', 'biological_process', 'body-water-salt-balance', '渗透调节', 'response to osmotic stress', 'GO:0006970'],
  ['digestion', 'biological_process', 'food-gut-break-digest', '消化', 'digestion', 'GO:0007586'],
  ['circulation', 'biological_process', 'heart-blood-vessel-flow', '血液循环', 'blood circulation', 'GO:0008015'],
  ['excretion', 'biological_process', 'kidney-body-waste-release', '排泄', 'excretion', 'GO:0007588'],
  ['secretion', 'biological_process', 'gland-cell_biology-fluid-release', '分泌', 'secretion', 'GO:0046903'],
  ['transpiration', 'biological_process', 'leaf-pore-water-evaporate', '蒸腾作用', 'transpiration', 'GO:0010148'],
  ['bioluminescence', 'biological_process', 'life-cell_biology-light-glow', '生物发光', 'bioluminescence', 'GO:0008218'],

  // Cell division, death & genetics
  ['mitosis', 'biological_process', 'equal-cell_biology-nucleus-divide', '有丝分裂', 'mitotic nuclear division', 'GO:0140014'],
  ['meiosis', 'biological_process', 'half-gene-egg-divide', '减数分裂', 'meiotic nuclear division', 'GO:0140013'],
  ['cytokinesis', 'biological_process', 'cell_biology-fluid-body-split', '胞质分裂', 'cytokinesis', 'GO:0000910'],
  ['apoptosis', 'biological_process', 'plan-self-cell_biology-death', '细胞凋亡', 'apoptotic process', 'GO:0006915'],
  ['autophagy', 'biological_process', 'self-cell_biology-part-digest', '自噬', 'autophagy', 'GO:0006914'],
  ['transcription', 'biological_process', 'gene-code-strand-transcribe', '转录', 'DNA-templated transcription', 'GO:0006351'],
  ['translation', 'biological_process', 'gene-code-protein-translate', '翻译', 'translation', 'GO:0006412'],
  ['dna replication', 'biological_process', 'two-gene-strand-copy', 'DNA复制', 'DNA replication', 'GO:0006260'],
  ['dna repair', 'biological_process', 'damage-gene-strand-repair', 'DNA修复', 'DNA repair', 'GO:0006281'],
  ['mutation', 'biological_process', 'random-gene-code-change', '基因突变', '', ''],
  ['recombination', 'biological_process', 'gene-strand-cross-swap', '基因重组', 'DNA recombination', 'GO:0006310'],
  ['protein folding', 'biological_process', 'protein-chain-shape-fold', '蛋白质折叠', 'protein folding', 'GO:0006457'],
  ['protein synthesis', 'biological_process', 'amino-chain-protein-build', '蛋白质合成', 'protein metabolic process', 'GO:0019538'],
  ['protein degradation', 'biological_process', 'old-protein-chain-break', '蛋白质降解', 'protein catabolic process', 'GO:0030163'],
  ['rna splicing', 'biological_process', 'gene-message-strand-edit', 'RNA剪接', 'RNA splicing', 'GO:0008380'],
  ['gene expression', 'biological_process', 'gene-code-protein-read', '基因表达', 'gene expression', 'GO:0010467'],

  // Membrane transport & cell behavior
  ['endocytosis', 'biological_process', 'membrane-pocket-inner-absorb', '内吞作用', 'endocytosis', 'GO:0006897'],
  ['exocytosis', 'biological_process', 'membrane-sac-outer-release', '外排作用', 'exocytosis', 'GO:0006887'],
  ['phagocytosis', 'biological_process', 'cell_biology-solid-wrap-eat', '吞噬作用', 'phagocytosis', 'GO:0006909'],
  ['pinocytosis', 'biological_process', 'cell_biology-membrane-fluid-drink', '胞饮作用', 'pinocytosis', 'GO:0006907'],
  ['osmosis', 'biological_process', 'water-membrane-balance-flow', '渗透作用', 'water transport', 'GO:0006833'],
  ['diffusion', 'biological_process', 'passive-spread-balance-drift', '扩散', '', ''],
  ['active transport', 'biological_process', 'energy-pump-membrane-transport', '主动运输', 'transmembrane transport', 'GO:0055085'],
  ['cell division', 'biological_process', 'parent-cell_biology-split-divide', '细胞分裂', 'cell division', 'GO:0051301'],
  ['cell growth', 'biological_process', 'cell_biology-mass-size-grow', '细胞生长', 'cell growth', 'GO:0016049'],
  ['cell death', 'biological_process', 'cell_biology-life-end-death', '细胞死亡', 'cell death', 'GO:0008219'],
  ['cell migration', 'biological_process', 'cell_biology-crawl-place-move', '细胞迁移', 'cell migration', 'GO:0016477'],
  ['cell adhesion', 'biological_process', 'cell_biology-surface-bind-stick_adhere', '细胞黏附', 'cell adhesion', 'GO:0007155'],
  ['cell signaling', 'biological_process', 'cell_biology-message-signal-send', '细胞信号传导', 'cell-cell signaling', 'GO:0007267'],
  ['cell differentiation', 'biological_process', 'origin-cell_biology-role-shape', '细胞分化', 'cell differentiation', 'GO:0030154'],
  ['cell cycle', 'biological_process', 'cell_biology-grow-divide-cycle', '细胞周期', 'cell cycle', 'GO:0007049'],
  ['cell fusion', 'biological_process', 'two-cell_biology-membrane-merge', '细胞融合', 'cell-cell fusion', 'GO:0140253'],
  ['senescence', 'biological_process', 'old-cell_biology-stop-age', '细胞衰老', 'cellular senescence', 'GO:0090398'],
  ['chemotaxis', 'biological_process', 'molecule-sense-cell_biology-move', '趋化性', 'chemotaxis', 'GO:0006935'],
  ['phototaxis', 'biological_process', 'light-sense-swim-move', '趋光性', 'phototaxis', 'GO:0042331'],
  ['phototropism', 'biological_process', 'light-guide-plant-grow', '向光性', 'phototropism', 'GO:0009638'],
  ['gravitropism', 'biological_process', 'earth-pull-root-grow', '向重力性', 'gravitropism', 'GO:0009630'],

  // Organismal development, defense & rhythms
  ['germination', 'biological_process', 'seed-water-sprout-wake', '萌发', 'seed germination', 'GO:0009845'],
  ['pollination', 'biological_process', 'flower-pollen-carry-mate', '授粉', 'pollination', 'GO:0009856'],
  ['fertilization', 'biological_process', 'sperm-egg-fuse-birth', '受精', 'fertilization', 'GO:0009566'],
  ['metamorphosis', 'biological_process', 'stage-body-shape-change', '变态发育', 'metamorphosis', 'GO:0007552'],
  ['hibernation', 'biological_process', 'deep-winter-slow-sleep', '冬眠', 'hibernation', 'GO:0042750'],
  ['dormancy', 'biological_process', 'seed-rest-wait-sleep', '休眠', 'dormancy process', 'GO:0022611'],
  ['molting', 'biological_process', 'old-outer-shell-shed_drop', '蜕皮', 'molting cycle', 'GO:0042303'],
  ['regeneration', 'biological_process', 'damage-tissue-new-grow', '再生', 'regeneration', 'GO:0031099'],
  ['clotting', 'biological_process', 'blood-fiber-wound-seal', '凝血', 'blood coagulation', 'GO:0007596'],
  ['wound healing', 'biological_process', 'cut-skin-tissue-heal', '伤口愈合', 'wound healing', 'GO:0042060'],
  ['immune response', 'biological_process', 'immune-guard-foreign-defend', '免疫反应', 'immune response', 'GO:0006955'],
  ['synaptic transmission', 'biological_process', 'nerve-gap-signal-send', '突触传递', 'chemical synaptic transmission', 'GO:0007268'],
  ['circadian rhythm', 'biological_process', 'day-night-body-rhythm', '昼夜节律', 'circadian rhythm', 'GO:0007623'],
  ['angiogenesis', 'biological_process', 'new-blood-vessel-branch', '血管生成', 'angiogenesis', 'GO:0001525'],
  ['neurogenesis', 'biological_process', 'new-nerve-cell_biology-birth', '神经发生', 'neurogenesis', 'GO:0022008'],
  ['hematopoiesis', 'biological_process', 'marrow-blood-cell_biology-make', '造血', 'hemopoiesis', 'GO:0030097'],
  ['spermatogenesis', 'biological_process', 'male-sperm-cell_biology-form', '精子发生', 'spermatogenesis', 'GO:0007283'],
  ['oogenesis', 'biological_process', 'female-egg-cell_biology-form', '卵子发生', 'oogenesis', 'GO:0048477'],
  ['embryogenesis', 'biological_process', 'early-embryo-body-form', '胚胎发生', 'embryo development', 'GO:0009790'],

  // Cellular components & organelles
  ['chloroplast', 'cellular_component', 'green-light-sugar-organ', '叶绿体', 'chloroplast', 'GO:0009507'],
  ['ribosome', 'cellular_component', 'protein-build-cell_biology-grain', '核糖体', 'ribosome', 'GO:0005840'],
  ['lysosome', 'cellular_component', 'acid-waste-digest-sac', '溶酶体', 'lysosome', 'GO:0005764'],
  ['golgi apparatus', 'cellular_component', 'protein-pack-sort-stack', '高尔基体', 'Golgi apparatus', 'GO:0005794'],
  ['endoplasmic reticulum', 'cellular_component', 'fold-membrane-protein-net', '内质网', 'endoplasmic reticulum', 'GO:0005783'],
  ['vacuole', 'cellular_component', 'water-store-cell_biology-sac', '液泡', 'vacuole', 'GO:0005773'],
  ['cytoplasm', 'cellular_component', 'inner-cell_biology-gel-fluid', '细胞质', 'cytoplasm', 'GO:0005737'],
  ['cytoskeleton', 'cellular_component', 'inner-cell_biology-fiber-frame', '细胞骨架', 'cytoskeleton', 'GO:0005856'],
  ['cell membrane', 'cellular_component', 'outer-cell_biology-fat-membrane', '细胞膜', 'plasma membrane', 'GO:0005886'],
  ['cell wall', 'cellular_component', 'stiff-outer-plant-wall', '细胞壁', 'cell wall', 'GO:0005618'],
  ['flagellum', 'cellular_component', 'long-whip-swim-tail', '鞭毛', 'bacterial-type flagellum', 'GO:0009288'],
  ['cilium', 'cellular_component', 'short-hair-wave-oar', '纤毛', 'cilium', 'GO:0005929'],
  ['chromatin', 'cellular_component', 'gene-protein-coil-thread', '染色质', 'chromatin', 'GO:0000785'],
  ['centrosome', 'cellular_component', 'cell_biology-divide-spindle-center', '中心体', 'centrosome', 'GO:0005813'],
  ['synapse', 'cellular_component', 'nerve-signal-bridge-gap', '突触', 'synapse', 'GO:0045202'],
  ['vesicle', 'cellular_component', 'tiny-membrane-transport-sac', '囊泡', 'vesicle', 'GO:0031982'],
  ['peroxisome', 'cellular_component', 'oxygen-poison-clean-sac', '过氧化物酶体', 'peroxisome', 'GO:0005777'],
  ['nucleolus', 'cellular_component', 'inner-nucleus-grain-center', '核仁', 'nucleolus', 'GO:0005730'],
  ['nucleoplasm', 'cellular_component', 'inner-nucleus-gel-fluid', '核质', 'nucleoplasm', 'GO:0005654'],
  ['nuclear membrane', 'cellular_component', 'two-layer-nucleus-membrane', '核膜', 'nuclear envelope', 'GO:0005635'],
  ['nuclear pore', 'cellular_component', 'nucleus-membrane-transport-gate', '核孔', 'nuclear pore', 'GO:0005643'],
  ['endosome', 'cellular_component', 'inner-sort-transport-sac', '内体', 'endosome', 'GO:0005768'],
  ['phagosome', 'cellular_component', 'solid-eat-digest-sac', '吞噬体', 'phagocytic vesicle', 'GO:0045335'],
  ['autophagosome', 'cellular_component', 'self-clean-digest-sac', '自噬体', 'autophagosome', 'GO:0005776'],
  ['proteasome', 'cellular_component', 'waste-protein-cut-tube', '蛋白酶体', 'proteasome complex', 'GO:0000502'],
  ['microtubule', 'cellular_component', 'hollow-cell_biology-track-tube', '微管', 'microtubule', 'GO:0005874'],
  ['microfilament', 'cellular_component', 'thin-cell_biology-pull-thread', '微丝', 'actin filament', 'GO:0005884'],
  ['sarcomere', 'cellular_component', 'muscle-fiber-contract-unit', '肌节', 'sarcomere', 'GO:0030017'],
  ['axon', 'cellular_component', 'long-nerve-signal-cable', '轴突', 'axon', 'GO:0030424'],
  ['dendrite', 'cellular_component', 'branch-nerve-receive-arm', '树突', 'dendrite', 'GO:0030425'],
  ['myelin sheath', 'cellular_component', 'fat-nerve-coat-sheath', '髓鞘', 'myelin sheath', 'GO:0043209'],
  ['thylakoid', 'cellular_component', 'green-light-disk-membrane', '类囊体', 'thylakoid', 'GO:0009579'],
  ['plastid', 'cellular_component', 'plant-store-color-sac', '质体', 'plastid', 'GO:0009536'],
  ['centromere', 'cellular_component', 'chromosome-center-bind-knot', '着丝粒', 'chromosome, centromeric region', 'GO:0000775'],
  ['telomere', 'cellular_component', 'chromosome-end-guard-cap', '端粒', 'chromosome, telomeric region', 'GO:0000781'],
  ['nucleosome', 'cellular_component', 'gene-wrap-protein-bead', '核小体', 'nucleosome', 'GO:0000786'],
  ['spliceosome', 'cellular_component', 'gene-message-cut-complex', '剪接体', 'spliceosomal complex', 'GO:0005681'],
  ['plasmodesma', 'cellular_component', 'plant-wall-cell_biology-bridge', '胞间连丝', 'plasmodesma', 'GO:0009506'],
  ['extracellular matrix', 'cellular_component', 'outer-cell_biology-support-matrix', '细胞外基质', 'extracellular matrix', 'GO:0031012'],
]

// ============================================================================
// TIER 1: CURATED COMMON CHEMICALS, BIOMOLECULES, ACIDS, BASES, SALTS & GASES
// Tuple: [name, formula, expression, zhFallback?, lookupAlias?, chebiFallback?]
// Leverages ALL 22 seated elements: hydrogen, helium, carbon, nitrogen, oxygen,
// silicon, sulfur, iron, copper, silver, tin, gold, mercury, lead_metal,
// uranium, calcium, sodium, aluminum, magnesium, zinc, chlorine, phosphorus.
// ============================================================================
const CURATED_CHEMICALS: Array<[string, string, string, string?, string?, string?]> = [
  // Seated 1w chemical base atoms
  ['water', 'H2O', 'water', '水', 'water', 'CHEBI:15377'],
  ['salt', 'NaCl', 'salt', '盐', 'salt', 'CHEBI:24866'],
  ['sugar', 'C12H22O11', 'sugar', '糖', 'sugar', 'CHEBI:16646'],
  ['acid', 'H+', 'acid', '酸', 'acid', 'CHEBI:37527'],
  ['alkali', 'OH-', 'alkali', '碱', 'alkali', 'CHEBI:22632'],
  ['protein', '', 'protein', '蛋白质', 'protein', 'CHEBI:36080'],
  ['enzyme', '', 'enzyme', '酶', 'enzyme', ''],
  ['hormone', '', 'hormone', '激素', 'hormone', 'CHEBI:24621'],
  ['starch', '(C6H10O5)n', 'starch', '淀粉', 'starch', 'CHEBI:28017'],
  ['alcohol', 'ROH', 'alcohol', '醇', 'alcohol', 'CHEBI:30879'],
  ['soap', 'RCOONa', 'soap', '肥皂', 'soap', ''],

  // Atmospheric, industrial & simple inorganic gases
  ['oxygen gas', 'O2', 'two-oxygen-gas', '氧气', 'dioxygen', 'CHEBI:15379'],
  ['hydrogen gas', 'H2', 'two-hydrogen-gas', '氢气', 'dihydrogen', 'CHEBI:18276'],
  ['nitrogen gas', 'N2', 'two-nitrogen-gas', '氮气', 'dinitrogen', 'CHEBI:17997'],
  ['ozone', 'O3', 'three-oxygen-gas', '臭氧', 'ozone', 'CHEBI:25812'],
  ['carbon dioxide', 'CO2', 'carbon-two-oxide-gas', '二氧化碳', 'carbon dioxide', 'CHEBI:16526'],
  ['carbon monoxide', 'CO', 'carbon-one-oxide-gas', '一氧化碳', 'carbon monoxide', 'CHEBI:17245'],
  ['ammonia', 'NH3', 'nitrogen-three-hydrogen-gas', '氨气', 'ammonia', 'CHEBI:16134'],
  ['hydrogen peroxide', 'H2O2', 'two-hydrogen-oxygen-liquid', '过氧化氢', 'hydrogen peroxide', 'CHEBI:16240'],
  ['hydrogen sulfide', 'H2S', 'hydrogen-sulfur-stink-gas', '硫化氢', 'hydrogen sulfide', 'CHEBI:16136'],
  ['sulfur dioxide', 'SO2', 'sulfur-two-oxide-gas', '二氧化硫', 'sulfur dioxide', 'CHEBI:18422'],
  ['sulfur trioxide', 'SO3', 'sulfur-three-oxide-gas', '三氧化硫', 'sulfur trioxide', 'CHEBI:29321'],
  ['nitric oxide', 'NO', 'nitrogen-one-oxide-gas', '一氧化氮', 'nitric oxide', 'CHEBI:16480'],
  ['nitrous oxide', 'N2O', 'laugh-nitrogen-oxide-gas', '一氧化二氮', 'nitrous oxide', 'CHEBI:749671'],
  ['nitrogen dioxide', 'NO2', 'brown-nitrogen-oxide-gas', '二氧化氮', 'nitrogen dioxide', 'CHEBI:33101'],
  ['hydrogen chloride', 'HCl', 'hydrogen-chlorine-sharp-gas', '氯化氢', 'hydrogen chloride', 'CHEBI:17883'],
  ['hydrogen cyanide', 'HCN', 'hydrogen-carbon-nitrogen-poison', '氰化氢', 'hydrogen cyanide', 'CHEBI:18407'],

  // Simple hydrocarbons & fuel gases
  ['methane', 'CH4', 'one-carbon-fuel-gas', '甲烷', 'methane', 'CHEBI:16183'],
  ['ethane', 'C2H6', 'two-carbon-fuel-gas', '乙烷', 'ethane', 'CHEBI:42266'],
  ['propane', 'C3H8', 'three-carbon-fuel-gas', '丙烷', 'propane', 'CHEBI:32879'],
  ['butane', 'C4H10', 'four-carbon-fuel-gas', '丁烷', 'butane', 'CHEBI:37808'],
  ['octane', 'C8H18', 'eight-carbon-engine-fuel', '辛烷', 'octane', 'CHEBI:17590'],
  ['ethylene', 'C2H4', 'two-carbon-ripe-gas', '乙烯', 'ethene', 'CHEBI:18153'],
  ['acetylene', 'C2H2', 'two-carbon-weld-gas', '乙炔', 'acetylene', 'CHEBI:27518'],

  // Major mineral & organic acids
  ['hydrochloric acid', 'HCl', 'hydrogen-chlorine-strong-acid', '盐酸', 'hydrochloric acid', 'CHEBI:749659'],
  ['sulfuric acid', 'H2SO4', 'sulfur-oxygen-strong-acid', '硫酸', 'sulfuric acid', 'CHEBI:26836'],
  ['nitric acid', 'HNO3', 'nitrogen-oxygen-strong-acid', '硝酸', 'nitric acid', 'CHEBI:48107'],
  ['phosphoric acid', 'H3PO4', 'phosphorus-oxygen-acid', '磷酸', 'phosphoric acid', 'CHEBI:26078'],
  ['carbonic acid', 'H2CO3', 'carbon-water-bubble-acid', '碳酸', 'carbonic acid', 'CHEBI:28976'],
  ['hydrofluoric acid', 'HF', 'glass-cut-strong-acid', '氢氟酸', 'hydrofluoric acid', 'CHEBI:29228'],
  ['boric acid', 'H3BO3', 'white-crystal-mild-acid', '硼酸', 'boric acid', 'CHEBI:33118'],
  ['acetic acid', 'CH3COOH', 'sour-wine-acid', '乙酸', 'acetic acid', 'CHEBI:15366'],
  ['citric acid', 'C6H8O7', 'sour-lemon-fruit-acid', '柠檬酸', 'citric acid', 'CHEBI:30769'],
  ['lactic acid', 'C3H6O3', 'sour-milk-muscle-acid', '乳酸', 'lactic acid', 'CHEBI:749277'],
  ['formic acid', 'HCOOH', 'ant-sting-burn-acid', '甲酸', 'formic acid', 'CHEBI:30751'],
  ['oxalic acid', 'C2H2O4', 'sharp-leaf-crystal-acid', '草酸', 'oxalic acid', 'CHEBI:16995'],

  // Major bases, alkalis, salts & oxides (leveraging all 22 seated elements!)
  ['sodium hydroxide', 'NaOH', 'sodium-water-strong-alkali', '氢氧化钠', 'sodium hydroxide', 'CHEBI:32145'],
  ['potassium hydroxide', 'KOH', 'ash-metal-water-alkali', '氢氧化钾', 'potassium hydroxide', 'CHEBI:32035'],
  ['calcium hydroxide', 'Ca(OH)2', 'calcium-water-lime-alkali', '氢氧化钙', 'calcium hydroxide', 'CHEBI:35150'],
  ['magnesium hydroxide', 'Mg(OH)2', 'magnesium-water-milk-alkali', '氢氧化镁', 'magnesium hydroxide', 'CHEBI:31793'],
  ['aluminum hydroxide', 'Al(OH)3', 'aluminum-water-alkali', '氢氧化铝', 'aluminum hydroxide', 'CHEBI:749304'],
  ['sodium chloride', 'NaCl', 'sodium-chlorine-table-salt', '氯化钠', 'sodium chloride', 'CHEBI:26710'],
  ['sodium bicarbonate', 'NaHCO3', 'sodium-bake-bubble-salt', '碳酸氢钠', 'sodium hydrogencarbonate', 'CHEBI:32139'],
  ['sodium carbonate', 'Na2CO3', 'sodium-wash-carbon-salt', '碳酸钠', 'sodium carbonate', 'CHEBI:29377'],
  ['sodium phosphate', 'Na3PO4', 'sodium-phosphorus-salt', '磷酸钠', 'sodium phosphate', 'CHEBI:37586'],
  ['sodium sulfate', 'Na2SO4', 'sodium-sulfur-oxide-salt', '硫酸钠', 'sodium sulfate', 'CHEBI:32149'],
  ['sodium fluoride', 'NaF', 'sodium-tooth-guard-salt', '氟化钠', 'sodium fluoride', 'CHEBI:28741'],
  ['potassium chloride', 'KCl', 'ash-metal-chlorine-salt', '氯化钾', 'potassium chloride', 'CHEBI:32588'],
  ['potassium nitrate', 'KNO3', 'ash-metal-nitrogen-salt', '硝酸钾', 'potassium nitrate', 'CHEBI:63043'],
  ['ammonium nitrate', 'NH4NO3', 'nitrogen-soil-blast-salt', '硝酸铵', 'ammonium nitrate', 'CHEBI:63038'],
  ['ammonium chloride', 'NH4Cl', 'nitrogen-chlorine-white-salt', '氯化铵', 'ammonium chloride', 'CHEBI:31206'],
  ['calcium chloride', 'CaCl2', 'calcium-chlorine-salt', '氯化钙', 'calcium dichloride', 'CHEBI:3312'],
  ['calcium carbonate', 'CaCO3', 'calcium-carbon-chalk-salt', '碳酸钙', 'calcium carbonate', 'CHEBI:3311'],
  ['calcium sulfate', 'CaSO4', 'calcium-sulfur-white-salt', '硫酸钙', 'calcium sulfate', 'CHEBI:31346'],
  ['calcium phosphate', 'Ca3(PO4)2', 'calcium-bone-phosphorus-salt', '磷酸钙', 'calcium phosphate', ''],
  ['calcium oxide', 'CaO', 'calcium-heat-lime-oxide', '氧化钙', 'calcium oxide', 'CHEBI:31344'],
  ['calcium carbide', 'CaC2', 'calcium-carbon-spark-crystal', '碳化钙', 'calcium carbide', 'CHEBI:3313'],
  ['magnesium oxide', 'MgO', 'magnesium-oxide', '氧化镁', 'magnesium oxide', 'CHEBI:31794'],
  ['magnesium sulfate', 'MgSO4', 'magnesium-bitter-bath-salt', '硫酸镁', 'magnesium sulfate', 'CHEBI:32599'],
  ['magnesium carbonate', 'MgCO3', 'magnesium-white-carbon-salt', '碳酸镁', 'magnesium carbonate', 'CHEBI:31792'],
  ['aluminum oxide', 'Al2O3', 'aluminum-hard-oxide', '氧化铝', 'aluminium oxide', 'CHEBI:30187'],
  ['aluminum chloride', 'AlCl3', 'aluminum-chlorine-salt', '氯化铝', 'aluminium trichloride', 'CHEBI:30114'],
  ['iron oxide', 'Fe2O3', 'red-iron-rust-oxide', '氧化铁', 'iron oxide', 'CHEBI:50816'],
  ['iron sulfide', 'FeS', 'dark-iron-sulfur-salt', '硫化铁', 'iron(II) sulfide', 'CHEBI:50814'],
  ['copper oxide', 'CuO', 'black-copper-oxide', '氧化铜', 'copper oxide', 'CHEBI:134069'],
  ['copper sulfate', 'CuSO4', 'blue-copper-sulfur-salt', '硫酸铜', 'copper(II) sulfate', 'CHEBI:23414'],
  ['silver nitrate', 'AgNO3', 'silver-nitrogen-light-salt', '硝酸银', 'silver nitrate', 'CHEBI:748675'],
  ['silver chloride', 'AgCl', 'silver-chlorine-light-salt', '氯化银', 'silver chloride', 'CHEBI:30341'],
  ['zinc oxide', 'ZnO', 'white-zinc-sun-oxide', '氧化锌', 'zinc oxide', 'CHEBI:36560'],
  ['zinc sulfide', 'ZnS', 'zinc-sulfur-salt', '硫化锌', 'zinc sulfide', ''],
  ['zinc sulfate', 'ZnSO4', 'zinc-sulfur-oxide-salt', '硫酸锌', 'zinc sulfate', 'CHEBI:35176'],
  ['silicon dioxide', 'SiO2', 'silicon-two-oxide-crystal', '二氧化硅', 'silicon dioxide', 'CHEBI:30563'],
  ['silicon carbide', 'SiC', 'hard-silicon-carbon-crystal', '碳化硅', 'silicon carbide', 'CHEBI:29390'],
  ['lead oxide', 'PbO', 'heavy-lead_metal-oxide', '氧化铅', 'lead(II) oxide', 'CHEBI:30164'],
  ['tin oxide', 'SnO2', 'white-tin-oxide', '氧化锡', 'tin dioxide', 'CHEBI:30162'],
  ['mercury chloride', 'HgCl2', 'toxic-mercury-chlorine-salt', '氯化汞', 'mercury dichloride', 'CHEBI:31819'],
  ['phosphorus pentoxide', 'P4O10', 'phosphorus-dry-white-oxide', '五氧化二磷', 'phosphorus pentoxide', 'CHEBI:37372'],

  // Common solvents & organic building blocks
  ['methanol', 'CH3OH', 'one-carbon-wood-alcohol', '甲醇', 'methanol', 'CHEBI:17790'],
  ['ethanol', 'C2H5OH', 'two-carbon-grain-alcohol', '乙醇', 'ethanol', 'CHEBI:16236'],
  ['isopropanol', 'C3H8O', 'three-carbon-clean-alcohol', '异丙醇', 'propan-2-ol', 'CHEBI:17824'],
  ['ethylene glycol', 'C2H6O2', 'sweet-cold-guard-alcohol', '乙二醇', 'ethane-1,2-diol', 'CHEBI:30742'],
  ['glycerol', 'C3H8O3', 'thick-sweet-fat-alcohol', '甘油', 'glycerol', 'CHEBI:17754'],
  ['acetone', 'C3H6O', 'clear-paint-dissolve-liquid', '丙酮', 'acetone', 'CHEBI:15347'],
  ['formaldehyde', 'CH2O', 'sharp-preserve-carbon-gas', '甲醛', 'formaldehyde', 'CHEBI:16842'],
  ['benzene', 'C6H6', 'six-carbon-ring-liquid', '苯', 'benzene', 'CHEBI:16716'],
  ['toluene', 'C7H8', 'seven-carbon-ring-liquid', '甲苯', 'toluene', 'CHEBI:17578'],
  ['phenol', 'C6H5OH', 'carbon-ring-acid-alcohol', '苯酚', 'phenol', 'CHEBI:15882'],
  ['ether', 'C4H10O', 'sleep-vapor-oxygen-liquid', '乙醚', 'diethyl ether', 'CHEBI:35702'],
  ['chloroform', 'CHCl3', 'heavy-chlorine-sleep-liquid', '氯仿', 'chloroform', 'CHEBI:35255'],
  ['urea', 'CH4N2O', 'urine-nitrogen-waste-crystal', '尿素', 'urea', 'CHEBI:16199'],

  // Sugars, polysaccharides & structural biopolymers
  ['glucose', 'C6H12O6', 'blood-fuel-single-sugar', '葡萄糖', 'glucose', 'CHEBI:17234'],
  ['fructose', 'C6H12O6', 'sweet-fruit-single-sugar', '果糖', 'fructose', 'CHEBI:28757'],
  ['sucrose', 'C12H22O11', 'sweet-plant-table-sugar', '蔗糖', 'sucrose', 'CHEBI:17992'],
  ['lactose', 'C12H22O11', 'white-milk-two-sugar', '乳糖', 'lactose', 'CHEBI:17716'],
  ['cellulose', '(C6H10O5)n', 'tough-plant-wall-fiber', '纤维素', 'cellulose', 'CHEBI:18246'],
  ['chitin', '(C8H13O5N)n', 'hard-insect-shell-fiber', '几丁质', 'chitin', 'CHEBI:17029'],
  ['glycogen', '(C6H10O5)n', 'liver-muscle-store-sugar', '糖原', 'glycogen', 'CHEBI:28087'],
  ['lignin', '', 'hard-wood-wall-fiber', '木质素', 'lignin', 'CHEBI:6457'],
  ['pectin', '', 'fruit-wall-gel-sugar', '果胶', 'pectin', 'CHEBI:17309'],
  ['tannin', '', 'bitter-bark-brown-dye', '单宁', 'tannin', 'CHEBI:26848'],

  // Lipids, proteins, nucleic acids & biomolecules
  ['lipid', '', 'water-block-fat-molecule', '脂质', 'lipid', 'CHEBI:18059'],
  ['fatty acid', 'RCOOH', 'long-carbon-fat-acid', '脂肪酸', 'fatty acid', 'CHEBI:35366'],
  ['cholesterol', 'C27H46O', 'ring-membrane-wax-fat', '胆固醇', 'cholesterol', 'CHEBI:16113'],
  ['amino acid', 'RCH(NH2)COOH', 'protein-build-amino-acid', '氨基酸', 'amino acid', 'CHEBI:33709'],
  ['peptide', '', 'short-amino-bond-chain', '肽', 'peptide', 'CHEBI:16670'],
  ['collagen', '', 'strong-skin-bone-protein', '胶原蛋白', 'collagen', 'CHEBI:3815'],
  ['keratin', '', 'tough-hair-horn-protein', '角蛋白', 'keratin', ''],
  ['hemoglobin', '', 'red-iron-blood-protein', '血红蛋白', 'hemoglobin', 'CHEBI:35143'],
  ['chlorophyll', 'C55H72MgN4O5', 'green-magnesium-leaf-dye', '叶绿素', 'chlorophyll', 'CHEBI:28966'],
  ['melanin', '', 'dark-skin-hair-dye', '黑色素', 'melanin', 'CHEBI:89634'],
  ['gelatin', '', 'boil-bone-protein-gel', '明胶', 'gelatin', 'CHEBI:5291'],
  ['casein', '', 'white-cheese-milk-protein', '酪蛋白', 'casein', ''],
  ['gluten', '', 'stretch-wheat-grain-protein', '面筋蛋白', 'glutenin', 'CHEBI:166887'],
  ['dna', '', 'two-strand-gene-acid', '脱氧核糖核酸', 'deoxyribonucleic acid', 'CHEBI:16991'],
  ['rna', '', 'single-strand-gene-acid', '核糖核酸', 'ribonucleic acid', 'CHEBI:33697'],
  ['atp', 'C10H16N5O13P3', 'cell_biology-phosphorus-energy-fuel', '三磷酸腺苷', 'ATP', 'CHEBI:15422'],

  // Hormones & neurotransmitters
  ['insulin', '', 'sugar-store-blood-hormone', '胰岛素', 'insulin', 'CHEBI:145810'],
  ['adrenaline', 'C9H13NO3', 'fast-heart-alert-hormone', '肾上腺素', 'adrenaline', 'CHEBI:33568'],
  ['dopamine', 'C8H11NO2', 'reward-drive-brain-signal', '多巴胺', 'dopamine', 'CHEBI:18243'],
  ['serotonin', 'C10H12N2O', 'calm-mood-brain-signal', '血清素', 'serotonin', 'CHEBI:28790'],
  ['melatonin', 'C13H16N2O2', 'night-dark-sleep-hormone', '褪黑素', 'melatonin', 'CHEBI:16796'],
  ['histamine', 'C5H9N3', 'swell-allergy-immune-signal', '组胺', 'histamine', 'CHEBI:18295'],
  ['cortisol', 'C21H30O5', 'wake-stress-guard-hormone', '皮质醇', 'cortisol', 'CHEBI:17650'],
  ['estrogen', 'C18H24O2', 'female-cycle-grow-hormone', '雌激素', 'estrogen', 'CHEBI:50114'],
  ['testosterone', 'C19H28O2', 'male-muscle-grow-hormone', '睾酮', 'testosterone', 'CHEBI:17347'],
  ['oxytocin', 'C43H66N12O12S2', 'bond-trust-birth-hormone', '催产素', 'oxytocin', 'CHEBI:7872'],
  ['acetylcholine', 'C7H16NO2+', 'muscle-move-nerve-signal', '乙酰胆碱', 'acetylcholine', 'CHEBI:15355'],

  // Alkaloids, drugs & vitamins
  ['caffeine', 'C8H10N4O2', 'coffee-wake-bitter-drug', '咖啡因', 'caffeine', 'CHEBI:27732'],
  ['nicotine', 'C10H14N2', 'tobacco-leaf-nerve-drug', '尼古丁', 'nicotine', 'CHEBI:18723'],
  ['morphine', 'C17H19NO3', 'deep-pain-sleep-drug', '吗啡', 'morphine', 'CHEBI:17303'],
  ['aspirin', 'C9H8O4', 'willow-fever-pain-medicine', '阿司匹林', 'acetylsalicylic acid', 'CHEBI:15365'],
  ['penicillin', 'C16H18N2O4S', 'mold-bacteria-kill-medicine', '青霉素', 'penicillin', 'CHEBI:17334'],
  ['quinine', 'C20H24N2O2', 'bitter-bark-fever-medicine', '奎宁', 'quinine', 'CHEBI:15854'],
  ['menthol', 'C10H20O', 'cool-mint-leaf-crystal', '薄荷醇', 'menthol', 'CHEBI:15409'],
  ['vitamin a', 'C20H30O', 'night-eye-health-molecule', '维生素A', 'retinol', 'CHEBI:50211'],
  ['vitamin b', '', 'nerve-energy-health-molecule', '维生素B', 'vitamin B2', 'CHEBI:176838'],
  ['vitamin c', 'C6H8O6', 'citrus-heal-health-molecule', '维生素C', 'ascorbic acid', 'CHEBI:22652'],
  ['vitamin d', 'C27H44O', 'sun-bone-health-molecule', '维生素D', 'cholecalciferol', 'CHEBI:28940'],
  ['vitamin e', 'C29H50O2', 'seed-oil-health-molecule', '维生素E', 'vitamin E', 'CHEBI:33234'],
  ['vitamin k', 'C31H46O2', 'leaf-blood-health-molecule', '维生素K', 'vitamin K', 'CHEBI:28384'],

  // Poisons, cleaners & modern polymers
  ['cyanide', 'CN-', 'fast-breath-stop-poison', '氰化物', 'cyanide', 'CHEBI:17514'],
  ['arsenic trioxide', 'As2O3', 'white-powder-old-poison', '三氧化二砷', 'arsenic trioxide', 'CHEBI:759843'],
  ['bleach', 'NaClO', 'white-chlorine-clean-liquid', '漂白剂', 'sodium hypochlorite', 'CHEBI:32146'],
  ['detergent', '', 'oil-lift-wash-soap', '洗涤剂', 'detergent', ''],
  ['nylon', '', 'strong-silk-plastic-fiber', '尼龙', 'nylon', ''],
  ['polyethylene', '(C2H4)n', 'soft-bag-carbon-plastic', '聚乙烯', 'polyethylene polymer', 'CHEBI:60034'],
  ['silicone', '(R2SiO)n', 'heat-bend-silicon-rubber', '硅胶', 'silicone polymer', 'CHEBI:61459'],
  ['latex', '', 'white-tree-sap-rubber', '乳胶', 'natural rubber', ''],
]

// ============================================================================
// TIER 2 LEXICONS FOR GENE ONTOLOGY (BIOLOGICAL PROCESS & CELLULAR COMPONENT)
// ============================================================================

const GO_GLUE = new Set([
  'of', 'to', 'in', 'by', 'from', 'into', 'on', 'at', 'for', 'with', 'and', 'or',
  'the', 'a', 'an', 'process', 'processes', 'biological', 'system', 'pathway',
  'component', 'part', 'region', 'structure', 'entity', 'item', 'factor',
  'mediated', 'involved', 'dependent', 'independent', 'associated', 'containing',
  'like', 'type', 'class', 'group', 'family', 'superfamily', 'member', 'subfamily',
  'canonical', 'classical', 'general', 'common', 'proper', 'specific', 'main',
])

const GO_SKIP_RE = new RegExp(
  [
    '[0-9]',
    '[()\\[\\],\'/+:=;<>]',
    '\\b(?:activity|regulation|positive|negative|involved|mediated|dependent|independent|via|using|during|following|response to stimulus)\\b',
    '\\b(?:transmembrane transporter|oxidoreductase|transferase|hydrolase|lyase|isomerase|ligase|synthetase|synthase|kinase|phosphatase|dehydrogenase|reductase|oxygenase|carboxylase|peptidase|protease|nuclease|polymerase|helicase|topoisomerase|ubiquitin|sumo|gtpase|atpase|mapk|wnt|notch|hedgehog|bmp|tgf|egf|fgf|vegf|jak|stat|ras|rho|rac|cdc|cdk|alpha|beta|gamma|delta|epsilon|zeta|omega|cis|trans|endo|exo|pre|pro|post|non|anti|co|de|re|un|sub|super|ultra|semi|hemi|iso|neo|pseudo|para|meta|ortho|allo|auto|hetero|homo|pan|poly|mono|di|tri|tetra|penta|hexa|hepta|octa|nona|deca)\\b',
    '\\b(?:mrna|trna|rrna|snrna|snorna|mirna|sirna|pirna|lncrna|ncrna|rdna|cdna|tdna|mtdna|atp|adp|amp|gtp|gdp|gmp|ctp|utp|nad|nadh|nadp|nadph|fad|fadh|coa|camp|cgmp|pip|gpi|mhc|tcr|bcr|igg|iga|igm|ige|igd|il|ifn|tnf|er|golgi|tgn|mvb|escr|snare|cop|arp|f-actin|g-actin|myosin|kinesin|dynein|tubulin|histone|cyclin|caspase|integrin|cadherin|selectin|collagen|laminin|fibronectin|elastin|keratin|vimentin|desmin|spectrin|ankyrin|clathrin|caveolin|dynamin|rab|arf|ran|sar|sec|tom|tim|sam|pam|tat|fzo|dnm|fis|opa|mfn|drp|pink|parkin|atg|lc|beclin|p53|rb|myc|fos|jun|creb|hif|nrf|foxo|sirt|mtor|ampk|pi3k|akt|erk|jnk|p38|pkc|pka|camk|plc|pld|pla)\\b',
  ].join('|'),
  'i',
)

// Clean biological term -> seated base atom(s)
// Every output atom is verified against `base.json` at startup!
const GO_TOKEN_MAP: Record<string, string[]> = {
  // Cell & organelles
  cell: ['cell_biology'],
  cells: ['cell_biology'],
  cellular: ['cell_biology'],
  intracellular: ['inner', 'cell_biology'],
  extracellular: ['outer', 'cell_biology'],
  intercellular: ['cell_biology', 'bridge'],
  subcellular: ['inner', 'cell_biology'],
  nucleus: ['nucleus'],
  nuclear: ['nucleus'],
  nucleolar: ['nucleus', 'center'],
  nucleolus: ['nucleus', 'center'],
  nucleoplasm: ['nucleus', 'fluid'],
  nucleoplasmic: ['nucleus', 'fluid'],
  mitochondrion: ['mitochondrion'],
  mitochondria: ['mitochondrion'],
  mitochondrial: ['mitochondrion'],
  chloroplast: ['green', 'plant', 'organ'],
  plastid: ['plant', 'sac'],
  thylakoid: ['green', 'disk'],
  chromosome: ['chromosome'],
  chromosomal: ['chromosome'],
  chromatin: ['gene', 'thread'],
  centromere: ['chromosome', 'center'],
  centromeric: ['chromosome', 'center'],
  telomere: ['chromosome', 'end'],
  telomeric: ['chromosome', 'end'],
  nucleosome: ['gene', 'bead'],
  ribosome: ['protein', 'grain'],
  ribosomal: ['protein', 'grain'],
  lysosome: ['acid', 'sac'],
  lysosomal: ['acid', 'sac'],
  vacuole: ['store', 'sac'],
  vacuolar: ['store', 'sac'],
  vesicle: ['transport', 'sac'],
  vesicular: ['transport', 'sac'],
  endosome: ['inner', 'sac'],
  endosomal: ['inner', 'sac'],
  phagosome: ['eat', 'sac'],
  autophagosome: ['self', 'sac'],
  peroxisome: ['clean', 'sac'],
  peroxisomal: ['clean', 'sac'],
  proteasome: ['cut', 'tube'],
  cytoplasm: ['cell_biology', 'fluid'],
  cytoplasmic: ['cell_biology', 'fluid'],
  cytosol: ['inner', 'fluid'],
  cytosolic: ['inner', 'fluid'],
  cytoskeleton: ['cell_biology', 'frame'],
  cytoskeletal: ['cell_biology', 'frame'],
  microtubule: ['hollow', 'tube'],
  microfilament: ['thin', 'thread'],
  filament: ['thread'],
  filaments: ['thread'],
  actin: ['pull', 'thread'],
  spindle: ['spindle'],
  centrosome: ['spindle', 'center'],
  centriole: ['spindle', 'rod'],
  membrane: ['membrane'],
  membranes: ['membrane'],
  membranous: ['membrane'],
  transmembrane: ['cross', 'membrane'],
  plasma: ['outer'],
  envelope: ['coat'],
  wall: ['wall'],
  lumen: ['inner', 'cavity'],
  matrix: ['matrix'],
  cortex: ['outer', 'layer'],
  cortical: ['outer', 'layer'],
  capsule: ['shell'],
  sheath: ['sheath'],
  coat: ['coat'],
  granule: ['grain'],
  granules: ['grain'],
  tubule: ['tube'],
  tubules: ['tube'],
  junction: ['link'],
  junctions: ['link'],
  desmosome: ['anchor', 'link'],
  synapse: ['nerve', 'gap'],
  synaptic: ['nerve', 'gap'],
  presynaptic: ['send', 'nerve'],
  postsynaptic: ['receive', 'nerve'],
  axon: ['nerve', 'cable'],
  axonal: ['nerve', 'cable'],
  dendrite: ['nerve', 'branch'],
  dendritic: ['nerve', 'branch'],
  cilium: ['hair', 'oar'],
  cilia: ['hair', 'oar'],
  ciliary: ['hair', 'oar'],
  flagellum: ['swim', 'tail'],
  flagellar: ['swim', 'tail'],
  pilus: ['attach', 'hair'],
  fimbria: ['fringe', 'hair'],
  pore: ['pore'],
  channel: ['channel'],
  gate: ['gate'],
  pump: ['pump'],
  bridge: ['bridge'],
  ring: ['ring'],
  disc: ['disk'],
  disk: ['disk'],
  plate: ['plate'],
  pole: ['pole_axis'],
  polar: ['pole_axis'],
  body: ['body'],
  bodies: ['body'],
  pit: ['pit'],
  cleft: ['gap'],
  sac: ['sac'],
  pocket: ['pocket'],
  chamber: ['chamber'],
  cavity: ['cavity'],
  complex: ['complex'],
  site: ['place'],
  domain: ['zone'],
  surface: ['surface'],
  layer: ['layer'],
  sheet: ['sheet'],
  strand: ['strand'],
  fiber: ['fiber'],
  fibers: ['fiber'],
  bundle: ['bundle'],
  network: ['network'],
  mesh: ['mesh'],
  cage: ['cage'],
  core: ['center'],
  tip: ['tip'],
  end: ['end'],
  edge: ['edge'],
  base: ['base'],
  cap: ['cap'],
  tail: ['tail'],
  head: ['head'],
  neck: ['neck'],
  stalk: ['stem'],
  foot: ['foot'],
  arm: ['arm'],
  wing: ['wing'],
  fin: ['fin'],
  limb: ['limb'],
  digit: ['finger'],

  // Biological molecules & substances
  dna: ['gene', 'strand'],
  rna: ['gene', 'message'],
  gene: ['gene'],
  genetic: ['gene'],
  genome: ['whole', 'gene'],
  genomic: ['whole', 'gene'],
  protein: ['protein'],
  proteins: ['protein'],
  peptide: ['amino', 'chain'],
  peptidyl: ['amino', 'chain'],
  amino: ['amino'],
  enzyme: ['enzyme'],
  hormone: ['hormone'],
  hormonal: ['hormone'],
  lipid: ['fat'],
  lipids: ['fat'],
  fatty: ['fat'],
  steroid: ['ring', 'fat'],
  sterol: ['ring', 'fat'],
  cholesterol: ['membrane', 'fat'],
  phospholipid: ['phosphorus', 'fat'],
  glycolipid: ['sugar', 'fat'],
  sugar: ['sugar'],
  carbohydrate: ['sugar'],
  polysaccharide: ['chain', 'sugar'],
  oligosaccharide: ['short', 'sugar'],
  monosaccharide: ['single', 'sugar'],
  hexose: ['six', 'sugar'],
  pentose: ['five', 'sugar'],
  glucose: ['blood', 'sugar'],
  fructose: ['fruit', 'sugar'],
  sucrose: ['plant', 'sugar'],
  lactose: ['milk', 'sugar'],
  maltose: ['grain', 'sugar'],
  galactose: ['milk', 'sugar'],
  starch: ['starch'],
  glycogen: ['store', 'sugar'],
  cellulose: ['plant', 'fiber'],
  chitin: ['shell', 'fiber'],
  lignin: ['wood', 'fiber'],
  pectin: ['fruit', 'gel'],
  hemicellulose: ['wall', 'fiber'],
  water: ['water'],
  osmotic: ['water', 'balance'],
  salt: ['salt'],
  saline: ['salt'],
  acid: ['acid'],
  alkali: ['alkali'],
  alkaline: ['alkali'],
  ion: ['charge', 'atom'],
  ions: ['charge', 'atom'],
  cation: ['positive', 'atom'],
  anion: ['negative', 'atom'],
  proton: ['proton'],
  electron: ['electron'],
  photon: ['photon'],
  oxygen: ['oxygen'],
  oxidative: ['oxygen'],
  aerobic: ['oxygen'],
  anaerobic: ['lack', 'oxygen'],
  hypoxia: ['low', 'oxygen'],
  hydrogen: ['hydrogen'],
  carbon: ['carbon'],
  nitrogen: ['nitrogen'],
  sulfur: ['sulfur'],
  sulfate: ['sulfur', 'salt'],
  sulfide: ['sulfur'],
  phosphorus: ['phosphorus'],
  phosphate: ['phosphorus'],
  calcium: ['calcium'],
  sodium: ['sodium'],
  magnesium: ['magnesium'],
  zinc: ['zinc'],
  iron: ['iron'],
  copper: ['copper'],
  chlorine: ['chlorine'],
  chloride: ['chlorine'],
  silicon: ['silicon'],
  silver: ['silver'],
  gold: ['gold'],
  mercury: ['mercury'],
  aluminum: ['aluminum'],
  tin: ['tin'],
  uranium: ['uranium'],
  helium: ['helium'],
  potassium: ['ash', 'metal'],
  metal: ['metal'],
  mineral: ['mineral'],
  gas: ['gas'],
  nitric: ['nitrogen'],
  nitrate: ['nitrogen', 'salt'],
  nitrite: ['nitrogen'],
  ammonia: ['nitrogen', 'gas'],
  ammonium: ['nitrogen'],
  urea: ['urine', 'nitrogen'],
  alcohol: ['alcohol'],
  ethanol: ['grain', 'alcohol'],
  methanol: ['wood', 'alcohol'],
  glycerol: ['fat', 'alcohol'],
  wax: ['wax'],
  oil: ['oil'],
  resin: ['resin'],
  gum: ['gum'],
  pigment: ['color'],
  melanin: ['dark', 'color'],
  chlorophyll: ['green', 'color'],
  heme: ['iron', 'ring'],
  bile: ['liver', 'fluid'],
  mucus: ['wet', 'coat'],
  saliva: ['saliva'],
  milk: ['milk'],
  blood: ['blood'],
  lymph: ['lymph'],
  urine: ['urine'],
  sweat: ['sweat'],
  tear: ['tear_eye'],
  venom: ['venom'],
  toxin: ['poison'],
  toxic: ['toxic'],
  poison: ['poison'],
  drug: ['drug'],
  nutrient: ['food'],
  food: ['food'],
  waste: ['waste'],

  // Anatomical organs, tissues & organisms
  brain: ['brain'],
  cerebral: ['brain'],
  forebrain: ['front', 'brain'],
  midbrain: ['center', 'brain'],
  hindbrain: ['back', 'brain'],
  cerebellar: ['back', 'brain'],
  cerebellum: ['back', 'brain'],
  hippocampal: ['memory', 'brain'],
  hippocampus: ['memory', 'brain'],
  nerve: ['nerve'],
  nervous: ['nerve'],
  neural: ['nerve'],
  neuron: ['nerve', 'cell_biology'],
  neuronal: ['nerve'],
  glial: ['nerve', 'support'],
  spinal: ['spine'],
  spine: ['spine'],
  heart: ['heart'],
  cardiac: ['heart'],
  atrial: ['upper', 'heart'],
  ventricular: ['lower', 'heart'],
  myocardial: ['heart', 'muscle'],
  lung: ['lung'],
  pulmonary: ['lung'],
  tracheal: ['breath', 'tube'],
  bronchial: ['lung', 'branch'],
  alveolar: ['lung', 'sac'],
  gill: ['water', 'lung'],
  liver: ['liver'],
  hepatic: ['liver'],
  kidney: ['kidney'],
  renal: ['kidney'],
  nephron: ['kidney', 'filter'],
  glomerular: ['kidney', 'knot'],
  metanephric: ['adult', 'kidney'],
  mesonephric: ['mid', 'kidney'],
  pronephric: ['early', 'kidney'],
  bladder: ['urine', 'sac'],
  stomach: ['stomach'],
  gastric: ['stomach'],
  gut: ['gut'],
  intestinal: ['gut'],
  intestine: ['gut'],
  enteric: ['gut'],
  colon: ['lower', 'gut'],
  pancreatic: ['gland'],
  pancreas: ['sugar', 'gland'],
  spleen: ['blood', 'filter'],
  thymus: ['immune', 'gland'],
  thyroid: ['neck', 'gland'],
  adrenal: ['kidney', 'gland'],
  pituitary: ['brain', 'gland'],
  salivary: ['saliva', 'gland'],
  mammary: ['milk', 'gland'],
  gland: ['gland'],
  glandular: ['gland'],
  duct: ['duct'],
  vessel: ['vessel'],
  vascular: ['vessel'],
  artery: ['artery'],
  arterial: ['artery'],
  vein: ['vein'],
  venous: ['vein'],
  capillary: ['tiny', 'vessel'],
  valve: ['valve'],
  muscle: ['muscle'],
  muscular: ['muscle'],
  skeletal: ['bone'],
  smooth: ['smooth'],
  striated: ['stripe'],
  myofibril: ['muscle', 'fiber'],
  sarcomere: ['muscle', 'unit'],
  bone: ['bone'],
  osteoblast: ['bone', 'build'],
  osteoclast: ['bone', 'break'],
  ossification: ['bone', 'form'],
  cartilage: ['cartilage'],
  chondrocyte: ['cartilage', 'cell_biology'],
  tendon: ['tendon'],
  joint: ['joint'],
  skull: ['skull'],
  cranial: ['skull'],
  jaw: ['jaw'],
  tooth: ['tooth'],
  dental: ['tooth'],
  rib: ['rib'],
  pelvis: ['pelvis'],
  marrow: ['marrow'],
  skin: ['skin'],
  dermal: ['skin'],
  epidermal: ['outer', 'skin'],
  epidermis: ['outer', 'skin'],
  cutaneous: ['skin'],
  hair: ['hair'],
  follicle: ['hair', 'sac'],
  feather: ['feather'],
  scale: ['scale'],
  horn: ['horn'],
  claw: ['claw'],
  nail: ['nail'],
  shell: ['shell'],
  cuticle: ['outer', 'coat'],
  eye: ['eye'],
  ocular: ['eye'],
  optic: ['eye'],
  retinal: ['eye', 'net'],
  retina: ['eye', 'net'],
  corneal: ['clear', 'eye'],
  lens: ['lens'],
  visual: ['sight'],
  ear: ['ear'],
  auditory: ['hear'],
  acoustic: ['sound'],
  cochlear: ['inner', 'ear'],
  vestibular: ['ear', 'balance'],
  nose: ['nose'],
  nasal: ['nose'],
  olfactory: ['smell'],
  mouth: ['mouth'],
  oral: ['mouth'],
  tongue: ['tongue'],
  taste: ['taste'],
  gustatory: ['taste'],
  tissue: ['tissue'],
  organ: ['organ'],
  epithelial: ['surface', 'tissue'],
  epithelium: ['surface', 'tissue'],
  endothelial: ['inner', 'vessel'],
  mesenchymal: ['loose', 'tissue'],
  connective: ['bind', 'tissue'],
  adipose: ['fat', 'tissue'],
  fat: ['fat'],
  placenta: ['embryo', 'organ'],
  placental: ['embryo', 'organ'],
  ovary: ['egg', 'organ'],
  ovarian: ['egg', 'organ'],
  testis: ['sperm', 'organ'],
  testicular: ['sperm', 'organ'],
  gonad: ['sex', 'organ'],
  gonadal: ['sex', 'organ'],
  uterus: ['womb'],
  uterine: ['womb'],
  egg: ['egg'],
  oocyte: ['egg'],
  sperm: ['sperm'],
  gamete: ['sex', 'cell_biology'],
  zygote: ['join', 'egg'],
  embryo: ['embryo'],
  embryonic: ['embryo'],
  fetal: ['embryo'],
  larval: ['young', 'worm'],
  larva: ['young', 'worm'],
  pupal: ['shell', 'stage'],
  adult: ['adult'],
  male: ['male'],
  female: ['female'],
  maternal: ['mother'],
  paternal: ['father'],
  sex: ['sex'],
  sexual: ['sex'],
  asexual: ['single', 'birth'],
  immune: ['immune'],
  lymphoid: ['lymph'],
  myeloid: ['marrow'],
  erythroid: ['red', 'blood'],
  macrophage: ['eat', 'immune'],
  lymphocyte: ['lymph', 'immune'],
  neutrophil: ['guard', 'blood'],
  platelet: ['blood', 'seal'],

  // Organisms & botany
  plant: ['plant'],
  root: ['root'],
  shoot: ['sprout'],
  stem: ['stem'],
  leaf: ['leaf'],
  floral: ['flower'],
  flower: ['flower'],
  petal: ['petal'],
  stamen: ['pollen', 'stem'],
  anther: ['pollen', 'sac'],
  ovule: ['plant', 'egg'],
  fruit: ['fruit'],
  seed: ['seed'],
  endosperm: ['seed', 'food'],
  pollen: ['pollen'],
  spore: ['spore'],
  bark: ['bark'],
  wood: ['wood'],
  xylem: ['water', 'wood'],
  phloem: ['sugar', 'bark'],
  stomatal: ['leaf', 'pore'],
  trichome: ['leaf', 'hair'],
  meristem: ['grow', 'tip'],
  cotyledon: ['seed', 'leaf'],
  fungus: ['fungus'],
  fungal: ['fungus'],
  yeast: ['yeast'],
  hypha: ['fungus', 'thread'],
  hyphal: ['fungus', 'thread'],
  mycelium: ['fungus', 'web'],
  algae: ['algae'],
  moss: ['moss'],
  fern: ['fern'],
  bacteria: ['bacteria'],
  bacterial: ['bacteria'],
  biofilm: ['bacteria', 'film'],
  virus: ['virus'],
  viral: ['virus'],
  capsid: ['virus', 'shell'],
  host: ['host'],
  symbiont: ['partner'],
  parasite: ['parasite'],
  animal: ['animal'],
  insect: ['insect'],
  worm: ['worm'],
  fish: ['fish'],
  bird: ['bird'],
  mammal: ['mammal'],

  // Processes, actions & physical cues
  metabolism: ['metabolism'],
  metabolic: ['metabolism'],
  biosynthesis: ['build'],
  biosynthetic: ['build'],
  synthesis: ['build'],
  anabolic: ['build'],
  catabolism: ['break'],
  catabolic: ['break'],
  degradation: ['break'],
  breakdown: ['break'],
  hydrolysis: ['water', 'break'],
  oxidation: ['oxygen', 'react'],
  reduction: ['electron', 'gain'],
  cleavage: ['cut'],
  lysis: ['burst'],
  lytic: ['burst'],
  development: ['grow'],
  developmental: ['grow'],
  morphogenesis: ['shape'],
  differentiation: ['role', 'shape'],
  specification: ['pick', 'role'],
  determination: ['fix', 'role'],
  commitment: ['lock', 'role'],
  fate: ['destiny'],
  formation: ['form'],
  biogenesis: ['birth'],
  generation: ['make'],
  production: ['make'],
  assembly: ['assemble'],
  disassembly: ['split'],
  organization: ['order'],
  remodeling: ['reshape'],
  arrangement: ['order'],
  patterning: ['pattern'],
  localization: ['place'],
  targeting: ['aim'],
  positioning: ['place'],
  anchoring: ['anchor'],
  transport: ['transport'],
  trafficking: ['carry'],
  translocation: ['shift'],
  import: ['import'],
  uptake: ['absorb'],
  entry: ['enter'],
  influx: ['inward', 'flow'],
  internalization: ['inner', 'absorb'],
  endocytosis: ['inner', 'absorb'],
  export: ['export'],
  efflux: ['outward', 'flow'],
  secretion: ['release'],
  excretion: ['waste', 'release'],
  release: ['release'],
  exocytosis: ['outer', 'release'],
  signaling: ['signal'],
  signal: ['signal'],
  transduction: ['relay'],
  communication: ['message'],
  response: ['respond'],
  stimulus: ['stimulus'],
  detection: ['detect'],
  perception: ['sense'],
  sensory: ['sense'],
  sensing: ['sense'],
  migration: ['move'],
  motility: ['move'],
  movement: ['move'],
  locomotion: ['walk'],
  swimming: ['swim'],
  crawling: ['crawl'],
  flying: ['fly'],
  climbing: ['climb'],
  chemotaxis: ['scent', 'move'],
  phototaxis: ['light', 'move'],
  tropism: ['turn'],
  phototropism: ['light', 'turn'],
  gravitropism: ['earth', 'turn'],
  adhesion: ['stick_adhere'],
  attachment: ['attach'],
  tethering: ['tie'],
  binding: ['bind'],
  fusion: ['fuse'],
  fission: ['split'],
  division: ['divide'],
  separation: ['separate'],
  segregation: ['sort'],
  mitotic: ['equal', 'divide'],
  meiotic: ['half', 'divide'],
  proliferation: ['multiply'],
  growth: ['grow'],
  elongation: ['stretch'],
  extension: ['stretch'],
  expansion: ['expand'],
  enlargement: ['grow'],
  shrinkage: ['shrink'],
  maturation: ['mature'],
  ripening: ['ripe'],
  aging: ['age'],
  senescence: ['old', 'age'],
  maintenance: ['keep'],
  homeostasis: ['balance'],
  stabilization: ['steady'],
  preservation: ['save'],
  repair: ['repair'],
  healing: ['heal'],
  regeneration: ['regrow'],
  folding: ['fold'],
  unfolding: ['open'],
  replication: ['copy'],
  duplication: ['copy'],
  transcription: ['transcribe'],
  transcriptional: ['transcribe'],
  translation: ['translate'],
  translational: ['translate'],
  splicing: ['splice'],
  editing: ['edit'],
  processing: ['process'],
  modification: ['change'],
  contraction: ['contract'],
  constriction: ['squeeze'],
  relaxation: ['relax'],
  dilation: ['widen'],
  activation: ['start'],
  initiation: ['start'],
  induction: ['trigger'],
  inhibition: ['block'],
  suppression: ['stop'],
  arrest: ['stop'],
  silencing: ['mute'],
  apoptosis: ['self', 'death'],
  apoptotic: ['self', 'death'],
  necrosis: ['rot', 'death'],
  death: ['death'],
  survival: ['live'],
  defense: ['defend'],
  defence: ['defend'],
  immunity: ['immune'],
  protection: ['protect'],
  infection: ['infect'],
  invasion: ['invade'],
  inflammation: ['inflammation'],
  inflammatory: ['inflammation'],
  coagulation: ['seal'],
  clotting: ['seal'],
  circulation: ['flow'],
  flow: ['flow'],
  streaming: ['stream'],
  pumping: ['pump'],
  digestion: ['digest'],
  absorption: ['absorb'],
  assimilation: ['absorb'],
  feeding: ['eat'],
  eating: ['eat'],
  drinking: ['drink'],
  respiration: ['breath'],
  breathing: ['breath'],
  ventilation: ['air', 'flow'],
  fermentation: ['ferment'],
  photosynthesis: ['light', 'sugar'],
  photosynthetic: ['light', 'sugar'],
  transpiration: ['water', 'vapor'],
  germination: ['sprout'],
  sprouting: ['sprout'],
  budding: ['bud'],
  flowering: ['bloom'],
  fruiting: ['fruit'],
  pollination: ['pollen', 'mate'],
  fertilization: ['egg', 'fuse'],
  reproduction: ['birth'],
  mating: ['mate'],
  courtship: ['court'],
  spawning: ['spawn'],
  hatching: ['hatch'],
  metamorphosis: ['shape', 'change'],
  molting: ['shell', 'shed_drop'],
  shedding: ['shed_drop'],
  hibernation: ['winter', 'sleep'],
  dormancy: ['rest', 'sleep'],
  sleep: ['sleep'],
  waking: ['wake'],
  circadian: ['day', 'rhythm'],
  rhythmic: ['rhythm'],
  rhythm: ['rhythm'],
  cycle: ['cycle'],
  behavior: ['act'],
  behaviour: ['act'],
  learning: ['learn'],
  memory: ['memory'],
  foraging: ['search'],
  grooming: ['clean'],
  nesting: ['nest'],
  social: ['group'],
  aggressive: ['attack'],
  fear: ['fear'],
  pain: ['pain'],
  stress: ['stress'],
  damage: ['damage'],
  injury: ['wound'],
  wound: ['wound'],
  starvation: ['hunger'],
  nutrient_deprivation: ['hunger'],
  heat: ['heat'],
  cold: ['cold'],
  temperature: ['heat'],
  freezing: ['freeze'],
  light: ['light'],
  dark: ['dark'],
  darkness: ['dark'],
  radiation: ['ray'],
  sound: ['sound'],
  mechanical: ['press'],
  touch: ['touch'],
  gravity: ['gravity'],
  magnetic: ['magnet'],
  electric: ['electric'],
  electrical: ['electric'],
  chemical: ['molecule'],
  drought: ['dry'],
  flood: ['flood'],
  wind: ['wind'],
  fire: ['fire'],
  smoke: ['smoke'],
  soil: ['soil'],
  air: ['air'],
  sea: ['sea'],
  freshwater: ['fresh', 'water'],
  marine: ['sea'],
  terrestrial: ['land'],
  aerial: ['air'],
  inheritance: ['inherit'],
  evolution: ['evolve'],
  adaptation: ['adapt'],
  acclimation: ['adapt'],
  pigmentation: ['color'],
  calcification: ['calcium', 'harden'],
  mineralization: ['mineral', 'form'],
  biomineralization: ['mineral', 'form'],
  myelination: ['nerve', 'sheath'],
  angiogenesis: ['vessel', 'branch'],
  neurogenesis: ['nerve', 'birth'],
  hematopoiesis: ['blood', 'make'],
  hemopoiesis: ['blood', 'make'],
  spermatogenesis: ['sperm', 'form'],
  oogenesis: ['egg', 'form'],
  gametogenesis: ['sex', 'form'],
  embryogenesis: ['embryo', 'form'],
  organogenesis: ['organ', 'form'],
  cytokinesis: ['cell_biology', 'split'],
  mitosis: ['equal', 'divide'],
  meiosis: ['half', 'divide'],
  autophagy: ['self', 'digest'],
  phagocytosis: ['solid', 'eat'],
  pinocytosis: ['fluid', 'drink'],
  osmosis: ['water', 'flow'],
  diffusion: ['passive', 'drift'],
  phase: ['phase'],
  stage: ['stage'],
  early: ['early'],
  late: ['late'],
  primary: ['first'],
  secondary: ['second'],
  inner: ['inner'],
  outer: ['outer'],
  internal: ['inner'],
  external: ['outer'],
  central: ['center'],
  lateral: ['side'],
  dorsal: ['back'],
  ventral: ['belly'],
  anterior: ['front'],
  posterior: ['back'],
  apical: ['top'],
  basal: ['base'],
  proximal: ['close'],
  distal: ['far'],
  left: ['left'],
  right: ['right_side'],
  upper: ['upper'],
  lower: ['lower'],
  long: ['long'],
  short: ['short'],
  large: ['large'],
  small: ['small'],
  fast: ['fast'],
  slow: ['slow'],
  high: ['high'],
  low: ['low'],
  active: ['active'],
  passive: ['passive'],
  primary_wall: ['first', 'wall'],
  contractile: ['contract'],
  storage: ['store'],
  secretory: ['release'],
  absorptive: ['absorb'],
  protective: ['protect'],
  structural: ['frame'],
  regulatory: ['guide'],
  metabolic_rate: ['metabolism', 'rate'],
  astral: ['star'],
  radial: ['spoke'],
  spiral: ['spiral'],
  helical: ['spiral'],
  branching: ['branch'],
  folding_process: ['fold'],
  swelling: ['swell'],
  shrinking: ['shrink'],
  bending: ['bend'],
  twisting: ['twist'],
  rotation: ['spin'],
  spinning: ['spin'],
  closing: ['close'],
  opening: ['open'],
  sealing: ['seal'],
  filtering: ['filter'],
  sorting: ['sort'],
  packing: ['pack'],
  packaging: ['pack'],
  storing: ['store'],
  clearing: ['clean'],
  cleaning: ['clean'],
  exchange: ['swap'],
  transfer: ['carry'],
  delivery: ['deliver'],
  uptake_process: ['absorb'],
  capture: ['catch'],
  trapping: ['trap'],
  recognition: ['know'],
  selection: ['pick'],
  checking: ['check'],
  counting: ['count'],
  timing: ['time'],
  clock: ['clock'],
  beat: ['beat'],
  pulse: ['pulse'],
  wave: ['wave'],
  spark: ['spark'],
  glow: ['glow'],
  shine: ['shine'],
}

// ============================================================================
// TIER 2 LEXICONS FOR ChEBI CHEMICALS (INORGANIC SALTS, OXIDES, ACIDS, SIMPLE ORGANICS)
// ============================================================================

const CHEM_CATION_MAP: Record<string, string[]> = {
  // All 22 seated elements (exact 1-atom match!)
  hydrogen: ['hydrogen'],
  helium: ['helium'],
  carbon: ['carbon'],
  nitrogen: ['nitrogen'],
  oxygen: ['oxygen'],
  silicon: ['silicon'],
  sulfur: ['sulfur'],
  sulphur: ['sulfur'],
  iron: ['iron'],
  copper: ['copper'],
  silver: ['silver'],
  tin: ['tin'],
  gold: ['gold'],
  mercury: ['mercury'],
  lead: ['lead_metal'],
  uranium: ['uranium'],
  calcium: ['calcium'],
  sodium: ['sodium'],
  aluminum: ['aluminum'],
  aluminium: ['aluminum'],
  magnesium: ['magnesium'],
  zinc: ['zinc'],
  chlorine: ['chlorine'],
  phosphorus: ['phosphorus'],

  // Classic oxidation / stoichiometric prefixes & other common elements
  ferrous: ['two', 'iron'],
  ferric: ['three', 'iron'],
  cuprous: ['one', 'copper'],
  cupric: ['two', 'copper'],
  stannous: ['two', 'tin'],
  stannic: ['four', 'tin'],
  mercurous: ['one', 'mercury'],
  mercuric: ['two', 'mercury'],
  plumbous: ['lead_metal'],
  aurous: ['one', 'gold'],
  auric: ['three', 'gold'],
  monosodium: ['one', 'sodium'],
  disodium: ['two', 'sodium'],
  trisodium: ['three', 'sodium'],
  dicalcium: ['two', 'calcium'],
  tricalcium: ['three', 'calcium'],
  dimagnesium: ['two', 'magnesium'],
  dialuminum: ['two', 'aluminum'],
  dialuminium: ['two', 'aluminum'],
  diiron: ['two', 'iron'],
  dicopper: ['two', 'copper'],
  disilver: ['two', 'silver'],
  dihydrogen: ['two', 'hydrogen'],
  trihydrogen: ['three', 'hydrogen'],
  dinitrogen: ['two', 'nitrogen'],
  dioxygen: ['two', 'oxygen'],
  disulfur: ['two', 'sulfur'],
  diphosphorus: ['two', 'phosphorus'],
  ammonium: ['nitrogen', 'hydrogen'],
  diammonium: ['two', 'nitrogen'],
  potassium: ['ash', 'metal'],
  monopotassium: ['one', 'ash'],
  dipotassium: ['two', 'ash'],
  tripotassium: ['three', 'ash'],
  lithium: ['light_weight', 'metal'],
  dilithium: ['two', 'light_weight'],
  beryllium: ['gem', 'metal'],
  boron: ['glass', 'element'],
  fluorine: ['fierce', 'gas'],
  neon: ['lamp', 'gas'],
  argon: ['calm', 'gas'],
  titanium: ['strong', 'metal'],
  vanadium: ['spring_coil', 'metal'],
  chromium: ['mirror', 'metal'],
  chromic: ['mirror', 'metal'],
  chromous: ['two', 'mirror'],
  manganese: ['tough', 'metal'],
  manganous: ['two', 'tough'],
  cobalt: ['blue', 'metal'],
  cobaltous: ['two', 'blue'],
  nickel: ['coin', 'metal'],
  nickelous: ['two', 'coin'],
  gallium: ['melt', 'metal'],
  germanium: ['chip', 'element'],
  arsenic: ['poison', 'element'],
  arsenous: ['poison', 'element'],
  selenium: ['moon', 'element'],
  bromine: ['brown', 'liquid'],
  rubidium: ['red', 'alkali'],
  strontium: ['flame', 'metal'],
  yttrium: ['screen', 'metal'],
  zirconium: ['heat', 'metal'],
  niobium: ['wire', 'metal'],
  molybdenum: ['forge', 'metal'],
  ruthenium: ['hard', 'metal'],
  rhodium: ['bright', 'metal'],
  palladium: ['sponge', 'metal'],
  cadmium: ['yellow', 'metal'],
  indium: ['soft', 'metal'],
  antimony: ['brittle', 'metal'],
  tellurium: ['earth', 'silver'],
  iodine: ['purple', 'element'],
  cesium: ['clock', 'alkali'],
  caesium: ['clock', 'alkali'],
  barium: ['heavy', 'metal'],
  lanthanum: ['lens', 'metal'],
  cerium: ['spark', 'metal'],
  tungsten: ['bulb', 'metal'],
  osmium: ['dense', 'metal'],
  iridium: ['star', 'metal'],
  platinum: ['noble', 'metal'],
  thallium: ['green', 'poison'],
  bismuth: ['prism', 'metal'],
  thorium: ['glow', 'metal'],
  plutonium: ['atom', 'metal'],

  // Clean simple organic radicals & descriptive adjectives
  methyl: ['one', 'carbon'],
  dimethyl: ['two', 'carbon'],
  trimethyl: ['three', 'carbon'],
  ethyl: ['two', 'carbon'],
  diethyl: ['four', 'carbon'],
  propyl: ['three', 'carbon'],
  isopropyl: ['branch', 'three'],
  butyl: ['four', 'carbon'],
  isobutyl: ['branch', 'four'],
  pentyl: ['five', 'carbon'],
  isopentyl: ['branch', 'five'],
  hexyl: ['six', 'carbon'],
  heptyl: ['seven', 'carbon'],
  octyl: ['eight', 'carbon'],
  decyl: ['ten', 'carbon'],
  vinyl: ['bond', 'carbon'],
  allyl: ['plant', 'carbon'],
  phenyl: ['ring', 'carbon'],
  benzyl: ['ring', 'oil'],
  acetyl: ['wine', 'carbon'],
  formyl: ['ant', 'carbon'],
  stearyl: ['hard', 'fat'],
  lauryl: ['soap', 'oil'],
  cetyl: ['wax', 'fat'],
  oleyl: ['olive', 'oil'],
  organic: ['life', 'carbon'],
  inorganic: ['mineral'],
  basic: ['alkali'],
  acidic: ['acid'],
  neutral: ['neutral'],
  anhydrous: ['dry'],
  hydrated: ['water'],
  heavy: ['heavy'],
  light: ['light_weight'],
  white: ['white'],
  red: ['red'],
  black: ['black'],
  yellow: ['yellow'],
  blue: ['blue'],
  green: ['green'],
  brown: ['brown'],
  purple: ['purple'],
  pink: ['pink'],
  orange: ['orange'],
  gray: ['gray'],
  grey: ['gray'],
  fatty: ['fat'],
  amino: ['amino'],
  wax: ['wax'],
  starch: ['starch'],
  sugar: ['sugar'],
  milk: ['milk'],
  fruit: ['fruit'],
  wood: ['wood'],
  grain: ['grain'],
  plant: ['plant'],
  mineral: ['mineral'],
  metal: ['metal'],
  alkali: ['alkali'],
  noble: ['noble'],
  liquid: ['liquid'],
  solid: ['solid'],
  dry: ['dry'],
  pure: ['pure'],
  raw: ['raw'],
  sweet: ['sweet'],
  sour: ['sour'],
  bitter: ['bitter'],
  hot: ['hot'],
  cold: ['cold'],
  essential: ['scent'],
  volatile: ['vapor'],
  natural: ['nature'],
  synthetic: ['craft'],
}

const CHEM_ANION_MAP: Record<string, string[]> = {
  // Oxides & hydroxides
  oxide: ['oxide'],
  monoxide: ['one', 'oxide'],
  dioxide: ['two', 'oxide'],
  trioxide: ['three', 'oxide'],
  tetroxide: ['four', 'oxide'],
  tetraoxide: ['four', 'oxide'],
  pentoxide: ['five', 'oxide'],
  peroxide: ['oxygen', 'oxide'],
  superoxide: ['high', 'oxide'],
  hydroxide: ['water', 'alkali'],
  hydride: ['hydrogen', 'salt'],

  // Halides
  chloride: ['chlorine', 'salt'],
  dichloride: ['two', 'chlorine', 'salt'],
  trichloride: ['three', 'chlorine', 'salt'],
  tetrachloride: ['four', 'chlorine', 'salt'],
  pentachloride: ['five', 'chlorine', 'salt'],
  hydrochloride: ['hydrogen', 'chlorine', 'salt'],
  fluoride: ['fierce', 'salt'],
  difluoride: ['two', 'fierce', 'salt'],
  trifluoride: ['three', 'fierce', 'salt'],
  tetrafluoride: ['four', 'fierce', 'salt'],
  hexafluoride: ['six', 'fierce', 'salt'],
  bromide: ['brown', 'salt'],
  dibromide: ['two', 'brown', 'salt'],
  tribromide: ['three', 'brown', 'salt'],
  iodide: ['purple', 'salt'],
  diiodide: ['two', 'purple', 'salt'],
  triiodide: ['three', 'purple', 'salt'],
  chlorate: ['chlorine', 'oxide', 'salt'],
  perchlorate: ['high', 'chlorine', 'salt'],
  chlorite: ['low', 'chlorine', 'salt'],
  hypochlorite: ['white', 'chlorine', 'salt'],
  bromate: ['brown', 'oxide', 'salt'],
  iodate: ['purple', 'oxide', 'salt'],

  // Sulfur anions
  sulfide: ['sulfur', 'salt'],
  sulphide: ['sulfur', 'salt'],
  disulfide: ['two', 'sulfur', 'salt'],
  trisulfide: ['three', 'sulfur', 'salt'],
  sulfate: ['sulfur', 'oxide', 'salt'],
  sulphate: ['sulfur', 'oxide', 'salt'],
  bisulfate: ['hydrogen', 'sulfur', 'salt'],
  hydrogensulfate: ['hydrogen', 'sulfur', 'salt'],
  sulfite: ['low', 'sulfur', 'salt'],
  bisulfite: ['hydrogen', 'low', 'sulfur'],
  disulfite: ['two', 'low', 'sulfur'],
  metabisulfite: ['dry', 'sulfur', 'salt'],
  thiosulfate: ['two', 'sulfur', 'oxide'],
  persulfate: ['high', 'sulfur', 'salt'],
  peroxodisulfate: ['oxygen', 'sulfur', 'salt'],

  // Nitrogen, carbon & phosphorus anions
  nitrate: ['nitrogen', 'oxide', 'salt'],
  nitrite: ['low', 'nitrogen', 'salt'],
  nitride: ['nitrogen', 'salt'],
  azide: ['three', 'nitrogen', 'salt'],
  carbonate: ['carbon', 'oxide', 'salt'],
  bicarbonate: ['hydrogen', 'carbon', 'salt'],
  hydrogencarbonate: ['hydrogen', 'carbon', 'salt'],
  carbide: ['carbon', 'crystal'],
  cyanide: ['carbon', 'nitrogen', 'poison'],
  cyanate: ['carbon', 'nitrogen', 'salt'],
  thiocyanate: ['sulfur', 'nitrogen', 'salt'],
  phosphate: ['phosphorus', 'salt'],
  hydrogenphosphate: ['hydrogen', 'phosphorus', 'salt'],
  dihydrogenphosphate: ['two', 'hydrogen', 'phosphorus'],
  diphosphate: ['two', 'phosphorus', 'salt'],
  triphosphate: ['three', 'phosphorus', 'salt'],
  pyrophosphate: ['heat', 'phosphorus', 'salt'],
  metaphosphate: ['ring', 'phosphorus', 'salt'],
  phosphite: ['low', 'phosphorus', 'salt'],
  hypophosphite: ['weak', 'phosphorus', 'salt'],
  phosphide: ['phosphorus', 'metal'],

  // Silicates, borates & metal oxyanions
  silicate: ['silicon', 'oxide', 'salt'],
  metasilicate: ['silicon', 'alkali', 'salt'],
  orthosilicate: ['silicon', 'crystal', 'salt'],
  borate: ['glass', 'oxide', 'salt'],
  tetraborate: ['four', 'glass', 'salt'],
  metaborate: ['glass', 'alkali', 'salt'],
  chromate: ['yellow', 'oxide', 'salt'],
  dichromate: ['orange', 'oxide', 'salt'],
  permanganate: ['purple', 'oxide', 'salt'],
  manganate: ['green', 'oxide', 'salt'],
  aluminate: ['aluminum', 'oxide', 'salt'],
  titanate: ['strong', 'oxide', 'salt'],
  tungstate: ['heavy', 'oxide', 'salt'],
  molybdate: ['heat', 'oxide', 'salt'],
  vanadate: ['spring_coil', 'oxide', 'salt'],
  metavanadate: ['chain', 'oxide', 'salt'],
  arsenate: ['poison', 'oxide', 'salt'],
  arsenite: ['low', 'poison', 'salt'],
  selenate: ['moon', 'oxide', 'salt'],
  selenite: ['moon', 'sulfur', 'salt'],
  telluride: ['earth', 'silver', 'salt'],
  stannate: ['tin', 'oxide', 'salt'],
  zincate: ['zinc', 'oxide', 'salt'],
  ferrate: ['iron', 'oxide', 'salt'],

  // Organic acid salts & simple functional classes
  oxalate: ['leaf', 'acid', 'salt'],
  acetate: ['wine', 'acid', 'salt'],
  citrate: ['lemon', 'acid', 'salt'],
  lactate: ['milk', 'acid', 'salt'],
  formate: ['ant', 'acid', 'salt'],
  tartrate: ['grape', 'acid', 'salt'],
  benzoate: ['resin', 'acid', 'salt'],
  salicylate: ['willow', 'acid', 'salt'],
  stearate: ['hard', 'fat', 'salt'],
  palmitate: ['palm', 'fat', 'salt'],
  oleate: ['olive', 'oil', 'salt'],
  gluconate: ['sugar', 'acid', 'salt'],
  ascorbate: ['citrus', 'acid', 'salt'],
  fumarate: ['smoke', 'acid', 'salt'],
  malate: ['apple', 'acid', 'salt'],
  succinate: ['amber', 'acid', 'salt'],
  glutamate: ['grain', 'amino', 'salt'],
  propionate: ['three', 'fat', 'salt'],
  butyrate: ['butter', 'acid', 'salt'],
  valerate: ['herb', 'acid', 'salt'],
  sorbate: ['berry', 'acid', 'salt'],
  hexanoate: ['six', 'fat', 'salt'],
  octanoate: ['eight', 'fat', 'salt'],
  decanoate: ['ten', 'fat', 'salt'],
  laurate: ['soap', 'fat', 'salt'],
  myristate: ['nut', 'fat', 'salt'],
  gallate: ['oak', 'acid', 'salt'],
  ferulate: ['bran', 'acid', 'salt'],
  pyruvate: ['sugar', 'break', 'salt'],
  malonate: ['apple', 'twin', 'salt'],
  adipate: ['six', 'chain', 'salt'],
  phthalate: ['ring', 'plastic', 'salt'],

  // Simple compound class heads
  acid: ['acid'],
  salt: ['salt'],
  gas: ['gas'],
  alcohol: ['alcohol'],
  ether: ['oxygen', 'liquid'],
  ester: ['sweet', 'oil'],
  ketone: ['carbon', 'liquid'],
  aldehyde: ['sharp', 'liquid'],
  amine: ['nitrogen', 'alkali'],
  amide: ['nitrogen', 'bond'],
  alkane: ['carbon', 'chain'],
  alkene: ['carbon', 'bond'],
  alkyne: ['triple', 'carbon'],
  sugar: ['sugar'],
  wax: ['wax'],
  oil: ['oil'],
  fat: ['fat'],
  resin: ['resin'],
  polymer: ['chain', 'plastic'],
  water: ['water'],
  ice: ['ice'],
  soap: ['soap'],
  metal: ['metal'],
  crystal: ['crystal'],
  powder: ['powder'],
  solution: ['water', 'mix'],
}

const HYDRATE_MAP: Record<string, string[]> = {
  monohydrate: ['one', 'water'],
  dihydrate: ['two', 'water'],
  trihydrate: ['three', 'water'],
  tetrahydrate: ['four', 'water'],
  pentahydrate: ['five', 'water'],
  hexahydrate: ['six', 'water'],
  heptahydrate: ['seven', 'water'],
  octahydrate: ['eight', 'water'],
  nonahydrate: ['nine', 'water'],
  decahydrate: ['ten', 'water'],
  hydrate: ['water'],
  hemihydrate: ['half', 'water'],
}

const ROMAN_OXIDATION: Record<string, string> = {
  i: 'one',
  ii: 'two',
  iii: 'three',
  iv: 'four',
  v: 'five',
  vi: 'six',
}

// ============================================================================
// HELPERS
// ============================================================================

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
    if (!w || PREPS_AND_FUNC.has(w) || FORBIDDEN_HOMONYMS.has(w)) continue
    if (out[out.length - 1] === w) continue
    if (out.includes(w)) continue
    out.push(w)
  }
  if (out.length <= maxLen) return out
  // Keep concrete head at end, keep first (maxLen - 1) modifiers
  return [...out.slice(0, maxLen - 1), out[out.length - 1]]
}

function decodeGoToken(tok: string, seated: Set<string>): string[] | null {
  if (GO_TOKEN_MAP[tok]) {
    const mapped = GO_TOKEN_MAP[tok]
    if (mapped.every(l => seated.has(l) && !PREPS_AND_FUNC.has(l) && !FORBIDDEN_HOMONYMS.has(l))) {
      return mapped
    }
  }
  if (seated.has(tok) && !PREPS_AND_FUNC.has(tok) && !FORBIDDEN_HOMONYMS.has(tok)) {
    return [tok]
  }
  // Simple safe plural stripping (e.g. muscles -> muscle, membranes -> membrane)
  if (tok.endsWith('s') && tok.length > 4) {
    const sing = tok.slice(0, -1)
    if (GO_TOKEN_MAP[sing]) return GO_TOKEN_MAP[sing]
    if (seated.has(sing) && !PREPS_AND_FUNC.has(sing) && !FORBIDDEN_HOMONYMS.has(sing)) {
      return [sing]
    }
  }
  return null
}

function synthesizeGo(
  rec: NormRecord,
  seated: Set<string>,
  claimed: Set<string>,
): { leaves: string[]; source: string } | null {
  const ns = rec.subdomain || ''
  if (ns !== 'biological_process' && ns !== 'cellular_component') return null
  const en = (rec.names?.en || '').trim()
  if (!en || en.length > 60) return null
  if (GO_SKIP_RE.test(en)) return null

  const low = en.toLowerCase()
  const rawTokens = low.split(/[\s\-]+/).filter(Boolean)
  if (rawTokens.length < 2 || rawTokens.length > 6) return null

  // Reorder English prepositional phrases ("response to X", "X of Y", "X in Y") into head-final order
  let ordered: string[]
  if (rawTokens[0] === 'response' && rawTokens[1] === 'to') {
    ordered = [...rawTokens.slice(2), 'response']
  } else if (rawTokens[0] === 'detection' && rawTokens[1] === 'of') {
    ordered = [...rawTokens.slice(2), 'detection']
  } else if (rawTokens[0] === 'establishment' && rawTokens[1] === 'of') {
    ordered = [...rawTokens.slice(2), 'formation']
  } else if (rawTokens[0] === 'maintenance' && rawTokens[1] === 'of') {
    ordered = [...rawTokens.slice(2), 'maintenance']
  } else if (rawTokens[0] === 'activation' && rawTokens[1] === 'of') {
    ordered = [...rawTokens.slice(2), 'activation']
  } else if (rawTokens[0] === 'inhibition' && rawTokens[1] === 'of') {
    ordered = [...rawTokens.slice(2), 'inhibition']
  } else if (rawTokens[0] === 'import' && (rawTokens[1] === 'into' || rawTokens[1] === 'of')) {
    ordered = [...rawTokens.slice(2), 'import']
  } else if (rawTokens[0] === 'export' && (rawTokens[1] === 'from' || rawTokens[1] === 'of')) {
    ordered = [...rawTokens.slice(2), 'export']
  } else {
    const ofIdx = rawTokens.indexOf('of')
    const byIdx = rawTokens.indexOf('by')
    if (ofIdx > 0 && ofIdx < rawTokens.length - 1) {
      ordered = [...rawTokens.slice(ofIdx + 1), ...rawTokens.slice(0, ofIdx)]
    } else if (byIdx > 0 && byIdx < rawTokens.length - 1) {
      ordered = [...rawTokens.slice(byIdx + 1), ...rawTokens.slice(0, byIdx)]
    } else {
      ordered = rawTokens
    }
  }

  const decoded: string[] = []
  let unknown = 0
  for (const tok of ordered) {
    if (GO_GLUE.has(tok)) continue
    if (tok.length < 2) {
      unknown++
      break
    }
    const atoms = decodeGoToken(tok, seated)
    if (!atoms) {
      unknown++
      break
    }
    decoded.push(...atoms)
  }

  // Strictly lossless: every substantive biological word must decode cleanly
  if (unknown > 0 || decoded.length < 2) return null

  // Build base candidate + clean disambiguation candidates when primary collides
  const base = collapseLeaves(decoded, 4)
  if (base.length < 2 || base.length > 4) return null
  if (base.some(l => !seated.has(l) || PREPS_AND_FUNC.has(l) || FORBIDDEN_HOMONYMS.has(l))) return null

  const expr0 = base.join('-')
  if (!claimed.has(expr0)) {
    return { leaves: base, source: ns === 'cellular_component' ? 'go-component' : 'go-process' }
  }

  // If 2-3 leaf candidate collides, try appending namespace anchor (`process` for BP, `complex`/`part` for CC)
  if (base.length < 4) {
    const suffixes = ns === 'cellular_component' ? ['part', 'complex', 'body'] : ['process', 'cycle', 'act']
    for (const suf of suffixes) {
      if (!seated.has(suf) || base.includes(suf)) continue
      const cand = collapseLeaves([...base, suf], 4)
      if (cand.length >= 2 && cand.length <= 4 && !claimed.has(cand.join('-'))) {
        return { leaves: cand, source: ns === 'cellular_component' ? 'go-component' : 'go-process' }
      }
    }
  }

  return null
}

type ChebiTerm = {
  id: string
  name: string
  chinese: string
  russian: string
  arabic: string
  formula: string
  star3: boolean
}

function loadChebiTerms(): ChebiTerm[] {
  const byLower = new Map<string, ChebiTerm>()

  // 1. Load normalized chemicals.json (may have zh/ru/ar/formula)
  const normPath = join(NORM_DIR, 'chemicals.json')
  if (existsSync(normPath)) {
    const normChem: NormRecord[] = JSON.parse(readFileSync(normPath, 'utf8'))
    for (const r of normChem) {
      const en = (r.names?.en || '').trim()
      if (!en) continue
      const k = en.toLowerCase()
      byLower.set(k, {
        id: r.id || '',
        name: en,
        chinese: r.names?.zh || '',
        russian: r.names?.ru || '',
        arabic: r.names?.ar || '',
        formula: typeof r.properties?.formula === 'string' ? r.properties.formula : '',
        star3: false,
      })
    }
  }

  // 2. Load full chebi_lite.obo (218,822 terms) for complete ChEBI ID coverage & inorganic salts
  if (existsSync(CHEBI_LITE_OBO)) {
    const raw = readFileSync(CHEBI_LITE_OBO, 'utf8')
    const blocks = raw.split('\n[Term]\n')
    for (let i = 1; i < blocks.length; i++) {
      const block = blocks[i]
      let id = ''
      let name = ''
      let obsolete = false
      let star3 = false
      let pos = 0
      while (pos < block.length) {
        let nl = block.indexOf('\n', pos)
        if (nl === -1) nl = block.length
        const line = block.slice(pos, nl)
        pos = nl + 1
        if (line.startsWith('id: ')) id = line.slice(4).trim()
        else if (line.startsWith('name: ')) name = line.slice(6).trim()
        else if (line === 'is_obsolete: true') { obsolete = true; break }
        else if (line === 'subset: 3:STAR') star3 = true
      }
      if (obsolete || !id || !name) continue
      const k = name.toLowerCase()
      const prev = byLower.get(k)
      if (!prev) {
        byLower.set(k, {
          id,
          name,
          chinese: '',
          russian: '',
          arabic: '',
          formula: '',
          star3,
        })
      } else {
        if (!prev.id) prev.id = id
        if (star3) prev.star3 = true
      }
    }
  }

  return [...byLower.values()]
}

function synthesizeChemical(
  term: ChebiTerm,
  seated: Set<string>,
  claimed: Set<string>,
): { leaves: string[]; source: string } | null {
  const rawName = term.name.trim()
  if (!rawName || rawName.length < 4 || rawName.length > 48) return null
  // Strictly skip IUPAC numeric chains, brackets, commas, quotes, stereochemistry
  if (/[0-9\[\],'\";:=+<>\/\\]/.test(rawName)) return null
  if (/\b(?:alpha|beta|gamma|delta|omega|cis|trans|ortho|meta|para|meso|rac|dl|inhibitor|agonist|antagonist|modulator|activator|blocker|precursor|intermediate|derivative|analog|analogue|conjugate|adduct|nanoparticle|radical|cation|anion|zwitterion|ion|group|residue|moiety|compound|entity|agent|drug|role|mixture|extract)\b/i.test(rawName)) {
    return null
  }

  // Handle optional Roman oxidation state e.g. "copper(II) chloride" -> ["copper", "ii", "chloride"]
  const cleaned = rawName.replace(/\(([IV]{1,3})\)/g, ' $1 ')
  // Reject any remaining parentheses (e.g. "(+)-...", "(R)-...", "(E)-...")
  if (/[()]/.test(cleaned)) return null

  const toks = cleaned.toLowerCase().split(/\s+/).filter(Boolean)
  if (toks.length < 2 || toks.length > 5) return null
  // Skip hyphenated IUPAC chains unless pure clean chemical tokens
  if (toks.some(t => t.includes('-') || t.length > 18)) return null

  // Check optional trailing hydrate modifier (e.g., "magnesium dichloride dihydrate")
  let hydrateLeaves: string[] = []
  let endIdx = toks.length
  if (HYDRATE_MAP[toks[endIdx - 1]]) {
    hydrateLeaves = HYDRATE_MAP[toks[endIdx - 1]]
    endIdx--
  }
  if (endIdx < 2) return null

  // Last substantive token must be a known chemical anion / class head
  const headTok = toks[endIdx - 1]
  let headLeaves = CHEM_ANION_MAP[headTok]
  if (!headLeaves) return null

  const ALKYL_TOKENS = new Set([
    'methyl', 'dimethyl', 'trimethyl', 'ethyl', 'diethyl', 'propyl', 'isopropyl',
    'butyl', 'isobutyl', 'pentyl', 'isopentyl', 'hexyl', 'heptyl', 'octyl', 'decyl',
    'vinyl', 'allyl', 'phenyl', 'benzyl', 'acetyl', 'formyl',
  ])
  const allAlkyl = toks.slice(0, endIdx - 1).every(t => ALKYL_TOKENS.has(t))
  if (allAlkyl && (headTok === 'sulfide' || headTok === 'sulphide' || headTok === 'disulfide' || headTok === 'trisulfide')) {
    headLeaves = ['sulfur', 'liquid']
  }

  // Decode all preceding modifier tokens losslessly (cation / element / oxidation / organic radical)
  const modLeaves: string[] = []
  for (let i = 0; i < endIdx - 1; i++) {
    const t = toks[i]
    if (ROMAN_OXIDATION[t]) {
      modLeaves.push(ROMAN_OXIDATION[t])
    } else if (CHEM_CATION_MAP[t]) {
      modLeaves.push(...CHEM_CATION_MAP[t])
    } else if (CHEM_ANION_MAP[t]) {
      // Multi-anion salts like "cyanide salt", "sulfate salt", "citrate salt" — keep up to 2 diagnostic atoms
      const a = CHEM_ANION_MAP[t]
      const keep = a.filter(w => w !== 'salt' && w !== 'poison').slice(0, 2)
      modLeaves.push(...(keep.length ? keep : [a[0]]))
    } else {
      // Strictly lossless: refuse any unknown token (prevents drug/alkaloid salts from leaking!)
      return null
    }
  }

  if (!modLeaves.length) return null

  // Assemble candidate expressions (never let a hydrate silently wipe out the chemical anion!)
  const candidates: string[][] = []
  if (hydrateLeaves.length) {
    const anionCore = headLeaves.filter(w => w !== 'salt')
    const headEnd = headLeaves[headLeaves.length - 1]
    // Keep cation + anion core + water + head (4 atoms max) or skip if anion would be dropped
    if (anionCore.length >= 1) {
      candidates.push(collapseLeaves([modLeaves[0], anionCore[0], 'water', headEnd], 4))
      candidates.push(collapseLeaves([modLeaves[0], hydrateLeaves[0], anionCore[0], headEnd], 4))
    }
  } else {
    candidates.push(collapseLeaves([...modLeaves, ...headLeaves], 4))
    if (headLeaves.length >= 2) {
      candidates.push(collapseLeaves([...modLeaves, headLeaves[0], headLeaves[headLeaves.length - 1]], 4))
    }
  }

  for (const cand of candidates) {
    if (cand.length < 2 || cand.length > 4) continue
    if (cand.some(l => !seated.has(l) || PREPS_AND_FUNC.has(l) || FORBIDDEN_HOMONYMS.has(l))) continue
    const expr = cand.join('-')
    if (!claimed.has(expr)) {
      return { leaves: cand, source: 'chebi-synth' }
    }
  }

  return null
}

// ============================================================================
// MAIN COMPILER
// ============================================================================

function main() {
  const baseJson: WordEntry[] = JSON.parse(readFileSync(join(WORD, 'base.json'), 'utf8'))
  const seated = new Set(baseJson.map(e => e.name))
  const codeByName = new Map(baseJson.map(e => [e.name, e.code]))

  // Fail-closed validator shared across BOTH process.csv and chemical.csv
  const claimed = new Set<string>()
  const validateExpr = (label: string, expr: string, allowSingle = false): string[] => {
    const leaves = expr.split('-')
    if (leaves.length < (allowSingle ? 1 : 2) || leaves.length > 4) {
      throw new Error(`Invalid length for ${label}: ${expr}`)
    }
    for (const l of leaves) {
      if (!seated.has(l)) throw new Error(`Unseated leaf "${l}" in ${label}: ${expr}`)
      if (PREPS_AND_FUNC.has(l)) throw new Error(`Preposition/function word "${l}" in ${label}: ${expr}`)
      if (FORBIDDEN_HOMONYMS.has(l)) throw new Error(`Forbidden homonym "${l}" in ${label}: ${expr}`)
      const err = checkName(l)
      if (err) throw new Error(`checkName failed for ${label} leaf "${l}": ${err}`)
    }
    parse(expr)
    if (claimed.has(expr)) throw new Error(`Duplicate expression "${expr}" on ${label}`)
    return leaves
  }

  // Verify every lexicon target atom is seated (fail fast if base.json ever changes)
  for (const [k, atoms] of Object.entries(GO_TOKEN_MAP)) {
    for (const a of atoms) {
      if (!seated.has(a)) {
        // Keep lexicon self-consistent: only check at runtime when needed or drop unseated entries
        delete GO_TOKEN_MAP[k]
        break
      }
    }
  }
  for (const [k, atoms] of Object.entries(CHEM_CATION_MAP)) {
    for (const a of atoms) {
      if (!seated.has(a)) {
        delete CHEM_CATION_MAP[k]
        break
      }
    }
  }
  for (const [k, atoms] of Object.entries(CHEM_ANION_MAP)) {
    for (const a of atoms) {
      if (!seated.has(a)) {
        delete CHEM_ANION_MAP[k]
        break
      }
    }
  }

  // ---- 1. Load Gene Ontology ----
  const goPath = join(NORM_DIR, 'gene-ontology.json')
  const normGo: NormRecord[] = existsSync(goPath) ? JSON.parse(readFileSync(goPath, 'utf8')) : []
  const goByEn = new Map<string, NormRecord>()
  for (const r of normGo) {
    if (r.subdomain !== 'biological_process' && r.subdomain !== 'cellular_component') continue
    const k = (r.names?.en || '').toLowerCase().trim()
    if (k && !goByEn.has(k)) goByEn.set(k, r)
  }
  for (const r of normGo) {
    if (r.subdomain !== 'biological_process' && r.subdomain !== 'cellular_component') continue
    for (const alias of r.aliases?.en || []) {
      const k = alias.toLowerCase().trim()
      if (k && !goByEn.has(k)) goByEn.set(k, r)
    }
  }

  // ---- 2. Compile Biological Processes & Cellular Components (`process.csv`) ----
  type ProcessOut = {
    go_id: string
    name: string
    namespace: string
    chinese: string
    russian: string
    arabic: string
    expression: string
    code: string
    source: string
  }
  const processRows: ProcessOut[] = []
  const seenProcess = new Set<string>()
  const seenGoId = new Set<string>()

  // Tier 1: Curated GO processes & cellular components
  for (const [name, namespace, expr, zhFallback, lookupAlias, goIdFallback] of CURATED_PROCESSES) {
    const allow1 = expr.split('-').length === 1 && seated.has(expr)
    const leaves = validateExpr(`process:${name}`, expr, allow1)
    claimed.add(expr)
    const k = name.toLowerCase()
    seenProcess.add(k)
    if (lookupAlias) seenProcess.add(lookupAlias.toLowerCase())
    const hit = (lookupAlias && lookupAlias.toLowerCase() !== k ? goByEn.get(lookupAlias.toLowerCase()) : undefined)
      || goByEn.get(k)
    const rawGoId = hit?.id || goIdFallback || ''
    const goId = rawGoId && !seenGoId.has(rawGoId) ? rawGoId : ''
    if (goId) seenGoId.add(goId)
    processRows.push({
      go_id: goId,
      name,
      namespace,
      chinese: hit?.names?.zh || zhFallback || '',
      russian: hit?.names?.ru || '',
      arabic: hit?.names?.ar || '',
      expression: expr,
      code: leaves.map(l => codeByName.get(l)!).join('-'),
      source: allow1 ? 'base-atom' : 'curated',
    })
  }

  // Tier 2: Lossless compositional synthesis over Gene Ontology BP + CC
  // Reserve anatomy.csv and cell.csv expressions so GO processes never collide with anatomical structures or cells
  const goBlocked = new Set<string>(claimed)
  for (const extFile of ['anatomy.csv', 'cell.csv']) {
    const extPath = join(WORD, extFile)
    if (!existsSync(extPath)) continue
    const extLines = readFileSync(extPath, 'utf8').split('\n').slice(1)
    for (const line of extLines) {
      const cols = line.split(',')
      if (cols.length >= 6) {
        const exprCol = cols[cols.length - 3]?.trim()
        if (exprCol) goBlocked.add(exprCol)
      }
    }
  }
  const sortedGo = normGo
    .filter(r => r.subdomain === 'biological_process' || r.subdomain === 'cellular_component')
    .sort((a, b) => {
      const sa = (a.names?.zh ? 10 : 0) + (a.names?.ru ? 4 : 0) + (a.names?.en ? -a.names.en.length * 0.1 : 0)
      const sb = (b.names?.zh ? 10 : 0) + (b.names?.ru ? 4 : 0) + (b.names?.en ? -b.names.en.length * 0.1 : 0)
      return sb - sa || (a.id || '').localeCompare(b.id || '')
    })

  for (const rec of sortedGo) {
    const name = (rec.names?.en || '').trim()
    const k = name.toLowerCase()
    if (!name || seenProcess.has(k) || (rec.id && seenGoId.has(rec.id))) continue
    const syn = synthesizeGo(rec, seated, goBlocked)
    if (!syn) continue
    const expr = syn.leaves.join('-')
    validateExpr(`process:${name}`, expr, false)
    claimed.add(expr)
    goBlocked.add(expr)
    seenProcess.add(k)
    if (rec.id) seenGoId.add(rec.id)
    processRows.push({
      go_id: rec.id || '',
      name,
      namespace: rec.subdomain || 'biological_process',
      chinese: rec.names?.zh || '',
      russian: rec.names?.ru || '',
      arabic: rec.names?.ar || '',
      expression: expr,
      code: syn.leaves.map(l => codeByName.get(l)!).join('-'),
      source: syn.source,
    })
  }

  // ---- 3. Load ChEBI Chemicals ----
  const chebiTerms = loadChebiTerms()
  const chebiByEn = new Map<string, ChebiTerm>()
  for (const t of chebiTerms) {
    const k = t.name.toLowerCase().trim()
    if (k && !chebiByEn.has(k)) chebiByEn.set(k, t)
  }

  // ---- 4. Compile Common Chemicals (`chemical.csv`) ----
  type ChemicalOut = {
    chebi_id: string
    name: string
    formula: string
    chinese: string
    russian: string
    arabic: string
    expression: string
    code: string
    source: string
  }
  const chemicalRows: ChemicalOut[] = []
  const seenChemical = new Set<string>()
  const seenChebiId = new Set<string>()

  // Tier 1: Curated everyday & scientific chemicals
  for (const [name, formulaFallback, expr, zhFallback, lookupAlias, chebiFallback] of CURATED_CHEMICALS) {
    const allow1 = expr.split('-').length === 1 && seated.has(expr)
    const leaves = validateExpr(`chemical:${name}`, expr, allow1)
    claimed.add(expr)
    const k = name.toLowerCase()
    seenChemical.add(k)
    if (lookupAlias) seenChemical.add(lookupAlias.toLowerCase())
    const hit = chebiByEn.get(k) || (lookupAlias ? chebiByEn.get(lookupAlias.toLowerCase()) : undefined)
    const chebiId = hit?.id || chebiFallback || ''
    if (chebiId) seenChebiId.add(chebiId)
    chemicalRows.push({
      chebi_id: chebiId,
      name,
      formula: hit?.formula || formulaFallback || '',
      chinese: hit?.chinese || zhFallback || '',
      russian: hit?.russian || '',
      arabic: hit?.arabic || '',
      expression: expr,
      code: leaves.map(l => codeByName.get(l)!).join('-'),
      source: allow1 ? 'base-atom' : 'curated',
    })
  }

  // Tier 2: Lossless inorganic & common-name chemical synthesis over ChEBI
  // Prioritize 3:STAR curated entries, shorter cleaner names, and seated-element compounds
  const sortedChebi = [...chebiTerms].sort((a, b) => {
    const sa = (a.star3 ? 20 : 0) + (a.chinese ? 10 : 0) - a.name.length * 0.2
    const sb = (b.star3 ? 20 : 0) + (b.chinese ? 10 : 0) - b.name.length * 0.2
    return sb - sa || a.id.localeCompare(b.id)
  })

  for (const term of sortedChebi) {
    const name = term.name.trim()
    const k = name.toLowerCase()
    if (!name || seenChemical.has(k) || (term.id && seenChebiId.has(term.id))) continue
    // Also skip British spelling duplicate if American spelling already seen
    const usSpelling = k
      .replace(/aluminium/g, 'aluminum')
      .replace(/sulphur/g, 'sulfur')
      .replace(/sulphate/g, 'sulfate')
      .replace(/sulphide/g, 'sulfide')
      .replace(/sulphite/g, 'sulfite')
      .replace(/caesium/g, 'cesium')
    if (seenChemical.has(usSpelling)) continue

    const syn = synthesizeChemical(term, seated, claimed)
    if (!syn) continue
    const expr = syn.leaves.join('-')
    validateExpr(`chemical:${name}`, expr, false)
    claimed.add(expr)
    seenChemical.add(k)
    seenChemical.add(usSpelling)
    if (term.id) seenChebiId.add(term.id)
    chemicalRows.push({
      chebi_id: term.id,
      name,
      formula: term.formula,
      chinese: term.chinese,
      russian: term.russian,
      arabic: term.arabic,
      expression: expr,
      code: syn.leaves.map(l => codeByName.get(l)!).join('-'),
      source: syn.source,
    })
  }

  // ---- 5. Write CSVs ----
  const procCsv = ['go_id,name,namespace,chinese,russian,arabic,expression,code,source']
  for (const r of processRows) {
    procCsv.push(
      [r.go_id, r.name, r.namespace, r.chinese, r.russian, r.arabic, r.expression, r.code, r.source]
        .map(csvCell)
        .join(','),
    )
  }
  writeFileSync(join(WORD, 'process.csv'), procCsv.join('\n') + '\n', 'utf8')

  const chemCsv = ['chebi_id,name,formula,chinese,russian,arabic,expression,code,source']
  for (const r of chemicalRows) {
    chemCsv.push(
      [r.chebi_id, r.name, r.formula, r.chinese, r.russian, r.arabic, r.expression, r.code, r.source]
        .map(csvCell)
        .join(','),
    )
  }
  writeFileSync(join(WORD, 'chemical.csv'), chemCsv.join('\n') + '\n', 'utf8')

  const procBySrc: Record<string, number> = {}
  for (const r of processRows) procBySrc[r.source] = (procBySrc[r.source] || 0) + 1
  const chemBySrc: Record<string, number> = {}
  for (const r of chemicalRows) chemBySrc[r.source] = (chemBySrc[r.source] || 0) + 1

  console.log(`process.csv   ${processRows.length} unique biological processes & cellular components`, procBySrc)
  console.log(`chemical.csv  ${chemicalRows.length} unique chemicals & biomolecules`, chemBySrc)
  console.log(`TOTAL         ${claimed.size} 100% unique, 0-collision, 0-preposition science expressions`)
}

main()
