/**
 * The file name a response names in Content-Disposition: `filename*` (UTF-8, percent-encoded) first, then `filename`.
 * @param header the Content-Disposition header, or null
 * @param fallback when the header names no file
 */
export function fileNameFrom(header: string | null, fallback: string): string {
  const encoded = header?.match(/filename\*=UTF-8''([^;]+)/i)?.[1]
  if (encoded) {
    try { return decodeURIComponent(encoded) } catch { /* a malformed name: try the plain one */ }
  }
  return header?.match(/filename="([^"]+)"/i)?.[1] ?? fallback
}

/** Hand a file the server made to the browser to save, under its own name. */
export function saveFile(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  URL.revokeObjectURL(url)
}
