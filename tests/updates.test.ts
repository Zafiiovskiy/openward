import { spawnSync } from 'node:child_process'
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { sql } from 'kysely'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { migrate } from '../server/db/client'
import { migrations } from '../server/db/migrations'
import { health } from '../server/services/health'
import { freshDb } from './helpers'

const latest = Object.keys(migrations).at(-1)

describe('migrate after a rollback', () => {
  it('leaves a newer database as it is, so the previous version runs on it', async () => {
    const db = await freshDb()
    await sql`insert into kysely_migration (name, timestamp) values ('9999_future', '2027-01-01T00:00:00.000Z')`.execute(db)
    expect(await migrate(db)).toEqual({ newer: ['9999_future'] })
    expect(await health(db, '1.0.0')).toEqual({ ok: true, api: 1, release: '1.0.0', schema: '9999_future' })
  })

  it('refuses a database that is newer but lacks a migration this version needs', async () => {
    const db = await freshDb()
    await sql`delete from kysely_migration where name = ${latest}`.execute(db)
    await sql`insert into kysely_migration (name, timestamp) values ('9999_future', '2027-01-01T00:00:00.000Z')`.execute(db)
    await expect(migrate(db)).rejects.toThrow(/lacks ones it needs/)
  })

  it('reports the version and the last migration', async () => {
    expect(await health(await freshDb(), 'dev')).toEqual({ ok: true, api: 1, release: 'dev', schema: latest })
  })
})

/**
 * docker/update.sh against a stand-in for docker (tests/fixtures/fake-docker.sh): the running
 * version is A (1.0.0), the registry offers B (1.1.0) as ghcr.io/x/openward:stable.
 */
