# Base Word Selection Specification

This document defines what earns a permanent three-letter slot in the 4,096-word base vocabulary (`base/word/base.csv`), what belongs in `alias.csv` or `compound.csv` instead, how English homonyms are split, and how non-base concepts are composed.

## Quick Decision Cheatsheet

Run every candidate word through these six gates in order.

| Gate | Question | If yes | If no |
| --- | --- | --- | --- |
| 1. Form | Is it an inflection, plural, tense, contraction, spelling variant, or typo? | Cut. Map in `alias.csv` or `compound.csv`. | Go to Gate 2. |
| 2. POS Neutrality | Does another seated base express the exact same concept in a different part of speech (`life`/`live`/`alive`, `death`/`die`/`dead`, `heat`/`hot`, `blood`/`bleed`) with zero meaning drift? | Cut. Keep ONE canonical base and map the other POS forms in `alias.csv` (`category=pos_form`). | Go to Gate 3. |
| 3. Identity | Does another seated base carry the exact same concept with zero nuance loss? | Cut. Map in `alias.csv` (`cranium -> skull`, `plait -> braid`, `mom -> mother`, `dad -> father`). | Go to Gate 4. |
| 4. Composition | Does a 2-word compound of seated bases say the exact same thing with zero semantic drift? | Cut. Map in `compound.csv` (`eyelash -> eye-hair`, `acorn -> oak-nut`, `nonexistence -> exist-absent`). | Go to Gate 5. |
| 5. Ambiguity | Does the English spelling fuse two unrelated cross-linguistic concepts? | Split. Keep the primary sense on the bare word and seat secondary senses as `word_sense` (`bank` + `bank_river`, `can` + `can_container`, `fly` + `fly_insect`). Add clear notes to both. | Go to Gate 6. |
| 6. Symmetry and Scope | Does keeping it break symmetry in a paired set (`king`/`queen`, `uncle`/`aunt`, `bride`/`groom`, `hen`/`rooster`), add a non-base color shade (`beige`, `tan`, `crimson`, `teal`), or add a culturally narrow leaf/mid-table element? | Cut both halves symmetrically or compose in `compound.csv`. | Seat in `base/word/english.csv` in noninflected citation form. |

## Core Structural Rules

### Part-of-Speech Neutrality

Every base concept is part-of-speech neutral. When English splits one meaning across separate noun, verb, and adjective spellings (`life`/`live`/`alive`, `death`/`die`/`dead`, `heat`/`hot`, `weight`/`weigh`, `breath`/`breathe`, `bath`/`bathe`, `blood`/`bleed`, `song`/`sing`, `choice`/`choose`, `wake`/`awake`, `pride`/`proud`, `brave`/`courage`, `win`/`victory`, `succeed`/`success`, `memory`/`remember`, `joy`/`enjoy`, `body`/`physical`, `hand`/`manual`, `identity`/`identify`, `differ`/`different`, `not`/`negate`, `fear`/`afraid`, `shame`/`ashamed`, `electric`/`electricity`, `origin`/`original`, `just`/`justice`, `continue`/`continuous`, `relate`/`relation`, `specific`/`specify`, `pole`/`polarity`, `direct`/`direction`, `vary`/`variable`), Code seats **one** canonical root and maps the other surface POS forms in `alias.csv` (`pos_form`). Keep two seats only when meaning or argument structure genuinely diverges (`real` vs `realize`, `inform` vs `information`, `attend` vs `attention`, `compute` vs `computer`).

### Paired-Set Symmetry

Never keep one half of a paired set while dropping its partner. Every gendered kinship set, royal title set, livestock sex set, direction set, season set, and sense set must be symmetric:

