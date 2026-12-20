import type { z } from 'zod'
import { t } from '#shared/i18n'
import { DEFAULT_PIN_LENGTH } from '#shared/schemas/auth'
import { DEFAULT_SECURITY, securityInput, type Security } from '#shared/schemas/settings'
import type { Reply } from '#shared/types/reply'
import type { SecurityOverview } from '#shared/types/settings'
import type { Db } from '../db/client'
import { parseJson } from '../utils/json'
import { audit, type Actor } from './audit'

/** A ward-wide setting: its row in `settings`, what a stored value must be, and what it is until someone saves it. */
export interface Setting<T extends object> {
  key: string
  schema: z.ZodType<T>
  fallback: T
}

/**
 * A ward-wide setting as stored, over its defaults.
 * @returns the defaults when it was never saved or no longer fits its schema
 */
export async function readSetting<T extends object>(db: Db, setting: Setting<T>): Promise<T> {
  const row = await db.selectFrom('settings').select('value').where('key', '=', setting.key).executeTakeFirst()
  if (!row) return setting.fallback
  const parsed = setting.schema.safeParse({ ...setting.fallback, ...parseJson<object>(row.value, {}) })
  return parsed.success ? parsed.data : setting.fallback
}

/**
 * Saves a ward-wide setting; the audit log keeps what it was before.
 * @param actor who saves it
 */
export async function writeSetting<T extends object>(db: Db, actor: Actor, setting: Setting<T>, value: T, now = new Date()): Promise<void> {
  const before = await readSetting(db, setting)
  const json = JSON.stringify(value)
  await db.insertInto('settings').values({ key: setting.key, value: json }).onConflict((oc) => oc.column('key').doUpdateSet({ value: json })).execute()
  await audit(db, { userId: actor.id, action: 'update', object: 'settings', objectId: setting.key, data: { before, after: value } }, now)
}

const SECURITY: Setting<Security> = { key: 'security', schema: securityInput, fallback: DEFAULT_SECURITY }

/** The ward's security settings; defaults until someone saves them. */
export const getSecurity = (db: Db): Promise<Security> => readSetting(db, SECURITY)

/** The security settings, and how many people have a PIN and how many of those still have one of the other length. */
export async function securityOverview(db: Db): Promise<SecurityOverview> {
  const settings = await getSecurity(db)
  const people = await db.selectFrom('users').select(['pin_length']).where('active', '=', 1).where('pin_hash', 'is not', null).execute()
  return { settings, people: { withPin: people.length, otherLength: people.filter((p) => (p.pin_length ?? DEFAULT_PIN_LENGTH) !== settings.pinLength).length } }
}

/** Saves the lock time and the PIN length. A new length applies to PINs chosen from now on; the PINs people have keep working. */
export async function setSecurity(db: Db, actor: Actor, input: Security, now = new Date()): Promise<Reply> {
  await writeSetting(db, actor, SECURITY, input, now)
  return { message: t('admin.security.saved') }
}
