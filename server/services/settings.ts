import { t } from '#shared/i18n'
import { DEFAULT_PIN_LENGTH } from '#shared/schemas/auth'
import { DEFAULT_SECURITY, securityInput, type Security } from '#shared/schemas/settings'
import type { CurrentUser } from '#shared/types/auth'
import type { SecurityOverview } from '#shared/types/settings'
import type { Db } from '../db/client'
import { audit } from './audit'
import type { Reply } from '#shared/types/reply'

/** The ward's security settings; defaults until someone saves them. */
export async function getSecurity(db: Db): Promise<Security> {
  const row = await db.selectFrom('settings').select('value').where('key', '=', 'security').executeTakeFirst()
  if (!row) return DEFAULT_SECURITY
  const parsed = securityInput.safeParse({ ...DEFAULT_SECURITY, ...(JSON.parse(row.value) as object) })
  return parsed.success ? parsed.data : DEFAULT_SECURITY
}

/** The security settings, and how many people have a PIN and how many of those still have one of the other length. */
export async function securityOverview(db: Db): Promise<SecurityOverview> {
  const settings = await getSecurity(db)
  const people = await db.selectFrom('users').select(['pin_length']).where('active', '=', 1).where('pin_hash', 'is not', null).execute()
  return { settings, people: { withPin: people.length, otherLength: people.filter((p) => (p.pin_length ?? DEFAULT_PIN_LENGTH) !== settings.pinLength).length } }
}

/** Saves the lock time and the PIN length. A new length applies to PINs chosen from now on; the PINs people have keep working. */
export async function setSecurity(db: Db, user: CurrentUser, input: Security): Promise<Reply> {
  const before = await getSecurity(db)
  const value = JSON.stringify(input)
  await db.insertInto('settings').values({ key: 'security', value }).onConflict((oc) => oc.column('key').doUpdateSet({ value })).execute()
  await audit(db, { userId: user.id, action: 'update', object: 'settings', objectId: 'security', data: { before, after: input } })
  return { message: t('admin.security.saved') }
}
