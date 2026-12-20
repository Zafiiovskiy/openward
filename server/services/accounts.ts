import { t } from '#shared/i18n'
import { newId, type InviteId, type UserId } from '#shared/ids'
import type { Permission, Role } from '#shared/permissions'
import type { AccountRow, InviteRow, StaffRow } from '#shared/types/auth'
import type { Reply } from '#shared/types/reply'
import { DAY_MS } from '#shared/utils/dates'
import { displayName } from '#shared/utils/names'
import { keyFromLabel } from '#shared/utils/translit'
import type { Db } from '../db/client'
import { audit, type Actor } from './audit'
import { AppError, notFound } from './errors'
import { checkPinLength } from './pins'
import { avatarsFor } from './profile'
import { hashSecret, randomToken, sha256, temporaryPassword } from './secrets'
import { createSession, endAllSessions } from './sessions'
import { insertUser, parsePermissions } from './users'

/** Every account for Settings › Облікові записи: role, extra permissions, whether it can sign in, the last time it was used. */
export async function listAccounts(db: Db): Promise<AccountRow[]> {
  const rows = await db.selectFrom('users')
    .leftJoin('sessions', 'sessions.user_id', 'users.id')
    .select(['users.id', 'users.name', 'users.login', 'users.role', 'users.extra_permissions', 'users.active', 'users.pin_hash', 'users.password_hash', 'users.must_change_password'])
    .select((eb) => eb.fn.max('sessions.last_seen_at').as('lastSeenAt'))
    .groupBy('users.id')
    .orderBy('users.name')
    .execute()
  const avatars = await avatarsFor(db, rows.map((r) => r.id))
  return rows.map((r) => ({
    id: r.id, name: r.name, login: r.login, role: r.role, avatar: avatars.get(r.id) ?? null,
    extraPermissions: parsePermissions(r.extra_permissions),
    active: r.active === 1, hasPin: r.pin_hash !== null, hasPassword: r.password_hash !== null, mustChangePassword: r.must_change_password === 1,
    lastSeenAt: r.lastSeenAt ?? null,
  }))
}

async function assertLoginFree(db: Db, login: string) {
  const taken = await db.selectFrom('users').select('id').where('login', '=', login).executeTakeFirst()
  if (taken) throw new AppError(409, 'login_taken', t('admin.accounts.errors.loginTaken'), 'login')
}

/**
 * An account created by hand, for staff without email: shown a temporary password once.
 * @returns `{ id, temporaryPassword }`: the password is changed at the first sign-in
 * @throws AppError 409 `login_taken`
 */
export async function createAccount(db: Db, actor: Actor, input: { name: string; login: string; role: Role }, now = new Date()) {
  await assertLoginFree(db, input.login)
  const id = newId('user')
  const password = temporaryPassword()
  await insertUser(db, { id, name: input.name, login: input.login, role: input.role, password_hash: await hashSecret(password) }, now)
  await audit(db, { userId: actor.id, action: 'create', object: 'user', objectId: id, data: { role: input.role } }, now)
  return { id, temporaryPassword: password }
}

/** The ward's people for an agent: names, roles and whether they can sign in yet. */
export async function listStaff(db: Db): Promise<StaffRow[]> {
  const rows = await db.selectFrom('users').select(['id', 'name', 'login', 'role', 'active', 'password_hash', 'pin_hash']).orderBy('name').execute()
  return rows.map((r) => ({ id: r.id, name: r.name, login: r.login, role: r.role, active: r.active === 1, hasPassword: r.password_hash !== null, hasPin: r.pin_hash !== null }))
}

/** "Петренко Олена Василівна" → "petrenko.o" */
const loginFromName = (name: string) => {
  const [last = '', first = ''] = name.trim().split(/\s+/)
  return [keyFromLabel(last).replace(/_/g, ''), keyFromLabel(first).charAt(0)].filter(Boolean).join('.').slice(0, 40)
}

/**
 * Staff added by a manager or an agent through the API or MCP: accounts with no password, so no
 * secret ever passes through the agent. An administrator gives each person a temporary password
 * in Settings › Облікові записи (or they're invited). People already on the staff by name are skipped.
 * @returns `{ added, skipped, message }`: each skipped name with the reason
 */
