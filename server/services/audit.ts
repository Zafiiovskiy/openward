import type { Db } from '../db/client'
import { currentContext } from './context'

/** Who is acting: a signed-in person, or `system` for setup and seeding. */
export interface Actor { id: string }
export const SYSTEM: Actor = { id: 'system' }

/** Who did what to which record. Written for every sign-in and every change to accounts. */
export async function audit(db: Db, entry: { userId: string | null; action: string; object: string; objectId: string; data?: Record<string, unknown> }) {
  await db.insertInto('audit_log').values({
    at: new Date().toISOString(),
    user_id: entry.userId as never,
    action: entry.action,
    object: entry.object,
    object_id: entry.objectId,
    data: JSON.stringify({ ...(entry.data ?? {}), ...(currentContext().keyId ? { viaKey: currentContext().keyId, viaKeyName: currentContext().keyName } : {}) }),
  }).execute()
}
