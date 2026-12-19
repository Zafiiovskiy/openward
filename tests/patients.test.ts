import { beforeEach, describe, expect, it } from 'vitest'
import { localDate } from '#shared/utils/dates'
import type { Db } from '../server/db/client'
import { DEMO_PASSWORD, seedDemo } from '../server/db/seed'
import { login } from '../server/services/auth'
import { getBoard } from '../server/services/board'
import { admit, discharge, findByHistory, freeBeds, getPatient, listPatients, transfer, updatePatient, updateStay } from '../server/services/patients'
import { freshDb } from './helpers'

describe('patients', () => {
  let db: Db
  let nurse: Awaited<ReturnType<typeof login>>['user']
  const today = localDate()
  const person = { lastName: 'Вигаданий', firstName: 'Тестовий', patronymic: null, birthDate: '2018-05-01' }

  beforeEach(async () => {
    db = await freshDb()
    await seedDemo(db)
    nurse = (await login(db, { login: 'petrenko.o', password: DEMO_PASSWORD }, null)).user
  })

  it('admits to a free bed and the board shows it', async () => {
    const [bed] = await freeBeds(db)
    const result = await admit(db, nurse, { ...person, bedId: bed!.id, historyNo: 'T-1', isolation: false })
    expect(result.message).toBe(`Прийнято: Вигаданий Т., ${bed!.label}`)
    const board = await getBoard(db, today)
    const shown = board.rooms.flatMap((r) => r.beds).find((b) => b.id === bed!.id)
    expect(shown?.patient?.historyNo).toBe('T-1')
    expect((await freeBeds(db)).some((b) => b.id === bed!.id)).toBe(false)
  })

  it('refuses a taken bed and someone already on the ward', async () => {
    const taken = await db.selectFrom('admissions').innerJoin('patients', 'patients.id', 'admissions.patient_id')
      .select(['admissions.bed_id', 'patients.history_no']).where('discharged_at', 'is', null).executeTakeFirstOrThrow()
    await expect(admit(db, nurse, { ...person, bedId: taken.bed_id, historyNo: 'T-2', isolation: false })).rejects.toMatchObject({ code: 'bed_taken', field: 'bedId' })
    const [free] = await freeBeds(db)
    await expect(admit(db, nurse, { ...person, bedId: free!.id, historyNo: taken.history_no, isolation: false })).rejects.toMatchObject({ code: 'already_admitted', field: 'historyNo' })
  })

  it('transfers, discharges and re-admits by history number, keeping the path', async () => {
    const [a, b] = await freeBeds(db)
    const { patientId, admissionId } = await admit(db, nurse, { ...person, bedId: a!.id, historyNo: 'T-3', isolation: false })
    await transfer(db, nurse, admissionId, b!.id)
    await expect(transfer(db, nurse, admissionId, b!.id)).rejects.toMatchObject({ code: 'same_bed' })
    await discharge(db, nurse, admissionId)
    await expect(discharge(db, nurse, admissionId)).rejects.toMatchObject({ code: 'not_admitted' })
    expect((await listPatients(db, 'out', today)).map((p) => p.id)).toContain(patientId)

    expect(await findByHistory(db, 'T-3')).toMatchObject({ lastName: 'Вигаданий', bed: null })
    const again = await admit(db, nurse, { ...person, firstName: 'Змінений', bedId: a!.id, historyNo: 'T-3', isolation: false })
    expect(again.patientId).toBe(patientId)

    const detail = await getPatient(db, patientId, today)
    expect(detail.firstName).toBe('Змінений')
    expect(detail.events.map((e) => e.text)).toEqual([`Прийнято: ${a!.label}`, `Переведено: ${b!.label}`, 'Виписано', `Прийнято: ${a!.label}`])
    expect(detail.changes.some((c) => c.text === 'Ім’я: Тестовий → Змінений')).toBe(true)
    await expect(db.deleteFrom('transfers').execute()).rejects.toThrow(/append-only/)
  })

  it('records edits to the person and the stay', async () => {
    const [bed] = await freeBeds(db)
    const { patientId, admissionId } = await admit(db, nurse, { ...person, bedId: bed!.id, historyNo: 'T-4', isolation: false })
    await updatePatient(db, nurse, patientId, { ...person, birthDate: '2018-06-01' })
    await updateStay(db, nurse, admissionId, { plannedDischargeOn: today, isolation: true })
    const detail = await getPatient(db, patientId, today)
    expect(detail.stay).toMatchObject({ isolation: true, plannedDischargeOn: today, state: 'isolation' })
    expect(detail.changes.map((c) => c.text)).toEqual(expect.arrayContaining(['Дата народження: 01.05.2018 → 01.06.2018', 'Ізоляція: ні → так']))
    const row = (await listPatients(db, 'in', today)).find((p) => p.id === patientId)
    expect(row?.state).toBe('isolation')
  })
})
