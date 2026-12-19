import { beforeEach, describe, expect, it } from 'vitest'
import { localDate } from '#shared/utils/dates'
import type { Db } from '../server/db/client'
import { DEMO_PASSWORD, seedDemo } from '../server/db/seed'
import { correctAdministration, journalForDay, recordWriteOff } from '../server/services/administrations'
import { login } from '../server/services/auth'
import { freshDb } from './helpers'

describe('controlled drugs need a witness', () => {
  let db: Db
  let nurse: Awaited<ReturnType<typeof login>>['user']
  let other: Awaited<ReturnType<typeof login>>['user']
  let doctor: Awaited<ReturnType<typeof login>>['user']
  let morphine: string
  let admissionId: string
  const now = new Date()
  beforeEach(async () => {
    db = await freshDb()
    await seedDemo(db, now, { history: false })
    nurse = (await login(db, { login: 'petrenko.o', password: DEMO_PASSWORD }, null)).user
    other = (await login(db, { login: 'humeniuk.t', password: DEMO_PASSWORD }, null)).user
    doctor = (await login(db, { login: 'hnatyshyn.r', password: DEMO_PASSWORD }, null)).user
    morphine = (await db.selectFrom('drugs').select('id').where('controlled', '=', 1).executeTakeFirstOrThrow()).id
    admissionId = (await db.selectFrom('admissions').select('id').where('discharged_at', 'is', null).executeTakeFirstOrThrow()).id
  })
  const give = (w: { witnessId?: string | null; witnessPin?: string | null }) =>
    recordWriteOff(db, nurse, { admissionId, drugId: morphine, quantity: 1, givenAt: now.toISOString(), pin: '1234', ...w }, now)

  it('refuses without a witness, with oneself, with a person who can’t write off, or with a wrong PIN', async () => {
    await expect(give({})).rejects.toMatchObject({ code: 'witness_required', field: 'witnessId' })
    await expect(give({ witnessId: nurse.id, witnessPin: '1234' })).rejects.toMatchObject({ code: 'witness_self' })
    await expect(give({ witnessId: doctor.id, witnessPin: '4567' })).rejects.toMatchObject({ code: 'witness_not_allowed' })
    await expect(give({ witnessId: other.id, witnessPin: '0000' })).rejects.toMatchObject({ code: 'invalid_witness_pin', field: 'witnessPin' })
  })

  it('records the witness in the journal, and asks for one again to correct the line', async () => {
    const { id } = await give({ witnessId: other.id, witnessPin: '2345' })
    expect((await journalForDay(db, localDate(now))).find((r) => r.id === id)?.witness).toBe('Гуменюк Тетяна')
    await expect(correctAdministration(db, nurse, id, { quantity: 0, reason: 'not_given', note: null, pin: '1234' })).rejects.toMatchObject({ code: 'witness_required' })
    await correctAdministration(db, nurse, id, { quantity: 0, reason: 'not_given', note: null, pin: '1234', witnessId: other.id, witnessPin: '2345' })
  })
})