- Core kinship stays complete (`father`/`mother`, `son`/`daughter`, `brother`/`sister`, `husband`/`wife`, `man`/`woman`, `boy`/`girl`, `male`/`female`, `parent`/`child`, `sibling`, `twin`). Extended kinship and wedding titles all compose symmetrically in `compound.csv` (`uncle -> parent-brother`, `aunt -> parent-sister`, `cousin -> parent-sibling-child`, `nephew -> sibling-son`, `niece -> sibling-daughter`, `bride -> marry-woman`, `groom -> marry-man`).
- Feudal and royal titles all compose symmetrically (`king -> male-rule-agent`, `queen -> female-rule-agent`, `lord -> noble-rule-agent`, `knight -> horse-soldier`).
- Livestock species stay base (`chicken`, `sheep`, `pig`, `horse`, `deer`, `cow`/`bull`/`ox`) while asymmetric sex terms compose (`hen -> female-chicken`, `rooster -> male-chicken`, `ram -> male-sheep`, `ewe -> female-sheep`, `boar -> male-pig`).

### Base-16 Numerals

Both Code and its spoken companion count in **base 16** over the sixteen digits `zero` through `fifteen` (`mdm` through `mdr`) plus the radix `sixteen`. Never compose `sixteen` in base 10 (`ten-six` is forbidden). Ordinals (`first -> order-one`, `third -> order-three`, `fourth -> order-four`, `fifth -> order-five`) are composed rather than seated.

### Eleven Base Colors

Keep the eleven basic hues (`red`, `orange`, `yellow`, `green`, `blue`, `purple`, `pink`, `brown`, `black`, `white`, `gray`) as base colors. Express tints and shades compositionally in `compound.csv` (`beige -> pale-brown`, `tan -> light-brown`, `crimson -> dark-red`, `teal -> dark-blue-green`, `cyan -> bright-blue-green`, `magenta -> red-purple`, `violet -> blue-purple`). Material and natural words (`gold`, `silver`, `amber`, `coral`, `olive`, `peach`, `salmon`, `rust`, `cream`) remain seated for their concrete substance, plant, animal, or food meanings.

## What Earns a Base Slot

A word earns a permanent three-letter code when it meets one or more of the following criteria.

### 1. Foundational Ontology Roots (Noninflected Form)

Core conceptual primitives that anchor definitions across every domain stay seated in their uninflected base form:

- Presence and identity: `exist`, `absent`, `thing`, `identity`, `same`, `distinct`, `differ`, `equal`, `exact`, `deviate`, `refer`, `identify`
- Structure and relation: `property`, `value`, `state`, `arrange`, `configure`, `collect`, `group`, `element`, `member`, `include`, `relate`, `associate`, `pattern`, `recur`, `occur`, `type`, `instance`, `classify`, `assign`, `specify`, `determine`, `evaluate`, `correspond`, `represent`, `interpret`, `realize`
- Logic, modality, and quantity: `not`, `negate`, `true`, `false`, `logic`, `reverse`, `opposite`, `possible`, `potential`, `actual`, `regular`, `normal`, `literal`, `direct`, `immediate`, `intermediate`, `variable`, `change`, `one`, `many`, `multiple`, `quantity`, `magnitude`, `size`, `singular`, `initial`, `final`, `first`, `last`, `primary`, `important`, `outer`, `inner`, `upper`, `lower`, `husk`, `bulk`, `underlie`

Derived nouns and relational compounds built cleanly from those roots belong in `compound.csv` rather than spending extra base slots:

- `nonexistence -> exist-absent`
- `being -> exist-thing`
- `nonbeing -> not-exist-thing`
- `sameness -> share-identity`
- `distinctness -> identity-differ`
- `inequality -> equal-absent`
- `disparity -> not-equal-magnitude`
- `equivalence -> compare-equal`
- `comparison -> property-evaluate`
- `evaluation -> value-compare`
- `deviation -> refer-differ`
- `foundation -> underlie-base`
- `composition -> element-configure`
- `characteristic -> distinguish-property`
- `configuration -> element-relate-arrange`
- `constituent -> collect-element`
- `occurrence -> actual-instance`
- `representation -> information-correspond`
- `negation -> true-reverse`

