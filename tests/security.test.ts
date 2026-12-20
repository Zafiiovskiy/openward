import { beforeEach, describe, expect, it } from 'vitest'
import { localDate } from '#shared/utils/dates'
import type { Db } from '../server/db/client'
import { DEMO_PASSWORD, seedDemo } from '../server/db/seed'
import { addStaff, listStaff } from '../server/services/accounts'
import { listAudit } from '../server/services/audit'
import { login, switchUser } from '../server/services/auth'
import { changePin } from '../server/services/pins'
import { createSession, lockSession, userForSession } from '../server/services/sessions'
import { setupFirstAdmin } from '../server/services/setup'
import { stationUsers } from '../server/services/users'
import { getWard } from '../server/services/ward'
import { freeBeds } from '../server/services/beds'
import { admit } from '../server/services/patients'
import { getSecurity, securityOverview, setSecurity } from '../server/services/settings'
import { createDrug, getDrug, setOpeningStock } from '../server/services/stock'
import { freshDb } from './helpers'

describe('the shared station', () => {
  let db: Db
  let admin: Awaited<ReturnType<typeof login>>['user']
  beforeEach(async () => {
    db = await freshDb()
    await seedDemo(db)
    admin = (await login(db, { login: 'admin', password: DEMO_PASSWORD }, null)).user
  })

  it('locks a session left idle longer than the ward’s lock time, and only a PIN opens it', async () => {
    await setSecurity(db, admin, { lockAfterMinutes: 10, pinLength: 4 })
    const start = new Date()
    const token = await createSession(db, admin.id as never, null, start)
    expect((await userForSession(db, token, new Date(start.getTime() + 9 * 60_000)))?.locked).toBeUndefined()
    expect((await userForSession(db, token, new Date(start.getTime() + 21 * 60_000)))?.locked).toBe(true)
    // Activity after the lock doesn't open it.
    expect((await userForSession(db, token, new Date(start.getTime() + 22 * 60_000)))?.locked).toBe(true)
    const nurse = (await stationUsers(db)).find((p) => p.name.startsWith('Гуменюк'))!
    const { token: next } = await switchUser(db, { userId: nurse.id, pin: '2345' }, null)
    expect((await userForSession(db, next))?.locked).toBeUndefined()
  })

  it('never locks with 0 minutes, and locks at once on request', async () => {
    await setSecurity(db, admin, { lockAfterMinutes: 0, pinLength: 4 })
    const start = new Date()
    const token = await createSession(db, admin.id as never, null, start)
    expect((await userForSession(db, token, new Date(start.getTime() + 5 * 3600_000)))?.locked).toBeUndefined()
    await lockSession(db, token)
    expect((await userForSession(db, token, new Date(start.getTime() + 5 * 3600_000)))?.locked).toBe(true)
  })

  it('moves to 6-digit PINs without locking anyone out', async () => {
    await setSecurity(db, admin, { lockAfterMinutes: 10, pinLength: 6 })
    expect((await securityOverview(db)).people.otherLength).toBeGreaterThan(0)
    const nurse = (await stationUsers(db)).find((p) => p.name.startsWith('Гуменюк'))!
    expect(nurse.pinLength).toBe(4)
    const { user } = await switchUser(db, { userId: nurse.id, pin: '2345' }, null)
    expect(user.pinOutdated).toBe(true)
    await expect(changePin(db, nurse.id as never, { pin: '1111', currentPin: '2345' })).rejects.toMatchObject({ code: 'pin_length', field: 'pin' })
    await expect(changePin(db, nurse.id as never, { pin: '135790' })).rejects.toMatchObject({ code: 'invalid_pin', field: 'currentPin' })
    await changePin(db, nurse.id as never, { pin: '135790', currentPin: '2345' })
    expect((await stationUsers(db)).find((p) => p.id === nurse.id)?.pinLength).toBe(6)
    const { user: after } = await switchUser(db, { userId: nurse.id, pin: '135790' }, null)
    expect(after.pinOutdated).toBe(false)
    expect(await getSecurity(db)).toEqual({ lockAfterMinutes: 10, pinLength: 6 })
  })
})

