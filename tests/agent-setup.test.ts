import { beforeEach, describe, expect, it } from 'vitest'
import { validateFields, formatValue } from '#shared/fields/engine'
import { createFieldInput } from '#shared/schemas/fields'
import type { Db } from '../server/db/client'
import { DEMO_PASSWORD, seedDemo } from '../server/db/seed'
import { login } from '../server/services/auth'
import { updateAccount } from '../server/services/accounts'
import { createField, listFieldDefs } from '../server/services/fields'
import { changeStatus, getPatient, listPatients } from '../server/services/patients'
import { listStatuses, reorderStatuses } from '../server/services/statuses'
import { applyTemplate, templateDetail } from '../server/services/templates'
import { freshDb } from './helpers'

describe('what the setup agent asked for', () => {
  let db: Db
  let admin: Awaited<ReturnType<typeof login>>['user']
  beforeEach(async () => {
    db = await freshDb()
    await seedDemo(db)
    admin = (await login(db, { login: 'admin', password: DEMO_PASSWORD }, null)).user
  })

  it('records when a status really changed, not before admission or in the future', async () => {
    const stay = (await listPatients(db, 'in')).find((p) => p.status?.key === 'treatment')!
    const admitted = Date.parse(stay.admittedAt!)
    await expect(changeStatus(db, admin, stay.admissionId!, 'isolation', new Date(), new Date(admitted - 3600_000).toISOString())).rejects.toMatchObject({ code: 'before_admission' })
    await expect(changeStatus(db, admin, stay.admissionId!, 'isolation', new Date(), new Date(Date.now() + 3600_000).toISOString())).rejects.toMatchObject({ code: 'future' })
    const at = new Date(admitted + 3600_000).toISOString()
    await changeStatus(db, admin, stay.admissionId!, 'isolation', new Date(), at)
    expect((await getPatient(db, stay.id)).events.find((e) => e.text === 'Ізоляція')?.at).toBe(at)
  })

  it('reorders statuses', async () => {
    const ids = (await listStatuses(db)).filter((s) => !s.archived).map((s) => s.id as string).reverse()
    await reorderStatuses(db, admin, ids)
    expect((await listStatuses(db)).filter((s) => !s.archived).map((s) => s.id)).toEqual(ids)
  })

  it('shows a template in full, and a dry run changes nothing', async () => {
    const detail = templateDetail('peds_onco')
    expect(detail.fields.find((f) => f.key === 'attending_doctor')).toMatchObject({ type: 'staff', askOnAdmit: true })
    const before = (await listFieldDefs(db)).length
    const plan = await applyTemplate(db, admin, 'peds_onco', { dryRun: true })
    expect(plan).toMatchObject({ dryRun: true })
    expect((await listFieldDefs(db)).length).toBe(before)
  })

  it('offers the ward’s doctors in a staff field, and keeps a stored name readable after they leave', async () => {
    await createField(db, admin, createFieldInput.parse({ object: 'admission', key: 'doctor_test', label: 'Лікар', type: 'staff', section: 'Лікування', rules: { roles: ['doctor'] } }))
    const def = (await listFieldDefs(db, 'admission')).find((d) => d.key === 'doctor_test')!
    const doctors = await db.selectFrom('users').select(['id', 'name']).where('role', '=', 'doctor').execute()
    const nurse = await db.selectFrom('users').select('id').where('role', '=', 'nurse').executeTakeFirstOrThrow()
    expect(def.options.filter((o) => !o.archived).map((o) => o.value).sort()).toEqual(doctors.map((d) => d.id).sort())
    const doctor = doctors[0]!
    expect(validateFields([def], { doctor_test: doctor.id }).errors).toEqual([])
    expect(validateFields([def], { doctor_test: nurse.id }).errors[0]).toMatchObject({ code: 'option' })
    expect(formatValue(def, { doctor_test: doctor.id })).toBe(doctor.name)
    await updateAccount(db, admin, doctor.id, { active: false })
    const later = (await listFieldDefs(db, 'admission')).find((d) => d.key === 'doctor_test')!
    expect(later.options.find((o) => o.value === doctor.id)?.archived).toBe(true)
    expect(validateFields([later], { doctor_test: doctor.id }, { previous: { doctor_test: doctor.id } }).errors).toEqual([])
    expect(formatValue(later, { doctor_test: doctor.id })).toBe(doctor.name)
  })
})
