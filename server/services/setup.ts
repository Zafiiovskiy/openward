import { t } from '#shared/i18n'
import { newId } from '#shared/ids'
import type { Db } from '../db/client'
import { audit } from './audit'
import { AppError } from './errors'
import { hashSecret } from './secrets'
import { createSession } from './sessions'
import { applyTemplate } from './templates'
import { insertUser } from './users'

/** True on a fresh install, before the first account: the app then shows first setup. */
export async function needsSetup(db: Db): Promise<boolean> {
  const row = await db.selectFrom('users').select((eb) => eb.fn.countAll<number>().as('n')).executeTakeFirstOrThrow()
  return Number(row.n) === 0
}

/**
 * The very first account on a fresh install: an administrator, the ward and the chosen template's fields and statuses.
 * @returns `{ message, token }`: the administrator is signed in
 * @throws AppError 409 `already_set_up` once anyone exists
 */
export async function setupFirstAdmin(db: Db, input: { name: string; login: string; password: string; template: string }, userAgent: string | null, now = new Date()) {
  if (!(await needsSetup(db))) throw new AppError(409, 'already_set_up', t('app.errors.alreadySetUp'))
  const id = newId('user')
  await insertUser(db, { id, name: input.name, login: input.login, role: 'admin', password_hash: await hashSecret(input.password), must_change_password: 0 }, now)
  // The one ward this install runs; its name is set in Settings › Відділення (or by an agent).
  if (!(await db.selectFrom('wards').select('id').executeTakeFirst())) {
    await db.insertInto('wards').values({ id: newId('ward'), name: t('app.setup.wardName'), floor_plan: null, fields: '{}' }).execute()
  }
  await audit(db, { userId: id, action: 'setup', object: 'user', objectId: id }, now)
  await applyTemplate(db, { id }, { template: input.template }, now)
  return { message: t('app.setup.done', { name: input.name }), token: await createSession(db, id, userAgent, now) }
}