describe('a fresh install', () => {
  it('has a ward to set up as soon as the first administrator exists', async () => {
    const db = await freshDb()
    await setupFirstAdmin(db, { name: 'Адмін Тестовий', login: 'admin', password: 'clean-setup-1', template: 'base' }, null)
    expect((await getWard(db)).name).toBe('Відділення')
  })
})

describe('setting a ward up through the API', () => {
  let db: Db
  let admin: Awaited<ReturnType<typeof login>>['user']
  beforeEach(async () => {
    db = await freshDb()
    await seedDemo(db)
    admin = (await login(db, { login: 'admin', password: DEMO_PASSWORD }, null)).user
  })

  it('adds staff without passwords, makes logins from names, and skips people already there', async () => {
    const key = { ...admin, permissions: admin.permissions.filter((p) => p !== 'accounts.manage'), via: { keyId: 'key_1', keyName: 'Агент', patientData: false } }
    const r = await addStaff(db, key, { people: [{ name: 'Бондаренко Ірина Петрівна', role: 'nurse' }, { name: 'Петренко Олена Василівна', role: 'nurse' }, { name: 'Бондаренко Іван', role: 'doctor' }] })
    expect(r.added.map((p) => p.login)).toEqual(['bondarenko.i', 'bondarenko.i2'])
    expect(r.skipped).toEqual([{ name: 'Петренко Олена Василівна', reason: 'вже є в персоналі' }])
    const row = (await listStaff(db, admin)).find((a) => a.login === 'bondarenko.i')!
    expect(row).toMatchObject({ hasPassword: false, hasPin: false, mustChangePassword: true })
    await expect(login(db, { login: 'bondarenko.i', password: '' }, null)).rejects.toMatchObject({ code: 'invalid_credentials' })
  })

  it('records opening stock once, batch by batch, as the shelf’s first batches', async () => {
    const { id } = await createDrug(db, admin, { name: 'Цефтриаксон', unit: 'фл.', minStock: 10, fields: {} })
    await setOpeningStock(db, admin, { drugId: id, batches: [{ quantity: 12, expiresOn: '2027-08', batch: 'A1' }, { quantity: 5, expiresOn: '2027-03', batch: null }] })
    const d = await getDrug(db, id)
    expect(d.stock).toBe(17)
    expect(d.batches.map((b) => b.expiresOn)).toEqual(['2027-03', '2027-08'])
    await expect(setOpeningStock(db, admin, { drugId: id, batches: [{ quantity: 1, expiresOn: null, batch: null }] })).rejects.toMatchObject({ code: 'has_history' })
  })

  it('admits a patient who came before the ward started using OpenWard, but not in the future', async () => {
    const bed = (await freeBeds(db))[0]!
    // Fill the demo's required fields as a patient already on the ward has them.
    const other = await db.selectFrom('admissions').innerJoin('patients', 'patients.id', 'admissions.patient_id').select(['admissions.fields as stay', 'patients.fields as patient']).executeTakeFirstOrThrow()
    const base = { bedId: bed.id, historyNo: '9001', lastName: 'Тестова', firstName: 'Анна', fields: JSON.parse(other.patient) as Record<string, unknown>, stayFields: JSON.parse(other.stay) as Record<string, unknown> }
    await expect(admit(db, admin, { ...base, admittedAt: new Date(Date.now() + 3600_000).toISOString() })).rejects.toMatchObject({ code: 'future' })
    const { admissionId } = await admit(db, admin, { ...base, admittedAt: '2026-12-01T09:30:00+02:00' })
    const row = await db.selectFrom('admissions').select('admitted_at').where('id', '=', admissionId).executeTakeFirstOrThrow()
    expect(row.admitted_at).toBe('2026-12-01T07:30:00.000Z')
  })

  it('shows the day’s actions in words, with the record’s name and page', async () => {
    const { id } = await createDrug(db, admin, { name: 'Цефтриаксон', unit: 'фл.', minStock: 10, fields: {} })
    const rows = await listAudit(db, admin, { date: localDate() })
    expect(rows[0]).toMatchObject({ who: 'Мазур Віктор', text: 'Новий препарат', target: 'Цефтриаксон', link: `/stock/${id}`, kind: 'stock' })
    expect((await listAudit(db, admin, { date: localDate(), kind: 'people' })).every((r) => r.kind === 'people')).toBe(true)
  })
})
