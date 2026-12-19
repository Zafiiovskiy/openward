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
export interface Counts { patients: number; stays: number; administrations: number; movements: number }
export interface RestoreCheck { ok: boolean; restoredTo: string | null; integrity: string; counts: Counts; matches: boolean; message: string }
