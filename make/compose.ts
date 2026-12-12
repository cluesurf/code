/**
 * Build and verify `base/word/alias.{csv,txt,json}` and
 * `base/word/compound.{csv,txt,json}` strictly over the seated 3-letter bases
 * in `base/word/base.json`.
 *
 *   pnpm compose
 *
 * Fail-closed: refuses to write if ANY alias target or ANY leaf inside a
 * compound expression is missing from `base.json`, if an expression is not
 * canonical under `code/join.ts`, if a compound exceeds 4 base words, or if
 * an alias/compound collides with a seated base name.
 */

import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createCatalog, type WordEntry } from '#/code/catalog'
import { checkName, parse, readUses, serialize } from '#/code/join'
import { writeTable } from '#/code/table'

const HERE = new URL('..', import.meta.url).pathname
const WORD = join(HERE, 'base/word')
const MAX_COMPOUND_LEAVES = 4

export type AliasRow = {
  alias: string
  target: string
  code: string
  category: string
  note: string
}

export type CompoundRow = {
  name: string
  expression: string
  code: string
  category: string
  note: string
}

// Pure 1-to-1 English aliases, spelling doublets, colloquial forms, and inflections
// pointing directly to one seated base word in `base.json`.
const ALIAS_SPECS: Array<[string, string, string, string]> = [
  // Spelling / British-to-American / bound-prefix aliases
  ['disc', 'disk', 'spelling', 'variant spelling of disk'],
  ['grey', 'gray', 'spelling', 'British spelling of gray'],
  ['colour', 'color', 'spelling', 'British spelling of color'],
  ['centre', 'center', 'spelling', 'British spelling of center'],
  ['flavour', 'flavor', 'spelling', 'British spelling of flavor'],
  ['honour', 'honor', 'spelling', 'British spelling of honor'],
  ['humour', 'humor', 'spelling', 'British spelling of humor'],
  ['labour', 'labor', 'spelling', 'British spelling of labor'],
  ['neighbour', 'neighbor', 'spelling', 'British spelling of neighbor'],
  ['favour', 'favor', 'spelling', 'British spelling of favor'],
  ['licence', 'license', 'spelling', 'British spelling of license'],
  ['practise', 'practice', 'spelling', 'British spelling of practice'],
  ['plough', 'plow', 'spelling', 'British spelling of plow'],
  ['mould', 'mold', 'spelling', 'British spelling of mold'],
  ['sulphur', 'sulfur', 'spelling', 'British spelling of sulfur'],
  ['non', 'not', 'prefix', 'bound negation prefix'],
  ['anti', 'opposite', 'prefix', 'bound opposition prefix'],
  ['upon', 'on', 'preposition', 'spatial doublet of on'],
  ['onto', 'on', 'preposition', 'spatial doublet of on'],
  ['into', 'in', 'preposition', 'spatial doublet of in'],
  ['within', 'inside', 'preposition', 'spatial doublet of inside'],

  // Irregular plurals, inflections & case forms of seated bases
  ['children', 'child', 'inflection', 'plural of child'],
  ['clothes', 'garment', 'inflection', 'plural clothing term'],
  ['feet', 'foot', 'inflection', 'plural of foot'],
  ['geese', 'goose', 'inflection', 'plural of goose'],
  ['lice', 'louse', 'inflection', 'plural of louse'],
  ['me', 'i', 'inflection', 'object case of i'],
  ['men', 'man', 'inflection', 'plural of man'],
  ['mice', 'mouse', 'inflection', 'plural of mouse'],
  ['teeth', 'tooth', 'inflection', 'plural of tooth'],
  ['women', 'woman', 'inflection', 'plural of woman'],

  // Colloquial / register variants of seated bases
  ['dad', 'father', 'colloquial', 'informal father'],
  ['dandy', 'fine', 'colloquial', 'archaic informal fine'],
  ['fad', 'trend', 'colloquial', 'brief informal trend'],
  ['flop', 'fail', 'colloquial', 'informal failure'],
  ['guy', 'person', 'colloquial', 'informal person/man'],
  ['inhabit', 'dwell', 'synonym', 'live in a place'],
  ['jumbo', 'big', 'colloquial', 'informal very large'],
  ['junk', 'waste', 'colloquial', 'informal discarded waste'],
  ['kid', 'child', 'colloquial', 'informal child'],
  ['mom', 'mother', 'colloquial', 'informal mother'],
  ['mush', 'pulp', 'colloquial', 'informal soft pulp'],
  ['pal', 'friend', 'colloquial', 'informal friend'],
  ['pee', 'urine', 'colloquial', 'informal urine'],
  ['poop', 'feces', 'colloquial', 'informal feces'],
  ['reside', 'dwell', 'synonym', 'live permanently in a place'],
  ['shit', 'feces', 'colloquial', 'vulgar feces'],

  // Strict zero-loss register / archaic / Latinate synonyms
  ['acquire', 'get', 'synonym', 'Latinate doublet of get'],
  ['adequate', 'enough', 'synonym', 'register doublet of enough'],
  ['aid', 'help', 'synonym', 'register doublet of help'],
  ['alter', 'change', 'synonym', 'Latinate doublet of change'],
  ['appendage', 'limb', 'synonym', 'anatomical doublet of limb'],
  ['ascend', 'rise', 'synonym', 'Latinate doublet of rise'],
  ['assert', 'claim', 'synonym', 'register doublet of claim'],
  ['beverage', 'drink', 'synonym', 'register doublet of drink'],
  ['bowel', 'intestine', 'synonym', 'archaic doublet of intestine'],
  ['brag', 'boast', 'synonym', 'register doublet of boast'],
  ['broad', 'wide', 'synonym', 'register doublet of wide'],
  ['cease', 'stop', 'synonym', 'Latinate doublet of stop'],
  ['certain', 'sure', 'synonym', 'register doublet of sure'],
  ['combat', 'fight', 'synonym', 'Latinate doublet of fight'],
  ['compel', 'force', 'synonym', 'Latinate doublet of force'],
  ['confound', 'confuse', 'synonym', 'archaic doublet of confuse'],
  ['convey', 'carry', 'synonym', 'Latinate doublet of carry'],
  ['cranium', 'skull', 'synonym', 'Latinate doublet of skull'],
  ['deity', 'god', 'synonym', 'Latinate doublet of god'],
  ['delight', 'joy', 'synonym', 'register doublet of joy'],
  ['diminish', 'reduce', 'synonym', 'Latinate doublet of reduce'],
  ['disperse', 'scatter', 'synonym', 'Latinate doublet of scatter'],
  ['dispute', 'argue', 'synonym', 'register doublet of argue'],
  ['dual', 'two', 'synonym', 'Latinate doublet of two'],
  ['duplicate', 'copy', 'synonym', 'Latinate doublet of copy'],
  ['enormous', 'big', 'synonym', 'emphatic doublet of big'],
  ['entire', 'whole', 'synonym', 'register doublet of whole'],
  ['entice', 'tempt', 'synonym', 'register doublet of tempt'],
  ['err', 'error', 'synonym', 'verb form of error'],
  ['exterior', 'out', 'synonym', 'Latinate doublet of out'],
  ['external', 'out', 'synonym', 'Latinate doublet of out'],
  ['fabric', 'cloth', 'synonym', 'register doublet of cloth'],
  ['feeble', 'weak', 'synonym', 'register doublet of weak'],
  ['frail', 'weak', 'synonym', 'register doublet of weak'],
  ['fright', 'fear', 'synonym', 'register doublet of fear'],
  ['glad', 'happy', 'synonym', 'register doublet of happy'],
  ['heed', 'listen', 'synonym', 'archaic doublet of listen'],
  ['hog', 'pig', 'synonym', 'register doublet of pig'],
  ['huge', 'big', 'synonym', 'emphatic doublet of big'],
  ['ill', 'sick', 'synonym', 'register doublet of sick'],
  ['infant', 'baby', 'synonym', 'register doublet of baby'],
  ['inquire', 'ask', 'synonym', 'Latinate doublet of ask'],
  ['instruct', 'teach', 'synonym', 'Latinate doublet of teach'],
  ['interior', 'in', 'synonym', 'Latinate doublet of in'],
  ['internal', 'in', 'synonym', 'Latinate doublet of in'],
  ['lady', 'woman', 'synonym', 'register doublet of woman'],
  ['little', 'small', 'synonym', 'register doublet of small'],
  ['masculine', 'male', 'synonym', 'register doublet of male'],
  ['merry', 'happy', 'synonym', 'archaic doublet of happy'],
  ['oblige', 'force', 'synonym', 'Latinate doublet of force'],
  ['obstruct', 'block', 'synonym', 'Latinate doublet of block'],
  ['obtain', 'get', 'synonym', 'Latinate doublet of get'],
  ['odor', 'smell', 'synonym', 'register doublet of smell'],
  ['permit', 'allow', 'synonym', 'Latinate doublet of allow'],
  ['plait', 'braid', 'synonym', 'dialect doublet of braid'],
  ['plenty', 'abundant', 'synonym', 'register doublet of abundant'],
  ['possess', 'own', 'synonym', 'Latinate doublet of own'],
  ['prohibit', 'forbid', 'synonym', 'Latinate doublet of forbid'],
  ['purchase', 'buy', 'synonym', 'Latinate doublet of buy'],
  ['rapid', 'fast', 'synonym', 'Latinate doublet of fast'],
  ['require', 'need', 'synonym', 'Latinate doublet of need'],
  ['ridicule', 'mock', 'synonym', 'Latinate doublet of mock'],
  ['slender', 'thin', 'synonym', 'register doublet of thin'],
  ['strive', 'try', 'synonym', 'archaic doublet of try'],
  ['swift', 'fast', 'synonym', 'register doublet of fast'],
  ['tale', 'story', 'synonym', 'register doublet of story'],
  ['though', 'although', 'synonym', 'short doublet of although'],
  ['thus', 'therefore', 'synonym', 'archaic doublet of therefore'],
  ['toil', 'work', 'synonym', 'archaic doublet of work'],
  ['trash', 'waste', 'synonym', 'colloquial doublet of waste'],
  ['uterus', 'womb', 'synonym', 'Latinate doublet of womb'],
  ['wed', 'marry', 'synonym', 'archaic doublet of marry'],
  ['wicked', 'evil', 'synonym', 'archaic doublet of evil'],

  // Archaisms / direct base equivalents
  ['await', 'wait', 'synonym', 'archaic doublet of wait'],
  ['basis', 'base', 'synonym', 'Latinate doublet of base'],
  ['genesis', 'origin', 'synonym', 'archaic doublet of origin'],
  ['orb', 'sphere', 'synonym', 'archaic doublet of sphere'],
  ['relieve', 'ease', 'synonym', 'doublet of ease'],
  ['revoke', 'cancel', 'synonym', 'formal doublet of cancel'],
  ['solo', 'single', 'synonym', 'musical loan for single'],
  ['ware', 'goods', 'synonym', 'archaic doublet of goods'],
  ['okay', 'yes', 'interjection', 'informal assent'],
  // Trimmed base synonyms
  ['fiddle', 'violin', 'synonym', 'colloquial bowed string violin'],
  // POS-neutral forms and fixed homonym aliases
  ['adhere', 'stick_adhere', 'synonym', 'Latinate doublet of stick_adhere'],
  ['lone', 'alone', 'synonym', 'solitary / alone'],
  ['riverbank', 'bank_river', 'synonym', 'sloping edge of a river'],
  ['live', 'life', 'pos_form', 'action role of POS-neutral root life'],
  ['alive', 'life', 'pos_form', 'feature role of POS-neutral root life'],
  ['die', 'death', 'pos_form', 'action role of POS-neutral root death'],
  ['dead', 'death', 'pos_form', 'feature role of POS-neutral root death'],
  ['hot', 'heat', 'pos_form', 'feature role of POS-neutral root heat'],
  ['weigh', 'weight', 'pos_form', 'action role of POS-neutral root weight'],
  ['breathe', 'breath', 'pos_form', 'action role of POS-neutral root breath'],
  ['bathe', 'bath', 'pos_form', 'action role of POS-neutral root bath'],
  ['bleed', 'blood', 'pos_form', 'action role of POS-neutral root blood'],
  ['song', 'sing', 'pos_form', 'thing role of POS-neutral root sing'],
  ['choice', 'choose', 'pos_form', 'thing role of POS-neutral root choose'],
  ['believe', 'belief', 'pos_form', 'action role of POS-neutral kind belief'],
  ['awake', 'wake', 'pos_form', 'feature role of POS-neutral root wake'],
  ['proud', 'pride', 'pos_form', 'feature role of POS-neutral root pride'],
  ['courage', 'brave', 'pos_form', 'thing role of POS-neutral root brave'],
  ['victory', 'win', 'pos_form', 'thing role of POS-neutral root win'],
  ['success', 'succeed', 'pos_form', 'thing role of POS-neutral root succeed'],
  ['remember', 'memory', 'pos_form', 'action role of POS-neutral root memory'],
  ['enjoy', 'joy', 'pos_form', 'action role of POS-neutral root joy'],
  ['physical', 'body', 'pos_form', 'feature role of POS-neutral root body'],
  ['manual', 'hand', 'pos_form', 'feature role of POS-neutral root hand'],
  ['identify', 'identity', 'pos_form', 'action role of POS-neutral root identity'],
  ['different', 'differ', 'pos_form', 'feature role of POS-neutral root differ'],
  ['negate', 'not', 'pos_form', 'action role of POS-neutral root not'],
  ['afraid', 'fear', 'pos_form', 'feature role of POS-neutral root fear'],
  ['ashamed', 'shame', 'pos_form', 'feature role of POS-neutral root shame'],
  ['electricity', 'electric', 'pos_form', 'thing role of POS-neutral root electric'],
  ['original', 'origin', 'pos_form', 'feature role of POS-neutral root origin'],
  ['normal', 'norm', 'pos_form', 'feature role of POS-neutral kind norm'],
  ['justice', 'just', 'pos_form', 'thing role of POS-neutral root just'],
  ['continuous', 'continue', 'pos_form', 'feature role of POS-neutral root continue'],
  ['relation', 'relate', 'pos_form', 'thing role of POS-neutral root relate'],
  ['collect', 'collection', 'pos_form', 'action role of POS-neutral kind collection'],
  ['specify', 'specific', 'pos_form', 'action role of POS-neutral root specific'],
  ['polarity', 'pole', 'pos_form', 'thing role of POS-neutral root pole'],
  ['direction', 'direct', 'pos_form', 'thing role of POS-neutral root direct'],
  ['variable', 'vary', 'pos_form', 'feature role of POS-neutral root vary'],
  ['confident', 'sure', 'synonym', 'register doublet of sure'],
  ['final', 'last', 'synonym', 'register doublet of last'],
  ['initial', 'start', 'pos_form', 'feature role of start'],
  ['primary', 'main', 'synonym', 'register doublet of main'],
]

