import { newId, type InviteId, type UserId } from '#shared/ids'
import type { Permission, Role } from '#shared/permissions'
import type { AccountRow, CurrentUser, InviteRow } from '#shared/types/auth'
import type { Db } from '../db/client'
import { audit } from './audit'
import { createSession, endAllSessions, parsePermissions } from './auth'
import { AppError, notFound } from './errors'
import { hashSecret, randomToken, sha256, temporaryPassword } from './secrets'

export async function listAccounts(db: Db): Promise<AccountRow[]> {
  const rows = await db.selectFrom('users')
    .leftJoin('sessions', 'sessions.user_id', 'users.id')
    .select(['users.id', 'users.name', 'users.login', 'users.role', 'users.extra_permissions', 'users.active', 'users.pin_hash', 'users.must_change_password'])
    .select((eb) => eb.fn.max('sessions.last_seen_at').as('lastSeenAt'))
    .groupBy('users.id')
    .orderBy('users.name')
    .execute()
  return rows.map((r) => ({
    id: r.id, name: r.name, login: r.login, role: r.role,
    extraPermissions: parsePermissions(r.extra_permissions),
    active: r.active === 1, hasPin: r.pin_hash !== null, mustChangePassword: r.must_change_password === 1,
    lastSeenAt: r.lastSeenAt ?? null,
  }))
}

async function assertLoginFree(db: Db, login: string) {
  const taken = await db.selectFrom('users').select('id').where('login', '=', login).executeTakeFirst()
  if (taken) throw new AppError(409, 'login_taken', 'Цей логін уже зайнятий.', 'login')
}

/** An account created by hand, for staff without email: shown a temporary password once. */
export async function createAccount(db: Db, actor: CurrentUser, input: { name: string; login: string; role: Role }) {
  await assertLoginFree(db, input.login)
  const id = newId('user')
  const password = temporaryPassword()
  await db.insertInto('users').values({
    id, name: input.name, login: input.login, password_hash: await hashSecret(password), pin_hash: null,
    role: input.role, extra_permissions: '[]', active: 1, must_change_password: 1, created_at: new Date().toISOString(),
  }).execute()
  await audit(db, { userId: actor.id, action: 'create', object: 'user', objectId: id, data: { role: input.role } })
  return { id, temporaryPassword: password }
}

async function countActiveAdmins(db: Db): Promise<number> {
  const row = await db.selectFrom('users').select((eb) => eb.fn.countAll<number>().as('n'))
    .where('role', '=', 'admin').where('active', '=', 1).executeTakeFirstOrThrow()
  return Number(row.n)
}

export async function updateAccount(db: Db, actor: CurrentUser, id: string, input: { role?: Role; extraPermissions?: Permission[]; active?: boolean }) {
  const user = await db.selectFrom('users').selectAll().where('id', '=', id as UserId).executeTakeFirst()
  if (!user) throw notFound('Обліковий запис')
  if (id === actor.id && input.active === false) throw new AppError(422, 'self_disable', 'Не можна вимкнути власний обліковий запис.', 'active')
  const losesAdmin = user.role === 'admin' && user.active === 1 && ((input.role && input.role !== 'admin') || input.active === false)
  if (losesAdmin && (await countActiveAdmins(db)) <= 1) {
    throw new AppError(422, 'last_admin', 'Має залишитися хоча б один адміністратор.', 'role')
  }
  await db.updateTable('users').set({
    ...(input.role ? { role: input.role } : {}),
    ...(input.extraPermissions ? { extra_permissions: JSON.stringify(input.extraPermissions) } : {}),
    ...(input.active === undefined ? {} : { active: input.active ? 1 : 0 }),
  }).where('id', '=', user.id).execute()
  if (input.active === false) await endAllSessions(db, user.id)
  await audit(db, { userId: actor.id, action: 'update', object: 'user', objectId: user.id, data: input })
}

