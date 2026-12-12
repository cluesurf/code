/**
 * Compile Chinese Han morphemes (`base/link/chinese.base.csv`) and Chinese
 * compounds (`base/link/chinese.link.csv`) into canonical 3-letter Code
 * expressions built strictly from the seated bases in `base/word/base.json`.
 *
 *   pnpm chinese
 *
 * Enforces compact meaningful terms:
 *   - Han morphemes: 1..3 base words (`base/word/chinese.base.csv`)
 *   - Chinese compounds: 2..4 base words (`base/word/chinese.csv`)
 */

import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createCatalog, type WordEntry } from '#/code/catalog'
import { checkName, parse, serialize } from '#/code/join'
import type { AliasRow, CompoundRow } from '#/make/compose'

const HERE = new URL('..', import.meta.url).pathname
const WORD = join(HERE, 'base/word')
const LINK = join(HERE, 'base/link')

const SKIP_STOP = new Set([
  'of', 'the', 'a', 'an', 'to', 'by', 'for', 'or', 'and', 'as', 'at', 'from',
  'in', 'on', 'with', 'be', 'is', 'are', 'was', 'were', 'been', 'being',
  'oneself', 'something', 'someone', 'etc', 'used', 'variant', 'archaic',
  'literary', 'dialect', 'surname', 'abbrev', 'abbr', 'cl', 'pr', 'fig',
])

