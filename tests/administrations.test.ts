import { beforeEach, describe, expect, it } from 'vitest'
import { givenAtFrom, localDate } from '#shared/utils/dates'
import type { Db } from '../server/db/client'
import { DEMO_PASSWORD, seedDemo } from '../server/db/seed'
import { journalForDay, recordWriteOff, writeOffOptions } from '../server/services/administrations'
import { login } from '../server/services/auth'
import { stockByDrug } from '../server/services/ledger'
import { freshDb } from './helpers'

describe('write-offs', () => {
  let db: Db
  let nurse: Awaited<ReturnType<typeof login>>['user']
  let admissionId: string
  let drugId: string
  const now = new Date()

  beforeEach(async () => {
    db = await freshDb()
    await seedDemo(db, now, { history: false })
    nurse = (await login(db, { login: 'petrenko.o', password: DEMO_PASSWORD }, null)).user
    admissionId = (await db.selectFrom('admissions').select('id').where('discharged_at', 'is', null).executeTakeFirstOrThrow()).id
    drugId = (await db.selectFrom('drugs').select('id').where('name', '=', 'Ондансетрон').executeTakeFirstOrThrow()).id
  })

  const writeOff = (over: Partial<{ quantity: number; givenAt: string; pin: string }> = {}) =>
    recordWriteOff(db, nurse, { admissionId, drugId, quantity: 2, givenAt: now.toISOString(), pin: '1234', ...over }, now)

  it('writes the journal line and lowers the stock in one go', async () => {
    const before = (await stockByDrug(db)).get(drugId)
    const result = await writeOff()
    expect(result.stock).toBe((before ?? 0) - 2)
    expect(result.message).toMatch(/^Списано 2 ампули: Ондансетрон\. \S+ \S\.$/)
    const journal = await journalForDay(db, nurse, localDate(now))
    expect(journal).toHaveLength(1)
    expect(journal[0]).toMatchObject({ drug: 'Ондансетрон', quantity: 2, unit: 'амп.', signedBy: 'Петренко Олена Василівна' })
    expect((await writeOffOptions(db, { admissionId })).recent).toEqual([drugId])
  })

  it('needs the signer\'s own PIN', async () => {
    await expect(writeOff({ pin: '2345' })).rejects.toMatchObject({ code: 'invalid_pin', field: 'pin' })
    expect(await journalForDay(db, nurse, localDate(now))).toHaveLength(0)
  })

  it('refuses a time in the future or too long ago', async () => {
    await expect(writeOff({ givenAt: new Date(now.getTime() + 60 * 60_000).toISOString() })).rejects.toMatchObject({ code: 'given_in_future' })
    await expect(writeOff({ givenAt: new Date(now.getTime() - 4 * 24 * 60 * 60_000).toISOString() })).rejects.toMatchObject({ code: 'given_too_long_ago' })
  })

  it('reads a time of day as today, or last night when it is later than now', async () => {
    const { id } = await recordWriteOff(db, nurse, { admissionId, drugId, quantity: 1, givenTime: '23:59', pin: '1234' }, now)
    const line = await db.selectFrom('administrations').select('given_at').where('id', '=', id).executeTakeFirstOrThrow()
    expect(line.given_at).toBe(givenAtFrom('23:59', now).toISOString())
    expect(Date.parse(line.given_at)).toBeLessThanOrEqual(now.getTime() + 5 * 60_000)
  })

  it('refuses a stay that has ended', async () => {
    await db.updateTable('admissions').set({ discharged_at: now.toISOString() }).where('id', '=', admissionId as never).execute()
    await expect(writeOff()).rejects.toMatchObject({ code: 'not_admitted' })
  })

  it('keeps the journal append-only', async () => {
    await writeOff()
    await expect(db.updateTable('administrations').set({ quantity: 1 }).execute()).rejects.toThrow(/append-only/)
    await expect(db.deleteFrom('administrations').execute()).rejects.toThrow(/append-only/)
  })
})