export async function resetPassword(db: Db, actor: CurrentUser, id: string) {
  const user = await db.selectFrom('users').select('id').where('id', '=', id as UserId).executeTakeFirst()
  if (!user) throw notFound('Обліковий запис')
  const password = temporaryPassword()
  await db.updateTable('users').set({ password_hash: await hashSecret(password), must_change_password: 1 }).where('id', '=', user.id).execute()
  await endAllSessions(db, user.id)
  await audit(db, { userId: actor.id, action: 'reset_password', object: 'user', objectId: user.id })
  return { temporaryPassword: password }
}

/** A link someone opens to create their own account. Only the token's hash is stored. */
export async function createInvite(db: Db, actor: CurrentUser, input: { role: Role; label?: string | undefined; expiresInDays: number; maxUses: number | null }, now = new Date()) {
  const token = randomToken(18)
  const id = newId('invite')
  await db.insertInto('invites').values({
    id, token_hash: sha256(token), label: input.label || null, role: input.role, extra_permissions: '[]',
    max_uses: input.maxUses, uses: 0, expires_at: new Date(now.getTime() + input.expiresInDays * 86_400_000).toISOString(),
    created_by: actor.id as UserId, created_at: now.toISOString(), revoked_at: null,
  }).execute()
  await audit(db, { userId: actor.id, action: 'create', object: 'invite', objectId: id, data: { role: input.role } })
  return { id, token }
}

export async function listInvites(db: Db, now = new Date()): Promise<InviteRow[]> {
  const rows = await db.selectFrom('invites')
    .innerJoin('users', 'users.id', 'invites.created_by')
    .select(['invites.id', 'invites.label', 'invites.role', 'invites.uses', 'invites.max_uses', 'invites.expires_at', 'users.name as createdBy'])
    .where('invites.revoked_at', 'is', null)
    .where('invites.expires_at', '>', now.toISOString())
    .orderBy('invites.created_at', 'desc')
    .execute()
  return rows
    .filter((r) => r.max_uses === null || r.uses < r.max_uses)
    .map((r) => ({ id: r.id, label: r.label, role: r.role, uses: r.uses, maxUses: r.max_uses, expiresAt: r.expires_at, createdBy: r.createdBy }))
}

export async function revokeInvite(db: Db, actor: CurrentUser, id: string) {
  const result = await db.updateTable('invites').set({ revoked_at: new Date().toISOString() })
    .where('id', '=', id as InviteId).where('revoked_at', 'is', null).executeTakeFirst()
  if (!result.numUpdatedRows) throw notFound('Запрошення')
  await audit(db, { userId: actor.id, action: 'revoke', object: 'invite', objectId: id })
}

async function usableInvite(db: Db, token: string, now = new Date()) {
  const invite = await db.selectFrom('invites').selectAll().where('token_hash', '=', sha256(token)).executeTakeFirst()
  const usable = invite && !invite.revoked_at && invite.expires_at > now.toISOString() && (invite.max_uses === null || invite.uses < invite.max_uses)
  return usable ? invite : null
}

/** What the invite page shows before someone fills in their details. */
export async function describeInvite(db: Db, token: string) {
  const invite = await usableInvite(db, token)
  if (!invite) throw new AppError(404, 'invite_invalid', 'Це запрошення недійсне або вже використане. Попросіть нове.')
  return { role: invite.role }
}

export async function acceptInvite(db: Db, input: { token: string; name: string; login: string; password: string; pin: string }, userAgent: string | null) {
  const invite = await usableInvite(db, input.token)
  if (!invite) throw new AppError(404, 'invite_invalid', 'Це запрошення недійсне або вже використане. Попросіть нове.')
  await assertLoginFree(db, input.login)
  const id = newId('user')
  await db.transaction().execute(async (trx) => {
    await trx.insertInto('users').values({
      id, name: input.name, login: input.login, password_hash: await hashSecret(input.password), pin_hash: await hashSecret(input.pin),
      role: invite.role, extra_permissions: invite.extra_permissions, active: 1, must_change_password: 0, created_at: new Date().toISOString(),
    }).execute()
    await trx.updateTable('invites').set((eb) => ({ uses: eb('uses', '+', 1) })).where('id', '=', invite.id).execute()
  })
  await audit(db, { userId: id, action: 'accept_invite', object: 'invite', objectId: invite.id })
  return { token: await createSession(db, id, userAgent) }
}