// Direct 1-word atomic mapping for high-frequency Han characters so Chinese
// compounds stay crisp (`中国 -> middle-nation`, `中文 -> middle-text`,
// `先生 -> before-birth`, `一半 -> inverse-two`) instead of expanding verbose glosses.
const CORE_HAN: Record<string, string> = {
  一: 'one', 二: 'two', 三: 'three', 四: 'four', 五: 'five', six: 'six',
  六: 'six', 七: 'seven', 八: 'eight', 九: 'nine', 十: 'ten', 百: 'hundred',
  千: 'thousand', 零: 'zero', 两: 'two', 半: 'half', 不: 'not', 无: 'no',
  中: 'middle', 国: 'nation', 人: 'person', 大: 'big', 小: 'small', 上: 'up',
  下: 'down', 前: 'front', 后: 'after', 左: 'left', 右: 'right_side', 内: 'inside',
  外: 'outside', 东: 'east', 西: 'west', 南: 'south', 北: 'north', 边: 'side',
  间: 'space', 先: 'before', 生: 'life', 子: 'child', 儿: 'son', 男: 'male',
  女: 'female', 父: 'father', 母: 'mother', 家: 'home', 友: 'friend', 师: 'teach',
  学: 'learn', 文: 'text', 语: 'language', 字: 'letter', 书: 'book', 话: 'word',
  店: 'store_shop', 车: 'cart', 船: 'ship', 路: 'road', 桥: 'bridge', 门: 'door',
  房: 'room', 山: 'mountain', 水: 'water', 火: 'fire', 风: 'wind', 雨: 'rain',
  雪: 'snow', 云: 'cloud', 天: 'sky', 日: 'sun', 月: 'moon', 星: 'star',
  年: 'year', 时: 'time', 今: 'now', 明: 'bright', 昨: 'past', 早: 'early',
  晚: 'late', 心: 'heart', 手: 'hand', 头: 'head', 目: 'eye', 眼: 'eye',
  耳: 'ear', 口: 'mouth', 身: 'body', 血: 'blood', 骨: 'bone', 皮: 'skin',
  毛: 'hair', 花: 'flower', 草: 'grass', 树: 'tree', 木: 'wood', 叶: 'leaf',
  果: 'fruit', 菜: 'vegetable', 米: 'rice', 饭: 'meal', 茶: 'tea', 酒: 'wine',
  肉: 'meat', 鱼: 'fish', 鸟: 'bird', 马: 'horse', 牛: 'cow', 羊: 'sheep',
  狗: 'dog', 猫: 'cat', 虫: 'bug', 金: 'gold', 银: 'silver', 铁: 'iron',
  石: 'stone', 土: 'soil', 光: 'light', 电: 'electric', 气: 'air', 力: 'force',
  声: 'voice', 音: 'sound', 色: 'color', 白: 'white', 黑: 'black', 红: 'red',
  黄: 'yellow', 绿: 'green', 蓝: 'blue', 新: 'new', 旧: 'old', 老: 'old',
  好: 'good', 坏: 'bad', 真: 'true', 假: 'false', 快: 'fast', 慢: 'slow',
  高: 'high', 低: 'low', 长: 'long', 短: 'short', 远: 'far', 近: 'near',
  多: 'many', 少: 'few', 全: 'whole', 空: 'empty', 满: 'full', 开: 'open',
  关: 'close', 来: 'come', 去: 'go', 走: 'walk', 跑: 'run', 飞: 'fly',
  看: 'see', 见: 'see', 听: 'hear', 说: 'say', 写: 'write', 读: 'read',
  想: 'think', 知: 'know', 爱: 'love', 怕: 'fear', 笑: 'laugh', 哭: 'cry',
  买: 'buy', 卖: 'sell', 做: 'make', 用: 'use', 问: 'ask', 答: 'answer',
  帮: 'help', 给: 'give', 拿: 'take', 放: 'put', 动: 'move', 停: 'stop',
  住: 'dwell', 等: 'wait', 吃: 'eat', 喝: 'drink', 睡: 'sleep', 死: 'death',
  活: 'life', 病: 'sick', 痛: 'pain', 梦: 'dream', 战: 'war', 和: 'peace',
  法: 'law', 公: 'public', 司: 'manage', 工: 'work', 商: 'trade', 农: 'farm',
  医: 'heal', 药: 'medicine', 军: 'army', 王: 'chief', 神: 'god', 龙: 'dragon',
  再: 'again', 最: 'most', 更: 'more', 很: 'very', 都: 'all', 只: 'only',
  午: 'noon', 们: 'many', 地: 'ground', 别: 'other', 可: 'can', 歌: 'sing',
  休: 'rest', 息: 'rest', 妈: 'mother', 常: 'often', 坐: 'sit', 什: 'what',
  怎: 'how', 么: 'what', 妹: 'sister', 哥: 'brother', 爸: 'father', 姐: 'sister',
  他: 'he', 她: 'she', 它: 'it', 我: 'i', 你: 'you', 谁: 'who', 哪: 'which',
  楼: 'story_floor', 经: 'manage', 能: 'can', 危: 'danger', 营: 'camp',
  采: 'gather', 附: 'attach', 戚: 'kin', 斤: 'pound', 依: 'rely', 偶: 'chance',
  订: 'arrange', 李: 'plum', 餐: 'meal', 济: 'help', 亚: 'near', 汉: 'nation',
  起: 'rise', 落: 'fall', 进: 'enter', 出: 'exit', 回: 'return', 过: 'pass',
  同: 'same', 异: 'differ', 样: 'shape', 次: 'order', 班: 'class', 课: 'lesson',
  网: 'net', 包: 'pack', 机: 'machine', 器: 'tool', 品: 'product', 物: 'thing',
  事: 'matter', 理: 'reason', 道: 'way', 意: 'meaning', 情: 'emotion', 感: 'sense',
  性: 'nature', 度: 'degree', 量: 'amount', 数: 'number', 点: 'point', 线: 'line',
  面: 'face', 体: 'body', 场: 'field', 院: 'court', 城: 'city', 村: 'village',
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

function loadDeriveMap(seated: Set<string>): Map<string, string[]> {
  const map = new Map<string, string[]>()
  const p = join(WORD, 'derive.csv')
  if (!existsSync(p)) return map
  for (const l of readFileSync(p, 'utf8').trim().split('\n').slice(1)) {
    const c = l.split(',')
    const eng = c[2]
    const mark = c[6]
    const headRaw = c[7]
    const settled = c[8]
    if (!eng) continue
    const head = (settled || headRaw.split('|')[0] || '').trim()
    if (!seated.has(mark) || !seated.has(head)) continue
    if (!map.has(eng) || settled) {
      map.set(eng, [mark, head])
    }
  }
  return map
}

const BAD_HEAD = new Set([
  'not', 'no', 'on', 'in', 'up', 'down', 'to', 'at', 'by', 'of', 'for', 'from',
  'with', 'out', 'off', 'over', 'under', 'after', 'before', 'between', 'through',
  'about', 'across', 'around', 'along', 'against', 'among', 'above', 'below',
])

const PREPS = new Set([
  'on', 'in', 'up', 'down', 'to', 'at', 'by', 'of', 'for', 'from', 'with',
  'out', 'off', 'over', 'under', 'after', 'before', 'between', 'through',
  'about', 'across', 'around', 'along', 'against', 'among', 'above', 'below',
])

function collapseLeaves(leaves: string[], maxLen: number): string[] {
  // Remove consecutive duplicates (e.g. `sun-sun` -> `sun`).
  const dedup: string[] = []
  for (const leaf of leaves) {
    if (dedup[dedup.length - 1] !== leaf) dedup.push(leaf)
  }
  // Flip trailing negation (`set-not` -> `not-set`) so head is never `not`.
  if (dedup.length === 2 && (dedup[1] === 'not' || dedup[1] === 'no')) {
    return [dedup[1], dedup[0]]
  }
  if (dedup.length <= maxLen) return dedup
  // Keep head-final structure: preserve first (maxLen - 1) modifiers + final head.
  return [...dedup.slice(0, maxLen - 1), dedup[dedup.length - 1]]
}

function isCleanChain(leaves: string[]): boolean {
  if (!leaves.length) return false
  if (leaves.length >= 2 && BAD_HEAD.has(leaves[leaves.length - 1])) return false
  const prepCount = leaves.filter(l => PREPS.has(l)).length
  if (prepCount >= 2) return false
  return true
}

function main() {
  const words = JSON.parse(readFileSync(join(WORD, 'base.json'), 'utf8')) as WordEntry[]
  const aliases = JSON.parse(readFileSync(join(WORD, 'alias.json'), 'utf8')) as AliasRow[]
  const compounds = JSON.parse(readFileSync(join(WORD, 'compound.json'), 'utf8')) as CompoundRow[]

  const catalog = createCatalog({ words })
  const seated = new Set(words.map(w => w.name))
  const aliasMap = new Map(aliases.map(a => [a.alias, a.target]))
  const compMap = new Map(compounds.map(c => [c.name, c.expression.split('-')]))
  const deriveMap = loadDeriveMap(seated)

  function resolveSingle(raw: string): string[] | null {
    const w = raw.trim().toLowerCase().replace(/^to\s+/, '').replace(/[^a-z0-9\s-]/g, ' ').trim()
    if (!w) return null
    if (seated.has(w)) return [w]
    if (aliasMap.has(w)) return [aliasMap.get(w)!]
    if (compMap.has(w)) return compMap.get(w)!
    if (deriveMap.has(w)) return deriveMap.get(w)!

    // Inflection / derivational suffix fallback
    if (w.endsWith('ies') && w.length > 4) {
      const s = w.slice(0, -3) + 'y'
      if (seated.has(s)) return [s]
    }
    if (w.endsWith('es') && w.length > 3) {
      const s = w.slice(0, -2)
      if (seated.has(s)) return [s]
    }
    if (w.endsWith('s') && w.length > 3) {
      const s = w.slice(0, -1)
      if (seated.has(s)) return [s]
    }
    if (w.endsWith('ed') && w.length > 4) {
      for (const s of [w.slice(0, -2), w.slice(0, -1), w.slice(0, -3)]) {
        if (seated.has(s)) return [s]
      }
    }
    if (w.endsWith('ing') && w.length > 5) {
      for (const s of [w.slice(0, -3), w.slice(0, -3) + 'e']) {
        if (seated.has(s)) return [s]
      }
    }
    if (w.endsWith('ness') && w.length > 6) {
      const s = w.slice(0, -4)
      if (seated.has(s)) return [s, 'nature']
    }
    if (w.endsWith('ful') && w.length > 5) {
      const s = w.slice(0, -3)
      if (seated.has(s)) return [s, 'full']
    }
    if (w.endsWith('less') && w.length > 6) {
      const s = w.slice(0, -4)
      if (seated.has(s)) return [s, 'less']
    }
    if (w.endsWith('ly') && w.length > 4) {
      const s = w.slice(0, -2)
      if (seated.has(s)) return [s, 'manner']
    }

    // Short multi-word gloss (up to 3 content tokens)
    const parts = w.split(/[\s-]+/).filter(p => p && !SKIP_STOP.has(p))
    if (parts.length > 1 && parts.length <= 3) {
      const out: string[] = []
      for (const p of parts) {
        const sub = resolveSingle(p)
        if (!sub) return null
        out.push(...sub)
      }
      return out
    }
    return null
  }

  function resolveGloss(gloss: string, maxLen: number): string[] | null {
    // Strip parenthetical qualifiers like `(sth)` or `(Pinus)` before trying
    // comma/semicolon-separated senses in order, picking the shortest clean one.
    const cleaned = gloss.replace(/\([^)]*\)/g, ' ')
    const senses = cleaned.split(/[;,/]/).map(s => s.trim()).filter(Boolean)
    for (const sense of senses) {
      const leaves = resolveSingle(sense)
      if (leaves && leaves.length >= 1) {
        const collapsed = collapseLeaves(leaves, maxLen)
        if (isCleanChain(collapsed)) return collapsed
      }
    }
    return null
  }

  // 1. Load curated Mandarin 1-character table (`chinese.char.csv`) first so
  // all 2,377 HSK 1-9 characters anchor compounds with zero meaning blurring.
  const zhCharIn = join(WORD, 'chinese.char.csv')
  const charMap = new Map<string, string[]>()
  if (existsSync(zhCharIn)) {
    for (const line of readFileSync(zhCharIn, 'utf8').trim().split('\n').slice(1)) {
      const [ch, , , , expr] = splitCsv(line)
      if (!ch || !expr) continue
      const leaves = expr.split(/[-~·∘]+/).filter(Boolean)
      if (!leaves.length || !leaves.every(l => seated.has(l))) continue
      // Prefer shortest (1-word base) reading when a character has multiple readings
      if (!charMap.has(ch) || leaves.length < charMap.get(ch)!.length) {
        charMap.set(ch, leaves)
      }
    }
  }

  // 1b. Compile remaining Han morphemes (`chinese.base.csv`)
  const zhBaseIn = join(LINK, 'chinese.base.csv')
  const baseOut: string[] = ['character,pinyin,english,expression,code,hsk']
  let baseTotal = 0
  let baseResolved = 0

  if (existsSync(zhBaseIn)) {
    const seenChar = new Set<string>()
    for (const line of readFileSync(zhBaseIn, 'utf8').trim().split('\n').slice(1)) {
      const [, ch, pinyin, english, , hsk] = splitCsv(line)
      if (!ch || seenChar.has(ch)) continue
      seenChar.add(ch)
      baseTotal++
      const leaves = charMap.get(ch) ?? resolveGloss(english, 3)
      if (!leaves || !leaves.length || !isCleanChain(leaves)) continue
      const expr = serialize(parse(leaves.join('-'), checkName), 'unicode')
      const tr = catalog.translate(expr, { from: 'english', to: 'code' })
      if (tr.unknown.length) continue
      if (!charMap.has(ch)) charMap.set(ch, leaves)
      baseResolved++
      baseOut.push(
        [ch, pinyin, english, expr, tr.output, hsk ?? ''].map(csvCell).join(','),
      )
    }
    writeFileSync(join(WORD, 'chinese.base.csv'), baseOut.join('\n') + '\n', 'utf8')
  }

  // 2. Compile Chinese compounds (`chinese.csv`, 1..4 clean base words so
  // 2-char Mandarin words mapping to one base like `休息 -> rest`, `妈妈 -> mother`,
  // `上午 -> morning` are never dropped).
  const zhLinkIn = join(LINK, 'chinese.link.csv')
  const linkOut: string[] = ['chinese,pinyin,english,expression,code,hsk']
  let linkTotal = 0
  let linkResolved = 0
  let byLen: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0 }

  if (existsSync(zhLinkIn)) {
    const seenZh = new Set<string>()
    for (const line of readFileSync(zhLinkIn, 'utf8').trim().split('\n').slice(1)) {
      const [zh, , english, parts, literal, hsk] = splitCsv(line)
      if (!zh || seenZh.has(zh)) continue
      seenZh.add(zh)
      linkTotal++

      // Evaluate candidate derivations in strict priority order and take the
      // FIRST one that collapses into a clean 1..4-leaf chain (so a bad
      // preposition-head candidate like `关上 -> close-up` falls through
      // cleanly to the English gloss `close` instead of dropping the entry).
      const candidates: Array<string[]> = []
      const zhChars = [...zh]

      if (zh === '一半') {
        candidates.push(['inverse', 'two'])
      }

      // Candidate 1: CORE_HAN char-by-char composition
      if (zhChars.length >= 2 && zhChars.length <= 4 && zhChars.every(c => CORE_HAN[c])) {
        const acc: string[] = []
        let ok = true
        for (const c of zhChars) {
          const mapped = CORE_HAN[c]
          if (seated.has(mapped)) acc.push(mapped)
          else if (compMap.has(mapped)) acc.push(...compMap.get(mapped)!)
          else { ok = false; break }
        }
        if (ok) candidates.push(acc)
      }

      // Candidate 2: literal morpheme chain (`a + b`)
      if (literal) {
        const toks = literal.split('+').map(s => s.trim()).filter(Boolean)
        const acc: string[] = []
        let ok = toks.length >= 1
        for (const t of toks) {
          const r = resolveSingle(t)
          if (!r) { ok = false; break }
          acc.push(...r.slice(0, 2))
        }
        if (ok) candidates.push(acc)
      }

      // Candidate 3: curated 1-char map via `parts` or raw characters
      if (parts) {
        const chars = parts.split('+').map(s => s.trim()).filter(Boolean)
        const acc: string[] = []
        let ok = chars.length >= 2
        for (const c of chars) {
          const r = charMap.get(c)
          if (!r) { ok = false; break }
          acc.push(...r.slice(0, 2))
        }
        if (ok) candidates.push(acc)
      }
      if (zhChars.length >= 2 && zhChars.length <= 4 && zhChars.every(c => charMap.has(c))) {
        const acc: string[] = []
        for (const c of zhChars) {
          acc.push(...charMap.get(c)!.slice(0, 2))
        }
        candidates.push(acc)
      }

      // Candidate 4: English gloss fallback (catches directional complements like
      // `坐下 -> sit`, `关上 -> close`, `最后 -> final`, `上午 -> morning`)
      if (english) {
        const fromGloss = resolveGloss(english, 4)
        if (fromGloss) candidates.push(fromGloss)
      }

      // Candidate 5: flip directional verb-complement preposition (`sit-down` ->
      // `down-sit`) if every direct candidate ended in a trailing preposition.
      for (const raw of [...candidates]) {
        const collapsed = collapseLeaves(raw, 4)
        if (collapsed.length === 2 && BAD_HEAD.has(collapsed[1]) && !BAD_HEAD.has(collapsed[0])) {
          candidates.push([collapsed[1], collapsed[0]])
        }
      }

      let chosen: string[] | null = null
      for (const raw of candidates) {
        const leaves = collapseLeaves(raw, 4)
        if (leaves.length < 1 || leaves.length > 4 || !isCleanChain(leaves)) continue
        chosen = leaves
        break
      }
      if (!chosen) continue

      const expr = serialize(parse(chosen.join('-'), checkName), 'unicode')
      const tr = catalog.translate(expr, { from: 'english', to: 'code' })
      if (tr.unknown.length) continue

      linkResolved++
      byLen[chosen.length] = (byLen[chosen.length] || 0) + 1
      linkOut.push([zh, '', english, expr, tr.output, hsk ?? ''].map(csvCell).join(','))
    }
    writeFileSync(join(WORD, 'chinese.csv'), linkOut.join('\n') + '\n', 'utf8')
  }

  console.log(`chinese.base.csv  ${baseResolved} / ${baseTotal} (${((baseResolved / Math.max(1, baseTotal)) * 100).toFixed(1)}%)`)
  console.log(`chinese.csv       ${linkResolved} / ${linkTotal} (${((linkResolved / Math.max(1, linkTotal)) * 100).toFixed(1)}%) [1w=${byLen[1]}, 2w=${byLen[2]}, 3w=${byLen[3]}, 4w=${byLen[4]}]`)
}

main()
