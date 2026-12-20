import { beforeEach, describe, expect, it } from 'vitest'
import type { Db } from '../server/db/client'
import { DEMO_PASSWORD, seedDemo } from '../server/db/seed'
import { journalForDay } from '../server/services/administrations'
import { login } from '../server/services/auth'
import { discardDrafts, listDrafts, listSigners, prepareWriteOffs, signDrafts } from '../server/services/drafts'
import { listStock } from '../server/services/stock'
import { localDate } from '#shared/utils/dates'
import { freshDb } from './helpers'

describe('write-offs prepared by an agent, signed by the nurse who gave them', () => {
  let db: Db
  let olena: Awaited<ReturnType<typeof login>>['user']
  let tetiana: Awaited<ReturnType<typeof login>>['user']
  let admissionId: string
  let drugId: string
  beforeEach(async () => {
    db = await freshDb()
    await seedDemo(db)
    olena = (await login(db, { login: 'petrenko.o', password: DEMO_PASSWORD }, null)).user
    tetiana = (await login(db, { login: 'humeniuk.t', password: DEMO_PASSWORD }, null)).user
    admissionId = (await db.selectFrom('admissions').select('id').where('discharged_at', 'is', null).executeTakeFirstOrThrow()).id
    drugId = (await listStock(db))[0]!.id
  })
  const agent = () => ({ ...olena, via: { keyId: 'key_x', keyName: 'Агент', patientData: true } }) as typeof olena
  const hourAgo = () => new Date(Date.now() - 3_600_000).toISOString()

  it('prepares drafts checked like journal lines; nothing reaches the journal until signed', async () => {
    await expect(prepareWriteOffs(db, agent(), { lines: [{ admissionId, drugId, quantity: 1, givenAt: '2000-01-01T10:00:00Z' }] }))
      .rejects.toMatchObject({ errors: [{ field: 'lines.0.givenAt', code: 'given_too_long_ago' }] })
    const before = (await journalForDay(db, olena, localDate())).length
    const { ids, drafts } = await prepareWriteOffs(db, agent(), { lines: [{ admissionId, drugId, quantity: 2, givenAt: hourAgo(), givenBy: tetiana.id }, { admissionId, drugId, quantity: 1, givenAt: hourAgo() }] })
    expect(drafts.map((d) => d.preparedVia)).toEqual(['Агент', 'Агент'])
    expect((await journalForDay(db, olena, localDate())).length).toBe(before)
    // Olena sees the one naming nobody; Tetiana sees hers and that one.
    expect((await listDrafts(db, olena, { mine: 'true' })).map((d) => d.id)).toEqual([ids[1]])
    expect((await listDrafts(db, tetiana, { mine: 'true' })).length).toBe(2)
  })

  it('only the nurse who gave the dose signs it, with their PIN, all or nothing', async () => {
    const { ids } = await prepareWriteOffs(db, agent(), { lines: [{ admissionId, drugId, quantity: 2, givenAt: hourAgo(), givenBy: tetiana.id }, { admissionId, drugId, quantity: 1, givenAt: hourAgo() }] })
    await expect(signDrafts(db, olena, { ids, pin: '1234' })).rejects.toMatchObject({ errors: [{ field: 'ids.0', code: 'not_yours' }] })
    await expect(signDrafts(db, tetiana, { ids, pin: '0000' })).rejects.toMatchObject({ code: 'invalid_pin' })
    expect((await listDrafts(db, olena)).length).toBe(2)
    const done = await signDrafts(db, tetiana, { ids, pin: '2345' })
    expect(done.administrationIds).toHaveLength(2)
    expect(await listDrafts(db, olena)).toEqual([])
    const journal = await journalForDay(db, olena, localDate())
    expect(journal.filter((r) => done.administrationIds.includes(r.id)).length).toBe(2)
  })

  it('refuses a dose written down twice, and an unknown person; lists who can sign', async () => {
    const line = { admissionId, drugId, quantity: 1, givenAt: hourAgo() }
    await expect(prepareWriteOffs(db, agent(), { lines: [line, line] })).rejects.toMatchObject({ errors: [{ field: 'lines.1', code: 'duplicate_dose' }] })
    await prepareWriteOffs(db, agent(), { lines: [line] })
    await expect(prepareWriteOffs(db, agent(), { lines: [line] })).rejects.toMatchObject({ errors: [{ field: 'lines.0', code: 'duplicate_dose' }] })
    await expect(prepareWriteOffs(db, agent(), { lines: [{ ...line, quantity: 2, givenBy: 'usr_nobody' }] })).rejects.toMatchObject({ errors: [{ field: 'lines.0.givenBy', code: 'not_found' }] })
    const signers = await listSigners(db)
    expect(signers.map((s) => s.id)).toEqual(expect.arrayContaining([olena.id, tetiana.id]))
    expect(signers.every((s) => s.role !== 'doctor')).toBe(true)
  })

  it('goes stale 72 hours after the dose: it can then only be discarded', async () => {
    const given = new Date(Date.now() - 3_600_000)
    await prepareWriteOffs(db, agent(), { lines: [{ admissionId, drugId, quantity: 1, givenAt: given.toISOString() }] })
    expect((await listDrafts(db, olena))[0]!.stale).toBe(false)
    const later = new Date(given.getTime() + 73 * 3_600_000)
    expect((await listDrafts(db, olena, {}, later))[0]!.stale).toBe(true)
    await expect(signDrafts(db, olena, { ids: [(await listDrafts(db, olena))[0]!.id], pin: '1234' }, later)).rejects.toMatchObject({ code: 'given_too_long_ago' })
  })

  it('discards drafts that were wrong', async () => {
    const { ids } = await prepareWriteOffs(db, agent(), { lines: [{ admissionId, drugId, quantity: 1, givenAt: hourAgo() }] })
    await discardDrafts(db, olena, { ids })
    expect(await listDrafts(db, olena)).toEqual([])
    await expect(signDrafts(db, olena, { ids, pin: '1234' })).rejects.toMatchObject({ errors: [{ code: 'not_found' }] })
  })
})
