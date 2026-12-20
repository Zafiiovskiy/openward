import { likeness } from './similarity'

/**
 * Is this the person meant? Nurses say and type names the way speech has them: in another case
 * («Павленку Назару», «у Шевчук Аліни»), first name first, with a typo, half typed, or by the
 * history number or the bed («501-2», «бокс 503»). One matcher answers for the bed board's search,
 * the patient list's and find_patients (agents), so they find the same people.
 */
export interface PersonText {
  /** Surname and first name (a patronymic may follow). */
  name: string
  historyNo?: string | null
  /** The bed's code and label: «501-2», «Палата 501, ліжко 2». */
  beds?: string[]
}

/**
 * What a patient row offers the matcher: the name, the history number, and the bed's code and label.
 * @param row a patient list row, or anything shaped like one
 */
export const personText = (row: { name: string; historyNo?: string | null; bed?: { code: string; label: string } | null }): PersonText =>
  ({ name: row.name, historyNo: row.historyNo, beds: row.bed ? [row.bed.code, row.bed.label] : [] })

const norm = (s: string) => s.toLowerCase().normalize('NFKC').replace(/[’'ʼ`]/g, '').replace(/ё/g, 'е')

/** Case endings of Ukrainian names, longest first: «Павленку» and «Павленко» share «павленк». */
const ENDINGS = ['ові', 'еві', 'єві', 'ою', 'ею', 'єю', 'ій', 'ої', 'ем', 'ом', 'ам', 'ах', 'у', 'ю', 'а', 'я', 'і', 'ї', 'е', 'о', 'и', 'ь']
const stem = (w: string) => {
  for (const e of ENDINGS) if (w.endsWith(e) && w.length - e.length >= 3) return w.slice(0, -e.length)
  return w
}

/** One word against one word of the name: half typed, another case, or a typo. */
function wordScore(q: string, w: string): number {
  if (w === q) return 1
  if (q.length >= 2 && w.startsWith(q)) return 0.95
  const [a, b] = [stem(q), stem(w)]
  if (a === b || (a.length >= 3 && b.startsWith(a)) || (b.length >= 3 && a.startsWith(b))) return 0.9
  return likeness(a, b) * 0.9
}

/** Bed codes compare without their separators: «501-2», «501 2», «501/2». */
const bedKey = (s: string) => norm(s).replace(/палата|бокс|ліжко|bed|room|box/g, ' ').replace(/[^\p{L}\p{N}]+/gu, ' ').trim()

/** How well a query names a person, 0 to 1. Every word asked must find a word of the name. */
export function personScore(query: string, p: PersonText): number {
  const q = norm(query).trim()
  if (!q) return 0
  if (p.historyNo && /\d/.test(q)) {
    const h = norm(p.historyNo)
    if (h === q.replace(/\s+/g, '')) return 1
    if (q.length >= 3 && h.startsWith(q)) return 0.9
  }
  if (p.beds?.length && /\d/.test(q)) {
    if (p.beds.some((b) => bedKey(b) === bedKey(q))) return 1
    // A room alone («501», «бокс 503»): everyone in it.
    if (p.beds.some((b) => bedKey(b).split(' ')[0] === bedKey(q))) return 0.85
  }
  const words = q.split(/[^\p{L}]+/u).filter((w) => w.length >= 2)
  if (!words.length) return 0
  const name = norm(p.name).split(/[^\p{L}]+/u).filter(Boolean)
  const scores = words.map((w) => Math.max(0, ...name.map((n) => wordScore(w, n))))
  if (scores.some((s) => s < 0.6)) return 0
  return Math.round((scores.reduce((s, x) => s + x, 0) / scores.length) * 100) / 100
}

/** Enough to show the person when someone searches: the board and the lists use this. */
export const FOUND = 0.75
