/**
 * Is this the same drug? People write one drug many ways: «Гепарин», «Геприн 100мл», «Heparin
 * 5000 IU/ml», «гепарин натрію, фл. 5 мл». The ward's list must hold each drug once, so every
 * place that adds or finds a drug by name (the drug editor, deliveries and recounts dictated to
 * an agent) asks this one matcher first.
 *
 * A drug is read as its name (the words) and its strength (numbers with units: 5000 МО/мл, 0,9%,
 * 100 мл). Names are compared in Latin letters, so Cyrillic and Latin spellings meet, with typos
 * forgiven by edit distance; strengths decide whether a close name is the same drug or another
 * strength of it, which a ward may keep as a drug of its own.
 */

export type MatchKind = 'same' | 'other_strength' | 'similar'
export interface DrugMatch<T> { drug: T; score: number; kind: MatchKind }

const CYR: Record<string, string> = {
  а: 'a', б: 'b', в: 'v', г: 'g', ґ: 'g', д: 'd', е: 'e', є: 'e', ё: 'e', ж: 'zh', з: 'z', и: 'i', і: 'i', ї: 'i', й: 'i',
  к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'h', ц: 'c', ч: 'ch',
  ш: 'sh', щ: 'sh', ъ: '', ы: 'i', ь: '', э: 'e', ю: 'u', я: 'a',
}
/**
 * Latin letters that sound alike written one way, so «heparin», «geparin» and «гепарин» meet, and
 * so do the Latin and English names of a drug and its Ukrainian one: Dexamethasone / дексаметазон
 * (th, z), Morphine / морфін (a final e), Natrii chloridum / натрію хлорид (ch, -um, ii).
 */
const latin = (s: string) => [...s].map((ch) => CYR[ch] ?? ch).join('')
  .replace(/ph/g, 'f').replace(/th/g, 't').replace(/ch(?=[lr])/g, 'h').replace(/x/g, 'ks')
  .replace(/h/g, 'g').replace(/y/g, 'i').replace(/z/g, 's')
  .replace(/(.)\1+/g, '$1')
  .replace(/^(.{4,}?)(?:um|e)$/, '$1')

const UNIT: [RegExp, string][] = [
  [/^(мкг|mcg|µg|ug)$/, 'mcg'], [/^(мг|mg)$/, 'mg'], [/^(г|g|гр)$/, 'g'], [/^(мл|ml)$/, 'ml'], [/^(л|l)$/, 'l'],
  [/^(од|о\.|ме|мо|iu|me|units?|u)$/, 'iu'], [/^%$/, '%'], [/^(ммоль|mmol)$/, 'mmol'],
]
/** Words that say what form a drug comes in, not what it is: left out of the name. */
const FORM_WORDS = new Set([
  'амп', 'ампула', 'ампули', 'фл', 'флакон', 'флакони', 'табл', 'таблетка', 'таблетки', 'капс', 'капсула', 'капсули', 'шпр', 'шприц', 'пак', 'пакет',
  'розчин', 'р', 'н', 'рн', 'розч', 'для', 'ін', 'інєкцій', 'інєкції', 'ін’єкцій', 'інфузій', 'порошок', 'ліофілізат', 'сироп', 'краплі', 'мазь', 'суспензія',
  'amp', 'vial', 'tab', 'tabs', 'caps', 'solution', 'sol', 'inj', 'injection', 'powder', 'syrup', 'drops', 'for', 'і', 'та', 'and', 'по', 'x', 'х',
])

export interface DrugText { name: string; detail?: string | null }

