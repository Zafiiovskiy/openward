import { beforeEach, describe, expect, it } from 'vitest'
import type { Db } from '../server/db/client'
import { DEMO_PASSWORD, seedDemo } from '../server/db/seed'
import { updateAccount } from '../server/services/accounts'
import { login } from '../server/services/auth'
import { currentContext, runAs } from '../server/services/context'
import { createKey, listKeys, revokeKey, userForKey } from '../server/services/keys'
import { setPreferences } from '../server/services/preferences'
import { createSession, userForSession } from '../server/services/sessions'
import { setSecurity } from '../server/services/settings'
import { createRoom } from '../server/services/ward'
import { createKeyInput } from '#shared/schemas/keys'
import { freshDb } from './helpers'

describe('API keys', () => {
  let db: Db
  let admin: Awaited<ReturnType<typeof login>>['user']
  let nurse: Awaited<ReturnType<typeof login>>['user']
  beforeEach(async () => {
    db = await freshDb()
    await seedDemo(db)
    admin = (await login(db, { login: 'admin', password: DEMO_PASSWORD }, null)).user
    nurse = (await login(db, { login: 'petrenko.o', password: DEMO_PASSWORD }, null)).user
  })

  it('acts as its owner with only the key’s permissions, and stops when revoked', async () => {
    const { id, token } = await createKey(db, admin, { name: 'Налаштування', permissions: ['settings.manage', 'fields.manage', 'stock.view'], patientData: false, expiresInDays: 90 })
    expect(token).toMatch(/^ow_/)
    const user = await userForKey(db, token)
    expect(user).toMatchObject({ id: admin.id, via: { keyName: 'Налаштування', patientData: false } })
    expect(user!.permissions.sort()).toEqual(['fields.manage', 'settings.manage', 'stock.view'])
    expect((await listKeys(db))[0]).toMatchObject({ name: 'Налаштування', prefix: token.slice(0, 10), revoked: false })
    expect(JSON.stringify(await db.selectFrom('api_keys').selectAll().execute())).not.toContain(token)
    await revokeKey(db, admin, id)
    expect(await userForKey(db, token)).toBeNull()
    expect(await userForKey(db, 'ow_wrong')).toBeNull()
  })

  it('never gives a key more than its owner has, nor patients’ data unless marked', async () => {
    await expect(createKey(db, nurse, { name: 'x', permissions: ['settings.manage'], patientData: false, expiresInDays: 30 })).rejects.toMatchObject({ code: 'forbidden' })
    expect(createKeyInput.safeParse({ name: 'x', permissions: ['patients.view'], patientData: false }).success).toBe(false)
    expect(createKeyInput.safeParse({ name: 'x', permissions: ['config.delete'], patientData: false }).success).toBe(false)
    expect(createKeyInput.safeParse({ name: 'x', permissions: ['administrations.write'], patientData: false }).success).toBe(false)
    // Deliveries and counts may come from a key, when its person ticks them: signed by the key, no PIN.
    expect(createKeyInput.safeParse({ name: 'x', permissions: ['stock.receive', 'stock.recount'], patientData: false }).success).toBe(true)
    const { token } = await createKey(db, admin, { name: 'DHIS', permissions: ['patients.view', 'reports.run'], patientData: true, expiresInDays: null })
    expect((await userForKey(db, token))!.permissions.sort()).toEqual(['patients.view', 'reports.run'])
  })

  it('records in the audit log which key made a change, and answers in its person’s language', async () => {
    await setPreferences(db, admin, { locale: 'en' })
    const { token } = await createKey(db, admin, { name: 'Агент', permissions: ['settings.manage'], patientData: false, expiresInDays: 30 })
    const user = (await userForKey(db, token))!
    const locale = await runAs(db, user, async () => {
      await createRoom(db, user, { name: 'Палата 520', kind: 'ward_room', beds: 1 })
      return currentContext().locale
    })
    expect(locale).toBe('en')
    expect(await runAs(db, null, () => currentContext())).toEqual({ locale: 'uk' })
    const entry = await db.selectFrom('audit_log').select(['user_id', 'data']).where('object', '=', 'room').orderBy('id', 'desc').executeTakeFirstOrThrow()
    expect(entry.user_id).toBe(admin.id)
    expect(JSON.parse(entry.data)).toMatchObject({ viaKeyName: 'Агент' })
  })

  it('stops at its expiry and when its person is disabled, and loses what its person loses', async () => {
    const { token } = await createKey(db, nurse, { name: 'Склад', permissions: ['stock.view', 'stock.receive'], patientData: false, expiresInDays: 30 })
    expect(await userForKey(db, token, new Date(Date.now() + 31 * 86_400_000))).toBeNull()

    const extra = await createKey(db, admin, { name: 'Звіти', permissions: ['reports.run'], patientData: true, expiresInDays: null })
    await updateAccount(db, admin, nurse.id, { extraPermissions: ['reports.run'] })
    nurse = (await login(db, { login: 'petrenko.o', password: DEMO_PASSWORD }, null)).user
    const own = await createKey(db, nurse, { name: 'Звіти медсестри', permissions: ['reports.run'], patientData: true, expiresInDays: null })
    expect((await userForKey(db, own.token))!.permissions).toEqual(['reports.run'])
    await updateAccount(db, admin, nurse.id, { extraPermissions: [] })
    expect((await userForKey(db, own.token))!.permissions).toEqual([])

    await updateAccount(db, admin, nurse.id, { active: false })
    expect(await userForKey(db, token)).toBeNull()
    expect(await userForKey(db, extra.token)).not.toBeNull()
  })

  it('gives a key’s person the same PIN length as their session, by the ward’s setting', async () => {
    await setSecurity(db, admin, { lockAfterMinutes: 10, pinLength: 6 })
    const { token } = await createKey(db, nurse, { name: 'Склад', permissions: ['stock.view'], patientData: false, expiresInDays: 30 })
    const viaKey = (await userForKey(db, token))!
    const viaSession = (await userForSession(db, await createSession(db, nurse.id, null)))!
    expect({ pinLength: viaKey.pinLength, pinOutdated: viaKey.pinOutdated }).toEqual({ pinLength: viaSession.pinLength, pinOutdated: viaSession.pinOutdated })
    expect(viaKey).toMatchObject({ hasPin: true, pinLength: 4, pinOutdated: true })
  })
})
