/**
 * A JSON column read back: the stored value, or `fallback` when the column is empty.
 * @param text the column as stored (null or '' for nothing)
 * @param fallback what an empty column means
 */
export const parseJson = <T>(text: string | null, fallback: T): T => (text ? (JSON.parse(text) as T) : fallback)