// Explicit short head-final concept trees (2-3 base words, max 4 only when needed).
const COMPOUND_SPECS: Array<[string, string, string, string]> = [
  // Redundant ontology vibes
  ['oneness', 'one-nature', 'vibe', 'undivided unity'],
  ['tuning', 'tune-process', 'vibe', 'act of tuning into harmony'],

  // Pronouns, possessives, contractions, inflections
  ['agitated', 'disturb-state', 'inflection', 'stirred or restless state'],
  ['anything', 'any-thing', 'inflection', 'any indefinite thing'],
  ['born', 'birth-complete', 'inflection', 'brought into life'],
  ['cannot', 'not-can', 'inflection', 'unable to'],
  ['least', 'small-most', 'inflection', 'smallest degree'],
  ['neither', 'not-either', 'inflection', 'not one nor the other'],
  ['nobody', 'no-person', 'inflection', 'no person'],
  ['nor', 'not-or', 'inflection', 'and not'],
  ['nothing', 'no-thing', 'inflection', 'no thing at all'],
  ['these', 'this-many', 'inflection', 'plural proximal demonstrative'],
  ['those', 'that-many', 'inflection', 'plural distal demonstrative'],

  // Proper-noun / SI / imperial units
  ['acre', 'area-unit', 'unit', 'imperial unit of land area'],
  ['amp', 'electric-current-unit', 'unit', 'SI unit of electric current'],
  ['bob', 'hang-mass', 'unit', 'plumb weight or archaic shilling'],
  ['celsius', 'water-heat-scale_measure', 'unit', 'centigrade temperature scale'],
  ['dollar', 'money-unit', 'unit', 'national currency unit'],
  ['fahrenheit', 'heat-scale_measure', 'unit', 'imperial temperature scale'],
  ['gallon', 'volume-unit', 'unit', 'imperial volume unit'],
  ['gram', 'mass-unit', 'unit', 'metric unit of mass'],
  ['henry', 'magnet-flow-unit', 'unit', 'SI unit of inductance'],
  ['hertz', 'cycle-unit', 'unit', 'SI unit of frequency'],
  ['inch', 'short-long-unit', 'unit', 'imperial unit of length'],
  ['kelvin', 'heat-unit', 'unit', 'SI thermodynamic temperature unit'],
  ['mile', 'distance-unit', 'unit', 'imperial distance unit'],
  ['newton', 'force-unit', 'unit', 'SI unit of force'],
  ['par', 'equal-standard', 'unit', 'nominal parity or golf standard'],
  ['pascal', 'press-force-unit', 'unit', 'SI unit of pressure'],
  ['peck', 'dry-volume-unit', 'unit', 'imperial dry measure or beak strike'],
  ['poise', 'thick-flow-unit', 'unit', 'CGS unit of dynamic viscosity'],
  ['tesla', 'magnet-field-unit', 'unit', 'SI unit of magnetic flux density'],
  ['volt', 'electric-force-unit', 'unit', 'SI unit of electric potential'],
  ['watt', 'power-unit', 'unit', 'SI unit of power'],

  // Transparent two-base compounds
  ['abroad', 'foreign-land', 'compound', 'in or to a foreign country'],
  ['ahead', 'front-direct', 'compound', 'further forward'],
  ['alike', 'same-like', 'compound', 'resembling one another'],
  ['asleep', 'sleep-state', 'compound', 'in the state of sleep'],
  ['century', 'hundred-year', 'compound', 'period of one hundred years'],
  ['daylight', 'day-light', 'compound', 'natural light of day'],
  ['eyelash', 'eye-hair', 'compound', 'hair growing on the eyelid edge'],
  ['foresee', 'before-see', 'compound', 'see or know beforehand'],
  ['gateway', 'gate-way', 'compound', 'opening closed by a gate'],
  ['holiday', 'sacred-day', 'compound', 'day of festival or rest'],
  ['input', 'in-put', 'compound', 'what is put into a system'],
  ['keyboard', 'key-board', 'compound', 'panel of keys for typing or music'],
  ['noon', 'middle-day', 'compound', 'midday twelve o clock'],
  ['offspring', 'parent-child', 'compound', 'young produced by a parent'],
  ['offset', 'off-set', 'compound', 'displacement or counterbalance'],
  ['output', 'out-put', 'compound', 'what is produced out of a system'],
  ['overlap', 'over-lap', 'compound', 'extend over and partly cover'],
  ['percent', 'hundred-ratio', 'compound', 'parts per hundred'],
  ['sunrise', 'sun-rise', 'compound', 'rising of the sun at dawn'],
  ['sunset', 'sun-set', 'compound', 'setting of the sun at dusk'],
  ['television', 'far-vision', 'compound', 'broadcast moving-image receiver'],
  ['timestamp', 'time-stamp', 'compound', 'recorded moment mark'],
  ['today', 'this-day', 'compound', 'the present day'],
  ['tomorrow', 'next-day', 'compound', 'the day after today'],
  ['welfare', 'well_good-state', 'compound', 'health and prosperity'],
  ['yesterday', 'past-day', 'compound', 'the day before today'],

  // Zero-drift compositional derivations
  ['accompany', 'with-go', 'derivation', 'go somewhere with someone'],
  ['acoustic', 'sound-oriented', 'derivation', 'relating to sound or hearing'],
  ['assurance', 'sure-state', 'derivation', 'confident certainty or promise'],
  ['being', 'exist-thing', 'ontology', 'existent thing'],
  ['central', 'center-oriented', 'derivation', 'at or near the center'],
  ['cleanse', 'clean-make', 'derivation', 'make thoroughly clean'],
  ['closure', 'close-act', 'derivation', 'act of closing or bringing to an end'],
  ['comparison', 'property-evaluate', 'ontology', 'property evaluation'],
  ['compulsion', 'force-urge', 'derivation', 'irresistible inner urge'],
  ['configuration', 'element-relate-arrange', 'ontology', 'element-relation arrangement'],
  ['congestion', 'crowd-block', 'derivation', 'overcrowded blockage'],
  ['deceit', 'deceive-act', 'derivation', 'act of deceiving'],
  ['defense', 'defend-act', 'derivation', 'action of defending'],
  ['detach', 'undo-attach', 'derivation', 'disconnect or separate'],
  ['distant', 'far-oriented', 'derivation', 'far away in space or time'],
  ['duration', 'time-span', 'derivation', 'length of time something lasts'],
  ['enable', 'able-make', 'derivation', 'make able'],
  ['encourage', 'brave-make', 'derivation', 'give courage or support'],
  ['enlighten', 'light-give', 'derivation', 'give insight or knowledge'],
  ['ensure', 'sure-make', 'derivation', 'make certain'],
  ['evolution', 'evolve-process', 'derivation', 'gradual development over generations'],
  ['expansion', 'expand-process', 'derivation', 'process of becoming larger'],
  ['expression', 'express-result', 'derivation', 'act or form of expressing'],
  ['extent', 'extend-amount', 'derivation', 'area or degree covered'],
  ['folly', 'fool-nature', 'derivation', 'lack of good sense'],
  ['gratitude', 'thank-feel', 'derivation', 'feeling of thankfulness'],
  ['grieve', 'grief-feel', 'derivation', 'feel deep sorrow'],
  ['height', 'high-amount', 'derivation', 'vertical measure from base to top'],
  ['horizontal', 'horizon-oriented', 'derivation', 'parallel to the horizon'],
  ['identical', 'same-exact', 'derivation', 'exactly the same'],
  ['independent', 'not-depend', 'derivation', 'free from outside control'],
  ['inquisitive', 'curious-prone', 'derivation', 'given to asking questions'],
  ['invisible', 'not-see-able', 'derivation', 'unable to be seen'],
  ['junction', 'join-place', 'derivation', 'point where lines or paths meet'],
  ['knowledge', 'know-result', 'derivation', 'what is known'],
  ['leader', 'lead-agent', 'derivation', 'person who leads'],
  ['legal', 'law-oriented', 'derivation', 'relating to or permitted by law'],
  ['length', 'long-amount', 'derivation', 'linear measure from end to end'],
  ['likely', 'chance-high', 'derivation', 'probable'],
  ['marriage', 'marry-state', 'derivation', 'union of spouses'],
  ['mechanic', 'repair-agent', 'derivation', 'person who repairs machines'],
  ['mixture', 'mix-result', 'derivation', 'substance made by mixing'],
  ['motion', 'move-process', 'derivation', 'process of moving'],
  ['natural', 'nature-oriented', 'derivation', 'existing in or derived from nature'],
  ['offense', 'offend-act', 'derivation', 'breach of rule or attack'],
  ['once', 'one-time', 'derivation', 'on one occasion'],
  ['packet', 'small-pack', 'derivation', 'small bundle or data unit'],
  ['personal', 'person-oriented', 'derivation', 'belonging to a specific person'],
  ['poetry', 'poem-body', 'derivation', 'art or collection of poems'],
  ['population', 'people-amount', 'derivation', 'inhabitants of a place'],
  ['relief', 'ease-state', 'derivation', 'removal of pain or distress'],
  ['remainder', 'remain-part', 'derivation', 'part left over'],
  ['repetition', 'repeat-act', 'derivation', 'act of repeating'],
  ['reproduce', 'again-produce', 'derivation', 'produce offspring or copies'],
  ['response', 'respond-result', 'derivation', 'answer or reaction'],
  ['review', 'again-view', 'derivation', 'examine again'],
  ['revive', 'again-life', 'derivation', 'restore to life or vigor'],
  ['royal', 'chief-oriented', 'derivation', 'belonging to a monarch'],
  ['service', 'serve-act', 'derivation', 'action of helping or serving'],
  ['sight', 'see-ability', 'derivation', 'faculty or act of seeing'],
  ['silence', 'silent-state', 'derivation', 'complete absence of sound'],
  ['social', 'society-oriented', 'derivation', 'relating to society or companionship'],
  ['speech', 'speak-act', 'derivation', 'faculty or act of speaking'],
  ['splendid', 'bright-fine', 'derivation', 'magnificent and impressive'],
  ['splendor', 'bright-beauty', 'derivation', 'great brightness or glory'],
  ['stranger', 'strange-person', 'derivation', 'person one does not know'],
  ['strength', 'strong-amount', 'derivation', 'measure of physical or inner power'],
  ['universal', 'universe-oriented', 'derivation', 'applicable everywhere'],
  ['urban', 'city-oriented', 'derivation', 'relating to a city'],
  ['whimsical', 'whim-full', 'derivation', 'playfully quaint or fanciful'],
  ['width', 'wide-amount', 'derivation', 'measure from side to side'],
  ['wisdom', 'wise-nature', 'derivation', 'quality of having sound judgment'],

  // Colloquial sounds / social terms / vocalizations
  ['beep', 'short-tone', 'sound', 'short electronic tone'],
  ['cock', 'male-chicken', 'colloquial', 'male domestic chicken'],
  ['jerk', 'sudden-pull', 'colloquial', 'sharp tug or rude person'],
  ['mope', 'sad-idle', 'colloquial', 'be dejected and listless'],
  ['ping', 'sharp-ring_sound', 'sound', 'brief high metallic ring'],
  ['snob', 'pride-status-person', 'colloquial', 'person looking down on lower status'],
  ['snoop', 'secret-pry', 'colloquial', 'pry quietly into private affairs'],
  ['snot', 'nose-fluid', 'colloquial', 'nasal mucus'],
  ['squish', 'wet-crush', 'sound', 'soft wet squelching crush'],
  ['zap', 'electric-strike', 'sound', 'sudden burst of electric energy'],

  // Interjections
  ['ah', 'know-sound', 'interjection', 'exclamation of understanding or relief'],
  ['aha', 'discover-sound', 'interjection', 'exclamation of sudden discovery'],
  ['alas', 'sorrow-sound', 'interjection', 'exclamation of grief or pity'],
  ['bravo', 'praise-sound', 'interjection', 'exclamation of approval'],
  ['hey', 'call-sound', 'interjection', 'informal call for attention'],
  ['hmm', 'think-sound', 'interjection', 'murmur of thought or hesitation'],
  ['hooray', 'joy-shout', 'interjection', 'cheer of celebration'],
  ['huh', 'confuse-sound', 'interjection', 'exclamation of confusion'],
  ['mmm', 'pleasure-hum', 'interjection', 'murmur of pleasure or agreement'],
  ['oh', 'surprise-sound', 'interjection', 'exclamation of surprise'],
  ['oops', 'error-sound', 'interjection', 'exclamation on a small mistake'],
  ['ouch', 'pain-cry', 'interjection', 'exclamation of sudden pain'],
  ['ow', 'pain-cry', 'interjection', 'short exclamation of pain'],
  ['phew', 'ease-breath', 'interjection', 'exhalation of relief'],
  ['shh', 'quiet-signal', 'interjection', 'hush sound asking for silence'],
  ['ugh', 'gross-sound', 'interjection', 'grunt of disgust'],
  ['uh', 'pause-sound', 'interjection', 'spoken hesitation filler'],
  ['um', 'pause-sound', 'interjection', 'spoken hesitation murmur'],
  ['whoa', 'awe-stop-sound', 'interjection', 'exclamation of surprise or halt'],
  ['wow', 'wonder-sound', 'interjection', 'exclamation of amazement'],
  ['yay', 'joy-sound', 'interjection', 'informal cheer of joy'],
  ['yuck', 'disgust-sound', 'interjection', 'exclamation of strong distaste'],
  ['yum', 'taste-joy', 'interjection', 'exclamation of delicious taste'],

  // Narrow archaic, medical, and dead-end leaves
  ['alto', 'low-female-voice', 'niche', 'lower female singing range'],
  ['anesthetic', 'numb-medicine', 'niche', 'substance that blocks pain sensation'],
  ['anus', 'gut-exit', 'niche', 'terminal opening of the digestive tract'],
  ['appendix', 'book-end-part', 'niche', 'supplementary end section or small gut pouch'],
  ['bask', 'warm-rest', 'niche', 'lie exposed to warmth and light'],
  ['bile', 'liver-fluid', 'niche', 'digestive fluid secreted by the liver'],
  ['blog', 'web-journal', 'niche', 'regularly updated web log'],
  ['bran', 'grain-shell', 'niche', 'outer layer of cereal grain'],
  ['cardinal', 'main-count', 'niche', 'primary number or senior church official'],
  ['char', 'burn-black', 'niche', 'partially burn to black carbon'],
  ['chuck', 'neck-meat-cut', 'niche', 'shoulder beef cut or casual toss'],
  ['chute', 'slide-channel', 'niche', 'sloping trough for sliding goods'],
  ['clitoris', 'female-sex-organ', 'niche', 'sensitive female genital organ'],
  ['clot', 'blood-lump', 'niche', 'coagulated mass of blood'],
  ['cob', 'corn-core', 'niche', 'central core of an ear of corn'],
  ['colon', 'large-intestine', 'niche', 'main part of the large intestine'],
  ['compact', 'dense-small', 'niche', 'closely and neatly packed'],
  ['compatible', 'fit-together-able', 'niche', 'able to work together without conflict'],
  ['conjure', 'magic-summon', 'niche', 'call upon or produce as by magic'],
  ['cramp', 'muscle-spasm', 'niche', 'painful involuntary muscle contraction'],
  ['crank', 'turn-handle', 'niche', 'bent lever handle for turning a shaft'],
  ['crotch', 'leg-fork', 'niche', 'angle where legs or branches part'],
  ['depot', 'store-place', 'niche', 'storage warehouse or transport station'],
  ['elicit', 'draw-out', 'niche', 'evoke a response or fact'],
  ['ether', 'upper-air', 'niche', 'volatile solvent or archaic space medium'],
  ['feat', 'great-act', 'niche', 'notable achievement of skill or courage'],
  ['fetter', 'ankle-chain', 'niche', 'chain or shackle binding the feet'],
  ['feud', 'family-fight', 'niche', 'prolonged bitter quarrel'],
  ['flinch', 'fear-pull', 'niche', 'quick nervous recoil from pain or fear'],
  ['gall', 'bitter-liver-fluid', 'niche', 'bitter bile or bold impudence'],
  ['gill', 'water-lung', 'niche', 'respiratory organ of aquatic animals'],
  ['gloss', 'smooth-shine', 'niche', 'surface luster or brief margin note'],
  ['groin', 'belly-thigh-join', 'niche', 'crease where abdomen meets thigh'],
  ['hash', 'chop-food-mix', 'niche', 'chopped meat dish or fixed digest value'],
  ['insure', 'lose-cover-contract', 'niche', 'arrange financial protection against loss'],
  ['intermittent', 'stop-start-cycle', 'niche', 'occurring at irregular intervals'],
  ['intrude', 'not-invite-enter', 'niche', 'enter where one is unwelcome'],
  ['invoke', 'ritual-call', 'niche', 'call upon authority or spirit'],
  ['kaleidoscope', 'mirror-pattern-tube', 'niche', 'optical tube showing symmetrical patterns'],
  ['keel', 'ship-beam', 'niche', 'lengthwise timber along a ship base'],
  ['lesion', 'tissue-wound', 'niche', 'region of damaged organ or tissue'],
  ['lewd', 'rude-sex-manner', 'niche', 'crude or indecent sexual behavior'],
  ['lobe', 'organ-part', 'niche', 'rounded projecting division of an organ'],
  ['mucus', 'wet-coat', 'niche', 'slippery protective bodily secretion'],
  ['nausea', 'vomit-urge', 'niche', 'stomach sickness with urge to vomit'],
  ['niche', 'wall-hollow', 'niche', 'shallow recess or specialized ecological role'],
  ['palsy', 'tremor-disease', 'niche', 'paralysis accompanied by involuntary tremor'],
  ['pamper', 'excess-comfort-treat', 'niche', 'indulge with excessive care'],
  ['paramount', 'top-main', 'niche', 'supreme above all others'],
  ['patter', 'soft-tap', 'niche', 'rapid light tapping or glib speech'],
  ['pimple', 'skin-bump', 'niche', 'small inflamed spot on the skin'],
  ['puck', 'ice-disk', 'niche', 'hard rubber disk used in hockey'],
  ['pus', 'wound-fluid', 'niche', 'thick fluid produced at an infection site'],
  ['ratchet', 'one-way-gear', 'niche', 'toothed wheel allowing one-way motion'],
  ['recess', 'wall-nook', 'niche', 'indented space or brief break'],
  ['reciprocate', 'mutual-return', 'niche', 'respond to an action with a matching one'],
  ['refrain', 'repeat-line', 'niche', 'repeated verse line or hold back'],
  ['resume', 'pause-continue', 'niche', 'begin again after interruption'],
  ['sanitary', 'health-clean', 'niche', 'hygienic and clean'],
  ['scalp', 'head-skin', 'niche', 'skin covering the top of the head'],
  ['semen', 'seed-fluid', 'niche', 'male reproductive fluid'],
  ['seminar', 'study-group', 'niche', 'small focused discussion class'],
  ['serum', 'blood-fluid', 'niche', 'amber liquid separated from clotted blood'],
  ['sewage', 'waste-water', 'niche', 'wastewater carried in drains'],
  ['sizzle', 'heat-fry-hiss', 'niche', 'hissing sound of hot frying'],
  ['slough', 'skin-shed', 'niche', 'shed dead tissue or deep mud bog'],
  ['slug', 'no-shell-snail', 'niche', 'shell-less gastropod or heavy bullet'],
  ['smut', 'soot-fungus', 'niche', 'soot smudge or plant fungus'],
  ['snort', 'nose-blow', 'niche', 'explosive sound through the nose'],
  ['spar', 'ship-pole', 'niche', 'stout ship pole or practice boxing'],
  ['sphincter', 'ring-muscle', 'niche', 'ring-shaped muscle closing a passage'],
  ['stud', 'metal-knob', 'niche', 'small projecting pin or wall beam'],
  ['subscribe', 'cycle-pay-join', 'niche', 'arrange recurring delivery or access'],
  ['tack', 'short-nail_pin', 'niche', 'small sharp nail or sailing course change'],
  ['tang', 'sharp-taste', 'niche', 'strong sharp flavor or blade shank'],
  ['tangle', 'mess-knot', 'niche', 'twisted confused mass'],
  ['tract', 'land-area', 'niche', 'expanse of land or bodily passage'],
  ['trespass', 'not-allow-enter', 'niche', 'enter land without permission'],
  ['trinket', 'small-ornament', 'niche', 'small ornament of little value'],
  ['tuck', 'edge-fold-in', 'niche', 'push or fold an edge neatly in'],
  ['ulcer', 'inner-wound', 'niche', 'open sore on skin or internal membrane'],
  ['vintage', 'wine-year', 'niche', 'year or place of wine harvest'],
  ['wart', 'skin-lump', 'niche', 'small rough growth on the skin'],
  ['whiff', 'slight-smell', 'niche', 'brief faint puff of air or odor'],
  ['wick', 'lamp-thread', 'niche', 'cord drawing fuel up to a flame'],

  // Adjudicated 67 fold.csv derivations
  ['activity', 'act-process', 'fold', 'state or process of acting'],
  ['afterward', 'after-time', 'fold', 'at a later time'],
  ['another', 'one-other', 'fold', 'one more or a different one'],
  ['anyone', 'any-one', 'fold', 'any person'],
  ['cautious', 'caution-full', 'fold', 'careful to avoid danger'],
  ['chaotic', 'chaos-oriented', 'fold', 'in complete disorder'],
  ['complaint', 'complain-content', 'fold', 'statement of dissatisfaction'],
  ['computation', 'compute-act', 'fold', 'action of mathematical calculation'],
  ['confidence', 'sure-nature', 'fold', 'feeling of self-assurance'],
  ['container', 'contain-holder', 'fold', 'object that holds things'],
  ['covering', 'cover-thing', 'fold', 'layer placed over something'],
  ['curiosity', 'curious-nature', 'fold', 'strong desire to know'],
  ['decode', 'undo-code', 'fold', 'convert coded signal back to plain form'],
  ['density', 'dense-nature', 'fold', 'mass per unit volume or compactness'],
  ['dirty', 'dirt-full', 'fold', 'covered or marked with dirt'],
  ['disconnect', 'undo-connect', 'fold', 'break a connection'],
  ['diversity', 'diverse-nature', 'fold', 'state of having varied forms'],
  ['exposure', 'expose-state', 'fold', 'state of being uncovered'],
  ['famous', 'fame-full', 'fold', 'known about by many people'],
  ['follower', 'follow-agent', 'fold', 'one who follows a person or teaching'],
  ['fortunate', 'fortune-full', 'fold', 'favored by good luck'],
  ['fragrance', 'fragrant-nature', 'fold', 'pleasant sweet smell'],
  ['grandfather', 'old-father', 'fold', 'father of a parent'],
  ['grandmother', 'old-mother', 'fold', 'mother of a parent'],
  ['humility', 'humble-nature', 'fold', 'modest view of one own importance'],
  ['impermanent', 'not-permanent', 'fold', 'not lasting forever'],
  ['income', 'in-come', 'fold', 'money received regularly'],
  ['insensitive', 'not-sense-prone', 'fold', 'showing no feeling or awareness'],
  ['intensity', 'intense-nature', 'fold', 'measurable degree of strength'],
  ['jewelry', 'jewel-collection', 'fold', 'personal ornaments worn as a set'],
  ['known', 'know-complete', 'fold', 'recognized or familiar'],
  ['location', 'locate-place', 'fold', 'particular place or position'],
  ['lost', 'lose-complete', 'fold', 'unable to be found'],
  ['loyalty', 'loyal-nature', 'fold', 'strong feeling of faithful support'],
  ['lucky', 'luck-full', 'fold', 'having good fortune'],
  ['marker', 'mark-tool', 'fold', 'object used to make a mark'],
  ['midnight', 'middle-night', 'fold', 'twelve o clock at night'],
  ['moisture', 'moist-nature', 'fold', 'water diffused in small quantity'],
  ['obligation', 'duty-state', 'fold', 'moral or legal duty'],
  ['oneself', 'one-self', 'fold', 'reflexive form of one'],
  ['opening', 'open-start', 'fold', 'gap or beginning'],
  ['orientation', 'orient-result', 'fold', 'relative physical or mental direction'],
  ['outcome', 'out-come', 'fold', 'final result of an event'],
  ['partial', 'part-oriented', 'fold', 'existing only in part'],
  ['precision', 'precise-nature', 'fold', 'quality of being repeatable and exact'],
  ['predictable', 'predict-able', 'fold', 'able to be foretold'],
  ['projection', 'project-result', 'fold', 'estimate or cast image'],
  ['sarcastic', 'sarcasm-oriented', 'fold', 'marked by ironic mockery'],
  ['satisfaction', 'satisfy-state', 'fold', 'fulfillment of a wish or need'],
  ['sensation', 'sense-event', 'fold', 'physical feeling from a sense'],
  ['serial', 'series-oriented', 'fold', 'consisting of a sequence'],
  ['sexual', 'sex-oriented', 'fold', 'relating to biological sex'],
  ['shiny', 'shine-full', 'fold', 'reflecting bright light'],
  ['stability', 'stable-nature', 'fold', 'state of being steady'],
  ['stabilize', 'stable-make', 'fold', 'make steady'],
  ['storage', 'store-place', 'fold', 'action or space for keeping items'],
  ['suspicion', 'suspect-state', 'fold', 'cautious distrust'],
  ['touching', 'touch-progress', 'fold', 'in physical contact or emotionally moving'],
  ['typical', 'type-oriented', 'fold', 'distinctive of a type'],
  ['uniformity', 'uniform-nature', 'fold', 'quality of being uniform'],
  ['unpredictable', 'not-predict-able', 'fold', 'not able to be foretold'],
  ['unusual', 'not-usual', 'fold', 'not habitually occurring'],
  ['visual', 'vision-oriented', 'fold', 'relating to sight'],
  ['voltage', 'electric-force-measure', 'fold', 'electromotive force measured in volts'],
  ['willing', 'will-prone', 'fold', 'ready and eager to act'],

  // 2026-12-05 subclass verdicts & high-value cross-linguistic / taxonomy concepts
  ['melon', 'sweet-gourd', 'subclass', 'large sweet thick-rind fruit'],
  ['holly', 'thorn-berry-bush', 'subclass', 'prickly evergreen berry shrub'],
  ['bracken', 'large-fern', 'subclass', 'tall coarse fern'],
  ['lily', 'bulb-flower', 'subclass', 'tall trumpet-shaped bulb flower'],

  // High-frequency ordinals, fractions, Chinese, English, and biological taxonomy primitives
  ['quarter', 'inverse-four', 'compound', 'one of four equal parts'],
  ['double', 'two-fold', 'compound', 'consisting of two equal parts'],
  ['triple', 'three-fold', 'compound', 'consisting of three equal parts'],
  ['second_ordinal', 'order-two', 'compound', 'at position two'],
  ['third', 'order-three', 'compound', 'at position three'],
  ['fourth', 'order-four', 'compound', 'at position four'],
  ['fifth', 'order-five', 'compound', 'at position five'],
  ['bristle', 'stiff-hair', 'compound', 'short stiff hair or spine'],
  ['forehead', 'front-head', 'compound', 'part of face above the eyebrows'],
  ['nape', 'back-neck', 'compound', 'back of the neck'],
  ['rump', 'back-hip', 'compound', 'hind part of an animal body'],
  ['vermilion', 'bright-red', 'compound', 'brilliant scarlet-red pigment'],
  ['shaggy', 'rough-hair', 'compound', 'covered with long rough hair'],
  ['variegated', 'spot-color', 'compound', 'marked with varied color patches'],
  ['oblique', 'slant-angle', 'compound', 'neither parallel nor perpendicular'],
  ['orchid', 'lip-flower', 'subclass', 'diverse flowering plant with lipped petal'],
  ['ivy', 'climb-vine', 'subclass', 'woody evergreen climbing vine'],
  ['arum', 'hood-flower', 'subclass', 'hooded spadix flowering plant'],
  ['laurel', 'spice-leaf-tree', 'subclass', 'aromatic evergreen tree'],
  ['cypress', 'tall-cone-tree', 'subclass', 'tall evergreen conifer'],
  ['cedar', 'scent-pine', 'subclass', 'fragrant coniferous timber tree'],
  ['birch', 'white-bark-tree', 'subclass', 'slender pale-barked hardwood tree'],
  ['maple', 'wing-seed-tree', 'subclass', 'tree with winged seeds and sweet sap'],
  ['elm', 'wide-leaf-tree', 'subclass', 'tall deciduous shade tree'],
  ['poplar', 'tall-soft-tree', 'subclass', 'fast-growing softwood tree'],
  ['spruce', 'needle-cone-tree', 'subclass', 'conical needle-leafed conifer'],
  ['fir', 'needle-pine', 'subclass', 'upright-coned evergreen conifer'],
  ['yew', 'red-berry-pine', 'subclass', 'toxic red-aril evergreen conifer'],
  ['hemlock', 'poison-herb', 'subclass', 'poisonous umbel herb'],
  ['clover', 'three-leaf-herb', 'subclass', 'trefoil meadow legume'],
  ['thistle', 'thorn-flower', 'subclass', 'prickly purple-headed herb'],
  ['daisy', 'white-ray-flower', 'subclass', 'composite white-petaled flower'],
  ['tulip', 'cup-flower', 'subclass', 'cup-shaped spring bulb flower'],
  ['poppy', 'red-sleep-flower', 'subclass', 'scarlet herbaceous flowering plant'],
  ['peat', 'bog-moss', 'subclass', 'decayed wetland moss fuel'],
  ['marl', 'clay-lime-soil', 'subclass', 'calcium-rich mudstone soil'],
  ['woodworm', 'wood-worm', 'subclass', 'wood-boring beetle larva'],
  ['hedgehog', 'spine-mammal', 'subclass', 'small spiny nocturnal mammal'],
  ['donkey', 'long-ear-horse', 'subclass', 'domesticated long-eared equid'],
  ['passageway', 'pass-way', 'compound', 'narrow corridor connecting spaces'],
  ['lawsuit', 'law-claim', 'compound', 'dispute brought before a court'],
  ['generation', 'birth-group', 'compound', 'all people born around one time'],
  ['literature', 'write-art', 'compound', 'written works of artistic value'],
  ['upright', 'up-straight', 'compound', 'strictly vertical or honorable'],
  ['eyelet', 'eye-hole', 'compound', 'small round hole for cord or lace'],
  ['tray', 'flat-plate', 'compound', 'flat shallow vessel for carrying'],
  ['county', 'region-part', 'compound', 'territorial division of a state'],
  ['profession', 'work-role', 'compound', 'paid occupation needing training'],
  ['article', 'write-piece', 'compound', 'short written composition or item'],
  ['thought', 'think-result', 'compound', 'idea produced by thinking'],
  ['smith', 'metal-agent', 'compound', 'worker who shapes hot metal'],
  ['mill', 'grind-machine', 'compound', 'building or machine for grinding grain'],
  ['jade', 'green-gem', 'subclass', 'hard green ornamental stone'],
  ['armor', 'metal-coat', 'compound', 'protective metal covering in battle'],
  ['hemp', 'fiber-plant', 'subclass', 'tall fiber-producing herb'],
  ['courtyard', 'wall-garden', 'compound', 'open area enclosed by walls'],
  ['signboard', 'sign-board', 'compound', 'board displaying a public sign'],
  ['business', 'trade-work', 'compound', 'commercial enterprise or activity'],
  ['foundation', 'base-support', 'compound', 'lowest load-bearing base'],
  ['government', 'nation-rule', 'compound', 'governing body of a state'],
  ['illness', 'sick-state', 'compound', 'period or state of sickness'],
  ['loosen', 'loose-make', 'compound', 'make less tight or firm'],
  ['falsehood', 'false-claim', 'compound', 'untrue statement or lie'],
  ['flowery', 'flower-full', 'compound', 'full of flowers or ornate'],
  ['foolish', 'fool-like', 'compound', 'lacking good sense'],
  ['appearance', 'appear-state', 'compound', 'way someone or something looks'],
  ['hairy', 'hair-full', 'compound', 'covered with hair'],
  ['thorny', 'thorn-full', 'compound', 'having many thorns or difficulties'],
  ['southern', 'south-oriented', 'compound', 'situated in or facing south'],
  ['northern', 'north-oriented', 'compound', 'situated in or facing north'],
  ['eastern', 'east-oriented', 'compound', 'situated in or facing east'],
  ['western', 'west-oriented', 'compound', 'situated in or facing west'],
  ['visible', 'see-able', 'compound', 'able to be seen'],
  ['sticky', 'stick_adhere-prone', 'compound', 'tending to adhere to surfaces'],
  ['whiten', 'white-make', 'compound', 'make or become white'],
  ['eater', 'eat-agent', 'compound', 'one that eats'],
  ['carrier', 'carry-agent', 'compound', 'one that carries'],
  ['supportive', 'support-prone', 'compound', 'providing help or encouragement'],
  ['peaceful', 'peace-full', 'compound', 'free from disturbance or war'],
  ['beautiful', 'beauty-full', 'compound', 'pleasing the senses or mind'],
  ['eyebrow', 'eye-brow', 'compound', 'strip of hair above the eye'],
  ['eyelid', 'eye-cover', 'compound', 'movable fold of skin covering the eye'],
  ['fingernail', 'finger-nail', 'compound', 'horny plate at the tip of a finger'],
  ['backbone', 'back-bone', 'compound', 'series of vertebrae forming the spine'],
  ['waterfall', 'water-fall', 'compound', 'cascade of water falling over a drop'],
  ['earthquake', 'earth-shake', 'compound', 'sudden shaking of the ground'],
  ['rainbow', 'rain-arc', 'compound', 'arch of colors in sunlit rain'],
  ['sunlight', 'sun-light', 'compound', 'light coming from the sun'],
  ['moonlight', 'moon-light', 'compound', 'light reflected from the moon'],
  ['footprint', 'foot-print', 'compound', 'impression left by a foot'],
  ['watermelon', 'sweet-water-gourd', 'subclass', 'large juicy red-fleshed melon'],
  // Trimmed legacy terms & foundational ontology compounds
  ['sandwich', 'fill-bread', 'compound', 'filling layered between slices of bread'],
  ['dumpling', 'wrap-dough', 'compound', 'small savory or sweet parcel of cooked dough'],
  ['sausage', 'tube-meat', 'compound', 'seasoned minced meat encased in a tube'],
  ['pastry', 'sweet-dough', 'compound', 'flaky baked dough confection'],
  ['candy', 'sugar-sweet', 'compound', 'crystallized sugar confection'],
  ['cigarette', 'smoke-tube', 'compound', 'thin paper cylinder of shredded tobacco for smoking'],
  ['nylon', 'synthetic-fiber', 'compound', 'strong synthetic polyamide textile fiber'],
  ['gasoline', 'engine-fuel', 'compound', 'refined petroleum liquid fuel for engines'],
  ['soda', 'bubble-drink', 'compound', 'carbonated sweetened beverage'],
  ['hotel', 'guest-house', 'compound', 'commercial lodging house for travelers'],
  ['inn', 'road-house', 'compound', 'small wayside lodging house for travelers'],
  ['restaurant', 'eat-house', 'compound', 'establishment serving prepared meals to diners'],
  ['garage', 'vehicle-house', 'compound', 'enclosed shelter or workshop for vehicles'],
  ['pavilion', 'open-hall', 'compound', 'open-sided roofed garden or event structure'],
  ['shack', 'rough-house', 'compound', 'roughly built small hut or cabin'],
  ['lodge', 'forest-house', 'compound', 'rustic seasonal house in woods or mountains'],
  ['acorn', 'oak-nut', 'compound', 'cup-capped nut fruit of an oak tree'],
  ['ammonia', 'nitrogen-hydrogen-gas', 'science', 'pungent colorless compound gas NH3'],
  ['calcium', 'bone-metal', 'science', 'alkaline earth metal Ca forming bone and lime'],
  ['chlorine', 'green-gas', 'science', 'reactive yellow-green halogen gas Cl'],
  ['cobalt', 'blue-metal', 'science', 'hard magnetic transition metal Co'],
  ['iodine', 'purple-element', 'science', 'dark violet halogen element I'],
  ['magnesium', 'flash-metal', 'science', 'lightweight silvery alkaline earth metal Mg'],
  ['nickel', 'hard-metal', 'science', 'silvery corrosion-resistant transition metal Ni'],
  ['phosphorus', 'glow-element', 'science', 'reactive nonmetal element P vital to DNA and bone'],
  ['platinum', 'noble-metal', 'science', 'dense precious silvery-white noble metal Pt'],
  ['potassium', 'ash-metal', 'science', 'soft reactive alkali metal K'],
  ['sodium', 'salt-metal', 'science', 'soft reactive alkali metal Na in common salt'],
  ['zinc', 'pale-metal', 'science', 'bluish-white corrosion-shielding metal Zn'],
  ['ace', 'top-expert', 'compound', 'top-ranked card or master expert'],
  ['awful', 'very-bad', 'compound', 'extremely bad or dreadful'],
  ['brilliant', 'very-bright', 'compound', 'exceptionally bright or clever'],
  ['buff', 'pale-brown', 'compound', 'pale yellow-brown leather color'],
  ['dummy', 'fake-figure', 'compound', 'imitation human figure or stand-in'],
  ['epic', 'hero-story', 'compound', 'grand narrative poem or sweeping feat'],
  ['excellent', 'very-good', 'compound', 'of outstanding high quality'],
  ['extravagant', 'excess-luxury', 'compound', 'spending or displaying far beyond need'],
  ['fancy', 'fine-adorn', 'compound', 'elaborately decorated or imagined'],
  ['grand', 'great-scale_measure', 'compound', 'impressive in scale or dignity'],
  ['grumpy', 'bad-mood', 'compound', 'bad-tempered and irritable'],
  ['lame', 'weak-walk', 'compound', 'impaired in walking or unconvincing'],
  ['magnificent', 'great-beauty', 'compound', 'splendid and impressive in beauty'],
  ['naughty', 'mild-bad-act', 'compound', 'disobedient or playfully mischievous'],
  ['pat', 'gentle-tap', 'compound', 'light affectionate tap with open hand'],
  ['plump', 'round-fat', 'compound', 'pleasantly full and rounded in shape'],
  ['pop', 'burst-sound', 'compound', 'short sharp explosive sound'],
  ['puff', 'short-blow', 'compound', 'brief light burst of air or smoke'],
  ['rowdy', 'loud-wild', 'compound', 'noisy and disorderly'],
  ['snug', 'tight-cozy', 'compound', 'close-fitting and warmly comfortable'],
  ['stout', 'thick-strong', 'compound', 'sturdy and solidly built'],
  ['sublime', 'noble-beauty', 'compound', 'awe-inspiring excellence or beauty'],
  ['utter', 'total-complete', 'compound', 'complete and unqualified'],
  ['nonexistence', 'exist-absent', 'ontology', 'existence absence'],
  ['nonbeing', 'not-exist-thing', 'ontology', 'nonexisting thing'],
  ['sameness', 'share-identity', 'ontology', 'shared identity'],
  ['distinctness', 'identity-differ', 'ontology', 'identity difference'],
  ['inequality', 'equal-absent', 'ontology', 'equality absence'],
  ['disparity', 'not-equal-magnitude', 'ontology', 'inequality magnitude'],
  ['equivalence', 'compare-equal', 'ontology', 'comparison equality'],
  ['evaluation', 'value-compare', 'ontology', 'value comparison'],
  ['deviation', 'refer-differ', 'ontology', 'reference difference'],
  ['applicability', 'possible-member', 'ontology', 'possible membership'],
  ['composition', 'element-arrange', 'ontology', 'element configuration'],
  ['characteristic', 'distinguish-property', 'ontology', 'distinguishing property'],
  ['determination', 'value-specific', 'ontology', 'value specification'],
  ['specification', 'type-determine', 'ontology', 'type determination'],
  ['constituent', 'collection-element', 'ontology', 'collection element'],
  ['association', 'thing-relate', 'ontology', 'related things'],
  ['occurrence', 'actual-instance', 'ontology', 'actual instance'],
  ['representation', 'information-correspond', 'ontology', 'information correspondence'],
  ['correspondence', 'refer-relate', 'ontology', 'reference relation'],
  ['classification', 'type-assign', 'ontology', 'type assignment'],
  ['assignment', 'type-relate', 'ontology', 'type association'],
  ['participant', 'relate-member', 'ontology', 'relation member'],
  ['togetherness', 'share-group', 'ontology', 'shared grouping'],
  ['grouping', 'collection-arrange', 'ontology', 'collection arrangement'],
  ['interpretation', 'mean-assign', 'ontology', 'meaning assignment'],
  ['negation', 'true-reverse', 'ontology', 'truth reversal'],
  ['reversal', 'opposite-relate', 'ontology', 'opposite relation'],
  ['absence', 'not-exist-relate', 'ontology', 'nonexistence relation'],
  ['property_type', 'property-specific', 'ontology', 'property specification'],
  ['property_instance', 'realize-property', 'ontology', 'realized property'],
  // Narrow Tune leaves moved to compounds
  ['atoll', 'ring-reef', 'earth', 'ring-shaped coral reef enclosing a lagoon'],
  ['armadillo', 'shield-mammal', 'animal', 'burrowing mammal armored in bony plates'],
  ['banyan', 'air-root-fig', 'plant', 'fig tree sending down aerial prop roots'],
  ['bellows', 'blow-bag', 'artifact', 'hinged air bag blowing air into fire or pipes'],
  ['awl', 'pierce-tool', 'artifact', 'pointed tool for piercing leather or wood'],
  ['yoke', 'ox-beam', 'artifact', 'wooden crosspiece joining draft animals'],
  ['aloe', 'gel-plant', 'plant', 'succulent plant with thick gel-filled leaves'],
  ['apricot', 'velvet-orange-fruit', 'plant', 'velvety orange stone fruit'],
  ['alligator', 'marsh-crocodile', 'animal', 'broad-snouted freshwater crocodilian reptile'],
  ['esophagus', 'food-tube', 'body', 'muscular tube carrying food from throat to stomach'],
  ['femur', 'thigh-bone', 'body', 'long heavy bone of the upper leg'],
  ['viscera', 'inner-organ', 'body', 'internal soft organs of chest and abdomen'],
  ['ventricle', 'heart-chamber', 'body', 'pumping chamber of heart or brain cavity'],
  ['coagulate', 'liquid-gel', 'process', 'turn a liquid or colloid into a thick gel or solid mass'],
  ['fluoresce', 'glow-emit', 'phenomenon', 'emit visible light after absorbing radiation'],
  ['perforate', 'hole-pierce', 'act', 'pierce with a row or pattern of holes'],
  ['proliferate', 'fast-multiply', 'process', 'multiply and spread rapidly in number'],
  ['sequester', 'apart-isolate', 'act', 'isolate and hold apart from surroundings'],
  // Refined POS, symmetry, color-shade, and homonym-clean compounds
  ['broken', 'break-state', 'state', 'in a broken or fractured state'],
  ['hidden', 'hide-state', 'state', 'kept out of sight'],
  ['beside', 'side-near', 'relation', 'at the side of'],
  ['naked', 'no-garment', 'state', 'without clothing'],
  ['nude', 'bare-body', 'state', 'unclothed human body'],
  ['butt', 'hip-back', 'body', 'back lower hip or buttocks'],
  ['rear', 'back-side', 'location', 'hind or back side'],
  ['clarify', 'clear-make', 'derivation', 'make clear and free of ambiguity'],
  ['first', 'order-one', 'ordinal', 'ordinal number one'],
  ['thief', 'steal-agent', 'derivation', 'person who steals'],
  ['gift', 'give-thing', 'derivation', 'thing given freely'],
  ['pressure', 'press-force', 'derivation', 'continuous physical force per unit area'],
  ['seat', 'sit-place', 'derivation', 'place or furniture for sitting'],
  ['feed', 'give-food', 'derivation', 'supply food to eat'],
  ['sensitive', 'sense-prone', 'derivation', 'quick to detect or react to stimuli'],
  ['configure', 'element-arrange', 'ontology', 'arrange elements and their relations'],
  ['equivalent', 'compare-equal', 'ontology', 'equal in value or effect'],
  ['potential', 'possible-state', 'ontology', 'latent capacity not yet realized'],
  ['associate', 'relate-join', 'ontology', 'connect or link in relation'],
  ['distinct', 'differ-identity', 'ontology', 'having different identities'],
  ['uncle', 'parent-brother', 'kinship', 'brother of one parent'],
  ['aunt', 'parent-sister', 'kinship', 'sister of one parent'],
  ['cousin', 'parent-sibling-child', 'kinship', 'child of a parent sibling'],
  ['nephew', 'sibling-son', 'kinship', 'son of a sibling'],
  ['niece', 'sibling-daughter', 'kinship', 'daughter of a sibling'],
  ['king', 'male-rule-agent', 'title', 'male sovereign monarch'],
  ['queen', 'female-rule-agent', 'title', 'female sovereign monarch'],
  ['lord', 'noble-rule-agent', 'title', 'noble ruler holding authority'],
  ['knight', 'horse-soldier', 'title', 'mounted armored warrior'],
  ['bride', 'marry-woman', 'kinship', 'woman on her wedding day'],
  ['groom', 'marry-man', 'kinship', 'man on his wedding day'],
  ['hen', 'female-chicken', 'animal', 'adult female chicken'],
  ['rooster', 'male-chicken', 'animal', 'adult male chicken'],
  ['ram', 'male-sheep', 'animal', 'adult male sheep'],
  ['ewe', 'female-sheep', 'animal', 'adult female sheep'],
  ['boar', 'male-pig', 'animal', 'adult male or wild pig'],
  ['beige', 'pale-brown', 'color', 'very pale sandy brown shade'],
  ['tan', 'light-brown', 'color', 'warm light brown shade'],
  ['crimson', 'dark-red', 'color', 'deep rich red shade'],
  ['teal', 'dark-blue-green', 'color', 'deep medium blue-green shade'],
  ['cyan', 'bright-blue-green', 'color', 'bright greenish-blue shade'],
  ['magenta', 'red-purple', 'color', 'vivid purplish-red shade'],
  ['violet', 'blue-purple', 'color', 'bluish-purple shade'],
  ['meantime', 'middle-time', 'compound', 'intervening period of time'],
  ['reinstate', 'restore-state', 'compound', 'restore to a former position or state'],
  ['aorta', 'main-heart-vessel', 'body', 'main artery carrying blood from the heart'],
  ['backstage', 'back-stage_theater', 'compound', 'area behind a theater stage'],
  ['bookstore', 'book-store_shop', 'compound', 'retail shop selling books'],
  ['buckshot', 'small-lead_metal', 'compound', 'coarse lead pellets fired from a shotgun'],
  ['chestnut', 'brown-tree-nut', 'plant', 'glossy brown edible nut of Castanea trees'],
  ['clubhouse', 'club_group-house', 'compound', 'building used by a club or team'],
  ['doornail', 'door-nail_pin', 'compound', 'heavy headed stud driven into a door'],
  ['errand', 'short-trip_journey', 'compound', 'short journey to complete a task'],
  ['matchbook', 'match_flame-book', 'compound', 'small paper folder holding safety matches'],
  ['minefield', 'mine_bomb-field', 'compound', 'area planted with concealed explosive mines'],
  ['nightclub', 'night-club_group', 'compound', 'late-night music and entertainment venue'],
  ['rowboat', 'row_oar-boat', 'compound', 'small boat propelled by oars'],
  ['timetable', 'time-table_grid', 'compound', 'grid schedule of departure or event times'],
  ['wiretap', 'wire-listen-tool', 'compound', 'concealed device monitoring a wire line'],
  ['wristwatch', 'wrist-watch_clock', 'compound', 'small timepiece strapped to the wrist'],
  ['appease', 'calm-soothe', 'demoted_synonym', 'pacify or soothe anger'],
  ['enhance', 'great-improve', 'demoted_synonym', 'improve quality or intensity'],
  ['innovate', 'new-invent', 'demoted_synonym', 'introduce novel method or creation'],
  ['stammer', 'pause-speak', 'demoted_synonym', 'speak with involuntary pauses or repeats'],
  ['whimper', 'weak-cry', 'demoted_synonym', 'low feeble cry of pain or fear'],
  ['candor', 'frank-honest', 'demoted_synonym', 'open frank honesty'],
  ['sullen', 'dark-mood', 'demoted_synonym', 'brooding resentful gloom'],
  ['apathy', 'emotion-lack', 'demoted_synonym', 'lack of interest or feeling'],
  ['transgress', 'law-violate', 'demoted_synonym', 'violate a law or moral boundary'],
  ['whet', 'blade-sharp', 'demoted_synonym', 'sharpen blade or stimulate appetite'],
  ['regress', 'backward-move', 'demoted_synonym', 'move backward to earlier state'],
  ['lumber', 'cut-timber', 'demoted_synonym', 'sawn timber boards for building'],
  // 2026-12-12 24-family WOLD zero-use bloat demotions (zero protected words touched)
  ['decade', 'ten-year', 'demoted_compound', 'period of ten years'],
  ['enclosure', 'fence-area', 'demoted_compound', 'area enclosed by a wall or fence'],
  ['perfume', 'scent-liquid', 'demoted_compound', 'fragrant liquid applied for pleasant scent'],
  ['spool', 'thread-reel', 'demoted_compound', 'cylindrical reel wound with thread or wire'],
  ['jury', 'law-panel', 'demoted_compound', 'sworn group judging facts in a legal trial'],
  ['patent', 'invent-right', 'demoted_compound', 'exclusive legal right granted for an invention'],
  ['testimony', 'witness-say', 'demoted_compound', 'formal spoken statement given by a witness'],
  ['finance', 'money-manage', 'demoted_compound', 'management of funds, credit, and investments'],
  ['heritage', 'ancestor-custom', 'demoted_compound', 'traditions and property inherited from ancestors'],
  ['conviction', 'firm-belief', 'demoted_compound', 'deeply held firm belief or verdict of guilt'],
  ['obstacle', 'block-thing', 'demoted_compound', 'thing that blocks or impedes progress'],
  ['stamina', 'long-endure', 'demoted_compound', 'sustained physical or mental endurance'],
  ['savage', 'wild-fierce', 'demoted_compound', 'fierce, untamed, and violent'],
  ['twinkle', 'star-blink', 'demoted_compound', 'shine with a small unsteady flickering light'],
  ['acknowledge', 'admit-know', 'demoted_compound', 'recognize or admit the truth or existence of'],
  ['formulate', 'plan-shape', 'demoted_compound', 'create or express a method or plan systematically'],
  ['deduct', 'part-remove', 'demoted_compound', 'subtract an amount from a total'],
  ['assess', 'value-judge', 'demoted_compound', 'evaluate or estimate the worth or nature of'],
  ['cite', 'quote-source', 'demoted_compound', 'refer to a source or authority as evidence'],
  ['lament', 'grief-cry', 'demoted_compound', 'express passionate sorrow or mourning'],
  ['dominate', 'strong-rule', 'demoted_compound', 'exercise commanding power or control over'],
  ['implant', 'inner-plant', 'demoted_compound', 'fix or insert firmly inside tissue or mind'],
  ['shove', 'hard-push', 'demoted_compound', 'push roughly or forcefully'],
  ['stimulate', 'spark-act', 'demoted_compound', 'arouse or heighten physiological or mental activity'],
  ['ingredient', 'mix-part', 'demoted_compound', 'component substance combined in a mixture or dish'],
  ['sketch', 'rough-draw', 'demoted_compound', 'quick rough drawing or outline'],

  // Hand-curated compounds promoted from the Tune v24 500-item naming pilot (2026-12-12)
  ['sunflower', 'sun-flower', 'plant', 'tall yellow flower head that tracks the sun'],
  ['dandelion', 'lion-tooth', 'plant', 'yellow jagged-leaved meadow flower with wind-borne puffball seeds'],
  ['hippopotamus', 'river-horse', 'animal', 'large semiaquatic river mammal'],
  ['cattail', 'pond-reed', 'plant', 'tall marsh reed topped with a velvety brown seed spike'],
  ['rosemary', 'needle-herb', 'plant', 'woody aromatic kitchen herb with fine needle leaves'],
  ['parsley', 'curl-herb', 'plant', 'bright green curled culinary leaf herb'],
  ['garlic', 'breath-root', 'plant', 'pungent clove bulb that lingers on the breath'],
  ['ginger', 'branch-root', 'plant', 'knobby branched spicy culinary rhizome'],
  ['carrot', 'rabbit-root', 'plant', 'sweet crisp orange taproot'],
  ['celery', 'string-stem', 'plant', 'crisp fibrous ribbed edible leaf stalk'],
  ['broccoli', 'branch-flower', 'plant', 'edible branching green flower head'],
  ['cassava', 'flour-root', 'plant', 'starchy tropical root ground into flour'],
  ['chickpea', 'beak-bean', 'plant', 'round beaked legume seed'],
  ['sugarcane', 'sugar-grass', 'plant', 'tall sweet jointed grass pressed for sugar'],
  ['nettle', 'sting-weed', 'plant', 'wild plant whose hairs sting bare skin'],
  ['sorghum', 'tall-grain', 'plant', 'tall drought-hardy cereal grass'],
  ['pumpkin', 'carve-fruit', 'plant', 'large round ribbed orange gourd carved and baked'],
  ['lettuce', 'raw-leaf', 'plant', 'crisp tender garden leaf eaten raw'],
  ['telephone', 'talk-tool', 'compound', 'device for speaking across distance'],
  ['dentist', 'tooth-person', 'compound', 'doctor who cares for teeth'],
  ['translator', 'tongue-person', 'compound', 'person who carries speech from one language to another'],
  ['pharmacist', 'pill-person', 'compound', 'person who prepares and dispenses medicine'],
  ['veterinarian', 'animal-doctor', 'compound', 'doctor who treats animals'],
  ['fisherman', 'river-person', 'compound', 'person who catches fish'],
  ['actor', 'stage-person', 'compound', 'person who performs roles on stage or screen'],
  ['donor', 'give-person', 'compound', 'person who gives freely to another'],
  ['shampoo', 'hair-soap', 'compound', 'liquid soap for washing hair'],
  ['sunglasses', 'sun-glass', 'compound', 'darkened lenses worn against bright sun'],
  ['bedsheet', 'bed-cloth', 'compound', 'wide woven cloth laid over a bed'],
  ['flashlight', 'hand-lamp', 'compound', 'portable lamp held in the hand'],
  ['nightlight', 'bed-lamp', 'compound', 'soft lamp kept lit through the night'],
  ['taillight', 'end-lamp', 'compound', 'red lamp at the rear of a vehicle'],
  ['backpack', 'back-bag', 'compound', 'carrying bag worn on the back'],
  ['bakery', 'oven-shop', 'compound', 'shop where bread and pastry are baked and sold'],
  ['pawnshop', 'lend-shop', 'compound', 'shop that lends money against pledged goods'],
  ['dictionary', 'word-book', 'compound', 'reference book listing words and their meanings'],
  ['banknote', 'pay-paper', 'compound', 'printed paper currency'],
  ['seawater', 'ocean-water', 'compound', 'salty water of the sea'],
  ['wastewater', 'drain-water', 'compound', 'used water carried away through drains'],
  ['wildfire', 'wind-fire', 'compound', 'uncontrolled fire racing across open land'],
  ['subway', 'ground-train', 'compound', 'underground city rail system'],
  ['runway', 'jet-road', 'compound', 'long paved strip where aircraft take off and land'],
  ['warship', 'gun-boat', 'compound', 'armed naval vessel'],
  ['carriage', 'horse-wagon', 'compound', 'wheeled passenger coach pulled by horses'],
  ['chariot', 'war-cart', 'compound', 'two-wheeled horse cart used in battle or races'],
  ['hearse', 'black-wagon', 'compound', 'vehicle carrying a coffin to burial'],
  ['gurney', 'wheel-bed', 'compound', 'wheeled stretcher bed used in hospitals'],
  ['panda', 'bamboo-bear', 'animal', 'black-and-white bear that feeds on bamboo'],
  ['koala', 'tree-bear', 'animal', 'arboreal gray marsupial clinging to eucalyptus trees'],
  ['porcupine', 'needle-animal', 'animal', 'rodent covered in sharp defensive quills'],
  ['hummingbird', 'needle-bird', 'animal', 'tiny hovering bird with a needle-thin bill'],
  ['kingfisher', 'stream-bird', 'animal', 'bright diving bird that hunts fish in streams'],
  ['hyena', 'laugh-animal', 'animal', 'spotted predator known for its laughing call'],
  ['wombat', 'cube-animal', 'animal', 'burrowing marsupial known for cube-shaped droppings'],
  ['mare', 'mother-horse', 'animal', 'adult female horse'],
  ['flatworm', 'flat-worm', 'animal', 'ribbon-flat soft-bodied worm'],
  ['birdhouse', 'bird-house', 'compound', 'small sheltered box built for nesting birds'],
  ['drumstick', 'drum-stick', 'compound', 'slender stick used to strike a drum'],
  ['drumhead', 'drum-skin', 'compound', 'stretched membrane struck on a drum'],
  ['clapper', 'bell-tongue', 'compound', 'hanging striker inside a bell'],
  ['trombone', 'slide-horn', 'compound', 'brass horn tuned with a long sliding tube'],
  ['ringtone', 'call-sound', 'compound', 'alert sound played when a call arrives'],
  ['cursor', 'screen-mark', 'compound', 'moving pointer mark on a display screen'],
  ['footnote', 'bottom-note', 'compound', 'note printed at the bottom of a page'],
  ['postscript', 'end-note', 'compound', 'note added after the end of a letter'],
  ['spatula', 'flip-tool', 'compound', 'flat kitchen blade used to lift and flip food'],
  ['machete', 'jungle-knife', 'compound', 'broad heavy blade for clearing brush'],
  ['maul', 'axe-hammer', 'compound', 'heavy splitting head combining axe and sledge'],
  ['lasso', 'catch-rope', 'compound', 'looped rope thrown to catch livestock'],
  ['trampoline', 'jump-mat', 'compound', 'sprung fabric mat for bouncing high'],
  ['dipstick', 'oil-rod', 'compound', 'marked rod dipped to measure fluid level'],
  ['cuff', 'sleeve-band', 'compound', 'finished band around the end of a sleeve'],
  ['sideburns', 'ear-hair', 'compound', 'facial hair grown down in front of the ears'],
  ['corsage', 'wrist-flower', 'compound', 'small bouquet worn at the wrist or chest'],
  ['conch', 'horn-shell', 'animal', 'large spiral sea shell blown like a horn'],
  ['sapling', 'child-tree', 'plant', 'young slender tree'],
  ['tumbleweed', 'roll-weed', 'plant', 'dry desert bush that detaches and rolls in the wind'],
  ['bramble', 'scratch-bush', 'plant', 'tangled prickly wild shrub'],
  ['cashew', 'kidney-nut', 'plant', 'curved kidney-shaped edible nut'],
  ['caramel', 'toast-sugar', 'food', 'sugar heated until golden brown and rich'],
  ['lactose', 'milk-sugar', 'food', 'natural sugar found in milk'],
  ['latex', 'milk-sap', 'matter', 'milky plant sap tapped to make rubber'],
  ['pectin', 'jam-powder', 'food', 'fruit fiber used to thicken jam'],
  ['venison', 'wild-meat', 'food', 'meat from deer and wild game'],
  ['tripe', 'stomach-meat', 'food', 'edible lining of ruminant stomach'],
  ['pumice', 'ash-stone', 'matter', 'light porous volcanic stone formed from froth'],
  ['snuff', 'nose-powder', 'compound', 'finely ground tobacco inhaled through the nose'],
  ['pagoda', 'temple-tower', 'place', 'tiered tower built at a temple'],
]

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

