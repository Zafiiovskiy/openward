import { migrate, openDb, type Db } from '../server/db/client'

export async function freshDb(): Promise<Db> {
  const db = openDb(':memory:')
  await migrate(db)
  return db
}
