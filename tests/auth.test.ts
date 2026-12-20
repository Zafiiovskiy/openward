import { beforeEach, describe, expect, it } from 'vitest'
import type { UserId } from '#shared/ids'
import { permissionsFor } from '#shared/permissions'
import type { Db } from '../server/db/client'
import { seedDemo, DEMO_PASSWORD } from '../server/db/seed'
import { acceptInvite, addStaff, createInvite, describeInvite, listInvites, listStaff, resetPassword, revokeInvite, updateAccount } from '../server/services/accounts'
import { completeFirstLogin, login, switchUser } from '../server/services/auth'
import { requirePin } from '../server/services/pins'
import { createSession, SESSION_IDLE_MS, userForSession } from '../server/services/sessions'
import { needsSetup, setupFirstAdmin } from '../server/services/setup'
import { stationUsers } from '../server/services/users'
import { AttemptLimiter } from '../server/services/limiter'
import { hashSecret, verifySecret } from '../server/services/secrets'
import { freshDb } from './helpers'

let db: Db
beforeEach(async () => {
  db = await freshDb()
})

describe('secrets', () => {
  it('verifies the right secret and rejects others', async () => {
    const hash = await hashSecret('correct horse')
    expect(hash).toMatch(/^scrypt\$/)
    expect(await verifySecret('correct horse', hash)).toBe(true)
    expect(await verifySecret('wrong', hash)).toBe(false)
    expect(await verifySecret('anything', null)).toBe(false)
  })
})

describe('permissions', () => {
  it('adds extra permissions to the role without duplicates', () => {
    expect(permissionsFor('nurse')).not.toContain('reports.run')
    expect(permissionsFor('nurse', ['reports.run', 'beds.view'])).toContain('reports.run')
    expect(new Set(permissionsFor('nurse', ['beds.view'])).size).toBe(permissionsFor('nurse').length)
  })
})

describe('first setup', () => {
  it('creates the first admin once, then refuses', async () => {
    expect(await needsSetup(db)).toBe(true)
    const { token } = await setupFirstAdmin(db, { name: 'Адмін Тест', login: 'boss', password: 'long-enough', template: 'base' }, null)
    expect((await userForSession(db, token))?.role).toBe('admin')
    await expect(setupFirstAdmin(db, { name: 'Ще один', login: 'other', password: 'long-enough', template: 'base' }, null)).rejects.toMatchObject({ code: 'already_set_up' })
  })
})

describe('login and sessions', () => {
  beforeEach(async () => { await seedDemo(db) })

  it('signs in with the right password only', async () => {
    const { token, user } = await login(db, { login: 'petrenko.o', password: DEMO_PASSWORD }, null)
    expect(user.role).toBe('nurse')
    expect((await userForSession(db, token))?.login).toBe('petrenko.o')
    await expect(login(db, { login: 'petrenko.o', password: 'nope' }, null)).rejects.toMatchObject({ code: 'invalid_credentials' })
  })

  it('ends a session after a shift without activity', async () => {
    const user = await db.selectFrom('users').select('id').where('login', '=', 'admin').executeTakeFirstOrThrow()
    const start = new Date('2026-12-19T08:00:00Z')
    const token = await createSession(db, user.id, null, start)
    expect(await userForSession(db, token, new Date(start.getTime() + SESSION_IDLE_MS - 1000))).not.toBeNull()
    const late = await createSession(db, user.id, null, start)
    expect(await userForSession(db, late, new Date(start.getTime() + SESSION_IDLE_MS + 1000))).toBeNull()
  })

  it('switches the station to another person by PIN', async () => {
    const people = await stationUsers(db)
    const nurse = people.find((p) => p.name.startsWith('Гуменюк'))
    expect(nurse).toBeDefined()
    const { user } = await switchUser(db, { userId: nurse!.id, pin: '2345' }, null)
    expect(user.login).toBe('humeniuk.t')
    await expect(switchUser(db, { userId: nurse!.id, pin: '0000' }, null)).rejects.toMatchObject({ code: 'invalid_pin' })
    await expect(requirePin(db, nurse!.id as UserId, '2345')).resolves.toBeUndefined()
  })

  it('stops guessing a PIN after five wrong ones, wherever they were typed', async () => {
    const nurse = (await stationUsers(db)).find((p) => p.name.startsWith('Шевчук'))!
    for (let i = 0; i < 4; i++) await expect(requirePin(db, nurse.id as UserId, '0000')).rejects.toMatchObject({ code: 'invalid_pin' })
    await expect(switchUser(db, { userId: nurse.id, pin: '0000' }, null)).rejects.toMatchObject({ code: 'invalid_pin' })
    await expect(requirePin(db, nurse.id as UserId, '3456')).rejects.toMatchObject({ code: 'too_many_attempts', status: 429 })
  })
})

describe('limiter', () => {
  it('locks a key after too many failures and unlocks later', () => {
    let now = 0
    const limiter = new AttemptLimiter(3, 1000, () => now)
    for (let i = 0; i < 3; i++) limiter.fail('k')
    expect(limiter.retryAfter('k')).toBe(1)
    now = 1001
    expect(limiter.retryAfter('k')).toBe(0)
  })
})