### 2. Structural Shelves (Block `m`)

Block `m` reserves contiguous shelves for the grammar of the notation itself:

- `mm`: core ontology vibes (`mmm` = `experience`, `fill`, `tone`, `balance`, `other`, `beat`, `aware`, `self`, `will`, `vibe`, `mind`, `weave`, `link`). Derived vibes (`oneness`, `tuning`) are composed, not seated.
- `mn`: the 16 formal categories defined by four binary axes (object/action, independent/dependent, universal/particular, unit/stuff).
- `md`: the 16 hexadecimal digits (`zero` through `fifteen`).
- `mb` onward: derivation kinds (`kind.csv`), packed contiguously without holes.

### 3. Cross-Linguistic Core Concepts

Concepts attested independently as atomic roots across unrelated major language families (English, Chinese, Sanskrit, and Hebrew) have strong evidence of universal human utility. Examples include `chicken`, `pigeon`, `tiger`, `hawk`, `vulture`, `swan`, `parrot`, `ox`, `mole`, `bronze`, `olive`, `lotus`, `quarrel`, `cash`, `bath`, `quilt`, `vowel`, `throne`, and `station`.

### 4. Major Biological, Physical, Earth, and Scientific Primitives

Grand-scheme science, math, astronomy, Earth landforms, and iconic biological clades belong in the base table because thousands of compounds and taxa depend on them:

- Living clades and anatomy: `mushroom`, `butterfly`, `beetle`, `wasp`, `cricket`, `locust`, `termite`, `flea`, `jellyfish`, `dolphin`, `squirrel`, `squid`, `toad`, `salmon`, `oak`, `willow`, `beech`, `aspen`, `bamboo`, `fig`, `pear`, `algae`, `lichen`, `kelp`, `spore`, `pollen`, `resin`, `venom`, `fang`, `antler`, `whisker`, `pupa`, `chromosome`, `retina`, `cornea`, `lymph`, `mitochondrion`, `genus`, `species`
- Physics, chemistry, math, and computing: `plasma`, `quantum`, `oxygen`, `carbon`, `hydrogen`, `nitrogen`, `sulfur`, `silicon`, `helium`, `mercury`, `uranium`, `iron`, `copper`, `gold`, `silver`, `tin`, `lead_metal`, `electricity`, `electron`, `proton`, `neutron`, `photon`, `galaxy`, `eclipse`, `satellite`, `algorithm`, `recursion`, `vector`, `matrix`, `tensor`, `network`, `cipher`, `kernel`, `polarity`, `infinite`, `continuous`, `compute`
- Earth and landforms: `glacier`, `delta`, `tundra`, `savanna`, `estuary`, `wetland`, `oasis`, `dune`, `reef`, `strait`, `lagoon`, `geyser`, `archipelago`, `aurora`, `basalt`, `canal`

### 5. Productive Stems, Determiners, and Lexicalized Concepts

Keep words that cannot be reconstructed transparently from their historical roots without losing meaning:

- Grammar and determiners: `a`, `the`, `not`, `all`, `any`, `some`, `each`, `every`, `both`, `same`, `other`
- Productive stems: `math`, `spec`, `meta`
- Semantically drifted concepts: `information`, `attention`, `motivation`, `computer`, `formula`, `signal`, `creature`, `vaccine`, `crisis`
- Compact experiential words and distinct life states: `cute`, `cozy`, `awkward`, `bloat`, `blob`, `teen`, `elder`, `drunk`, `disgust`, `weary`, `mellow`

### 6. Nuanced Non-Synonyms and Near-Synonym Axes

Near-synonyms almost never mean the exact same thing. Never flatten real differences:

