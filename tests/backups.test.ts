import { describe, expect, it } from 'vitest'
import { durationSeconds, parseGenerations, redactTarget } from '../server/services/backups'

describe('backups', () => {
  it('reads Litestream’s generations output', () => {
    const out = `name  generation        lag     start                 end
file  a1b2c3d4e5f60718  2.5s    2026-12-18T08:00:00Z  2026-12-19T20:00:00Z
file  0f1e2d3c4b5a6978  26h1m   2026-12-10T08:00:00Z  2026-12-18T07:59:00Z`
    expect(parseGenerations(out)).toEqual({ lastCopyAt: '2026-12-19T20:00:00Z', lagSeconds: 2.5 })
    expect(durationSeconds('1h2m3s')).toBe(3723)
    expect(durationSeconds('-11ms')).toBe(0)
    expect(durationSeconds('250ms')).toBe(0.25)
    expect(parseGenerations('')).toEqual({ lastCopyAt: null, lagSeconds: null })
  })
  it('never shows a password from the backup address', () => {
    expect(redactTarget('sftp://nas:s3cret@192.168.1.20/volume1/openward')).toBe('sftp://nas@192.168.1.20/volume1/openward')
    expect(redactTarget(undefined)).toBeNull()
  })
})
