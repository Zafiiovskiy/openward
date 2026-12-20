/** What the backups page shows. */
export interface BackupStatus {
  /** A backup target is set (LITESTREAM_REPLICA_URL). */
  configured: boolean
  /** Where copies go, without any password in it. */
  target: string | null
  /** The Litestream program is there (it is in the container; not in development). */
  litestream: boolean
  /** When the copy last caught up with the database, and how far behind it is now. */
  lastCopyAt: string | null
  lagSeconds: number | null
  database: { sizeBytes: number; walBytes: number }
  counts: Counts
  problem: string | null
}
/** Rows of what matters most, to compare a restored copy with the live database. */
export interface Counts { patients: number; stays: number; administrations: number; movements: number }
/**
 * The latest copy restored into a scratch file and checked: SQLite's integrity check, and
 * whether it holds about as many rows as the live database (`matches`).
 */
export interface RestoreCheck { ok: boolean; restoredTo: string | null; integrity: string; counts: Counts; matches: boolean; message: string }
