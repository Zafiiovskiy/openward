import { execFile } from 'node:child_process'
import type { BackupSetup, Litestream } from '../services/backups'
import { dbPath } from './db'

const litestreamAt = (bin: string): Litestream => (args, timeout = 60_000) => new Promise<string>((resolve, reject) => {
  execFile(bin, args, { timeout, maxBuffer: 4 * 1024 * 1024 }, (error, stdout, stderr) => (error ? reject(new Error(stderr || error.message)) : resolve(stdout)))
})

/**
 * How this server backs up, from the same variables the container gives Litestream
 * (`LITESTREAM_REPLICA_URL`, `LITESTREAM_CONFIG`, `LITESTREAM_BIN`), read on every call so
 * nothing is fixed when the server is built.
 */
export function backupSetup(): BackupSetup {
  return {
    dbPath: dbPath(),
    replicaUrl: process.env['LITESTREAM_REPLICA_URL'],
    configPath: process.env['LITESTREAM_CONFIG'] ?? '/etc/litestream.yml',
    litestream: litestreamAt(process.env['LITESTREAM_BIN'] ?? 'litestream'),
  }
}
