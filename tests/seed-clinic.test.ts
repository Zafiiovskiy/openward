import { describe, expect, it } from 'vitest'
import { localDate } from '#shared/utils/dates'
import { seedClinicDemo } from '../server/db/seed-clinic'
import { journalForDay } from '../server/services/administrations'
import { login } from '../server/services/auth'
import { requirePin } from '../server/services/pins'
import { stationUsers } from '../server/services/users'
import { listPatients } from '../server/services/patients'
import { listStock } from '../server/services/stock'
import { freshDb } from './helpers'

describe('the clinic demo', () => {
  it('builds a small children’s oncology ward through the services, with passwords from outside', async () => {
    const db = await freshDb()
    const now = new Date()
    now.setHours(12, 0, 0, 0)
    await seedClinicDemo(db, { people: 'test-people-pass', admin: 'test-admin-pass' }, now, 'Тестовий Завідувач')
    expect((await login(db, { login: 'starsha', password: 'test-people-pass' }, null)).user.role).toBe('head_nurse')
    expect((await login(db, { login: 'zaviduvach', password: 'test-people-pass' }, null)).user).toMatchObject({ role: 'head_of_ward', name: 'Тестовий Завідувач' })
    expect((await login(db, { login: 'admin', password: 'test-admin-pass' }, null)).user.role).toBe('admin')
    await expect(login(db, { login: 'admin', password: 'test-people-pass' }, null)).rejects.toMatchObject({ code: 'invalid_credentials' })
    expect((await stationUsers(db)).map((p) => p.name).sort()).toEqual(['Адміністратор демо', 'Коваль Наталія Іванівна', 'Тестовий Завідувач'])
    await expect(requirePin(db, (await login(db, { login: 'admin', password: 'test-admin-pass' }, null)).user.id as never, '1111')).resolves.toBeUndefined()
    const patients = await listPatients(db, 'in')
    expect(patients).toHaveLength(7)
    expect(patients.filter((p) => p.status?.key === 'isolation')).toHaveLength(1)
    expect(patients.every((p) => p.stayFields['attending_doctor'])).toBe(true)
    expect((await listStock(db)).length).toBe(10)
    expect((await journalForDay(db, { id: 'usr_reader', permissions: [] }, localDate(now))).length).toBeGreaterThan(0)
  })
})
