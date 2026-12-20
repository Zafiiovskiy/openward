import { t } from '#shared/i18n'
import { newId, type InviteId, type UserId } from '#shared/ids'
import type { Permission, Role } from '#shared/permissions'
import type { AddStaffInput, CreateInviteInput } from '#shared/schemas/auth'
import type { AccountRow, AddedPerson, CurrentUser, InviteRow } from '#shared/types/auth'
import type { Reply } from '#shared/types/reply'
import { DAY_MS } from '#shared/utils/dates'
import { displayName } from '#shared/utils/names'
import { keyFromLabel } from '#shared/utils/translit'
import type { Db } from '../db/client'
import { audit, type Actor } from './audit'
import { AppError, ValidationError, forbidden, notFound } from './errors'
import { checkPinLength } from './pins'
import { avatarsFor } from './profile'
import { hashSecret, randomToken, sha256, temporaryPassword } from './secrets'
import { createSession, endAllSessions } from './sessions'
import { insertUser, parsePermissions, setTemporaryPassword, updateUserRow } from './users'

/** Who may read and add the ward's people: settings managers (names and roles), account managers (everything). */
type Viewer = Pick<CurrentUser, 'id' | 'permissions' | 'via'>

const managesAccounts = (viewer: Viewer) => !viewer.via && viewer.permissions.includes('accounts.manage')

function assertSeesStaff(viewer: Viewer) {
  if (!viewer.permissions.includes('settings.manage') && !viewer.permissions.includes('accounts.manage')) throw forbidden()
}

/**
 * The ward's people, for Settings, the audit filter and agents: names, logins, roles, whether they can
 * sign in yet. Someone with `accounts.manage` in the app also gets extra permissions, whether a
 * temporary password is waiting to be changed, and the last time each one was seen.
 * @param viewer who asks: needs `settings.manage` or `accounts.manage`
 * @throws AppError 403 `forbidden`
 */
export async function listStaff(db: Db, viewer: Viewer): Promise<AccountRow[]> {
  assertSeesStaff(viewer)
  const rows = await db.selectFrom('users')
    .leftJoin('sessions', 'sessions.user_id', 'users.id')
    .select(['users.id', 'users.name', 'users.login', 'users.role', 'users.extra_permissions', 'users.active', 'users.pin_hash', 'users.password_hash', 'users.must_change_password'])
    .select((eb) => eb.fn.max('sessions.last_seen_at').as('lastSeenAt'))
    .groupBy('users.id')
    .orderBy('users.name')
    .execute()
  const avatars = await avatarsFor(db, rows.map((r) => r.id))
  const details = managesAccounts(viewer)
  return rows.map((r) => ({
    id: r.id, name: r.name, login: r.login, role: r.role, avatar: avatars.get(r.id) ?? null,
    active: r.active === 1, hasPin: r.pin_hash !== null, hasPassword: r.password_hash !== null,
    ...(details
      ? { extraPermissions: parsePermissions(r.extra_permissions), mustChangePassword: r.must_change_password === 1, lastSeenAt: r.lastSeenAt ?? null }
      : {}),
  }))
}

async function assertLoginFree(db: Db, login: string) {
  const taken = await db.selectFrom('users').select('id').where('login', '=', login).executeTakeFirst()
  if (taken) throw new AppError(409, 'login_taken', t('admin.accounts.errors.loginTaken'), 'login')
}

/** "Петренко Олена Василівна" → "petrenko.o" */
const loginFromName = (name: string) => {
  const [last = '', first = ''] = name.trim().split(/\s+/)
  return [keyFromLabel(last).replace(/_/g, ''), keyFromLabel(first).charAt(0)].filter(Boolean).join('.').slice(0, 40)
}

/**
 * Add people, one or many. Someone with `accounts.manage` in the app gets a temporary password for
 * each (shown once, changed at the first sign-in) and may add administrators. Anyone else who
 * manages settings, and every API key, adds people without a password, so no secret ever passes
 * through an agent: an administrator gives passwords out later. People already on the staff by
 * name are skipped, so repeating a list is safe.
 * @param actor who adds them: needs `settings.manage` or `accounts.manage`
 * @returns `{ added, skipped, message }`: each skipped name with the reason
 * @throws AppError 403 `forbidden`; 422 with `people.<i>.role` `admin_by_person` (an administrator without `accounts.manage`) or `people.<i>.login` `login_taken`: nothing is added then
 */
