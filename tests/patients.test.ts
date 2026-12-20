import { beforeEach, describe, expect, it } from 'vitest'
import type { Db } from '../server/db/client'
import { DEMO_PASSWORD, seedDemo } from '../server/db/seed'
import { login } from '../server/services/auth'
import { getBoard } from '../server/services/board'
import { freeBeds } from '../server/services/beds'
import { admit, changeStatus, findByHistory, findPatients, getPatient, listPatients, transfer, transferOptions, updatePatient, updateStay } from '../server/services/patients'
import { freshDb } from './helpers'

describe('patients', () => {
  let db: Db
  let nurse: Awaited<ReturnType<typeof login>>['user']
  const person = { lastName: 'Вигаданий', firstName: 'Тестовий', fields: { birth_date: '2018-05-01' }, stayFields: { diagnosis: 'nbl' } }

  beforeEach(async () => {
    db = await freshDb()
    await seedDemo(db)
    nurse = (await login(db, { login: 'petrenko.o', password: DEMO_PASSWORD }, null)).user
  })

  it('admits to a free bed in the starting status and the board shows it', async () => {
    const [bed] = await freeBeds(db)
    const result = await admit(db, nurse, { ...person, bedId: bed!.id, historyNo: 'T-1' })
    expect(result.message).toBe(`Прийнято: Вигаданий Т., ${bed!.label}`)
    const shown = (await getBoard(db)).rooms.flatMap((r) => r.beds).find((b) => b.id === bed!.id)
    expect(shown).toMatchObject({ state: 'occupied', patient: { historyNo: 'T-1' }, status: { key: 'treatment' } })
  })

  it('checks the clinic fields on admission, with the reason for conditional ones', async () => {
    const [bed] = await freeBeds(db)
    await expect(admit(db, nurse, { ...person, stayFields: {}, bedId: bed!.id, historyNo: 'T-2' })).rejects.toMatchObject({ errors: [{ field: 'stayFields.diagnosis', code: 'required' }] })
    await expect(admit(db, nurse, { ...person, stayFields: { diagnosis: 'all' }, bedId: bed!.id, historyNo: 'T-2' }))
      .rejects.toMatchObject({ errors: [{ field: 'stayFields.protocol', code: 'required_when', because: 'Діагноз: ГЛЛ, гострий лімфобластний лейкоз або ГМЛ, гострий мієлоїдний лейкоз' }] })
    await expect(admit(db, nurse, { ...person, fields: { birth_date: '2999-01-01' }, bedId: bed!.id, historyNo: 'T-2' })).rejects.toMatchObject({ errors: [{ field: 'fields.birth_date', code: 'future' }] })
  })

  it('never drops a value silently: unknown keys are refused, values not stored come back in ignored', async () => {
    const [bed] = await freeBeds(db)
    // Every problem at once, patient and stay fields together; a wrong choice lists the allowed ones.
    await expect(admit(db, nurse, { ...person, fields: { ...person.fields, wieght: 20 }, stayFields: { diagnosis: 'zzz' }, bedId: bed!.id, historyNo: 'T-9' }))
      .rejects.toMatchObject({ errors: [{ field: 'fields.wieght', code: 'unknown_field' }, { field: 'stayFields.diagnosis', code: 'option', allowed: expect.arrayContaining([{ value: 'nbl', label: expect.any(String) }]) }] })
    // A protocol for a diagnosis that hides it is not stored, and the reply says so.
    const admitted = await admit(db, nurse, { ...person, stayFields: { diagnosis: 'nbl', protocol: 'x' }, bedId: bed!.id, historyNo: 'T-9' })
    expect(admitted.ignored).toEqual([{ field: 'stayFields.protocol', code: 'hidden', message: expect.stringContaining('не збережено') }])
    const saved = await updateStay(db, nurse, admitted.admissionId, { fields: { protocol: 'y' } })
    expect(saved.ignored).toMatchObject([{ field: 'fields.protocol', code: 'hidden' }])
    expect(saved.fields).toMatchObject({ diagnosis: 'nbl', protocol: null })
    await expect(updatePatient(db, nurse, admitted.patientId, { fields: { wieght: 1 } })).rejects.toMatchObject({ errors: [{ code: 'unknown_field' }] })
  })

  it('a status change refuses archived statuses and says where the stay can go', async () => {
    const [bed] = await freeBeds(db)
    const { admissionId } = await admit(db, nurse, { ...person, bedId: bed!.id, historyNo: 'T-8' })
    await expect(changeStatus(db, nurse, admissionId, 'treatment')).rejects.toMatchObject({ code: 'transition_not_allowed', message: expect.stringContaining('Можна:') })
    const moved = await changeStatus(db, nurse, admissionId, 'isolation')
    expect(moved).toMatchObject({ status: 'isolation', endsStay: false, next: expect.any(Array) })
  })

  it('swaps two patients in one step, and warns when isolation ends up shared', async () => {
    const board = await getBoard(db)
    const taken = board.rooms.flatMap((r) => r.beds.map((b) => ({ ...b, room: r }))).filter((b) => b.admissionId)
    const [a, b] = [taken.find((x) => x.room.kind === 'box')!, taken.find((x) => x.room.kind === 'ward_room')!]
    const options = await transferOptions(db, a.admissionId!)
    expect(options.swappable.map((o) => o.bed.id)).toContain(b.id)
    expect([...options.free, ...options.swappable.map((o) => o.bed)].some((x) => x.id === a.id)).toBe(false)
    expect(options.free.map((x) => x.id)).toEqual((await freeBeds(db)).map((x) => x.id))
    await expect(transfer(db, nurse, a.admissionId!, b.id)).rejects.toMatchObject({ code: 'bed_taken', message: expect.stringContaining(b.patient!.shortName) })
    const r = await transfer(db, nurse, a.admissionId!, b.id, { swap: true })
    expect(r).toMatchObject({ admissionId: a.admissionId, bed: { id: b.id }, swapped: { admissionId: b.admissionId, bed: { id: a.id } } })
    const after = (await getBoard(db)).rooms.flatMap((x) => x.beds)
    expect(after.find((x) => x.id === b.id)?.admissionId).toBe(a.admissionId)
    expect(after.find((x) => x.id === a.id)?.admissionId).toBe(b.admissionId)
    if (a.state === 'isolation') expect(r.warnings.length).toBeGreaterThan(0)
  })

  it('says which values went with a field that is now hidden, and finds people by room', async () => {
    const [bed] = await freeBeds(db)
    const { admissionId, patientId } = await admit(db, nurse, { ...person, stayFields: { diagnosis: 'all', protocol: 'all_ic_bfm_2009' }, bedId: bed!.id, historyNo: 'T-7' })
    const r = await updateStay(db, nurse, admissionId, { fields: { diagnosis: 'nbl' } })
    expect(r.cleared).toMatchObject([{ field: 'fields.protocol', code: 'hidden' }])
    const found = await findPatients(db, { q: bed!.code.split('-')[0]! })
    expect(found.some((f) => f.id === patientId)).toBe(true)
  })

  it('refuses a taken bed and someone already on the ward', async () => {
    const taken = await db.selectFrom('admissions').innerJoin('patients', 'patients.id', 'admissions.patient_id')
      .select(['admissions.bed_id', 'patients.history_no']).where('discharged_at', 'is', null).executeTakeFirstOrThrow()
    await expect(admit(db, nurse, { ...person, bedId: taken.bed_id, historyNo: 'T-3' })).rejects.toMatchObject({ code: 'bed_taken', field: 'bedId' })
    const [free] = await freeBeds(db)
    const refused = await admit(db, nurse, { ...person, bedId: free!.id, historyNo: taken.history_no }).catch((e: Error) => e)
    expect(refused).toMatchObject({ code: 'already_admitted', field: 'historyNo' })
    // The admission form says it as soon as the number is typed, in the same words.
    expect((await findByHistory(db, taken.history_no)).alreadyIn).toBe(refused.message)
  })

  it('moves through statuses only along allowed steps; an ending status discharges', async () => {
    const [bed] = await freeBeds(db)
    const { admissionId, patientId } = await admit(db, nurse, { ...person, bedId: bed!.id, historyNo: 'T-4' })
    await changeStatus(db, nurse, admissionId, 'leaving')
    await expect(changeStatus(db, nurse, admissionId, 'isolation')).rejects.toMatchObject({ code: 'transition_not_allowed' })
    const done = await changeStatus(db, nurse, admissionId, 'discharged')
    expect(done.message).toBe('Виписано: Вигаданий Т.')
    expect((await freeBeds(db)).some((b) => b.id === bed!.id)).toBe(true)
    expect((await listPatients(db, 'out')).find((p) => p.id === patientId)?.status?.key).toBe('discharged')
    await expect(changeStatus(db, nurse, admissionId, 'treatment')).rejects.toMatchObject({ code: 'not_admitted' })
  })

  it('transfers and re-admits by history number, keeping the path and the changes', async () => {
    const [a, b] = await freeBeds(db)
    const { patientId, admissionId } = await admit(db, nurse, { ...person, bedId: a!.id, historyNo: 'T-5' })
    await transfer(db, nurse, admissionId, b!.id)
    await expect(transfer(db, nurse, admissionId, b!.id)).rejects.toMatchObject({ code: 'same_bed' })
    await changeStatus(db, nurse, admissionId, 'discharged')

    expect(await findByHistory(db, 'T-5')).toMatchObject({ patient: { lastName: 'Вигаданий', bed: null, fields: { birth_date: '2018-05-01' } }, alreadyIn: null })
    const again = await admit(db, nurse, { ...person, firstName: 'Змінений', bedId: a!.id, historyNo: 'T-5' })
    expect(again.patientId).toBe(patientId)

    const detail = await getPatient(db, patientId)
    expect(detail.firstName).toBe('Змінений')
    expect(detail.stay).toMatchObject({ days: 0 })
    await updatePatient(db, nurse, patientId, { fields: { patronymic: 'Петрович' } })
    expect((await getPatient(db, patientId)).fullName).toBe('Вигаданий Змінений Петрович')
    expect(detail.events.map((e) => e.text)).toEqual([`Прийнято: ${a!.label}`, `Переведено: ${b!.label}`, 'Виписано', `Прийнято: ${a!.label}`])
    expect(detail.changes.some((c) => c.text === 'Ім’я: Тестовий → Змінений')).toBe(true)
    expect(detail.stay?.next.map((s) => s.key)).toEqual(['isolation', 'leaving', 'discharged', 'transferred_out'])
  })

  it('saves one section of fields at a time and words the changes with field labels', async () => {
    const [bed] = await freeBeds(db)
    const { patientId, admissionId } = await admit(db, nurse, { ...person, bedId: bed!.id, historyNo: 'T-6' })
    await updatePatient(db, nurse, patientId, { fields: { birth_date: '2018-06-01' } })
    await updateStay(db, nurse, admissionId, { fields: { weight: '27,4', central_line: true } })
    await expect(updateStay(db, nurse, admissionId, { fields: { weight: 900 } })).rejects.toMatchObject({ errors: [{ field: 'fields.weight', code: 'max' }] })
    const detail = await getPatient(db, patientId)
    expect(detail.fields['birth_date']).toBe('2018-06-01')
    expect(detail.stay?.fields).toMatchObject({ diagnosis: 'nbl', weight: 27.4, central_line: true })
    expect(detail.changes.map((c) => c.text)).toEqual(expect.arrayContaining(['Дата народження: 01.05.2018 → 01.06.2018', 'Вага: — → 27,4 кг', 'Центральний катетер: — → так']))
  })
})
