/**
 * Compile medically accurate, preposition-clean, 100% UNIQUE human disease
 * (DOID) and clinical symptom (SYMP) Code expressions built strictly from
 * `base/word/base.json`.
 *
 *   pnpm exec tsx make/disease.ts
 *
 * Reads `/Volumes/Data/datasets/terminology-normalized/domains/{diseases,symptoms}.json`
 * and emits:
 *   - `base/word/disease.csv` (Human Disease Ontology)
 *   - `base/word/symptom.csv` (Symptom Ontology)
 *
 * Two synthesis tiers per table (fail-closed against `base.json`, 0 collisions
 * across both tables, 0 prepositions, 1..4 seated base atoms):
 *   1. Curated major human diseases, infections, injuries, disorders, and
 *      clinical symptoms (1w ONLY when already seated in `base.json`).
 *   2. Compositional and Greek/Latin medical morphological synthesis over
 *      DOID (`12,468` human diseases) and SYMP (`895` clinical symptoms).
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

const STOP_GLUE = new Set([
  'the', 'a', 'an', 'human', 'clinical', 'medical', 'general', 'common',
  'typical', 'classic', 'classical', 'proper', 'type', 'form', 'tract',
  'system', 'region', 'area', 'site', 'sites', 'associated', 'related',
])

// Tier 1: Curated major human diseases, infections, injuries, and conditions.
// Tuple: [displayName, expression, zhFallback?, lookupAlias?]
// 1w expressions are ONLY allowed when already seated in `base.json`.
const CURATED_DISEASES: Array<[string, string, string?, string?]> = [
  // Seated 1w disease base atoms
  ['cancer', 'cancer', '癌症'],
  ['stroke', 'stroke', '中风', 'cerebrovascular disease'],
  ['allergy', 'allergy', '过敏', 'hypersensitivity reaction disease'],
  ['depression', 'depression', '抑郁症', 'mental depression'],
  ['mania', 'mania', '躁狂症'],
  ['fracture', 'fracture', '骨折'],
  ['trauma', 'trauma', '创伤'],
  ['tumor', 'tumor', '肿瘤', 'neoplasm'],

  // Major infectious diseases (bacterial, viral, parasitic, fungal)
  ['plague', 'flea-rat-bacteria-disease', '鼠疫'],
  ['influenza', 'season-breath-virus-disease', '流行性感冒', 'flu'],
  ['malaria', 'mosquito-blood-parasite-disease', '疟疾'],
  ['cholera', 'water-gut-bacteria-disease', '霍乱'],
  ['rabies', 'bite-brain-virus-disease', '狂犬病'],
  ['leprosy', 'chronic-skin-nerve-bacteria', '麻风病'],
  ['pneumonia', 'lung-air-sac-inflammation', '肺炎'],
  ['tuberculosis', 'chronic-lung-bacteria-disease', '肺结核'],
  ['measles', 'red-spot-virus-disease', '麻疹'],
  ['mumps', 'jaw-gland-virus-inflammation', '流行性腮腺炎'],
  ['rubella', 'mild-red-rash_skin-virus', '风疹'],
  ['smallpox', 'severe-bubble-virus-disease', '天花'],
  ['chickenpox', 'itch-bubble-virus-disease', '水痘', 'varicella'],
  ['shingles', 'nerve-band-virus-rash_skin', '带状疱疹', 'herpes zoster'],
  ['herpes', 'mouth-bubble-virus-infect', '单纯疱疹', 'herpes simplex'],
  ['poliomyelitis', 'spine-nerve-virus-disease', '脊髓灰质炎', 'polio'],
  ['tetanus', 'wound-spasm-bacteria-disease', '破伤风'],
  ['diphtheria', 'throat-coat-bacteria-disease', '白喉'],
  ['pertussis', 'severe-cough-bacteria-disease', '百日咳', 'whooping cough'],
  ['typhoid fever', 'gut-bacteria-high-fever', '伤寒', 'typhoid'],
  ['dysentery', 'blood-gut-infect-disease', '痢疾'],
  ['dengue fever', 'mosquito-bone-pain-virus', '登革热', 'dengue disease'],
  ['yellow fever', 'mosquito-yellow-liver-virus', '黄热病'],
  ['ebola', 'blood-leak-virus-disease', '埃博拉出血热', 'Ebola hemorrhagic fever'],
  ['sepsis', 'whole-blood-bacteria-infect', '脓毒症', 'bacterial sepsis'],
  ['gangrene', 'death-flesh-decay-disease', '坏疽', 'gas gangrene'],
  ['syphilis', 'sex-bacteria-sore-disease', '梅毒'],
  ['gonorrhea', 'sex-duct-bacteria-infect', '淋病'],
  ['anthrax', 'spore-bacteria-wound-disease', '炭疽'],
  ['botulism', 'food-poison-nerve-disease', '肉毒中毒'],
  ['scarlet fever', 'throat-bacteria-red-rash_skin', '猩红热'],
  ['rheumatic fever', 'immune-heart-joint-fever', '风湿热'],
  ['lyme disease', 'tick_bug-bacteria-joint-disease', '莱姆病'],
  ['ringworm', 'ring-skin-fungus-infect', '体癣', 'tinea'],
  ['scabies', 'burrow-bug-skin-itch', '疥疮'],
  ['candidiasis', 'yeast-fungus-infect-disease', '念珠菌病'],
  ['aspergillosis', 'mold-fungus-lung-infect', '曲霉病'],
  ['toxoplasmosis', 'cat-parasite-infect-disease', '弓形虫病'],
  ['giardiasis', 'water-gut-parasite-infect', '贾第鞭毛虫病'],
  ['trichinosis', 'meat-worm-muscle-infect', '旋毛虫病'],
  ['schistosomiasis', 'snail-worm-blood-infect', '血吸虫病'],

  // Respiratory diseases
  ['asthma', 'tight-breath-air-disease', '哮喘'],
  ['bronchitis', 'lung-branch-tube-inflammation', '支气管炎'],
  ['emphysema', 'burst-lung-air-sac', '肺气肿', 'pulmonary emphysema'],
  ['sinusitis', 'skull-air-cavity-inflammation', '鼻窦炎'],
  ['tonsillitis', 'throat-immune-node-inflammation', '扁桃体炎'],
  ['laryngitis', 'larynx-voice-inflammation', '喉炎'],
  ['pharyngitis', 'throat-passage-inflammation', '咽炎'],
  ['rhinitis', 'nose-membrane-inflammation', '鼻炎'],
  ['pleurisy', 'lung-cover-membrane-inflammation', '胸膜炎', 'pleuritis'],

  // Digestive & hepatic diseases
  ['ulcer', 'inner-wall-open-sore', '溃疡', 'peptic ulcer disease'],
  ['hepatitis', 'liver-inflammation', '肝炎'],
  ['cirrhosis', 'hard-scar-liver-disease', '肝硬化', 'liver cirrhosis'],
  ['gastritis', 'stomach-wall-inflammation', '胃炎'],
  ['colitis', 'large-intestine-inflammation', '结肠炎'],
  ['appendicitis', 'blind-gut-sac-inflammation', '阑尾炎'],
  ['pancreatitis', 'digest-gland-inflammation', '胰腺炎'],
  ['peritonitis', 'belly-cover-membrane-inflammation', '腹膜炎'],
  ['esophagitis', 'food-tube-inflammation', '食管炎'],
  ['gingivitis', 'gum_mouth-inflammation', '牙龈炎'],
  ['stomatitis', 'mouth-membrane-inflammation', '口腔炎'],
  ['gallstone', 'liver-sac-hard-stone', '胆结石', 'cholelithiasis'],
  ['kidney stone', 'kidney-hard-mineral-stone', '肾结石', 'nephrolithiasis'],
  ['hernia', 'organ-wall-bulge-rupture', '疝', 'inguinal hernia'],
  ['hemorrhoid', 'swell-gut-exit-vein', '痔疮'],
  ['celiac disease', 'wheat-protein-gut-disease', '乳糜泻'],

  // Renal, urinary & reproductive diseases
  ['nephritis', 'kidney-inflammation', '肾炎'],
  ['cystitis', 'bladder-wall-inflammation', '膀胱炎'],
  ['prostatitis', 'male-bladder-gland-inflammation', '前列腺炎'],
  ['mastitis', 'milk-breast-gland-inflammation', '乳腺炎'],
  ['endometriosis', 'outer-womb-tissue-disease', '子宫内膜异位症'],

  // Musculoskeletal diseases
  ['arthritis', 'joint-inflammation-disease', '关节炎'],
  ['osteoporosis', 'hollow-brittle-bone-disease', '骨质疏松症'],
  ['scoliosis', 'side-curve-spine-disease', '脊柱侧凸'],
  ['osteomyelitis', 'bone-marrow-bacteria-inflammation', '骨髓炎'],
  ['bursitis', 'joint-sac-inflammation', '滑囊炎'],
  ['tendinitis', 'tendon-inflammation', '肌腱炎', 'tendonitis'],
  ['gout', 'sharp-crystal-joint-inflammation', '痛风'],
  ['rickets', 'soft-bend-child-bone', '佝偻病'],

  // Hematologic & oncologic diseases
  ['anemia', 'low-red-blood-disease', '贫血'],
  ['leukemia', 'white-blood-marrow-cancer', '白血病'],
  ['lymphoma', 'lymph-node-cancer', '淋巴瘤'],
  ['melanoma', 'dark-skin-cell_biology-cancer', '黑色素瘤'],
  ['carcinoma', 'surface-tissue-cancer', '癌'],
  ['sarcoma', 'connect-tissue-bone-cancer', '肉瘤'],
  ['hemophilia', 'blood-seal-lack-disease', '血友病'],
  ['sickle cell anemia', 'curve-red-blood-disease', '镰状细胞贫血'],

  // Endocrine, metabolic & nutritional diseases
  ['diabetes', 'high-blood-sugar-disease', '糖尿病', 'diabetes mellitus'],
  ['thyroiditis', 'neck-hormone-gland-inflammation', '甲状腺炎'],
  ['goiter', 'large-swell-neck-gland', '甲状腺肿'],
  ['scurvy', 'fruit-lack-blood-disease', '坏血病'],
  ['beriberi', 'grain-lack-nerve-disease', '脚气病'],
  ['obesity', 'excess-body-fat-disease', '肥胖症'],
  ['anorexia', 'extreme-eat-refuse-disease', '厌食症', 'anorexia nervosa'],
  ['lupus', 'self-immune-organ-disease', '红斑狼疮', 'systemic lupus erythematosus'],

  // Cardiovascular diseases
  ['hypertension', 'high-blood-vessel-press', '高血压'],
  ['hypotension', 'low-blood-vessel-press', '低血压', 'orthostatic hypotension'],
  ['atherosclerosis', 'fat-crust-hard-artery', '动脉粥样硬化'],
  ['arrhythmia', 'odd-heart-beat-rhythm', '心律失常'],
  ['angina', 'tight-heart-blood-pain', '心绞痛'],
  ['thrombosis', 'vessel-blood-lump-block', '血栓形成'],
  ['embolism', 'travel-vessel-plug-block', '栓塞', 'pulmonary embolism'],
  ['aneurysm', 'weak-bulge-artery-wall', '动脉瘤', 'aortic aneurysm'],
  ['endocarditis', 'heart-inner-wall-inflammation', '心内膜炎'],
  ['myocarditis', 'heart-muscle-inflammation', '心肌炎'],
  ['pericarditis', 'heart-cover-sac-inflammation', '心包炎'],
  ['vasculitis', 'blood-vessel-wall-inflammation', '血管炎'],
  ['phlebitis', 'vein-wall-inflammation', '静脉炎'],

  // Neurological & psychiatric diseases
  ['epilepsy', 'repeat-brain-seize-disease', '癫痫'],
  ['migraine', 'severe-pulse-head-disease', '偏头痛'],
  ['meningitis', 'brain-cover-membrane-inflammation', '脑膜炎'],
  ['encephalitis', 'brain-tissue-inflammation', '脑炎'],
  ['dementia', 'decline-memory-mind-disease', '痴呆'],
  ['alzheimer disease', 'old-memory-decline-disease', '阿尔茨海默病', "Alzheimer's disease"],
  ['parkinsonism', 'slow-stiff-tremor-disease', '帕金森综合征', "Parkinson's disease"],
  ['paralysis', 'muscle-move-lose-disease', '瘫痪'],
  ['palsy', 'nerve-tremor-weak-disease', '麻痹', 'cerebral palsy'],
  ['neuropathy', 'outer-nerve-damage-disease', '神经病变'],
  ['multiple sclerosis', 'nerve-sheath-scar-disease', '多发性硬化症'],
  ['insomnia disorder', 'chronic-sleep-lack-disease', '失眠症', 'fatal familial insomnia'],
  ['narcolepsy', 'sudden-day-sleep-disease', '发作性睡病'],
  ['anxiety', 'chronic-worry-fear-disease', '焦虑症', 'anxiety disorder'],
  ['psychosis', 'real-sense-break-disease', '精神病', 'psychotic disorder'],
  ['schizophrenia', 'split-mind-illusion-disease', '精神分裂症'],
  ['autism', 'person-sense-develop-condition', '自闭症', 'autism spectrum disorder'],
  ['phobia', 'extreme-fear-avoid-disease', '恐惧症', 'specific phobia'],
  ['amnesia', 'memory-lose-mind-condition', '健忘症', 'amnestic disorder'],
  ['aphasia', 'language-speak-lose-condition', '失语症'],
  ['dyslexia', 'word-read-fault-condition', '阅读障碍'],

  // Eye & ear diseases
  ['cataract', 'cloud-eye-lens-disease', '白内障'],
  ['glaucoma', 'high-eye-press-disease', '青光眼'],
  ['conjunctivitis', 'red-eye-membrane-inflammation', '结膜炎'],
  ['keratitis', 'cornea-inflammation', '角膜炎'],
  ['retinitis', 'retina-inflammation', '视网膜炎'],
  ['uveitis', 'inner-eye-coat-inflammation', '葡萄膜炎'],
  ['blepharitis', 'eye-lid-inflammation', '睑缘炎'],
  ['myopia', 'close-clear-far-blur', '近视'],
  ['hyperopia', 'far-clear-close-blur', '远视'],
  ['astigmatism', 'crooked-cornea-curve-blur', '散光'],
  ['otitis', 'ear-canal-inflammation', '中耳炎', 'otitis media'],

  // Skin diseases
  ['eczema', 'dry-itch-skin-inflammation', '湿疹', 'atopic dermatitis'],
  ['psoriasis', 'silver-scale-skin-disease', '银屑病'],
  ['dermatitis', 'skin-inflammation', '皮炎'],
  ['acne', 'oil-pore-skin-bump', '痤疮'],
  ['urticaria', 'allergy-swell-skin-rash_skin', '荨麻疹'],
  ['vitiligo', 'white-patch-skin-disease', '白癜风'],
  ['albinism', 'birth-pale-color-lack', '白化病'],
  ['cellulitis', 'deep-skin-bacteria-inflammation', '蜂窝织炎'],

  // Injuries, environmental & toxic conditions
  ['concussion', 'blow-brain-shake-trauma', '脑震荡'],
  ['sprain', 'stretch-tear-joint-band', '扭伤'],
  ['dislocation', 'joint-bone-slip-shift', '脱位'],
  ['frostbite', 'freeze-cold-flesh-damage', '冻伤'],
  ['sunburn', 'sun-ray-skin-burn', '晒伤'],
  ['heatstroke', 'extreme-heat-body-collapse', '中暑'],
  ['hypothermia', 'danger-low-body-heat', '低体温症'],
  ['dehydration', 'body-water-lack-condition', '脱水'],
  ['poisoning', 'toxic-substance-body-harm', '中毒'],
  ['overdose', 'excess-drug-body-poison', '药物过量'],
]

// Tier 1: Curated major clinical symptoms (100% seated base atoms, 0 overlap with disease.csv).
// Tuple: [displayName, expression, zhFallback?, lookupAlias?]
const CURATED_SYMPTOMS: Array<[string, string, string?, string?]> = [
  // Seated 1w symptom base atoms
  ['pain', 'pain', '疼痛'],
  ['ache', 'ache', '隐痛'],
  ['itch', 'itch', '瘙痒', 'itching'],
  ['cough', 'cough', '咳嗽'],
  ['sneeze', 'sneeze', '打喷嚏'],
  ['fever', 'fever', '发热'],
  ['sweat', 'sweat', '出汗', 'sweaty'],
  ['rash', 'rash_skin', '皮疹'],
  ['bruise', 'bruise', '淤青'],
  ['spasm', 'spasm', '痉挛'],
  ['tremor', 'tremor', '震颤'],
  ['dizzy', 'dizzy', '头晕', 'dizziness'],
  ['vomit', 'vomit', '呕吐', 'vomiting'],
  ['numb', 'numb', '麻木', 'hypoesthesia'],
  ['blind', 'blind', '失明', 'blindness'],
  ['deaf', 'deaf', '耳聋', 'deafness'],
  ['limp', 'limp', '跛行'],
  ['scar', 'scar', '瘢痕'],
  ['lump', 'lump', '肿块'],
  ['wound', 'wound', '伤口'],
  ['sore', 'sore', '酸痛'],
  ['bloat', 'bloat', '腹胀', 'bloating'],
  ['snore', 'snore', '打鼾'],
  ['hiccup', 'hiccup', '呃逆', 'hiccough'],
  ['drool', 'drool', '流涎'],
  ['choking', 'throat-air-block-symptom', '窒息'],
  ['shiver', 'shiver', '寒战'],
  ['twitch', 'twitch', '抽搐'],
  ['gasp', 'gasp', '喘息'],
  ['weary', 'weary', '倦怠'],
  ['faint', 'faint', '晕厥', 'syncope'],
  ['inflammation', 'inflammation', '炎症'],

  // Major 2-4w clinical symptoms
  ['chill', 'cold-body-shiver', '发冷', 'chills'],
  ['bleeding', 'blood-vessel-leak', '出血'],
  ['swelling', 'fluid-tissue-swell', '肿胀'],
  ['cramp', 'tight-muscle-spasm', '抽筋'],
  ['nausea', 'stomach-vomit-urge', '恶心'],
  ['fatigue', 'deep-body-tire_weary', '疲劳'],
  ['hoarseness', 'rough-throat-voice', '声音嘶哑', 'hoarse voice'],
  ['pallor', 'pale-blood-skin', '苍白'],
  ['blister', 'skin-fluid-bubble', '水疱'],
  ['headache', 'head-ache', '头痛'],
  ['backache', 'back-ache', '背痛'],
  ['toothache', 'tooth-ache', '牙痛'],
  ['earache', 'ear-ache', '耳痛'],
  ['stomachache', 'stomach-ache', '胃痛'],
  ['chest pain', 'chest-pain', '胸痛'],
  ['joint pain', 'joint-pain', '关节痛'],
  ['heartburn', 'stomach-acid-chest-burn', '烧心', 'pyrosis'],
  ['indigestion', 'poor-stomach-digest', '消化不良', 'dyspepsia'],
  ['constipation', 'hard-slow-stool-block', '便秘'],
  ['diarrhea', 'water-loose-stool-flow', '腹泻'],
  ['jaundice', 'yellow-skin-liver-fluid', '黄疸'],
  ['cyanosis', 'blue-oxygen-lack-skin', '发绀'],
  ['vertigo', 'spin-balance-dizzy', '眩晕'],
  ['tinnitus', 'ear-ring_sound-buzz', '耳鸣'],
  ['palpitation', 'fast-pound_strike-heart-beat', '心悸'],
  ['shortness of breath', 'short-hard-breath', '呼吸困难', 'dyspnea'],
  ['wheezing', 'whistle-tight-breath', '喘鸣'],
  ['apnea', 'breath-pause-stop', '呼吸暂停'],
  ['belching', 'stomach-gas-mouth-release', '嗳气'],
  ['dry mouth', 'dry-saliva-lack-mouth', '口干'],
  ['sore throat', 'sore-pain-throat', '咽痛'],
  ['runny nose', 'nose-fluid-drip', '流涕'],
  ['nosebleed', 'nose-blood-leak', '鼻出血', 'epistaxis'],
  ['watery eye', 'excess-tear_eye-flow', '流泪', 'excessive tearing'],
  ['double vision', 'two-split-eye-vision', '复视', 'diplopia'],
  ['blurred vision', 'blur-dim-eye-vision', '视物模糊'],
  ['photophobia', 'bright-light-eye-pain', '畏光'],
  ['hearing loss', 'ear-hear-lose-symptom', '听力下降'],
  ['tingling', 'prick-pin-skin-sense', '刺痛感', 'paresthesia'],
  ['weakness', 'muscle-power-lack', '乏力'],
  ['stiffness', 'rigid-joint-muscle-stiff', '僵硬'],
  ['seizure', 'sudden-brain-spasm-seize', '癫痫发作'],
  ['coma', 'deep-wake-lack-trance', '昏迷'],
  ['confusion', 'cloud-mind-confuse', '意识模糊'],
  ['delirium', 'acute-fever-mind-frenzy', '谵妄'],
  ['hallucination', 'false-sense-mind-illusion', '幻觉'],
  ['memory loss', 'memory-lose-symptom', '记忆丧失'],
  ['slurred speech', 'blur-slow-word-talk', '言语含糊', 'poor enunciation'],
  ['insomnia', 'night-sleep-lack-symptom', '失眠'],
  ['drowsiness', 'heavy-sleep-urge', '嗜睡'],
  ['nightmare', 'fear-terror-sleep-dream', '噩梦'],
  ['night sweat', 'night-sleep-excess-sweat', '盗汗', 'night sweats'],
  ['hot flash', 'sudden-heat-face-blush', '潮热'],
  ['weight loss', 'body-weight-drop-symptom', '体重减轻'],
  ['weight gain', 'body-weight-rise-symptom', '体重增加'],
  ['loss of appetite', 'food-appetite-lack', '食欲减退'],
  ['excessive thirst', 'extreme-water-thirst', '多饮', 'polydipsia'],
  ['hair loss', 'head-hair-shed_drop', '脱发'],
  ['brittle nail', 'crack-brittle-nail', '脆甲'],
  ['edema', 'fluid-trap-tissue-swell', '水肿'],
  ['hives', 'itch-swell-skin-bump', '风团', 'urticaria'],
  ['peeling skin', 'skin-surface-peel-flake', '脱皮', 'skin peeling'],
  ['ulceration', 'open-erosion-tissue-sore', '溃疡形成'],
]

// Verified anatomical, pathological, and clinical word dictionary -> seated base atoms.
// Every leaf is fail-closed checked against `base.json` and `!PREPS_AND_FUNC` on startup!
const MED_DICT: Record<string, string[]> = {
  // Anatomical adjectives & body parts (aligned with make/anatomy.ts)
  abdominal: ['belly'],
  abdomen: ['belly'],
  pelvic: ['pelvis'],
  pelvis: ['pelvis'],
  thoracic: ['chest'],
  chest: ['chest'],
  pectoral: ['chest'],
  cardiac: ['heart'],
  coronary: ['heart'],
  myocardial: ['heart', 'muscle'],
  myocardium: ['heart', 'muscle'],
  endocardial: ['heart', 'inner'],
  endocardium: ['heart', 'inner'],
  pericardial: ['heart', 'sac'],
  pericardium: ['heart', 'sac'],
  atrial: ['heart', 'chamber'],
  ventricular: ['heart', 'chamber'],
  aortic: ['main', 'artery'],
  aorta: ['main', 'artery'],
  pulmonary: ['lung'],
  respiratory: ['breath'],
  bronchial: ['lung', 'branch'],
  bronchus: ['lung', 'branch'],
  bronchiole: ['small', 'lung'],
  tracheal: ['wind', 'pipe'],
  trachea: ['wind', 'pipe'],
  pleural: ['lung', 'membrane'],
  pleura: ['lung', 'membrane'],
  diaphragmatic: ['breath', 'muscle'],
  hepatic: ['liver'],
  intrahepatic: ['inner', 'liver'],
  extrahepatic: ['outer', 'liver'],
  biliary: ['liver', 'fluid'],
  bile: ['liver', 'fluid'],
  gallbladder: ['liver', 'sac'],
  gall: ['liver', 'fluid'],
  renal: ['kidney'],
  nephric: ['kidney'],
  urinary: ['urine'],
  urogenital: ['urine', 'sex'],
  ureteral: ['urine', 'tube'],
  ureter: ['urine', 'tube'],
  urethral: ['bladder', 'tube'],
  urethra: ['bladder', 'tube'],
  vesical: ['bladder'],
  cerebral: ['brain'],
  cerebellar: ['back', 'brain'],
  intracranial: ['inner', 'skull'],
  cranial: ['skull'],
  spinal: ['spine'],
  vertebral: ['spine', 'bone'],
  meningeal: ['brain', 'membrane'],
  neural: ['nerve'],
  neurological: ['nerve'],
  neurologic: ['nerve'],
  nervous: ['nerve'],
  peripheral: ['outer'],
  central: ['center'],
  autonomic: ['self', 'nerve'],
  sensory: ['sense'],
  motor: ['move'],
  optic: ['eye'],
  ocular: ['eye'],
  ophthalmic: ['eye'],
  orbital: ['eye', 'socket'],
  retinal: ['retina'],
  corneal: ['cornea'],
  scleral: ['white', 'eye'],
  iris: ['eye', 'ring'],
  conjunctival: ['eye', 'membrane'],
  eyelid: ['eye', 'lid'],
  palpebral: ['eye', 'lid'],
  lacrimal: ['tear_eye'],
  visual: ['vision'],
  auditory: ['hear'],
  acoustic: ['sound'],
  otic: ['ear'],
  aural: ['ear'],
  cochlear: ['ear', 'spiral'],
  vestibular: ['balance', 'ear'],
  tympanic: ['ear', 'drum'],
  media: ['middle'],
  interna: ['inner'],
  externa: ['outer'],
  major: ['large'],
  minor: ['small'],
  gravis: ['severe'],
  simplex: ['simple'],
  vulgaris: ['common'],
  nodosa: ['knot'],
  bullosa: ['bubble'],
  pigmentosa: ['color'],
  sicca: ['dry'],
  nervosa: ['nerve'],
  mellitus: ['sugar'],
  insipidus: ['water'],
  pulp: ['tooth', 'core'],
  mast: ['swell', 'guard'],
  lie: ['lie_recline'],
  bowel: ['intestine'],
  diaphragm: ['breath', 'muscle'],
  apparatus: ['organ'],
  portal: ['liver', 'vein'],
  olfactory: ['smell'],
  nasal: ['nose'],
  sinus: ['skull', 'cavity'],
  paranasal: ['skull', 'cavity'],
  nasopharyngeal: ['nose', 'throat'],
  oropharyngeal: ['mouth', 'throat'],
  pharyngeal: ['throat'],
  pharynx: ['throat'],
  laryngeal: ['larynx'],
  oral: ['mouth'],
  buccal: ['cheek'],
  labial: ['lip'],
  lingual: ['tongue'],
  glossal: ['tongue'],
  dental: ['tooth'],
  gingival: ['gum_mouth'],
  palatal: ['palate'],
  salivary: ['saliva'],
  parotid: ['ear', 'saliva'],
  esophageal: ['food', 'tube'],
  esophagus: ['food', 'tube'],
  gastric: ['stomach'],
  gastrointestinal: ['stomach', 'gut'],
  duodenal: ['upper', 'gut'],
  duodenum: ['upper', 'gut'],
  jejunal: ['middle', 'gut'],
  jejunum: ['middle', 'gut'],
  ileal: ['lower', 'gut'],
  ileum: ['lower', 'gut'],
  cecal: ['start', 'intestine'],
  cecum: ['start', 'intestine'],
  colonic: ['intestine'],
  colon: ['intestine'],
  colorectal: ['intestine'],
  rectal: ['end', 'gut'],
  rectum: ['end', 'gut'],
  anal: ['gut', 'exit'],
  anus: ['gut', 'exit'],
  intestinal: ['intestine'],
  enteric: ['gut'],
  digestive: ['digest'],
  pancreatic: ['digest', 'gland'],
  pancreas: ['digest', 'gland'],
  splenic: ['spleen'],
  peritoneal: ['belly', 'membrane'],
  peritoneum: ['belly', 'membrane'],
  mesenteric: ['gut', 'membrane'],
  epigastric: ['upper', 'belly'],
  periumbilic: ['navel', 'belly'],
  umbilical: ['navel'],
  inguinal: ['hip', 'belly'],
  thyroid: ['neck', 'gland'],
  parathyroid: ['side', 'neck'],
  adrenal: ['kidney', 'gland'],
  pituitary: ['brain', 'gland'],
  pineal: ['sleep', 'gland'],
  thymic: ['chest', 'gland'],
  thymus: ['chest', 'gland'],
  endocrine: ['hormone', 'gland'],
  exocrine: ['duct', 'gland'],
  glandular: ['gland'],
  uterine: ['womb'],
  uterus: ['womb'],
  cervical: ['neck'],
  cervix: ['womb', 'neck'],
  endometrial: ['womb', 'inner'],
  myometrial: ['womb', 'muscle'],
  vaginal: ['vagina'],
  vulvar: ['vulva'],
  ovarian: ['ovary'],
  fallopian: ['egg', 'tube'],
  placental: ['womb', 'organ'],
  testicular: ['testicle'],
  testis: ['testicle'],
  scrotal: ['testicle', 'sac'],
  scrotum: ['testicle', 'sac'],
  prostatic: ['male', 'gland'],
  prostate: ['male', 'gland'],
  penile: ['penis'],
  gonadal: ['sex', 'gland'],
  genital: ['sex'],
  reproductive: ['sex'],
  mammary: ['breast'],
  dermal: ['skin'],
  cutaneous: ['skin'],
  subcutaneous: ['deep', 'skin'],
  epidermal: ['outer', 'skin'],
  mucous: ['wet'],
  mucosal: ['wet', 'membrane'],
  mucosa: ['wet', 'membrane'],
  skeletal: ['skeleton'],
  osseous: ['bone'],
  muscular: ['muscle'],
  musculoskeletal: ['muscle', 'bone'],
  articular: ['joint'],
  synovial: ['joint', 'fluid'],
  cartilaginous: ['cartilage'],
  tendinous: ['tendon'],
  ligament: ['bone', 'band'],
  ligamentous: ['bone', 'band'],
  facial: ['face'],
  cephalic: ['head'],
  frontal: ['front', 'skull'],
  occipital: ['back', 'skull'],
  temporal: ['temple_head'],
  mandibular: ['lower', 'jaw'],
  maxillary: ['upper', 'jaw'],
  lumbar: ['lower', 'back'],
  sacral: ['lower', 'spine'],
  brachial: ['arm'],
  femoral: ['thigh'],
  tibial: ['shin'],
  fibular: ['shin'],
  pedal: ['foot'],
  plantar: ['sole'],
  palmar: ['palm'],
  digital: ['finger'],
  vascular: ['vessel'],
  venous: ['vein'],
  arterial: ['artery'],
  capillary: ['fine', 'vessel'],
  hematologic: ['blood'],
  hematopoietic: ['blood', 'marrow'],
  lymphatic: ['lymph'],
  lymphoid: ['lymph'],
  myeloid: ['marrow'],
  erythrocyte: ['red', 'blood'],
  leukocyte: ['white', 'blood'],
  lymphocyte: ['lymph', 'cell_biology'],
  monocyte: ['single', 'blood'],
  platelet: ['blood', 'seal'],
  epithelium: ['surface', 'tissue'],
  epithelial: ['surface', 'tissue'],
  endothelial: ['vessel', 'inner'],
  mesenchymal: ['connect', 'tissue'],
  connective: ['connect'],
  adipose: ['fat'],
  fibrous: ['fiber'],
  squamous: ['scale', 'surface'],
  papillary: ['bump'],
  follicular: ['sac'],
  cystic: ['sac'],
  apocrine: ['sweat', 'gland'],
  sebaceous: ['oil', 'gland'],
  melanocytic: ['dark', 'skin'],
  mediastinal: ['middle', 'chest'],
  mediastinum: ['middle', 'chest'],

  // Direction, severity, timing, population
  right: ['right_side'],
  left: ['left'],
  upper: ['upper'],
  lower: ['lower'],
  anterior: ['front'],
  posterior: ['back'],
  dorsal: ['back'],
  ventral: ['belly'],
  medial: ['inner'],
  lateral: ['side'],
  proximal: ['close'],
  distal: ['far'],
  bilateral: ['pair'],
  unilateral: ['single', 'side'],
  quadrant: ['zone'],
  focal: ['spot'],
  diffuse: ['spread'],
  generalized: ['whole'],
  localized: ['local'],
  systemic: ['whole', 'body'],
  multifocal: ['many', 'spot'],
  multiple: ['many'],
  solitary: ['single'],
  acute: ['acute'],
  chronic: ['chronic'],
  subacute: ['mild', 'acute'],
  recurrent: ['repeat'],
  persistent: ['long'],
  transient: ['brief'],
  intermittent: ['shift'],
  paroxysmal: ['sudden'],
  cyclic: ['cycle'],
  progressive: ['grow'],
  rapid: ['fast'],
  slow: ['slow'],
  severe: ['severe'],
  mild: ['mild'],
  moderate: ['medium'],
  extreme: ['extreme'],
  massive: ['giant'],
  extensive: ['wide'],
  profound: ['deep'],
  prolonged: ['long'],
  excessive: ['excess'],
  decreased: ['low'],
  increased: ['high'],
  elevated: ['high'],
  reduced: ['low'],
  diminished: ['low'],
  absent: ['absent'],
  impaired: ['weak'],
  poor: ['weak'],
  abnormal: ['odd'],
  irregular: ['odd'],
  benign: ['mild'],
  malignant: ['severe'],
  invasive: ['invade'],
  metastatic: ['spread'],
  primary: ['main'],
  secondary: ['second'],
  congenital: ['birth'],
  hereditary: ['inherit'],
  familial: ['family'],
  inherited: ['inherit'],
  genetic: ['gene'],
  acquired: ['gain'],
  idiopathic: ['mystery'],
  sporadic: ['rare'],
  neonatal: ['new', 'baby'],
  infantile: ['baby'],
  childhood: ['child'],
  juvenile: ['young'],
  pediatric: ['child'],
  adult: ['adult'],
  senile: ['old'],
  gestational: ['pregnant'],
  pregnancy: ['pregnant'],
  maternal: ['mother'],
  postpartum: ['birth'],
  occupational: ['work'],
  dietary: ['food'],
  nutritional: ['food'],
  metabolic: ['metabolism'],
  autoimmune: ['self', 'immune'],
  allergic: ['allergy'],
  photoallergic: ['light', 'allergy'],
  infectious: ['infect'],
  viral: ['virus'],
  bacterial: ['bacteria'],
  fungal: ['fungus'],
  mycotic: ['fungus'],
  parasitic: ['parasite'],
  helminthic: ['worm'],
  protozoal: ['single', 'parasite'],
  toxic: ['toxic'],
  alcoholic: ['alcohol'],
  traumatic: ['trauma'],
  ischemic: ['blood', 'lack'],
  hemorrhagic: ['blood', 'leak'],
  thrombotic: ['blood', 'lump'],
  embolic: ['vessel', 'plug'],
  inflammatory: ['inflammation'],
  necrotic: ['decay'],
  ulcerative: ['sore'],
  erosive: ['erosion'],
  suppurative: ['fluid', 'infect'],
  purulent: ['fluid', 'infect'],
  serous: ['clear', 'fluid'],
  granulomatous: ['knot', 'inflammation'],
  obstructive: ['block'],
  restrictive: ['tight'],
  spastic: ['spasm'],
  flaccid: ['slack'],
  tonic: ['stiff'],
  clonic: ['shake'],
  myoclonic: ['muscle', 'twitch'],
  atonic: ['slack'],
  epileptic: ['seize'],
  febrile: ['fever'],
  afebrile: ['fever', 'absent'],
  painful: ['pain'],
  painless: ['pain', 'absent'],
  bloody: ['blood'],
  dry: ['dry'],
  wet: ['wet'],
  productive: ['fluid'],
  hacking: ['harsh'],
  barking: ['bark_dog'],
  cloudy: ['cloud'],
  opaque: ['cloud'],
  dilated: ['wide'],
  constricted: ['narrow'],
  fixed: ['lock'],
  swollen: ['swell'],
  inflamed: ['inflammation'],
  tender: ['sore'],
  stiff: ['stiff'],
  rigid: ['rigid'],
  weak: ['weak'],
  pale: ['pale'],
  dark: ['dark'],
  darkening: ['dark'],
  yellow: ['yellow'],
  red: ['red'],
  redness: ['red'],
  blue: ['blue'],
  white: ['white'],
  black: ['black'],
  pink: ['pink'],
  purple: ['purple'],
  gray: ['gray'],
  brown: ['brown'],
  green: ['green'],
  cold: ['cold'],
  warm: ['warm'],
  hot: ['heat'],

  // Pathology & symptom heads and conditions
  disease: ['disease'],
  disorder: ['disease'],
  syndrome: ['disease'],
  condition: ['condition'],
  symptom: ['symptom'],
  cancer: ['cancer'],
  neoplasm: ['tumor'],
  tumor: ['tumor'],
  tumour: ['tumor'],
  carcinoma: ['surface', 'cancer'],
  adenocarcinoma: ['gland', 'cancer'],
  sarcoma: ['tissue', 'cancer'],
  lymphoma: ['lymph', 'cancer'],
  leukemia: ['blood', 'cancer'],
  melanoma: ['dark', 'cancer'],
  myeloma: ['marrow', 'cancer'],
  adenoma: ['gland', 'tumor'],
  fibroma: ['fiber', 'tumor'],
  lipoma: ['fat', 'tumor'],
  myoma: ['muscle', 'tumor'],
  osteoma: ['bone', 'tumor'],
  chondroma: ['cartilage', 'tumor'],
  angioma: ['vessel', 'tumor'],
  hemangioma: ['blood', 'vessel', 'tumor'],
  lymphangioma: ['lymph', 'vessel', 'tumor'],
  meningioma: ['brain', 'membrane', 'tumor'],
  glioma: ['nerve', 'tumor'],
  glioblastoma: ['brain', 'cancer'],
  neuroblastoma: ['nerve', 'cancer'],
  retinoblastoma: ['retina', 'cancer'],
  hepatoblastoma: ['liver', 'cancer'],
  nephroblastoma: ['kidney', 'cancer'],
  medulloblastoma: ['back', 'brain', 'cancer'],
  osteosarcoma: ['bone', 'cancer'],
  chondrosarcoma: ['cartilage', 'cancer'],
  liposarcoma: ['fat', 'cancer'],
  angiosarcoma: ['vessel', 'cancer'],
  leiomyosarcoma: ['smooth', 'muscle', 'cancer'],
  rhabdomyosarcoma: ['muscle', 'cancer'],
  papilloma: ['bump', 'tumor'],
  teratoma: ['blend', 'tumor'],
  fibroid: ['fiber', 'tumor'],
  polyp: ['stalk', 'bump'],
  cyst: ['fluid', 'sac'],
  nodule: ['hard', 'knot'],
  nodules: ['hard', 'knot'],
  mass: ['lump'],
  lump: ['lump'],
  swelling: ['swell'],
  edema: ['fluid', 'swell'],
  oedema: ['fluid', 'swell'],
  distention: ['swell', 'bloat'],
  distension: ['swell', 'bloat'],
  enlargement: ['large', 'swell'],
  hypertrophy: ['excess', 'grow'],
  hyperplasia: ['excess', 'cell_biology'],
  atrophy: ['shrink', 'waste'],
  dystrophy: ['waste', 'disease'],
  dysplasia: ['fault', 'grow'],
  aplasia: ['grow', 'absent'],
  hypoplasia: ['small', 'grow'],
  metaplasia: ['change', 'tissue'],
  agenesis: ['birth', 'absent'],
  atresia: ['close', 'passage'],
  stenosis: ['narrow'],
  stricture: ['narrow'],
  obstruction: ['block'],
  occlusion: ['block'],
  blockage: ['block'],
  compression: ['press'],
  collapse: ['collapse'],
  prolapse: ['drop', 'slip'],
  hernia: ['wall', 'bulge'],
  rupture: ['rupture'],
  perforation: ['hole', 'tear'],
  laceration: ['deep', 'cut'],
  tear: ['tear'],
  fracture: ['fracture'],
  dislocation: ['slip', 'shift'],
  sprain: ['stretch', 'tear'],
  strain: ['strain'],
  injury: ['injure'],
  trauma: ['trauma'],
  lesion: ['wound'],
  lesions: ['wound'],
  ulcer: ['open', 'sore'],
  ulcers: ['open', 'sore'],
  ulceration: ['open', 'sore'],
  abscess: ['infect', 'sac'],
  boil: ['boil'],
  blister: ['fluid', 'bubble'],
  vesicle: ['small', 'bubble'],
  pustule: ['fluid', 'bump'],
  papule: ['small', 'bump'],
  plaque: ['flat', 'patch'],
  rash: ['rash_skin'],
  hives: ['skin', 'hive'],
  urticaria: ['allergy', 'hive'],
  erythema: ['red', 'skin'],
  ecchymosis: ['blood', 'bruise'],
  petechiae: ['tiny', 'blood', 'spot'],
  purpura: ['purple', 'blood', 'spot'],
  scar: ['scar'],
  scarring: ['scar'],
  fibrosis: ['fiber', 'scar'],
  sclerosis: ['hard', 'scar'],
  calcification: ['lime', 'hard'],
  ossification: ['bone', 'hard'],
  necrosis: ['tissue', 'death'],
  infarction: ['blood', 'block', 'death'],
  ischemia: ['blood', 'lack'],
  hemorrhage: ['blood', 'leak'],
  bleeding: ['blood', 'leak'],
  hematoma: ['blood', 'pool'],
  thrombosis: ['blood', 'lump'],
  embolism: ['vessel', 'plug'],
  aneurysm: ['artery', 'bulge'],
  varices: ['swell', 'vein'],
  inflammation: ['inflammation'],
  infection: ['infect'],
  sepsis: ['blood', 'infect'],
  deficiency: ['lack'],
  insufficiency: ['lack'],
  failure: ['fail'],
  dysfunction: ['fault'],
  impairment: ['weak'],
  inability: ['fail'],
  loss: ['lose'],
  lack: ['lack'],
  degeneration: ['decay'],
  degradation: ['decay'],
  erosion: ['erosion'],
  malformation: ['shape', 'defect'],
  anomaly: ['anomaly'],
  defect: ['defect'],
  deformity: ['warp', 'shape'],
  curvature: ['curve'],
  pain: ['pain'],
  ache: ['ache'],
  tenderness: ['sore', 'touch'],
  discomfort: ['sore'],
  colic: ['gut', 'spasm', 'pain'],
  colicky: ['spasm'],
  burning: ['burn'],
  itching: ['itch'],
  pruritus: ['itch'],
  tingling: ['prick'],
  numbness: ['numb'],
  paresthesia: ['prick', 'numb'],
  hypoesthesia: ['low', 'touch'],
  hyperesthesia: ['excess', 'touch'],
  weakness: ['weak'],
  asthenia: ['weak'],
  fatigue: ['tire_weary'],
  tiredness: ['tire_weary'],
  exhaustion: ['extreme', 'weary'],
  lethargy: ['slow', 'weary'],
  listlessness: ['weary'],
  malaise: ['sick', 'weary'],
  rigidity: ['rigid'],
  stiffness: ['stiff'],
  paralysis: ['move', 'lose'],
  paresis: ['move', 'weak'],
  palsy: ['tremor', 'weak'],
  ataxia: ['balance', 'fault'],
  spasm: ['spasm'],
  cramp: ['muscle', 'spasm'],
  cramps: ['muscle', 'spasm'],
  tremor: ['tremor'],
  twitching: ['twitch'],
  convulsion: ['violent', 'spasm'],
  seizure: ['seize'],
  syncope: ['faint'],
  fainting: ['faint'],
  dizziness: ['dizzy'],
  giddiness: ['dizzy'],
  vertigo: ['spin', 'dizzy'],
  coma: ['deep', 'trance'],
  stupor: ['daze'],
  confusion: ['confuse'],
  disorientation: ['place', 'confuse'],
  delirium: ['fever', 'frenzy'],
  dementia: ['memory', 'decline'],
  amnesia: ['memory', 'lose'],
  hallucination: ['false', 'illusion'],
  delusion: ['false', 'belief'],
  psychosis: ['mind', 'break'],
  depression: ['depression'],
  anxiety: ['worry', 'fear'],
  phobia: ['extreme', 'fear'],
  mania: ['mania'],
  insomnia: ['sleep', 'lack'],
  drowsiness: ['sleep', 'urge'],
  somnolence: ['sleep', 'urge'],
  narcolepsy: ['sudden', 'sleep'],
  apnea: ['breath', 'stop'],
  dyspnea: ['hard', 'breath'],
  wheezing: ['whistle', 'breath'],
  stridor: ['harsh', 'breath'],
  cough: ['cough'],
  coughing: ['cough'],
  sputum: ['lung', 'fluid'],
  congestion: ['fluid', 'block'],
  discharge: ['fluid', 'leak'],
  secretion: ['fluid', 'release'],
  salivation: ['saliva', 'flow'],
  tearing: ['tear_eye', 'flow'],
  epistaxis: ['nose', 'blood'],
  hemoptysis: ['cough', 'blood'],
  hematemesis: ['vomit', 'blood'],
  hematuria: ['blood', 'urine'],
  melena: ['black', 'blood', 'stool'],
  vomiting: ['vomit'],
  nausea: ['vomit', 'urge'],
  diarrhea: ['water', 'stool'],
  constipation: ['hard', 'stool'],
  incontinence: ['control', 'lose'],
  retention: ['fluid', 'trap'],
  frequency: ['often'],
  urgency: ['urgent'],
  dysuria: ['pain', 'urine'],
  polyuria: ['excess', 'urine'],
  oliguria: ['low', 'urine'],
  anuria: ['absent', 'urine'],
  nocturia: ['night', 'urine'],
  polydipsia: ['excess', 'thirst'],
  polyphagia: ['excess', 'hunger'],
  anorexia: ['appetite', 'lack'],
  dysphagia: ['swallow', 'pain'],
  dyspepsia: ['poor', 'digest'],
  belching: ['gas', 'release'],
  flatulence: ['gut', 'gas'],
  hiccough: ['hiccup'],
  jaundice: ['yellow', 'skin'],
  cyanosis: ['blue', 'skin'],
  pallor: ['pale', 'skin'],
  flushing: ['red', 'blush'],
  sweating: ['sweat'],
  sweaty: ['sweat'],
  sweats: ['sweat'],
  chills: ['cold', 'shiver'],
  rigor: ['cold', 'shake'],
  fever: ['fever'],
  pyrexia: ['fever'],
  hypothermia: ['low', 'heat'],
  hyperthermia: ['high', 'heat'],
  dehydration: ['water', 'lack'],
  tachycardia: ['fast', 'heart', 'beat'],
  bradycardia: ['slow', 'heart', 'beat'],
  arrhythmia: ['odd', 'heart', 'rhythm'],
  fibrillation: ['flutter', 'heart', 'beat'],
  palpitation: ['pound_strike', 'heart', 'beat'],
  murmur: ['odd', 'heart', 'sound'],
  hypertension: ['high', 'blood', 'press'],
  hypotension: ['low', 'blood', 'press'],
  shock: ['shock'],
  blindness: ['blind'],
  deafness: ['deaf'],
  tinnitus: ['ear', 'ring_sound'],
  diplopia: ['two', 'vision'],
  photophobia: ['light', 'pain'],
  opacity: ['cloud'],
  glaucoma: ['eye', 'press'],
  cataract: ['cloud', 'lens'],
  myopia: ['far', 'blur'],
  hyperopia: ['close', 'blur'],
  strabismus: ['cross', 'eye'],
  nystagmus: ['shake', 'eye'],
  ptosis: ['sag', 'lid'],
  anisocoria: ['odd', 'pupil'],
  anosmia: ['smell', 'lose'],
  ageusia: ['taste', 'lose'],
  hoarseness: ['rough', 'voice'],
  hoarse: ['rough'],
  aphonia: ['voice', 'lose'],
  aphasia: ['language', 'lose'],
  dysarthria: ['talk', 'fault'],
  dyslexia: ['read', 'fault'],
  dyscalculia: ['number', 'fault'],
  agraphia: ['write', 'lose'],
  alopecia: ['hair', 'lose'],
  shedding: ['shed_drop'],
  peeling: ['peel'],
  scaling: ['scale'],
  flaking: ['flake'],
  discoloration: ['color', 'change'],
  pigmentation: ['color'],
  hyperpigmentation: ['dark', 'color'],
  hypopigmentation: ['pale', 'color'],
  reflex: ['reflex'],
  areflexia: ['reflex', 'absent'],
  hyperreflexia: ['excess', 'reflex'],
  hyporeflexia: ['low', 'reflex'],
  motility: ['move'],
  hypermotility: ['fast', 'move'],
  coordination: ['balance'],
  uncoordination: ['balance', 'fault'],
  proprioception: ['body', 'sense'],
  sensation: ['sense'],
  alteration: ['change'],
  disturbance: ['fault'],
  healing: ['heal'],
  formation: ['form'],
  reaction: ['respond'],
  miscarriage: ['early', 'birth', 'lose'],
  abortion: ['early', 'birth', 'lose'],
  infertility: ['breed', 'fail'],
  sterility: ['breed', 'fail'],
  impotence: ['sex', 'fail'],
  anemia: ['low', 'blood'],
  polycythemia: ['excess', 'blood'],
  hemolysis: ['blood', 'break'],
  hypoxemia: ['low', 'oxygen', 'blood'],
  acidosis: ['high', 'acid', 'blood'],
  alkalosis: ['high', 'alkali', 'blood'],
  hyperemia: ['excess', 'blood', 'flow'],
  allergy: ['allergy'],
  poisoning: ['poison'],
  intoxication: ['poison'],
  toxicity: ['toxic'],
  overdose: ['excess', 'drug'],
  dependence: ['drug', 'habit'],
  addiction: ['drug', 'habit'],
  withdrawal: ['drug', 'stop'],
  asthma: ['tight', 'breath'],
  eczema: ['dry', 'itch', 'skin'],
  psoriasis: ['scale', 'skin'],
  diabetes: ['sugar', 'disease'],
  obesity: ['excess', 'fat'],
  cachexia: ['extreme', 'waste'],
  malnutrition: ['food', 'lack'],
  immunodeficiency: ['immune', 'lack'],
  storage: ['store'],
  cell: ['cell_biology'],
  cells: ['cell_biology'],
  gum: ['gum_mouth'],
  gums: ['gum_mouth'],
  temple: ['temple_head'],
  calf: ['calf_leg'],
  speech: ['talk'],
  speaking: ['talk'],
  comprehend: ['understand'],
  enunciation: ['speak'],
  feeding: ['eat'],
  feed: ['eat'],
  standing: ['stand'],
  walking: ['walk'],
  swallowing: ['swallow'],
  breathing: ['breath'],
  urination: ['urine'],
  defecation: ['stool'],
  appetite: ['appetite'],
  weight: ['weight'],
  vision: ['vision'],
  hearing: ['hear'],
  smell: ['smell'],
  taste: ['taste'],
  memory: ['memory'],
  sleep: ['sleep'],
  sleeping: ['sleep'],
  night: ['night'],
  day: ['day'],
  morning: ['morning'],
  exercise: ['work'],
  rest: ['rest_remain'],
  postural: ['posture'],
  orthostatic: ['stand'],
  spontaneous: ['sudden'],
  spermatogenic: ['sperm'],
  intellectual: ['mind'],
  developmental: ['grow'],
  neurodevelopmental: ['nerve', 'grow'],
  disability: ['fail'],
  nonsyndromic: ['single'],
  syndromic: ['complex'],
  combined: ['blend'],
  isolated: ['single'],
  partial: ['part'],
  complete: ['whole'],
  total: ['whole'],
  open: ['open'],
  closed: ['close'],
  angle: ['angle'],
  narrow: ['narrow'],
  wide: ['wide'],
  inverted: ['reverse'],
  linear: ['line'],
  contact: ['touch'],
  seasonal: ['season'],
  perennial: ['year'],
  tuberculous: ['lung', 'bacteria'],
  syphilitic: ['sex', 'bacteria'],
  gonococcal: ['sex', 'bacteria'],
  streptococcal: ['chain', 'bacteria'],
  staphylococcal: ['cluster', 'bacteria'],
  pneumococcal: ['lung', 'bacteria'],
  meningococcal: ['brain', 'bacteria'],
  herpetic: ['bubble', 'virus'],
  candidal: ['yeast', 'fungus'],
  aspergillus: ['mold', 'fungus'],
  malarial: ['mosquito', 'parasite'],
  amoebic: ['water', 'parasite'],
  amebic: ['water', 'parasite'],
  drug: ['drug'],
  food: ['food'],
  pollen: ['pollen'],
  dust: ['dust'],
  mold: ['mold'],
  latex: ['rubber'],
  rubber: ['rubber'],
  metal: ['metal'],
  milk: ['milk'],
  egg: ['egg'],
  nut: ['nut'],
  wheat: ['wheat'],
  fish: ['fish'],
  shellfish: ['shell', 'fish'],
  crustacean: ['crab', 'shell'],
  shrimp: ['shrimp'],
  crab: ['crab'],
  lobster: ['lobster'],
  apple: ['apple'],
  peach: ['peach'],
  banana: ['banana'],
  orange: ['orange'],
  lemon: ['lemon'],
  berry: ['berry'],
  onion: ['onion'],
  pepper: ['pepper'],
  coffee: ['coffee'],
  tea: ['tea'],
  honey: ['honey'],
  corn: ['corn'],
  rice: ['rice'],
  oat: ['oat'],
  bean: ['bean'],
  pea: ['pea'],
  seed: ['seed'],
  wool: ['wool'],
  silk: ['silk'],
  bee: ['bee'],
  spider: ['spider'],
  snake: ['snake'],
  cat: ['cat'],
  dog: ['dog'],
  horse: ['horse'],
  cow: ['cow'],
  pig: ['pig'],
  bird: ['bird'],
  rat: ['rat'],
  mouse: ['mouse'],
  bat: ['bat'],
  tick: ['tick_bug'],
  flea: ['flea'],
  louse: ['louse'],
  mosquito: ['mosquito'],
  fly: ['fly_insect'],
  worm: ['worm'],
  smoke: ['smoke'],
  sun: ['sun'],
  light: ['light'],
  water: ['water'],
  air: ['air'],
  gas: ['gas'],
  heat: ['heat'],
  frost: ['frost'],
  ice: ['ice'],
  fire: ['fire'],
  acid: ['acid'],
  salt: ['salt'],
  sugar: ['sugar'],
  fat: ['fat'],
  lipid: ['fat'],
  protein: ['protein'],
  starch: ['starch'],
  glycogen: ['sugar'],
  iron: ['iron'],
  copper: ['copper'],
  lead: ['lead_metal'],
  mercury: ['mercury'],
  gold: ['gold'],
  silver: ['silver'],
  tin: ['tin'],
  sulfur: ['sulfur'],
  carbon: ['carbon'],
  oxygen: ['oxygen'],
  nitrogen: ['nitrogen'],
  uranium: ['uranium'],
  mineral: ['mineral'],
  hormone: ['hormone'],
  enzyme: ['enzyme'],
  mitochondrial: ['cell_biology', 'energy'],
  autoantibody: ['self', 'immune'],
}

// Greek/Latin medical prefixes (longest first during scan)
const MED_PREFIXES: Array<[string, string[]]> = [
  ['hyper', ['high']],
  ['hypo', ['low']],
  ['brady', ['slow']],
  ['tachy', ['fast']],
  ['macro', ['large']],
  ['megalo', ['giant']],
  ['micro', ['tiny']],
  ['oligo', ['small']],
  ['poly', ['many']],
  ['hemi', ['half']],
  ['para', ['side']],
  ['peri', ['outer']],
  ['endo', ['inner']],
  ['epi', ['surface']],
  ['sub', ['lower']],
  ['retro', ['back']],
  ['ante', ['front']],
  ['auto', ['self']],
  ['dys', ['fault']],
  ['pan', ['whole']],
  ['hydro', ['water']],
  ['pyelo', ['kidney']],
  ['pyo', ['infect']],
  ['hemo', ['blood']],
  ['hemato', ['blood']],
  ['haemo', ['blood']],
  ['leuko', ['white', 'blood']],
  ['leuco', ['white', 'blood']],
  ['erythro', ['red', 'blood']],
  ['melano', ['dark']],
  ['xantho', ['yellow']],
  ['cyano', ['blue']],
  ['lipo', ['fat']],
  ['steato', ['fat']],
  ['glyco', ['sugar']],
  ['fibro', ['fiber']],
  ['sclero', ['hard']],
  ['kerato', ['horn']],
  ['spasmo', ['spasm']],
  ['photo', ['light']],
  ['thermo', ['heat']],
  ['cryo', ['cold']],
  ['toxico', ['toxic']],
  ['aero', ['air']],
  ['pneumo', ['lung']],
  ['an', ['absent']],
]

// Greek/Latin organ and tissue combining stems (longest first during scan)
const MED_STEMS: Array<[string, string[]]> = [
  ['cholecysto', ['liver', 'sac']],
  ['cholecyst', ['liver', 'sac']],
  ['cholangio', ['liver', 'duct']],
  ['cholangi', ['liver', 'duct']],
  ['pancreato', ['digest', 'gland']],
  ['pancreat', ['digest', 'gland']],
  ['conjunctiv', ['eye', 'membrane']],
  ['keratoconjunctiv', ['cornea', 'eye', 'membrane']],
  ['otosalping', ['ear', 'throat', 'tube']],
  ['laryngotrache', ['larynx', 'pipe']],
  ['gastroenter', ['stomach', 'gut']],
  ['meningoencephal', ['brain', 'membrane']],
  ['encephalomyel', ['brain', 'spine']],
  ['hepatospleno', ['liver', 'spleen']],
  ['glomerulo', ['kidney', 'filter']],
  ['glomerul', ['kidney', 'filter']],
  ['osteomyel', ['bone', 'marrow']],
  ['cardiomy', ['heart', 'muscle']],
  ['endomyocard', ['heart', 'muscle']],
  ['pericard', ['heart', 'sac']],
  ['myocard', ['heart', 'muscle']],
  ['endocard', ['heart', 'inner']],
  ['bronchiol', ['small', 'lung']],
  ['lymphang', ['lymph', 'vessel']],
  ['lymphaden', ['lymph', 'node']],
  ['hemangi', ['blood', 'vessel']],
  ['haemangi', ['blood', 'vessel']],
  ['arterio', ['artery']],
  ['athero', ['fat', 'artery']],
  ['thrombo', ['blood', 'lump']],
  ['ophthalm', ['eye']],
  ['blephar', ['eye', 'lid']],
  ['peritone', ['belly', 'membrane']],
  ['periton', ['belly', 'membrane']],
  ['appendic', ['gut', 'sac']],
  ['esophag', ['food', 'tube']],
  ['oesophag', ['food', 'tube']],
  ['pharyng', ['throat']],
  ['laryng', ['larynx']],
  ['trache', ['wind', 'pipe']],
  ['bronch', ['lung', 'branch']],
  ['pneumon', ['lung']],
  ['pulmon', ['lung']],
  ['pleur', ['lung', 'membrane']],
  ['encephal', ['brain']],
  ['cerebell', ['back', 'brain']],
  ['cerebr', ['brain']],
  ['cephal', ['head']],
  ['mening', ['brain', 'membrane']],
  ['radicul', ['nerve', 'root']],
  ['gangli', ['nerve', 'knot']],
  ['spondyl', ['spine', 'bone']],
  ['chondr', ['cartilage']],
  ['tendin', ['tendon']],
  ['synov', ['joint', 'fluid']],
  ['epididym', ['sperm', 'coil']],
  ['prostat', ['male', 'gland']],
  ['endometr', ['womb', 'inner']],
  ['myometr', ['womb', 'muscle']],
  ['salping', ['egg', 'tube']],
  ['oophor', ['ovary']],
  ['parotid', ['ear', 'saliva']],
  ['thyroid', ['neck', 'gland']],
  ['adrenal', ['kidney', 'gland']],
  ['tonsill', ['throat', 'node']],
  ['adenoid', ['nose', 'node']],
  ['duoden', ['upper', 'gut']],
  ['jejun', ['middle', 'gut']],
  ['enter', ['gut']],
  ['gastr', ['stomach']],
  ['hepat', ['liver']],
  ['nephr', ['kidney']],
  ['ureter', ['urine', 'tube']],
  ['urethr', ['bladder', 'tube']],
  ['vesic', ['bladder']],
  ['cardi', ['heart']],
  ['vascul', ['vessel']],
  ['phleb', ['vein']],
  ['arter', ['artery']],
  ['angi', ['vessel']],
  ['hemat', ['blood']],
  ['haemat', ['blood']],
  ['lymph', ['lymph']],
  ['splen', ['spleen']],
  ['thym', ['chest', 'gland']],
  ['dermat', ['skin']],
  ['derm', ['skin']],
  ['trich', ['hair']],
  ['onych', ['nail']],
  ['hidr', ['sweat']],
  ['oste', ['bone']],
  ['arthr', ['joint']],
  ['burs', ['joint', 'sac']],
  ['fasci', ['muscle', 'sheet']],
  ['myel', ['marrow']],
  ['neur', ['nerve']],
  ['retin', ['retina']],
  ['kerat', ['cornea']],
  ['scler', ['white', 'eye']],
  ['irid', ['eye', 'ring']],
  ['uve', ['inner', 'eye']],
  ['dacry', ['tear_eye']],
  ['cochle', ['ear', 'spiral']],
  ['tympan', ['ear', 'drum']],
  ['labyrinth', ['inner', 'ear']],
  ['sinus', ['skull', 'cavity']],
  ['rhin', ['nose']],
  ['stomat', ['mouth']],
  ['gloss', ['tongue']],
  ['gingiv', ['gum_mouth']],
  ['odont', ['tooth']],
  ['cheil', ['lip']],
  ['palat', ['palate']],
  ['sial', ['saliva']],
  ['proct', ['end', 'gut']],
  ['col', ['intestine']],
  ['ile', ['lower', 'gut']],
  ['cec', ['start', 'intestine']],
  ['cyst', ['bladder']],
  ['metr', ['womb']],
  ['hyster', ['womb']],
  ['cervic', ['womb', 'neck']],
  ['vagin', ['vagina']],
  ['vulv', ['vulva']],
  ['orchi', ['testicle']],
  ['orch', ['testicle']],
  ['balan', ['penis']],
  ['mast', ['breast']],
  ['mamm', ['breast']],
  ['aden', ['gland']],
  ['crani', ['skull']],
  ['dactyl', ['finger']],
  ['gnath', ['jaw']],
  ['phren', ['breath', 'muscle']],
  ['myo', ['muscle']],
  ['my', ['muscle']],
  ['ot', ['ear']],
  ['ren', ['kidney']],
  ['hem', ['blood']],
  ['lip', ['fat']],
  ['fibr', ['fiber']],
  ['gli', ['nerve']],
]

// Greek/Latin pathology & symptom suffixes (longest first!)
const MED_SUFFIXES: Array<[string, string[]]> = [
  ['adenocarcinoma', ['gland', 'cancer']],
  ['carcinoma', ['surface', 'cancer']],
  ['sarcoma', ['tissue', 'cancer']],
  ['blastoma', ['early', 'cancer']],
  ['lymphoma', ['lymph', 'cancer']],
  ['leukemia', ['blood', 'cancer']],
  ['melanoma', ['dark', 'cancer']],
  ['papilloma', ['bump', 'tumor']],
  ['omatosis', ['many', 'tumor', 'disease']],
  ['matosis', ['many', 'tumor', 'disease']],
  ['fibroma', ['fiber', 'tumor']],
  ['adenoma', ['gland', 'tumor']],
  ['lipoma', ['fat', 'tumor']],
  ['myoma', ['muscle', 'tumor']],
  ['angioma', ['vessel', 'tumor']],
  ['glioma', ['nerve', 'tumor']],
  ['lithiasis', ['stone', 'disease']],
  ['sclerosis', ['hard', 'scar']],
  ['fibrosis', ['fiber', 'scar']],
  ['malacia', ['soft', 'weak']],
  ['necrosis', ['tissue', 'death']],
  ['dystrophy', ['waste', 'disease']],
  ['hypertrophy', ['excess', 'grow']],
  ['atrophy', ['shrink', 'waste']],
  ['hyperplasia', ['excess', 'grow']],
  ['dysplasia', ['fault', 'grow']],
  ['hypoplasia', ['small', 'grow']],
  ['aplasia', ['grow', 'absent']],
  ['metaplasia', ['change', 'tissue']],
  ['stenosis', ['narrow', 'disease']],
  ['ectasia', ['wide', 'stretch']],
  ['ectasis', ['wide', 'stretch']],
  ['megaly', ['large', 'swell']],
  ['plegia', ['move', 'lose']],
  ['paresis', ['move', 'weak']],
  ['pathy', ['disease']],
  ['mycosis', ['fungus', 'infect']],
  ['cytosis', ['excess', 'cell_biology']],
  ['penia', ['low', 'lack']],
  ['rrhagia', ['blood', 'leak']],
  ['rrhage', ['blood', 'leak']],
  ['rrhoea', ['excess', 'flow']],
  ['rrhea', ['excess', 'flow']],
  ['stasis', ['flow', 'stop']],
  ['lysis', ['break', 'decay']],
  ['spasm', ['spasm']],
  ['algia', ['pain']],
  ['dynia', ['pain']],
  ['phobia', ['extreme', 'fear']],
  ['mania', ['mania']],
  ['asthenia', ['weak', 'weary']],
  ['trophy', ['waste']],
  ['plasia', ['grow', 'defect']],
  ['ptosis', ['drop', 'sag']],
  ['cele', ['bulge', 'sac']],
  ['itis', ['inflammation']],
  ['aemia', ['blood', 'disease']],
  ['emia', ['blood', 'disease']],
  ['uria', ['urine', 'disease']],
  ['iasis', ['parasite', 'disease']],
  ['osis', ['chronic', 'disease']],
  ['oma', ['tumor']],
]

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

function decodeMorphology(word: string): string[] | null {
  if (word.length < 6) return null
  for (const [suf, sufAtoms] of MED_SUFFIXES) {
    if (!word.endsWith(suf)) continue
    const stem = word.slice(0, word.length - suf.length)
    if (stem.length < 2) continue

    // Match ONLY verified Greek/Latin stems or explicit MED_DICT anatomical entries
    // (never match arbitrary short seated English words like "ton" or "mat")
    const matchStem = (s: string): string[] | null => {
      if (!s) return null
      for (const [st, atoms] of MED_STEMS) {
        if (s === st || s === st + 'o' || (st.endsWith('o') && s === st.slice(0, -1))) {
          return atoms
        }
      }
      if (s.length >= 4 && MED_DICT[s]) return MED_DICT[s]
      if (s.length >= 5 && s.endsWith('o') && MED_DICT[s.slice(0, -1)]) return MED_DICT[s.slice(0, -1)]
      return null
    }

    const direct = matchStem(stem)
    if (direct) {
      return [...direct, ...sufAtoms]
    }

    // Try prefix + stem (e.g. hyper-glyc-emia, peri-card-itis, poly-neur-opathy, endo-metr-itis)
    for (const [pre, preAtoms] of MED_PREFIXES) {
      if (stem.startsWith(pre) && stem.length > pre.length + 2) {
        const rest = stem.slice(pre.length)
        const m = matchStem(rest)
        if (m) {
          return [...preAtoms, ...m, ...sufAtoms]
        }
      }
    }

    // Try two-stem compound (e.g. hepato-spleno-megaly, gastro-enter-itis, angio-lip-oma, osteo-chondr-itis)
    for (const [st1, atoms1] of MED_STEMS) {
      const variants = st1.endsWith('o') ? [st1, st1.slice(0, -1)] : [st1 + 'o', st1]
      for (const v of variants) {
        if (stem.startsWith(v) && stem.length > v.length + 2) {
          const rest = stem.slice(v.length)
          const m2 = matchStem(rest)
          if (m2) {
            return [...atoms1, ...m2, ...sufAtoms]
          }
        }
      }
    }
  }
  return null
}

function normalizeToken(raw: string): string {
  const t = raw.toLowerCase().trim()
  if (t.length > 4 && t.endsWith('ies')) return t.slice(0, -3) + 'y'
  if (t.length > 4 && t.endsWith('es') && !t.endsWith('ses') && !t.endsWith('tes') && !t.endsWith('nes')) {
    return t.slice(0, -2)
  }
  if (t.length > 3 && t.endsWith('s') && !t.endsWith('is') && !t.endsWith('us') && !t.endsWith('ss')) {
    return t.slice(0, -1)
  }
  return t
}

function decodeToken(
  rawTok: string,
  seated: Set<string>,
  aliasMap: Map<string, string>,
): string[] | null {
  const low = rawTok.toLowerCase().trim()
  if (!low || STOP_GLUE.has(low)) return []
  if (MED_DICT[low]) return MED_DICT[low]
  const norm = normalizeToken(low)
  if (MED_DICT[norm]) return MED_DICT[norm]

  // Homonym guards (never emit wrong sense!)
  if (low === 'right') return ['right_side']
  if (low === 'cell' || low === 'cells') return ['cell_biology']
  if (low === 'rash') return ['rash_skin']
  if (low === 'gum' || low === 'gums') return ['gum_mouth']
  if (low === 'temple') return ['temple_head']
  if (low === 'calf') return ['calf_leg']
  if (low === 'tear' || low === 'tears') return ['tear_eye']
  if (low === 'tire' || low === 'tired') return ['tire_weary']
  if (low === 'lead') return ['lead_metal']
  if (low === 'mole') return ['mole_skin']
  if (low === 'tick') return ['tick_bug']
  if (low === 'fly') return ['fly_insect']

  // Greek/Latin medical morphology
  const morph = decodeMorphology(low) || (norm !== low ? decodeMorphology(norm) : null)
  if (morph) return morph

  // Checked alias fallback
  const aliased = aliasMap.get(low) || aliasMap.get(norm)
  if (aliased && seated.has(aliased) && !PREPS_AND_FUNC.has(aliased)) {
    return [aliased]
  }
  if (seated.has(low) && !PREPS_AND_FUNC.has(low)) return [low]
  if (seated.has(norm) && !PREPS_AND_FUNC.has(norm)) return [norm]
  return null
}

// Skip numbered genetic subtypes, gene-symbol diseases, eponyms/possessives, and obsolete/unspecified boilerplate
const DISEASE_SKIP_RE = /\b(obsolete|deprecated|unnamed|unknown|unspecified|unclassified|undifferentiated|autosomal|recessive|dominant|x-linked|y-linked|linked|nonsyndromic|syndromic|type\s+[a-z0-9]+|subtype|variant|grade|stage|class|group|complex\s+[ivx0-9]|deficiency\s+[0-9]|disease\s+[0-9]|syndrome\s+[0-9]|disorder\s+[0-9]|neuropathy\s+[0-9]|myopathy\s+[0-9]|ataxia\s+[0-9]|epilepsy\s+[0-9]|deafness\s+[0-9]|dystrophy\s+[0-9]|dysplasia\s+[0-9]|cardiomyopathy\s+[0-9]|paraplegia\s+[0-9]|retinitis\s+pigmentosa\s+[0-9]|charcot|marie|paget|kitamura|wiedemann|pallister|digeorge|bartholin|ludwig|prinzmetal|lemierre|lown|ganong|levine|wissler|fanconi|wernicke|korsakoff|duchenne|becker|huntington|marfan|ehlers|danlos|crohn|hodgkin|burkitt|ewing|kaposi|wilms|addison|cushing|graves|hashimoto|sjogren|behcet|kawasaki|raynaud|meniere|bell|guillain|barre|tourette|asperger|rett|angelman|prader|willi|turner|klinefelter|down|edwards|patau|tay|sachs|gaucher|niemann|pick|fabry|pompe|wilson|gilbert|crigler|najjar|dubin|johnson|rotor|brugada|wolff|parkinson|white|takotsubo|berger|goodpasture|alport|wegener|churg|strauss|henoch|schonlein|still|reiter|felty|sudeck|dupuytren|peyronie|bowen|merkel|leydig|sertoli|brenner|krukenberg|meigs|sheehan|simmonds|kallmann|liddle|bartter|gitelman|pendred|usher|waardenburg|albinism|and|or|with|without|due|by|from|to|plus)\b/i

const SYMPTOM_SKIP_RE = /\b(obsolete|deprecated|unnamed|unknown|unspecified|unclassified|undifferentiated|wheelbarrowing|hemiwalking|hemistanding|inibility|and|or|with|without|due|by|from|plus)\b/i

// Reject personal eponyms (uppercase letters inside label other than first char or known acronyms)
function hasEponymOrCode(enRaw: string): boolean {
  if (/[0-9]/.test(enRaw)) return true
  if (enRaw.includes("'") || enRaw.includes('(') || enRaw.includes(',') || enRaw.includes('/') || enRaw.includes(':')) return true
  const words = enRaw.split(/[\s\-]+/).filter(Boolean)
  for (let i = 0; i < words.length; i++) {
    const w = words[i]
    // All-caps acronyms (AMED, AIDS, SHORT, TANGO) or mid-phrase capitalized proper names
    if (w.length >= 2 && w === w.toUpperCase() && /^[A-Z]+$/.test(w)) return true
    if (i > 0 && /^[A-Z]/.test(w)) return true
    if (i === 0 && /^[A-Z]/.test(w) && words.length >= 2) return true
  }
  return false
}

function synthesizeClinical(
  rec: NormRecord,
  kind: 'disease' | 'symptom',
  seated: Set<string>,
  aliasMap: Map<string, string>,
  claimed: Set<string>,
): { leaves: string[]; source: string } | null {
  const enRaw = (rec.names?.en || '').trim()
  if (!enRaw || enRaw.length > 68) return null
  if (hasEponymOrCode(enRaw)) return null
  if (kind === 'disease' && DISEASE_SKIP_RE.test(enRaw)) return null
  if (kind === 'symptom' && SYMPTOM_SKIP_RE.test(enRaw)) return null

  const en = enRaw.toLowerCase().replace(/[^a-z\s\-]/g, ' ').replace(/\s+/g, ' ').trim()
  if (!en) return null

  // Handle "inability to X" cleanly for symptoms -> [X, fail, symptom]
  if (kind === 'symptom' && en.startsWith('inability to ')) {
    const rest = en.slice('inability to '.length).trim()
    const toks = rest.split(/[\s\-]+/).filter(Boolean)
    const decoded: string[] = []
    for (const tok of toks) {
      if (STOP_GLUE.has(tok)) continue
      if (PREPS_AND_FUNC.has(tok)) return null
      const atoms = decodeToken(tok, seated, aliasMap)
      if (!atoms) return null
      decoded.push(...atoms)
    }
    if (decoded.length === 0) return null
    const leaves = collapseLeaves([...decoded, 'fail', 'symptom'], 4)
    if (!leaves || leaves.length < 2 || leaves.length > 4) return null
    if (leaves.some(l => !seated.has(l) || PREPS_AND_FUNC.has(l))) return null
    const expr = leaves.join('-')
    if (claimed.has(expr)) return null
    return { leaves, source: 'symp-synth' }
  }

  // Handle "absence of X" -> [X, absent, symptom]
  if (kind === 'symptom' && en.startsWith('absence of ')) {
    const rest = en.slice('absence of '.length).trim()
    const toks = rest.split(/[\s\-]+/).filter(Boolean)
    const decoded: string[] = []
    for (const tok of toks) {
      if (STOP_GLUE.has(tok)) continue
      if (PREPS_AND_FUNC.has(tok)) return null
      const atoms = decodeToken(tok, seated, aliasMap)
      if (!atoms) return null
      decoded.push(...atoms)
    }
    if (decoded.length === 0) return null
    const leaves = collapseLeaves([...decoded, 'absent', 'symptom'], 4)
    if (!leaves || leaves.length < 2 || leaves.length > 4) return null
    if (leaves.some(l => !seated.has(l) || PREPS_AND_FUNC.has(l))) return null
    const expr = leaves.join('-')
    if (claimed.has(expr)) return null
    return { leaves, source: 'symp-synth' }
  }

  // Split on " of " or " in " and reverse clauses so English "X of Y" / "X in Y" becomes head-final "Y X"
  const clauses = en.split(/\b(?:of|in)\b/).map(c => c.trim()).filter(Boolean)
  if (clauses.length === 0 || clauses.length > 3) return null
  const orderedClauses = clauses.length > 1 ? [...clauses].reverse() : clauses

  const decoded: string[] = []
  let substantiveCount = 0
  let usedMorph = false
  for (const clause of orderedClauses) {
    const toks = clause.split(/[\s\-]+/).filter(Boolean)
    for (const tok of toks) {
      if (STOP_GLUE.has(tok)) continue
      if (PREPS_AND_FUNC.has(tok)) return null
      const low = tok.toLowerCase()
      const wasDirect = Boolean(MED_DICT[low] || MED_DICT[normalizeToken(low)] || seated.has(low))
      const atoms = decodeToken(tok, seated, aliasMap)
      if (!atoms) return null
      if (atoms.length > 0) {
        if (!wasDirect) usedMorph = true
        substantiveCount++
        decoded.push(...atoms)
      }
    }
  }

  if (substantiveCount < 1) return null

  // For single-word non-morphological terms, require >= 2 decoded atoms; for diseases avoid bare 1-word hits
  const candidates: string[][] = []
  const baseCollapsed = collapseLeaves(decoded, 4)
  if (baseCollapsed && baseCollapsed.length >= 2 && baseCollapsed.length <= 4) {
    candidates.push(baseCollapsed)
  }

  // If 1 atom or collision, try appending domain head (`disease` or `symptom`)
  const domainHead = kind === 'disease' ? 'disease' : 'symptom'
  if (decoded.length >= 1) {
    const withHead = collapseLeaves([...decoded, domainHead], 4, domainHead)
    if (withHead && withHead.length >= 2 && withHead.length <= 4) {
      candidates.push(withHead)
    }
  }

  // For diseases with inflammation/cancer/tumor/infect, try secondary disambiguating head on collision
  if (kind === 'disease' && baseCollapsed && baseCollapsed.length >= 2 && baseCollapsed.length <= 3 && !baseCollapsed.includes('disease')) {
    const alt = collapseLeaves([...baseCollapsed, 'condition'], 4, 'condition')
    if (alt && alt.length >= 2 && alt.length <= 4) candidates.push(alt)
  }
  if (kind === 'symptom' && baseCollapsed && baseCollapsed.length >= 2 && baseCollapsed.length <= 3 && !baseCollapsed.includes('symptom')) {
    const alt = collapseLeaves([...baseCollapsed, 'sign'], 4, 'sign')
    if (alt && alt.length >= 2 && alt.length <= 4) candidates.push(alt)
  }

  for (const leaves of candidates) {
    if (leaves.length < 2 || leaves.length > 4) continue
    if (leaves.some(l => !seated.has(l) || PREPS_AND_FUNC.has(l))) continue
    const expr = leaves.join('-')
    if (!claimed.has(expr)) {
      const source = kind === 'disease'
        ? (usedMorph ? 'morph-disease' : 'comp-disease')
        : (usedMorph ? 'morph-symptom' : 'comp-symptom')
      return { leaves, source }
    }
  }
  return null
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

  // Fail-closed verification of all dictionaries against base.json on startup
  const verifyAtoms = (label: string, atoms: string[]) => {
    for (const atom of atoms) {
      if (!seated.has(atom)) {
        throw new Error(`${label} references unseated base atom "${atom}"`)
      }
      if (PREPS_AND_FUNC.has(atom)) {
        throw new Error(`${label} references preposition/function word "${atom}"`)
      }
      const err = checkName(atom)
      if (err) throw new Error(`${label} leaf "${atom}" failed checkName: ${err}`)
    }
  }
  for (const [key, atoms] of Object.entries(MED_DICT)) verifyAtoms(`MED_DICT["${key}"]`, atoms)
  for (const [key, atoms] of MED_PREFIXES) verifyAtoms(`MED_PREFIXES["${key}"]`, atoms)
  for (const [key, atoms] of MED_STEMS) verifyAtoms(`MED_STEMS["${key}"]`, atoms)
  for (const [key, atoms] of MED_SUFFIXES) verifyAtoms(`MED_SUFFIXES["${key}"]`, atoms)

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
  const diseasesPath = join(NORM_DIR, 'diseases.json')
  const symptomsPath = join(NORM_DIR, 'symptoms.json')
  const allDiseases: NormRecord[] = existsSync(diseasesPath) ? JSON.parse(readFileSync(diseasesPath, 'utf8')) : []
  const allSymptoms: NormRecord[] = existsSync(symptomsPath) ? JSON.parse(readFileSync(symptomsPath, 'utf8')) : []

  const doidRecords = allDiseases.filter(r => r.id.startsWith('DOID:'))
  const sympRecords = allSymptoms.filter(r => r.id.startsWith('SYMP:'))

  const doidByEn = new Map<string, NormRecord>()
  const doidByAlias = new Map<string, NormRecord>()
  for (const r of doidRecords) {
    const k = (r.names?.en || '').toLowerCase().trim()
    if (k && !doidByEn.has(k)) doidByEn.set(k, r)
    for (const al of (r.aliases?.en || [])) {
      const ak = al.toLowerCase().trim()
      if (ak && !doidByAlias.has(ak)) doidByAlias.set(ak, r)
    }
  }

  const sympByEn = new Map<string, NormRecord>()
  const sympByAlias = new Map<string, NormRecord>()
  for (const r of sympRecords) {
    const k = (r.names?.en || '').toLowerCase().trim()
    if (k && !sympByEn.has(k)) sympByEn.set(k, r)
    for (const al of (r.aliases?.en || [])) {
      const ak = al.toLowerCase().trim()
      if (ak && !sympByAlias.has(ak)) sympByAlias.set(ak, r)
    }
  }

  // ---- 1. Compile Diseases (DOID) ----
  type DiseaseOut = {
    doid_id: string
    name: string
    chinese: string
    russian: string
    arabic: string
    expression: string
    code: string
    source: string
  }
  const diseaseRows: DiseaseOut[] = []
  const seenDiseaseName = new Set<string>()
  const seenDoidId = new Set<string>()

  // Reserve Tier 1 curated diseases first
  for (const [name, expr, zhFallback, lookupAlias] of CURATED_DISEASES) {
    const allow1 = expr.split('-').length === 1 && seated.has(expr)
    const leaves = validateExpr(`disease:${name}`, expr, allow1)
    claimed.add(expr)
    const k = name.toLowerCase()
    const alt = lookupAlias ? lookupAlias.toLowerCase() : ''
    const hit =
      doidByEn.get(k) ||
      (alt ? doidByEn.get(alt) : undefined) ||
      doidByAlias.get(k) ||
      (alt ? doidByAlias.get(alt) : undefined)
    seenDiseaseName.add(k)
    if (alt) seenDiseaseName.add(alt)
    if (hit) {
      seenDiseaseName.add((hit.names?.en || '').toLowerCase().trim())
      seenDoidId.add(hit.id)
    }
    diseaseRows.push({
      doid_id: hit?.id || '',
      name,
      chinese: hit?.names?.zh || zhFallback || '',
      russian: hit?.names?.ru || '',
      arabic: hit?.names?.ar || '',
      expression: expr,
      code: leaves.map(l => codeByName.get(l)!).join('-'),
      source: 'curated',
    })
  }

  // ---- 2. Reserve Tier 1 Curated Symptoms BEFORE Tier 2 Diseases ----
  // Ensures iconic curated symptoms always claim their cleanest natural expressions first!
  type SymptomOut = {
    symp_id: string
    name: string
    chinese: string
    russian: string
    arabic: string
    expression: string
    code: string
    source: string
  }
  const symptomRows: SymptomOut[] = []
  const seenSymptomName = new Set<string>()
  const seenSympId = new Set<string>()

  for (const [name, expr, zhFallback, lookupAlias] of CURATED_SYMPTOMS) {
    const allow1 = expr.split('-').length === 1 && seated.has(expr)
    const leaves = validateExpr(`symptom:${name}`, expr, allow1)
    claimed.add(expr)
    const k = name.toLowerCase()
    const alt = lookupAlias ? lookupAlias.toLowerCase() : ''
    const hit =
      sympByEn.get(k) ||
      (alt ? sympByEn.get(alt) : undefined) ||
      sympByAlias.get(k) ||
      (alt ? sympByAlias.get(alt) : undefined)
    seenSymptomName.add(k)
    if (alt) seenSymptomName.add(alt)
    if (hit) {
      seenSymptomName.add((hit.names?.en || '').toLowerCase().trim())
      seenSympId.add(hit.id)
    }
    symptomRows.push({
      symp_id: hit?.id || '',
      name,
      chinese: hit?.names?.zh || zhFallback || '',
      russian: hit?.names?.ru || '',
      arabic: hit?.names?.ar || '',
      expression: expr,
      code: leaves.map(l => codeByName.get(l)!).join('-'),
      source: 'curated',
    })
  }

  // ---- 3. Tier 2: Compositional & Morphological Synthesis across DOID ----
  // Prioritize multilingual and concise clinical names
  const sortedDoid = [...doidRecords].sort((a, b) => {
    const sa = (a.names?.zh ? 20 : 0) + (a.names?.ru ? 5 : 0) - ((a.names?.en || '').split(/\s+/).length)
    const sb = (b.names?.zh ? 20 : 0) + (b.names?.ru ? 5 : 0) - ((b.names?.en || '').split(/\s+/).length)
    return sb - sa || (a.names?.en || '').localeCompare(b.names?.en || '')
  })

  for (const rec of sortedDoid) {
    const name = (rec.names?.en || '').trim()
    const k = name.toLowerCase()
    if (!name || seenDiseaseName.has(k) || seenDoidId.has(rec.id)) continue
    const syn = synthesizeClinical(rec, 'disease', seated, aliasMap, claimed)
    if (!syn) continue
    const expr = syn.leaves.join('-')
    validateExpr(`disease:${name}`, expr, false)
    claimed.add(expr)
    seenDiseaseName.add(k)
    seenDoidId.add(rec.id)
    diseaseRows.push({
      doid_id: rec.id,
      name,
      chinese: rec.names?.zh || '',
      russian: rec.names?.ru || '',
      arabic: rec.names?.ar || '',
      expression: expr,
      code: syn.leaves.map(l => codeByName.get(l)!).join('-'),
      source: syn.source,
    })
  }

  // ---- 4. Tier 2: Compositional & Morphological Synthesis across SYMP ----
  const sortedSymp = [...sympRecords].sort((a, b) => {
    const sa = (a.names?.zh ? 20 : 0) + (a.names?.ru ? 5 : 0) - ((a.names?.en || '').split(/\s+/).length)
    const sb = (b.names?.zh ? 20 : 0) + (b.names?.ru ? 5 : 0) - ((b.names?.en || '').split(/\s+/).length)
    return sb - sa || (a.names?.en || '').localeCompare(b.names?.en || '')
  })

  for (const rec of sortedSymp) {
    const name = (rec.names?.en || '').trim()
    const k = name.toLowerCase()
    if (!name || seenSymptomName.has(k) || seenSympId.has(rec.id)) continue
    const syn = synthesizeClinical(rec, 'symptom', seated, aliasMap, claimed)
    if (!syn) continue
    const expr = syn.leaves.join('-')
    validateExpr(`symptom:${name}`, expr, false)
    claimed.add(expr)
    seenSymptomName.add(k)
    seenSympId.add(rec.id)
    symptomRows.push({
      symp_id: rec.id,
      name,
      chinese: rec.names?.zh || '',
      russian: rec.names?.ru || '',
      arabic: rec.names?.ar || '',
      expression: expr,
      code: syn.leaves.map(l => codeByName.get(l)!).join('-'),
      source: syn.source,
    })
  }

  // Write disease.csv and symptom.csv
  const diseaseCsv = ['doid_id,name,chinese,russian,arabic,expression,code,source']
  for (const r of diseaseRows) {
    diseaseCsv.push(
      [r.doid_id, r.name, r.chinese, r.russian, r.arabic, r.expression, r.code, r.source].map(csvCell).join(','),
    )
  }
  writeFileSync(join(WORD, 'disease.csv'), diseaseCsv.join('\n') + '\n', 'utf8')

  const symptomCsv = ['symp_id,name,chinese,russian,arabic,expression,code,source']
  for (const r of symptomRows) {
    symptomCsv.push(
      [r.symp_id, r.name, r.chinese, r.russian, r.arabic, r.expression, r.code, r.source].map(csvCell).join(','),
    )
  }
  writeFileSync(join(WORD, 'symptom.csv'), symptomCsv.join('\n') + '\n', 'utf8')

  const disBySrc: Record<string, number> = {}
  for (const r of diseaseRows) disBySrc[r.source] = (disBySrc[r.source] || 0) + 1
  const symBySrc: Record<string, number> = {}
  for (const r of symptomRows) symBySrc[r.source] = (symBySrc[r.source] || 0) + 1

  console.log(`disease.csv  ${diseaseRows.length} unique human diseases`, disBySrc)
  console.log(`symptom.csv  ${symptomRows.length} unique clinical symptoms`, symBySrc)
  console.log(`TOTAL        ${claimed.size} 100% unique, 0-collision, 0-preposition disease & symptom expressions`)
}

main()