- Keep distinct bases when cross-linguistic nuance is high (`damp` and `humid` != `wet`, `intestine` != `gut`, `torment` != `torture`, `vast` != `big`, `silent` != `quiet`, `precise` != `exact`, `venom` != `poison`).
- Express manner, speed, force, and intensity differences as distinct 2-word Code compounds (`stroll -> calm-walk`, `stride -> long-walk`, `glance -> brief-look`, `stare -> fixed-look`) instead of collapsing them onto one bare verb.
- When two words share one core concept but differ in register, intimacy, or technical domain (`dad` vs `father`, `cranium` vs `skull`, `obtain` vs `get`, `commence` vs `begin`), map the secondary word in `alias.csv` with an explicit nuance `note` recording its exact register, intimacy, or domain shift.

## What Gets Cut (and Where It Goes)

Cutting a word from `base.csv` never erases the concept. Every cut word moves to `alias.csv` (1-to-1) or `compound.csv` (2 to 4 seated bases).

1. **Typos and bound affixes**: `absense`, `non` (`not`), `anti` (`opposite`).
2. **Interjections and hesitation fillers**: `hmm`, `mmm`, `um`, `uh`, `oops`, `wow`, `yuck` -> `compound.csv` (`pause-sound`, `error-sound`, `wonder-sound`).
3. **Inflections, irregular plurals, contractions, and British spellings**: `feet -> foot`, `men -> man`, `broken -> break`, `colour -> color`, `cannot -> not-can`, `my -> i-own` -> `alias.csv` or `compound.csv`.
4. **Spatial preposition doublets**: `upon -> on`, `onto -> on`, `into -> in`, `within -> inside`, `without -> no`, `beside -> near` -> `alias.csv`. Keeping prepositions minimal stops downstream compounds from stacking prepositions like `up-on-tree`.
5. **Proper-noun, SI, and imperial units**: `celsius`, `fahrenheit`, `kelvin`, `newton`, `pascal`, `hertz`, `tesla`, `henry`, `amp`, `gram`, `inch`, `mile`, `acre`, `gallon`, `dollar` -> `compound.csv` (`force-unit`, `pressure-unit`, `cycle-rate-unit`).
6. **Zero-loss strict synonyms and archaic/Latinate doublets**: `cranium -> skull`, `plait -> braid`, `nude -> bare`, `fiddle -> violin`, `acquire -> get`, `cease -> stop`, `deity -> god`, `thus -> therefore` -> `alias.csv`.
7. **Zero-drift compositional derivations**: `evolution -> evolve-process`, `width -> wide-amount`, `knowledge -> know-result`, `silence -> silent-state`, `oneness -> one-nature` -> `compound.csv`.
8. **Transparent compounds**: `eyelash -> eye-hair`, `sunrise -> sun-rise`, `waterfall -> water-fall`, `fingernail -> finger-nail`, `acorn -> oak-nut` -> `compound.csv`.
9. **Culturally narrow modern artifacts, foods, and building subtypes**: `sandwich -> bread-fill-food`, `dumpling -> dough-wrap-food`, `sausage -> tube-meat`, `cigarette -> smoke-paper-tube`, `gasoline -> engine-oil-fuel`, `hotel -> travel-sleep-house`, `restaurant -> public-eat-house`, `garage -> vehicle-house` -> `compound.csv`.
10. **Arbitrary mid-table chemical elements**: Seat only the ancient and foundational elements (`gold`, `silver`, `iron`, `copper`, `tin`, `lead_metal`, `carbon`, `oxygen`, `hydrogen`, `nitrogen`, `sulfur`, `silicon`, `mercury`, `helium`, `uranium`). Express mid-table elements and compounds (`ammonia`, `calcium`, `chlorine`, `cobalt`, `iodine`, `magnesium`, `nickel`, `phosphorus`, `platinum`, `potassium`, `sodium`, `zinc`) in `compound.csv`.
11. **Emphatic slang and redundant intensifier adjectives**: `awful -> very-bad`, `excellent -> very-good`, `brilliant -> very-bright`, `grumpy -> bad-mood`, `snug -> tight-cozy`, `dummy -> fake-figure` -> `compound.csv`.
12. **Dead-end archaic or narrow medical leaves**: `sphincter -> ring-muscle`, `palsy -> shake-weak-disease`, `lesion -> tissue-wound`, `bile -> liver-bitter-fluid` -> `compound.csv`.

