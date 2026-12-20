/** "Last used" times (sessions, API keys, stations) are written at most this often, to keep writes low. */
export const TOUCH_EVERY_MS = 60_000

/**
 * Whether a "last used" time is old enough to write again.
 * @param lastIso the time stored, or null when never used
 * @param now the time now
 */
export const isStale = (lastIso: string | null, now: Date): boolean => !lastIso || now.getTime() - Date.parse(lastIso) > TOUCH_EVERY_MS