describe('docker/update.sh', () => {
  let dir: string
  let state: string

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'openward-update-'))
    state = join(dir, 'fake')
    const bin = join(dir, 'bin')
    for (const folder of [join(dir, 'docker'), join(dir, 'data'), state, bin]) mkdirSync(folder, { recursive: true })
    copyFileSync(resolve('docker/update.sh'), join(dir, 'docker/update.sh'))
    copyFileSync(resolve('tests/fixtures/fake-docker.sh'), join(bin, 'docker'))
    chmodSync(join(bin, 'docker'), 0o755)
    writeFileSync(join(dir, '.env'), 'OPENWARD_HOST=openward.lan\nOPENWARD_UPDATE_IMAGE=ghcr.io/x/openward:stable\n')
    writeFileSync(join(dir, 'data/openward.db'), 'live\n')
    writeFileSync(join(state, 'images'), 'openward:current A 1.0.0\nghcr.io/x/openward:stable B 1.1.0\n')
    writeFileSync(join(state, 'running'), 'A\n')
  })
  afterEach(() => rmSync(dir, { recursive: true, force: true }))

  function run(...args: string[]) {
    const result = spawnSync(process.env.OPENWARD_TEST_SH ?? 'sh', [join(dir, 'docker/update.sh'), ...args], {
      encoding: 'utf8',
      env: { PATH: `${join(dir, 'bin')}:${process.env.PATH}`, FAKE_DOCKER: state, OPENWARD_UPDATE_WAIT: '3', OPENWARD_UPDATE_POLL: '0' },
    })
    return { code: result.status, out: result.stdout + result.stderr }
  }
  const read = (path: string) => readFileSync(join(dir, path), 'utf8')
  const running = () => readFileSync(join(state, 'running'), 'utf8').trim()
  const updates = () => readdirSync(join(dir, 'data/updates'))
  const mark = (file: string, ...ids: string[]) => writeFileSync(join(state, file), ids.join('\n') + '\n')

  it('does nothing when the registry has the running version', () => {
    writeFileSync(join(state, 'images'), 'openward:current A 1.0.0\nghcr.io/x/openward:stable A 1.0.0\n')
    const { code, out } = run()
    expect(code).toBe(0)
    expect(out).toContain('Up to date: 1.0.0.')
    expect(updates()).toEqual(['update.log'])
  })

  it('only says what is waiting with --check, and writes nothing', () => {
    const { code, out } = run('--check')
    expect(code).toBe(0)
    expect(out).toContain('An update is waiting: 1.0.0 -> 1.1.0.')
    expect(existsSync(join(dir, 'data/updates'))).toBe(false)
    expect(running()).toBe('A')
  })

  it('copies the database, tries the upgrade on another copy, then switches', () => {
    const { code, out } = run()
    expect(code, out).toBe(0)
    expect(out).toContain('Updated to 1.1.0.')
    expect(running()).toBe('B')
    const snapshot = updates().find((name) => name.startsWith('before-1.1.0-'))!
    expect(read(`data/updates/${snapshot}`)).toBe('live\n')
    expect(read('data/openward.db')).toBe('live\n') // the trial ran on a copy
    expect(updates().some((name) => name.startsWith('trial-'))).toBe(false)
    expect(read('data/updates/status')).toMatch(/^updated 1\.1\.0 /)
    expect(existsSync(join(dir, 'data/updates/.lock'))).toBe(false)
  })

  it('changes nothing when the trial upgrade fails', () => {
    mark('badmigrate', 'B')
    const { code, out } = run()
    expect(code).toBe(1)
    expect(out).toContain('couldn\'t upgrade a copy of the database. Nothing changed; still on 1.0.0.')
    expect(running()).toBe('A')
    expect(read(join('fake', 'calls'))).not.toContain('compose up')
    expect(read('data/updates/status')).toMatch(/^failed 1\.1\.0 /)
  })

  it('goes back to the previous version on the same database when the new one does not answer', () => {
    mark('broken', 'B')
    const { code, out } = run()
    expect(code).toBe(1)
    expect(out).toContain('Back on 1.0.0.')
    expect(running()).toBe('A')
    expect(read('data/openward.db')).toBe('live\n')
    expect(read('data/updates/status')).toMatch(/^rolled-back 1\.1\.0 /)
  })

  it('puts back the copy from before the update only when neither version answers, keeping the other database', () => {
    mark('broken', 'A', 'B')
    writeFileSync(join(dir, 'data/openward.db-wal'), 'wal\n')
    const { code, out } = run()
    expect(code).toBe(2)
    expect(out).toContain('OpenWard is not answering.')
    const failed = updates().find((name) => name.startsWith('failed-'))!
    expect(readdirSync(join(dir, 'data/updates', failed)).sort()).toEqual(['openward.db', 'openward.db-wal'])
    expect(read('data/openward.db')).toBe('live\n')
    expect(existsSync(join(dir, 'data/openward.db-wal'))).toBe(false)
    expect(read('data/updates/status')).toMatch(/^down 1\.1\.0 /)
  })

  it('changes nothing when the registry is out of reach', () => {
    writeFileSync(join(state, 'offline'), '')
    const { code, out } = run()
    expect(code).toBe(1)
    expect(out).toContain('Couldn\'t fetch ghcr.io/x/openward:stable. Nothing changed; still on 1.0.0.')
    expect(running()).toBe('A')
  })

  it('keeps the last five copies', () => {
    mkdirSync(join(dir, 'data/updates'))
    for (let i = 0; i < 6; i++) {
      const file = join(dir, `data/updates/before-0.${i}-old.db`)
      writeFileSync(file, 'old\n')
      utimesSync(file, 1_700_000_000 + i, 1_700_000_000 + i)
    }
    expect(run().code).toBe(0)
    const kept = updates().filter((name) => name.startsWith('before-')).sort()
    expect(kept).toHaveLength(5)
    expect(kept).not.toContain('before-0.0-old.db')
    expect(kept).not.toContain('before-0.1-old.db')
  })

  it('refuses to run twice at once', () => {
    mkdirSync(join(dir, 'data/updates/.lock'), { recursive: true })
    const { code, out } = run()
    expect(code).toBe(1)
    expect(out).toContain('Another update is running.')
    expect(running()).toBe('A')
  })
})