export async function addStaff(db: Db, actor: Actor, input: { people: { name: string; role: Exclude<Role, 'admin'>; login?: string | undefined }[] }, now = new Date()) {
  const existing = await db.selectFrom('users').select(['name', 'login']).execute()
  const names = new Set(existing.map((u) => u.name.toLowerCase()))
  const logins = new Set(existing.map((u) => u.login))
  const added: StaffRow[] = []
  const skipped: { name: string; reason: string }[] = []
  for (const p of input.people) {
    if (names.has(p.name.toLowerCase())) { skipped.push({ name: p.name, reason: t('admin.accounts.staff.exists') }); continue }
    let login = p.login ?? loginFromName(p.name)
    if (p.login && logins.has(login)) { skipped.push({ name: p.name, reason: t('admin.accounts.staff.loginTaken', { login }) }); continue }
    for (let n = 2; logins.has(login); n++) login = `${loginFromName(p.name)}${n}`
    const id = newId('user')
    await insertUser(db, { id, name: p.name, login, role: p.role }, now)
    await audit(db, { userId: actor.id, action: 'add_staff', object: 'user', objectId: id, data: { role: p.role } }, now)
    names.add(p.name.toLowerCase())
    logins.add(login)
    added.push({ id, name: p.name, login, role: p.role, active: true, hasPassword: false, hasPin: false })
  }
  return {
    added, skipped,
    message: skipped.length
      ? t('admin.accounts.staff.addedSkipped', { added: added.length, skipped: skipped.length })
      : t('admin.accounts.staff.added', { added: added.length }),
  }
}

async function countActiveAdmins(db: Db): Promise<number> {
  const row = await db.selectFrom('users').select((eb) => eb.fn.countAll<number>().as('n'))
    .where('role', '=', 'admin').where('active', '=', 1).executeTakeFirstOrThrow()
  return Number(row.n)
}

/**
 * Change a person's role, extra permissions or whether the account is on; the message says what changed.
 * Turning an account off signs it out everywhere.
 * @param actor who makes the change
 * @param id the account changed
 * @throws AppError 404, 422 `self_disable`, 422 `last_admin` when the ward would be left without an active administrator
 */
export async function updateAccount(db: Db, actor: Actor, id: string, input: { role?: Role; extraPermissions?: Permission[]; active?: boolean }, now = new Date()): Promise<Reply> {
  const user = await db.selectFrom('users').selectAll().where('id', '=', id as UserId).executeTakeFirst()
  if (!user) throw notFound(t('admin.nouns.account'))
  if (id === actor.id && input.active === false) throw new AppError(422, 'self_disable', t('admin.accounts.errors.selfDisable'), 'active')
  const losesAdmin = user.role === 'admin' && user.active === 1 && ((input.role && input.role !== 'admin') || input.active === false)
  if (losesAdmin && (await countActiveAdmins(db)) <= 1) {
    throw new AppError(422, 'last_admin', t('admin.accounts.errors.lastAdmin'), 'role')
  }
  await db.updateTable('users').set({
    ...(input.role ? { role: input.role } : {}),
    ...(input.extraPermissions ? { extra_permissions: JSON.stringify(input.extraPermissions) } : {}),
    ...(input.active === undefined ? {} : { active: input.active ? 1 : 0 }),
  }).where('id', '=', user.id).execute()
  if (input.active === false) await endAllSessions(db, user.id)
  await audit(db, { userId: actor.id, action: 'update', object: 'user', objectId: user.id, data: input }, now)
  const name = user.name
  if (input.active === false) return { message: t('admin.accounts.disable.done', { name }) }
  if (input.active === true) return { message: t('admin.accounts.enable.done', { name }) }
  if (input.role) return { message: t('admin.accounts.roleChanged', { name }) }
  if (input.extraPermissions) return { message: t('admin.accounts.extras.saved', { name: displayName(name) }) }
  return { message: t('admin.accounts.saved', { name }) }
}

/**
 * A new temporary password for someone who forgot theirs: shown once, changed at their next sign-in. Their sessions end.
 * @returns `{ temporaryPassword }`
 */
