const SYSTEMS: [RegExp, string][] = [[/iPhone/, 'iPhone'], [/iPad/, 'iPad'], [/Android/, 'Android'], [/Windows/, 'Windows'], [/Mac OS X|Macintosh/, 'macOS'], [/Linux/, 'Linux']]
const BROWSERS: [RegExp, string][] = [[/Edg\//, 'Edge'], [/Firefox\//, 'Firefox'], [/Chrome\//, 'Chrome'], [/Safari\//, 'Safari']]

/**
 * A device in a few words from its user agent: "Chrome, Windows", "iPhone". Unknown ones keep
 * their first 40 characters (an app's own name and version).
 * @param userAgent as stored with the session; null gives an empty string
 */
export function describeUserAgent(userAgent: string | null): string {
  if (!userAgent) return ''
  const system = SYSTEMS.find(([re]) => re.test(userAgent))?.[1]
  const browser = BROWSERS.find(([re]) => re.test(userAgent))?.[1]
  const words = [browser, system].filter(Boolean)
  return words.length ? words.join(', ') : userAgent.slice(0, 40)
}