export async function addStaff(db: Db, actor: Viewer, input: AddStaffInput, now = new Date()) {
  assertSeesStaff(actor)
  const withPasswords = managesAccounts(actor)
  const existing = await db.selectFrom('users').select(['name', 'login']).execute()
  const names = new Set(existing.map((u) => u.name.toLowerCase()))
  const logins = new Set(existing.map((u) => u.login))
  const refused = input.people.flatMap((p, i) => [
    ...(p.role === 'admin' && !withPasswords ? [{ field: `people.${i}.role`, code: 'admin_by_person', message: t('app.validation.staffRole') }] : []),
    ...(p.login && logins.has(p.login) && !names.has(p.name.toLowerCase()) ? [{ field: `people.${i}.login`, code: 'login_taken', message: t('admin.accounts.errors.loginTaken') }] : []),
  ])
  if (refused.length) throw new ValidationError(refused)

  const added: AddedPerson[] = []
  const skipped: { name: string; reason: string }[] = []
  for (const p of input.people) {
    if (names.has(p.name.toLowerCase())) { skipped.push({ name: p.name, reason: t('admin.accounts.staff.exists') }); continue }
    let login = p.login ?? loginFromName(p.name)
    for (let n = 2; logins.has(login); n++) login = `${loginFromName(p.name)}${n}`
    const id = newId('user')
    const password = withPasswords ? temporaryPassword() : null
    await insertUser(db, { id, name: p.name, login, role: p.role, ...(password ? { password_hash: await hashSecret(password) } : {}) }, now)
    await audit(db, { userId: actor.id, action: 'create', object: 'user', objectId: id, data: { role: p.role, password: password !== null } }, now)
    names.add(p.name.toLowerCase())
    logins.add(login)
    added.push({ id, name: p.name, login, role: p.role, ...(password ? { temporaryPassword: password } : {}) })
  }
  return { added, skipped, message: addedMessage(added.length, skipped, withPasswords) }
}

function addedMessage(added: number, skipped: { name: string }[], withPasswords: boolean) {
  if (!added) return t('admin.accounts.staff.noneAdded', { names: skipped.map((s) => s.name).join(', ') })
  if (withPasswords) return skipped.length ? t('admin.accounts.staff.withPasswordsSkipped', { added, skipped: skipped.length }) : t('admin.accounts.staff.withPasswords', { added })
  return skipped.length ? t('admin.accounts.staff.addedSkipped', { added, skipped: skipped.length }) : t('admin.accounts.staff.added', { added })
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
  await updateUserRow(db, user.id, input)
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
 * @returns `{ id, temporaryPassword, message }`
 * @throws AppError 404
 */
export async function resetPassword(db: Db, actor: Actor, id: string, now = new Date()) {
  const user = await db.selectFrom('users').select(['id', 'name']).where('id', '=', id as UserId).executeTakeFirst()
  if (!user) throw notFound(t('admin.nouns.account'))
  const password = temporaryPassword()
  await setTemporaryPassword(db, user.id, await hashSecret(password))
  await endAllSessions(db, user.id)
  await audit(db, { userId: actor.id, action: 'reset_password', object: 'user', objectId: user.id }, now)
  return { id: user.id, temporaryPassword: password, message: t('admin.accounts.password.done', { name: displayName(user.name) }) }
}

/**
 * A link someone opens to create their own account. Only the token's hash is stored.
 * @param input.maxUses null for a link anyone may use until it expires
 * @param origin where the app is reached, `https://ward.local`: the link starts with it
 * @returns `{ id, url, message }`: the link holds the token and is shown once
 */
export async function createInvite(db: Db, actor: Actor, input: CreateInviteInput, origin: string, now = new Date()) {
  const token = randomToken(18)
  const id = newId('invite')
  await db.insertInto('invites').values({
    id, token_hash: sha256(token), label: input.label || null, role: input.role, extra_permissions: '[]',
    max_uses: input.maxUses, uses: 0, expires_at: new Date(now.getTime() + input.expiresInDays * DAY_MS).toISOString(),
    created_by: actor.id as UserId, created_at: now.toISOString(), revoked_at: null,
  }).execute()
  await audit(db, { userId: actor.id, action: 'create', object: 'invite', objectId: id, data: { role: input.role } }, now)
  return { id, url: `${origin}/invite/${token}`, message: t('admin.accounts.invites.created') }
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
