/**
 * Counts failed attempts per key (a login, or a user's PIN) and locks the key for a while
 * after too many. Kept in memory: OpenWard runs as one process.
 */
export class AttemptLimiter {
  private readonly failures = new Map<string, { count: number; until: number }>()

  /**
   * @param max failures before the key is locked
   * @param windowMs how long the lock lasts, counted from the last failure
   * @param now the clock (tests pass their own)
   */
  constructor(private readonly max = 5, private readonly windowMs = 5 * 60_000, private readonly now = () => Date.now()) {}

  /** Seconds until the key may try again, or 0. */
  retryAfter(key: string): number {
    const entry = this.failures.get(key)
    if (!entry || entry.count < this.max) return 0
    const left = entry.until - this.now()
    if (left <= 0) {
      this.failures.delete(key)
      return 0
    }
    return Math.ceil(left / 1000)
  }

  /** Counts one more failure; failures older than the window start the count again. */
  fail(key: string): void {
    const entry = this.failures.get(key)
    const until = this.now() + this.windowMs
    this.failures.set(key, { count: (entry && entry.until > this.now() ? entry.count : 0) + 1, until })
  }

  /** Forgets the key's failures, after a success. */
  reset(key: string): void {
    this.failures.delete(key)
  }
}