describe('accounts', () => {
  let admin: Awaited<ReturnType<typeof login>>['user']
  beforeEach(async () => {
    await seedDemo(db)
    admin = (await login(db, { login: 'admin', password: DEMO_PASSWORD }, null)).user
  })

  it('creates an account with a temporary password that must be changed', async () => {
    const { added: [created] } = await addStaff(db, admin, { people: [{ name: 'Бойко Ганна', login: 'boiko.h', role: 'nurse' }] })
    const { id, temporaryPassword } = created!
    const { user } = await login(db, { login: 'boiko.h', password: temporaryPassword! }, null)
    expect(user.mustChangePassword).toBe(true)
    await completeFirstLogin(db, id, { password: 'new-password', pin: '9876' })
    const after = await login(db, { login: 'boiko.h', password: 'new-password' }, null)
    expect(after.user.mustChangePassword).toBe(false)
    expect(after.user.hasPin).toBe(true)
    await expect(completeFirstLogin(db, id, { password: 'someone-else', pin: '1111' })).rejects.toMatchObject({ code: 'no_temporary_password' })
  })

  it('refuses a taken login and adds nobody', async () => {
    await expect(addStaff(db, admin, { people: [{ name: 'Хтось Новий', role: 'nurse' }, { name: 'Хтось', login: 'admin', role: 'nurse' }] }))
      .rejects.toMatchObject({ errors: [{ field: 'people.1.login', code: 'login_taken' }] })
    expect((await listStaff(db, admin)).some((p) => p.name === 'Хтось Новий')).toBe(false)
  })

  it('gives passwords and administrators only to a person who manages accounts, never to a key', async () => {
    const key = { ...admin, permissions: admin.permissions.filter((p) => p !== 'accounts.manage'), via: { keyId: 'key_1', keyName: 'Агент', patientData: false } }
    const r = await addStaff(db, key, { people: [{ name: 'Гнатюк Олег', role: 'doctor' }] })
    expect(r.added[0]).not.toHaveProperty('temporaryPassword')
    await expect(addStaff(db, key, { people: [{ name: 'Новий Адмін', role: 'admin' }] })).rejects.toMatchObject({ errors: [{ field: 'people.0.role' }] })
    const staff = await listStaff(db, key)
    expect(staff[0]).not.toHaveProperty('extraPermissions')
    expect((await listStaff(db, admin))[0]).toHaveProperty('lastSeenAt')
    const nurse = (await login(db, { login: 'petrenko.o', password: DEMO_PASSWORD }, null)).user
    await expect(listStaff(db, nurse)).rejects.toMatchObject({ code: 'forbidden' })
  })

  it('keeps at least one admin and never disables yourself', async () => {
    await expect(updateAccount(db, admin, admin.id, { role: 'nurse' })).rejects.toMatchObject({ code: 'last_admin' })
    await expect(updateAccount(db, admin, admin.id, { active: false })).rejects.toMatchObject({ code: 'self_disable' })
  })

  it('signs a disabled person out everywhere', async () => {
    const { token, user } = await login(db, { login: 'humeniuk.t', password: DEMO_PASSWORD }, null)
    await updateAccount(db, admin, user.id, { active: false })
    expect(await userForSession(db, token)).toBeNull()
    await expect(login(db, { login: 'humeniuk.t', password: DEMO_PASSWORD }, null)).rejects.toMatchObject({ code: 'invalid_credentials' })
  })

  it('resets a password, signs the person out everywhere and forces a change', async () => {
    const { token, user: nurse } = await login(db, { login: 'petrenko.o', password: DEMO_PASSWORD }, null)
    const { temporaryPassword } = await resetPassword(db, admin, nurse.id)
    expect(await userForSession(db, token)).toBeNull()
    expect((await login(db, { login: 'petrenko.o', password: temporaryPassword }, null)).user.mustChangePassword).toBe(true)
  })

  it('lets an invite be used up to its limit, and not after revoking', async () => {
    const { id, url } = await createInvite(db, admin, { role: 'nurse', expiresInDays: 7, maxUses: 1 }, 'https://ward.local')
    const token = url.slice('https://ward.local/invite/'.length)
    expect(await describeInvite(db, token)).toEqual({ role: 'nurse' })
    expect(await listInvites(db)).toHaveLength(1)
    const { token: session } = await acceptInvite(db, { token, name: 'Ткаченко Марія', login: 'tkachenko.m', password: 'long-enough', pin: '1111' }, null)
    expect((await userForSession(db, session))?.role).toBe('nurse')
    await expect(acceptInvite(db, { token, name: 'Ще хтось', login: 'other.p', password: 'long-enough', pin: '1111' }, null)).rejects.toMatchObject({ code: 'invite_invalid' })
    expect(await listInvites(db)).toHaveLength(0)

    const second = await createInvite(db, admin, { role: 'doctor', expiresInDays: 7, maxUses: null }, 'https://ward.local')
    await revokeInvite(db, admin, second.id)
    await expect(describeInvite(db, second.url.split('/').pop()!)).rejects.toMatchObject({ code: 'invite_invalid' })
    expect(id).toMatch(/^inv_/)
  })
})
