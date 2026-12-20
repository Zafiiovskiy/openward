import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import Database from 'better-sqlite3'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Db } from '../server/db/client'
import { SYSTEM } from '../server/services/audit'
import { checkRestore, durationSeconds, parseGenerations, redactTarget, type BackupSetup, type Litestream } from '../server/services/backups'
import { freshDb } from './helpers'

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

describe('checking a restore', () => {
  const GENERATIONS = 'name generation lag start end\nfile a1 1s 2026-12-18T08:00:00Z 2026-12-19T20:00:00Z'
  let db: Db
  let dir: string
  beforeEach(async () => {
    db = await freshDb()
    dir = mkdtempSync(join(tmpdir(), 'openward-backups-test-'))
  })
  afterEach(() => rmSync(dir, { recursive: true, force: true }))

  /** A Litestream that restores a copy with this many patients, or fails at `failing`. */
  const fake = (patients: number, failing?: 'version' | 'restore'): Litestream => async (args) => {
    const [command] = args
    if (command === failing) throw new Error(`${command} failed`)
    if (command === 'restore') {
      const copy = new Database(args[args.indexOf('-o') + 1]!)
      copy.exec('CREATE TABLE patients (id); CREATE TABLE admissions (id); CREATE TABLE administrations (id); CREATE TABLE stock_movements (id)')
      for (let i = 0; i < patients; i++) copy.exec('INSERT INTO patients VALUES (1)')
      copy.close()
    }
    return command === 'generations' ? GENERATIONS : ''
  }
  const setup = (litestream: Litestream): BackupSetup => ({ dbPath: join(dir, 'live.db'), replicaUrl: 'file:///backup', configPath: '/etc/litestream.yml', litestream })

  it('passes a whole copy that matches the live counts, and logs the check', async () => {
    expect(await checkRestore(db, SYSTEM, setup(fake(0)))).toMatchObject({ ok: true, integrity: 'ok', matches: true, restoredTo: '2026-12-19T20:00:00Z' })
    expect(await db.selectFrom('audit_log').select('action').where('object', '=', 'backup').executeTakeFirst()).toEqual({ action: 'restore_check' })
  })

  it('fails a copy whose counts differ from the live data', async () => {
    expect(await checkRestore(db, SYSTEM, setup(fake(1)))).toMatchObject({ ok: false, integrity: 'ok', matches: false })
  })

  it('refuses when backups aren’t set up, Litestream is missing, or the restore fails', async () => {
    await expect(checkRestore(db, SYSTEM, { ...setup(fake(0)), replicaUrl: undefined })).rejects.toMatchObject({ status: 409, code: 'not_configured' })
    await expect(checkRestore(db, SYSTEM, setup(fake(0, 'version')))).rejects.toMatchObject({ status: 409, code: 'no_litestream' })
    await expect(checkRestore(db, SYSTEM, setup(fake(0, 'restore')))).rejects.toMatchObject({ status: 409, code: 'restore_failed' })
  })
})
