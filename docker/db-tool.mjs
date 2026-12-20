// `openward backup <file>`: a consistent copy of the database while OpenWard keeps running
// (SQLite's VACUUM INTO). The updater takes one before every update. The file must not exist yet.
import { createRequire } from 'node:module'

const require = createRequire(process.env.OPENWARD_SERVER ?? '/app/.output/server/index.mjs')
const Database = require('better-sqlite3')

const [command, target] = process.argv.slice(2)
if (command !== 'backup' || !target) {
  console.error('Usage: openward backup <file>')
  process.exit(2)
}
const db = new Database(process.env.OPENWARD_DB ?? '/data/openward.db', { fileMustExist: true })
db.pragma('busy_timeout = 10000')
db.prepare('VACUUM INTO ?').run(target)
db.close()
console.info(`[openward] Copied the database to ${target}.`)
