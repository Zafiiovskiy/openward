/**
 * Ukrainian letters in Latin, close to the official (passport) transliteration, so keys read as
 * Ukrainians spell them (г is h). Not the drug matcher's, which bends spellings to meet.
 */
const MAP: Record<string, string> = {
  а: 'a', б: 'b', в: 'v', г: 'h', ґ: 'g', д: 'd', е: 'e', є: 'ie', ж: 'zh', з: 'z', и: 'y', і: 'i', ї: 'i', й: 'i',
  к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'kh', ц: 'ts', ч: 'ch',
  ш: 'sh', щ: 'shch', ь: '', ю: 'iu', я: 'ia', '’': '', '\'': '',
}

/** "Дата встановлення" → "data_vstanovlennia": a field or status key from its Ukrainian label. */
export function keyFromLabel(label: string): string {
  const latin = [...label.toLowerCase()].map((ch) => MAP[ch] ?? ch).join('')
  const key = latin.replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40)
  return /^[a-z]/.test(key) ? key : `f_${key}`.slice(0, 40)
}