export async function resetPassword(db: Db, actor: Actor, id: string, now = new Date()) {
  const user = await db.selectFrom('users').select('id').where('id', '=', id as UserId).executeTakeFirst()
  if (!user) throw notFound(t('admin.nouns.account'))
  const password = temporaryPassword()
  await db.updateTable('users').set({ password_hash: await hashSecret(password), must_change_password: 1 }).where('id', '=', user.id).execute()
  await endAllSessions(db, user.id)
  await audit(db, { userId: actor.id, action: 'reset_password', object: 'user', objectId: user.id }, now)
  return { temporaryPassword: password }
}

/**
 * A link someone opens to create their own account. Only the token's hash is stored.
 * @param input.maxUses null for a link anyone may use until it expires
 * @returns `{ id, token }`: the token goes into the link, shown once
 */
export async function createInvite(db: Db, actor: Actor, input: { role: Role; label?: string | undefined; expiresInDays: number; maxUses: number | null }, now = new Date()) {
  const token = randomToken(18)
  const id = newId('invite')
  await db.insertInto('invites').values({
    id, token_hash: sha256(token), label: input.label || null, role: input.role, extra_permissions: '[]',
    max_uses: input.maxUses, uses: 0, expires_at: new Date(now.getTime() + input.expiresInDays * DAY_MS).toISOString(),
    created_by: actor.id as UserId, created_at: now.toISOString(), revoked_at: null,
  }).execute()
  await audit(db, { userId: actor.id, action: 'create', object: 'invite', objectId: id, data: { role: input.role } }, now)
  return { id, token }
}

/** Invite links that still work: not revoked, not expired, not used up. Newest first. */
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

/**
 * Stops an invite link working.
 * @throws AppError 404 for an unknown or already revoked one
 */
export async function revokeInvite(db: Db, actor: Actor, id: string, now = new Date()): Promise<Reply> {
  const result = await db.updateTable('invites').set({ revoked_at: now.toISOString() })
    .where('id', '=', id as InviteId).where('revoked_at', 'is', null).executeTakeFirst()
  if (!result.numUpdatedRows) throw notFound(t('admin.nouns.invite'))
  await audit(db, { userId: actor.id, action: 'revoke', object: 'invite', objectId: id }, now)
  return { message: t('admin.accounts.invites.revoked') }
}

async function usableInvite(db: Db, token: string, now: Date) {
  const invite = await db.selectFrom('invites').selectAll().where('token_hash', '=', sha256(token)).executeTakeFirst()
  const usable = invite && !invite.revoked_at && invite.expires_at > now.toISOString() && (invite.max_uses === null || invite.uses < invite.max_uses)
  return usable ? invite : null
}

/** What the invite page shows before someone fills in their details. */
export async function describeInvite(db: Db, token: string, now = new Date()) {
  const invite = await usableInvite(db, token, now)
  if (!invite) throw new AppError(404, 'invite_invalid', t('admin.accounts.errors.inviteInvalid'))
  return { role: invite.role }
}

/**
 * Someone creates their own account from an invite: name, login, password and PIN, with the invite's role. They are signed in at once.
 * @returns `{ token, message }`: the new session's token
 * @throws AppError 404 `invite_invalid`, 409 `login_taken`, 422 `pin_length`
 */
export async function acceptInvite(db: Db, input: { token: string; name: string; login: string; password: string; pin: string }, userAgent: string | null, now = new Date()) {
  const invite = await usableInvite(db, input.token, now)
  if (!invite) throw new AppError(404, 'invite_invalid', t('admin.accounts.errors.inviteInvalid'))
  await assertLoginFree(db, input.login)
  const pinLength = await checkPinLength(db, input.pin)
  const id = newId('user')
  await db.transaction().execute(async (trx) => {
    await insertUser(trx, {
      id, name: input.name, login: input.login, role: invite.role, extra_permissions: invite.extra_permissions,
      password_hash: await hashSecret(input.password), pin_hash: await hashSecret(input.pin), pin_length: pinLength, must_change_password: 0,
    }, now)
    await trx.updateTable('invites').set((eb) => ({ uses: eb('uses', '+', 1) })).where('id', '=', invite.id).execute()
  })
  await audit(db, { userId: id, action: 'accept_invite', object: 'invite', objectId: invite.id }, now)
  return { token: await createSession(db, id, userAgent, now), message: t('app.invite.accepted', { name: input.name }) }
}
