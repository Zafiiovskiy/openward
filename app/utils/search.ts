/**
 * Client-side search over a list: true when nothing is typed, or when the query appears, in any
 * case, in the parts read as one line ("Іванов ондан" finds a patient and their drug).
 * @param query what was typed in the search box
 * @param parts the texts to look in; empty ones are skipped
 */
export function matchesText(query: string, ...parts: (string | null | undefined)[]): boolean {
  const q = query.trim().toLowerCase()
  return !q || parts.filter(Boolean).join(' ').toLowerCase().includes(q)
}
