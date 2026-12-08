# The words

**The 4,096 base concepts and everything derived from them.** Every base is three letters from `mndbtkhsfvzxcwlr`, so one word is three hex digits (`0..4095`) and there is never a 4,097th.

## Building

```bash
TUNE=<tune-form.csv> WORDNET=<english-wordnet-2024.xml.gz> MORPHY=<eng.derivational.v1.tsv> pnpm word
WORDNET=<english-wordnet-2024.xml.gz> MORPHY=<eng.derivational.v1.tsv> pnpm derive
pnpm check:word
```

External lexicons do not ship with this repository and are separately licensed:

```text
WORDNET   Open English WordNet, WN-LMF XML, gzipped
          github.com/globalwordnet/english-wordnet/releases
MORPHY    MorphyNet, the English derivational table
          github.com/kbatsuren/MorphyNet
TUNE      Optional Tune spoken-form table (columns: concept, form)
```

Both `pnpm word` and `pnpm derive` also support deterministic offline reruns when `WORDNET` or `MORPHY` is omitted: `word` preserves existing domain assignments and adjudicated `fold.csv` verdicts, and `derive` re-evaluates existing `derive.csv` joins against updated `base.csv` and `kind.csv` signatures.

Always run `pnpm word` before `pnpm derive`. `derive` reads `base.csv` and refuses to run if the affix table names a kind or base that is not seated.

## The files

| file | rows | what |
| --- | --- | --- |
| `english.csv` | 3,453 | INPUT. Curated English base concept list (with cross-linguistic primitives) |
| `kind.csv` | 134 | INPUT. Derivation kinds with `makes` and `applies` type signatures |
| `base.csv` | 3,413 | OUTPUT. Allocated three-letter bases in canonical numeric order (`mmm..w__`), 683 free |
| `base.json` | 3,413 | OUTPUT. Runtime JSON index including aligned Tune spoken forms (2,541 populated) |
| `kind.json` | 134 | OUTPUT. Runtime JSON index of kind signatures and tests |
| `derive.csv` | 66,192 | OUTPUT. Derived English concepts, one row per head-final join |
| `derive.json` | 3,229 | OUTPUT. Derived rows grouped by base, one line per base |
| `alias.csv` | 148 | OUTPUT. Exact 1-to-1 English aliases, spelling doublets, and inflections pointing to one seated base (`.txt`, `.json`) |
| `compound.csv` | 871 | OUTPUT. Canonical 2–4 base-word English compounds, cut definitions, folded derivations, and subclasses (`.txt`, `.json`) |
| `chinese.base.csv` | 14,573 | OUTPUT. Chinese Han morphemes mapped onto 1–3 seated base words |
| `chinese.csv` | 65,184 | OUTPUT. Chinese compounds compiled into canonical 2–4 base-word Code expressions (`81.7%` coverage, 0 stacked prepositions) |
| `taxonomy.curated.csv` | 305 | INPUT. Hand-verified standout biological genera across animals, plants, fungi, algae, protists, and bacteria |
| `taxonomy.genus.csv` | 1,126 | OUTPUT. High-trust 100% unique biological genera (`305` curated, `173` ask-hard, `648` Chinese-clade; 0 prepositions, 0 collisions) |
| `taxonomy.species.tsv.gz` | 43,918 | OUTPUT. High-trust 100% unique 2–4 base-word biological species (gzipped TSV; 0 prepositions, 0 collisions, 0 repeated words) |
| `affix.csv` | 174 | OUTPUT. Operator table exported from `code/affix.ts` |
| `fold.csv` | 272 | INPUT/OUTPUT. Adjudicated derivation verdicts (67 `fold`, 205 `keep`, 0 blank) |

Every CSV table has a generated column-aligned `.txt` mirror beside it. Edit CSV inputs only, then rebuild so `.csv`, `.txt`, and `.json` stay exact mirrors.

## base.csv

```text
code,name,group,domain,role,note
```

```text
group      count   what
--------   -----   ----------------------------------------------------
vibe          13   ontology (`mmm` = experience, `mm` shelf)
category      16   four binary axes crossed (`mn` shelf)
digit         16   base-16 numerals `zero`..`fifteen` (`md` shelf)
kind         133   head-final derivation kinds (`mb` onward, zero holes)
concept    3,235   base concepts packed by domain (`n` through `w`)
```

`manner` holds one address (`mnc`) and is read both as a formal category and as one of the 134 kinds, avoiding duplicate codes for one concept.

Block `m` (`178` of `256` slots used, `78` free) holds structure. Blocks `n` through `r` (`3,235` of `3,840` slots used, `605` free) hold ordinary base concepts packed by semantic domain in descending domain size and usage frequency.

## derive.csv

```text
base,code,english,from,affix,join,mark,head,settled,depth,tier,type,variant
```

One row is one head-final join:

```text
creation   from create   mark create   head result   a suffix heads
nontree    from tree     mark not      head tree     a prefix marks
```

| column | what |
| --- | --- |
| `join` | `kind` when the head is one of the 134 kinds, `compound` when it is an ordinary base |
| `head` | the operator, or pipe-separated candidates when an English affix is ambiguous |
| `settled` | single kind when unambiguous, blank when a human or sense table must choose |
| `tier` | `3` in a curated lexicon, `2` attested in a broad dictionary |
| `type` | `ok` when the base passes the kind's `applies` signature, `ill` otherwise |
| `variant` | alternate spelling of the same concept (`nationalise` beside `nationalize`) |

### Current numbers

```text
66,192   derived concepts across 3,227 bases
13,266   tier 3 (curated lexicon)
52,926   tier 2 (broad dictionary)

51,877   settled to one kind by the affix alone
14,315   unsettled (ambiguous English affix)

62,373   pass the kind signature test
 3,555   fail it (5.4% ill-typed)
   264   untyped
```

## fold.csv

All 272 MorphyNet candidate derivations inside the base list have explicit verdicts (`67 fold`, `205 keep`, `0 blank`). Words marked `fold` (such as `activity <- active -ity`, `location <- locate -ion`, `computer <- compute -er`) are excluded from `base.csv` so they live exclusively as composed joins, while false MorphyNet splits (`stop <- top`, `king <- kin`, `seed <- see`, `liver <- live`) are marked `keep`.