## Homonym Splitting Rules

A concept code must not inherit English spelling collisions. Whenever one English word fuses two unrelated meanings that other languages keep completely separate:

1. **Keep the primary sense on the bare word** and record its exact sense in the `note` column of `english.csv` (which propagates to `base.csv` and `base.json`).
2. **Seat each distinct secondary sense as `word_sense`** using lowercase letters and underscores (legal under `checkName = /^[a-z0-9][a-z0-9_]*$/`) with its own `domain` and `note`:
   - Structure-vs-concept collisions: `right` (`[kind]` entitlement) + `right_side` (direction opposite `left`), `like` (`[kind]` similar) + `like_enjoy` (affection/pleasure), `stage` (`[kind]` step) + `stage_theater`, `state` (`[kind]` condition) + `state_polity`
   - Physical and everyday homonyms: `bank` (finance) + `bank_river`, `bark` (tree cover) + `bark_dog`, `bat` (mammal) + `bat_club`, `spring` (season) + `spring_coil` + `spring_water`, `light` (glow) + `light_weight`, `seal` (close/stamp) + `seal_animal`, `scale` (plate) + `scale_measure`, `bow` (weapon) + `bow_bend` + `bow_knot`, `tear` (rip) + `tear_eye`, `lead` (guide) + `lead_metal`, `wind` (air) + `wind_coil`, `row` (line) + `row_oar`, `match` (pair) + `match_flame` + `match_game`, `second` (ordinal) + `second_time`, `nail` (keratin plate) + `nail_pin`, `palm` (hand) + `palm_tree`, `date` (calendar) + `date_fruit`, `trunk` (tree) + `trunk_nose`
3. **Do not split inflections or already-covered senses**: `left` (past of `leave`), `saw` (past of `see`), `rose` (past of `rise`), `fire` (job dismissal -> `dismiss`), `mean` (arithmetic average -> `average`), `pupil` (learner -> `student`), and `scale` (ascend -> `climb`) do not need extra slots.

## Rules for Writing Non-Base Compounds

Every compound in `compound.csv`, `chinese.csv`, and `taxonomy.genus.csv` / `taxonomy.species.tsv.gz` obeys five strict rules:

1. **2 to 4 seated base words**: Prefer 2 or 3 words. Never exceed 4 leaves. Single words are valid only for direct aliases or archetype taxonomic genera (`Homo -> human`, `Quercus -> oak`, `Delphinus -> dolphin`).
2. **Zero stacked prepositions**: Never emit `up-on-tree`, `with-out-x`, `set-not`, or preposition chains.
3. **Concrete head noun last**: Modifier precedes head (`oak-nut`, `fang-venom-snake`, `pore-cap-mushroom`, `travel-sleep-house`).
4. **Standout and accurate**: When a raw Latin or Chinese morpheme breakdown produces an opaque or misleading literal gloss, write a direct, accurate descriptive phrase instead (`Helix -> spiral-land-snail`, `Anomala -> shine-leaf-beetle`, `Croton -> oil-seed-bush`).
5. **100% unique inside each taxonomy table and fail-closed verified**: No repeated words inside one expression (`horn-leaf-horn-moss` is forbidden), no two genera or species share one code expression, and every leaf must exist in `base.json`.

## Domain Hygiene

Every seated concept should sit in its actual semantic domain (`grammar`, `relation`, `location`, `time`, `animal`, `plant`, `body`, `substance`, `artifact`, `person`, `act`, `motion`, `event`, `process`, `state`, `cognition`, `communication`, `feeling`, `attribute`, `quality`, `quantity`, `group`, `possession`, `food`, `object`, `phenomenon`). Explicitly set the `domain` column in `english.csv` whenever an automated WordNet lookup misfiles a noun, verb, pronoun, or preposition under `quality`.