function main() {
  const words = JSON.parse(readFileSync(join(WORD, 'base.json'), 'utf8')) as WordEntry[]
  const catalog = createCatalog({ words })
  const seated = new Set(words.map(w => w.name))
  const errors: string[] = []

  const aliases: AliasRow[] = []
  const seenAlias = new Set<string>()
  const aliasMap = new Map<string, string>()

  for (const [alias, target, category, note] of ALIAS_SPECS) {
    if (seenAlias.has(alias)) {
      errors.push(`alias duplicate: ${alias}`)
      continue
    }
    seenAlias.add(alias)
    if (seated.has(alias)) {
      errors.push(`alias "${alias}" is already a seated base`)
      continue
    }
    const entry = catalog.byName(target)
    if (!entry) {
      errors.push(`alias "${alias}" -> missing target "${target}"`)
      continue
    }
    aliases.push({ alias, target, code: entry.code, category, note })
    aliasMap.set(alias, target)
  }

  const compounds: CompoundRow[] = []
  const seenCompound = new Set<string>()

  function addCompound(name: string, expr: string, category: string, note: string, strict: boolean) {
    if (seenCompound.has(name) || seenAlias.has(name) || seated.has(name)) {
      if (strict) {
        if (seenCompound.has(name)) errors.push(`compound duplicate: ${name}`)
        else if (seenAlias.has(name)) errors.push(`"${name}" listed in both alias and compound`)
        else errors.push(`compound "${name}" is already a seated base`)
      }
      return
    }
    let phrase
    try {
      phrase = parse(expr, checkName)
    } catch (e) {
      if (strict) errors.push(`compound "${name}" expression "${expr}" failed parse: ${String(e)}`)
      return
    }
    const canon = serialize(phrase, 'unicode')
    if (canon !== expr) {
      if (strict) errors.push(`compound "${name}" expression "${expr}" is not canonical (expected "${canon}")`)
      return
    }
    const leaves = readUses(phrase)
    if (leaves.length < 2 || leaves.length > MAX_COMPOUND_LEAVES) {
      if (strict) {
        errors.push(`compound "${name}" ("${expr}") has ${leaves.length} leaves (allowed 2..${MAX_COMPOUND_LEAVES})`)
      }
      return
    }
    const missing = leaves.map(l => l.name).filter(n => !seated.has(n))
    if (missing.length) {
      if (strict) errors.push(`compound "${name}" ("${expr}") has unseated leaf(s): ${missing.join(', ')}`)
      return
    }
    const translated = catalog.translate(expr, { from: 'english', to: 'code' })
    if (translated.unknown.length) {
      if (strict) errors.push(`compound "${name}" ("${expr}") unknown code leaf(s): ${translated.unknown.join(', ')}`)
      return
    }
    seenCompound.add(name)
    compounds.push({ name, expression: expr, code: translated.output, category, note })
  }

  for (const [name, expr, category, note] of COMPOUND_SPECS) {
    addCompound(name, expr, category, note, true)
  }

  // Also absorb clean 2-4 base-word English compounds from base/home/link.csv
  // Skip folk-etymology puns, surnames, and broken splits from legacy link.csv.
  const HOME_SKIP = new Set([
    'ampere', 'baba', 'burnside', 'riddance', 'watermelon', 'chestnut',
    'meantime', 'reinstate', 'aorta', 'backstage', 'bookstore', 'buckshot',
    'clubhouse', 'doornail', 'errand', 'matchbook', 'minefield', 'nightclub',
    'riverbank', 'rowboat', 'timetable', 'wiretap', 'wristwatch',
  ])
  const homeLinkPath = join(HERE, 'base/home/link.csv')
  let homeAdded = 0
  if (existsSync(homeLinkPath)) {
    const compMap = new Map(compounds.map(c => [c.name, c.expression]))
    const lines = readFileSync(homeLinkPath, 'utf8').trim().split('\n').slice(1)
    for (const line of lines) {
      const [rawName, , parts] = splitCsv(line)
      const name = rawName.trim().toLowerCase()
      if (!name || !/^[a-z][a-z0-9_]*$/.test(name) || !parts || HOME_SKIP.has(name)) continue
      if (seated.has(name) || seenAlias.has(name) || seenCompound.has(name)) continue
      const tokens = parts.split('+').map(s => s.trim().toLowerCase()).filter(Boolean)
      const expanded: string[] = []
      let ok = true
      for (const t of tokens) {
        if (seated.has(t)) expanded.push(t)
        else if (aliasMap.has(t)) expanded.push(aliasMap.get(t)!)
        else if (compMap.has(t)) expanded.push(...compMap.get(t)!.split('-'))
        else { ok = false; break }
      }
      if (!ok || expanded.length < 2 || expanded.length > MAX_COMPOUND_LEAVES) continue
      const expr = expanded.join('-')
      const before = compounds.length
      addCompound(name, expr, 'english', `from ${parts}`, false)
      if (compounds.length > before) homeAdded++
    }
  }

  if (errors.length) {
    console.error(`${errors.length} problem(s):`)
    for (const err of errors) console.error(`  ${err}`)
    process.exit(1)
  }

  aliases.sort((a, b) => (a.alias < b.alias ? -1 : a.alias > b.alias ? 1 : 0))
  compounds.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))

  writeTable(
    WORD,
    'alias',
    ['alias', 'target', 'code', 'category', 'note'],
    aliases.map(a => [a.alias, a.target, a.code, a.category, a.note]),
  )
  writeFileSync(join(WORD, 'alias.json'), JSON.stringify(aliases) + '\n', 'utf8')

  writeTable(
    WORD,
    'compound',
    ['name', 'expression', 'code', 'category', 'note'],
    compounds.map(c => [c.name, c.expression, c.code, c.category, c.note]),
  )
  writeFileSync(join(WORD, 'compound.json'), JSON.stringify(compounds) + '\n', 'utf8')

  console.log(`aliases     ${aliases.length} (all targets verified seated)`)
  console.log(`compounds   ${compounds.length} (${homeAdded} absorbed from base/home/link.csv; all 2..${MAX_COMPOUND_LEAVES} leaves verified seated & canonical)`)
  console.log(`total       ${aliases.length + compounds.length} non-base English concepts resolved`)
}

main()