/** A drug's words and strengths as the matcher reads them. */
export function readDrug({ name, detail }: DrugText): { words: string[]; strengths: string[]; numbers: number[] } {
  const text = `${name} ${detail ?? ''}`.toLowerCase().normalize('NFKC').replace(/(\d)\s+(?=\d{3}\b)/g, '$1').replace(/(\d),(\d)/g, '$1.$2')
  const strengths: string[] = []
  // "5000 МО/мл", "100мл", "0.9%", "1 г": a number and its unit (a "/мл" after it belongs to it).
  const rest = text.replace(/(\d+(?:\.\d+)?)\s*(мкг|mcg|µg|ug|мг|mg|ммоль|mmol|гр|г|g|мл|ml|л|l|од|о\.|ме|мо|iu|me|units?|u|%)(?:\s*\/\s*(мл|ml|г|g|л|l|табл|tab))?(?![\p{L}])/gu, (_m, n: string, unit: string, per?: string) => {
    const u = UNIT.find(([re]) => re.test(unit))?.[1] ?? unit
    const p = per ? `/${UNIT.find(([re]) => re.test(per))?.[1] ?? per}` : ''
    strengths.push(`${Number(n)}${u}${p}`)
    return ' '
  })
  const tokens = rest.replace(/[’'ʼ`]/g, '').split(/[^\p{L}\p{N}.]+/u).map((w) => w.replace(/^\.+|\.+$/g, '')).filter(Boolean)
  const words = tokens.filter((w) => !FORM_WORDS.has(w) && !/^[\d.]+$/.test(w)).map(latin)
  // A number said without its unit («ондансетрон 8»): the strength people mean, matched against the drug's.
  const numbers = tokens.filter((w) => /^\d+(\.\d+)?$/.test(w)).map(Number)
  return { words, strengths: [...new Set(strengths)].sort(), numbers }
}

/** Edit distance with transpositions: «гепрaин» is one step from «гепарин». */
function distance(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array<number>(b.length).fill(0)])
  for (let j = 1; j <= b.length; j++) d[0]![j] = j
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1
      d[i]![j] = Math.min(d[i - 1]![j]! + 1, d[i]![j - 1]! + 1, d[i - 1]![j - 1]! + cost)
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i]![j] = Math.min(d[i]![j]!, d[i - 2]![j - 2]! + 1)
    }
  }
  return d[a.length]![b.length]!
}
const likeness = (a: string, b: string) => (a === b ? 1 : 1 - distance(a, b) / Math.max(a.length, b.length, 1))

/**
 * How alike two names are, 0 to 1: each word of the shorter name against its best match in the
 * other, so «Гепарин» and «Гепарин натрію» are close, and so are «Цефтріаксон» and «Ceftriaxone».
 */
export function nameScore(a: string[], b: string[]): number {
  if (!a.length || !b.length) return 0
  const [short, long] = a.length <= b.length ? [a, b] : [b, a]
  const best = short.map((w) => Math.max(...long.map((x) => likeness(w, x))))
  const covered = best.reduce((s, x) => s + x, 0) / short.length
  // A name that adds words ("натрію") is a little less alike than the same words exactly.
  return covered * (1 - 0.04 * (long.length - short.length))
}

const SAME = 0.8
const SIMILAR = 0.6

/**
 * The ward's drugs that a typed or dictated name may mean, best first: same (one drug, write to
 * it), other_strength (the same name with another strength: a drug of its own, or the same one
 * written fuller), similar (worth a look). Drugs further off are left out.
 */
export function matchDrugs<T extends DrugText>(query: DrugText, drugs: readonly T[], limit = 5): DrugMatch<T>[] {
  const q = readDrug(query)
  const out: DrugMatch<T>[] = []
  for (const drug of drugs) {
    const d = readDrug(drug)
    const score = Math.round(nameScore(q.words, d.words) * 100) / 100
    if (score < SIMILAR) continue
    // Strengths decide only when both sides give one in the same base unit (mg, iu, ml…):
    // «4 мг/2 мл» and «2 мг/мл» both say mg, and say different amounts.
    const base = (x: string) => x.replace(/^[\d.]+/, '').split('/')[0]!
    const shared = [...new Set(q.strengths.map(base))].filter((u) => d.strengths.some((x) => base(x) === u))
    const differ = shared.some((u) => q.strengths.filter((x) => base(x) === u).join() !== d.strengths.filter((x) => base(x) === u).join())
    // «Ондансетрон 8» against «8 мг/4 мл» and «4 мг/2 мл»: the one whose strength holds the number is the same.
    // The dose (mg, iu…) answers for the number, the volume only when there is nothing else: «8 мг/4 мл» is not «ондансетрон 4».
    const doses = d.strengths.filter((x) => !/^[\d.]+(ml|l)$/.test(x))
    const pool = doses.length ? doses : d.strengths
    const missesNumber = !q.strengths.length && q.numbers.length > 0 && pool.length > 0 && !pool.some((x) => q.numbers.includes(parseFloat(x)))
    const kind: MatchKind = score < SAME ? 'similar' : differ || missesNumber ? 'other_strength' : 'same'
    out.push({ drug, score, kind })
  }
  const rank: Record<MatchKind, number> = { same: 0, other_strength: 1, similar: 2 }
  return out.sort((a, b) => rank[a.kind] - rank[b.kind] || b.score - a.score).slice(0, limit)
}
