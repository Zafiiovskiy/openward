import { execFile } from 'node:child_process'
import { existsSync, mkdtempSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import Database from 'better-sqlite3'
import { t } from '#shared/i18n'
import type { BackupStatus, Counts, RestoreCheck } from '#shared/types/backups'
import type { Db } from '../db/client'
import { audit, type Actor } from './audit'
import { AppError } from './errors'

/**
 * Backups are Litestream's job: it streams every change of the database to a copy elsewhere
 * (a folder on the Synology, SFTP, S3-compatible storage). This reads its state and can
 * restore the copy into a temporary file to prove it works, without touching the live data.
 */
const CONFIG = process.env['LITESTREAM_CONFIG'] ?? '/etc/litestream.yml'
const BIN = process.env['LITESTREAM_BIN'] ?? 'litestream'

const run = (args: string[], timeout = 60_000) => new Promise<string>((resolve, reject) => {
  execFile(BIN, args, { timeout, maxBuffer: 4 * 1024 * 1024 }, (error, stdout, stderr) => (error ? reject(new Error(stderr || error.message)) : resolve(stdout)))
})

/** "sftp://user:secret@nas/volume1/openward" → "sftp://user@nas/volume1/openward". */
export function redactTarget(url: string | undefined): string | null {
  if (!url) return null
  try { const u = new URL(url); u.password = ''; return u.toString() } catch { return url.replace(/:[^:@/]+@/, '@') }
}

/** Litestream's "1h2m3.5s" as seconds. */
export function durationSeconds(text: string): number | null {
  // A copy written a moment after the check shows as a small negative lag ("-11ms"): none.
  if (text.startsWith('-')) return 0
  const m = text.match(/^(?:(\d+)h)?(?:(\d+)m(?!s))?(?:([\d.]+)s)?(?:([\d.]+)ms)?$/)
  if (!m || !text) return null
  return Number(m[1] ?? 0) * 3600 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0) + Number(m[4] ?? 0) / 1000
}

/** The newest generation's end time and lag from `litestream generations` (columns: name generation lag start end). */
export function parseGenerations(output: string): { lastCopyAt: string | null; lagSeconds: number | null } {
  const rows = output.trim().split('\n').slice(1).map((l) => l.trim().split(/\s+/)).filter((c) => c.length >= 5)
  const newest = rows.sort((a, b) => (b[4] ?? '').localeCompare(a[4] ?? ''))[0]
  return newest ? { lastCopyAt: newest[4] ?? null, lagSeconds: durationSeconds(newest[2] ?? '') } : { lastCopyAt: null, lagSeconds: null }
}

const counts = (q: (sql: string) => number): Counts => ({
  patients: q('SELECT count(*) AS n FROM patients'),
  stays: q('SELECT count(*) AS n FROM admissions'),
  administrations: q('SELECT count(*) AS n FROM administrations'),
  movements: q('SELECT count(*) AS n FROM stock_movements'),
})

async function liveCounts(db: Db): Promise<Counts> {
  const n = async (table: 'patients' | 'admissions' | 'administrations' | 'stock_movements') => Number((await db.selectFrom(table).select((eb) => eb.fn.countAll<number>().as('n')).executeTakeFirstOrThrow()).n)
  return { patients: await n('patients'), stays: await n('admissions'), administrations: await n('administrations'), movements: await n('stock_movements') }
}

const hasLitestream = () => new Promise<boolean>((resolve) => execFile(BIN, ['version'], { timeout: 5000 }, (e) => resolve(!e)))

/**
 * What Settings › Резервні копії shows: whether Litestream is set up and installed, where it copies
 * to (without the password), the last copy and how far behind it is, the database's size and counts.
 * A Litestream that doesn't answer comes back as `problem`, not as an error.
 * @param dbPath the live database file
 */
export async function backupStatus(db: Db, dbPath: string): Promise<BackupStatus> {
  const target = process.env['LITESTREAM_REPLICA_URL']
  const size = (p: string) => (existsSync(p) ? statSync(p).size : 0)
  const base = {
    configured: Boolean(target), target: redactTarget(target), litestream: await hasLitestream(),
    database: { sizeBytes: size(dbPath), walBytes: size(`${dbPath}-wal`) }, counts: await liveCounts(db),
  }
  if (!base.configured || !base.litestream) return { ...base, lastCopyAt: null, lagSeconds: null, problem: null }
  try {
    return { ...base, ...parseGenerations(await run(['generations', '-config', CONFIG, dbPath])), problem: null }
  } catch (error) {
    return { ...base, lastCopyAt: null, lagSeconds: null, problem: t('admin.backups.server.noAnswer', { error: String((error as Error).message).slice(0, 300) }) }
  }
}

/**
 * Restore the backup into a temporary file and check it: SQLite's integrity check, and the
 * same counts as the live database (a copy may be a few seconds behind).
 * @param dbPath the live database file
 * @throws AppError 409 `not_configured`, 409 `no_litestream`, 409 `restore_failed`
 */
export async function checkRestore(db: Db, user: Actor, dbPath: string): Promise<RestoreCheck> {
  if (!process.env['LITESTREAM_REPLICA_URL']) throw new AppError(409, 'not_configured', t('admin.backups.server.notConfigured'))
  if (!(await hasLitestream())) throw new AppError(409, 'no_litestream', t('admin.backups.server.noLitestream'))
  const dir = mkdtempSync(join(tmpdir(), 'openward-restore-'))
  const out = join(dir, 'check.db')
  try {
    await run(['restore', '-config', CONFIG, '-o', out, dbPath], 300_000)
    const copy = new Database(out, { readonly: true })
    let integrity: string
    let restored: Counts
    try {
      integrity = String((copy.prepare('PRAGMA integrity_check').get() as Record<string, unknown>)['integrity_check'])
      restored = counts((sql) => Number((copy.prepare(sql).get() as { n: number }).n))
    } finally { copy.close() }
    const live = await liveCounts(db)
    const matches = (Object.keys(live) as (keyof Counts)[]).every((k) => restored[k] <= live[k] && live[k] - restored[k] <= 5)
    const { lastCopyAt } = parseGenerations(await run(['generations', '-config', CONFIG, dbPath]).catch(() => ''))
    const ok = integrity === 'ok' && matches
    await audit(db, { userId: user.id, action: 'restore_check', object: 'backup', objectId: 'litestream', data: { ok, integrity, restored } })
    return {
      ok, restoredTo: lastCopyAt, integrity, counts: restored, matches,
      message: t(ok ? 'admin.backups.server.ok' : integrity !== 'ok' ? 'admin.backups.server.damaged' : 'admin.backups.server.behind'),
    }
  } catch (error) {
    if (error instanceof AppError) throw error
    throw new AppError(409, 'restore_failed', t('admin.backups.server.failed', { error: String((error as Error).message).slice(0, 300) }))
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}
