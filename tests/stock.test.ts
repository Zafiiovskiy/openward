import { beforeEach, describe, expect, it } from 'vitest'
import type { Db } from '../server/db/client'
import { DEMO_PASSWORD, seedDemo } from '../server/db/seed'
import { correctAdministration, journalForDay, recordWriteOff, stockByDrug } from '../server/services/administrations'
import { login } from '../server/services/auth'
import { adjust, batchesLeft, createDrug, getDrug, listStock, receive } from '../server/services/stock'
import { localDate } from '#shared/utils/dates'
import { freshDb } from './helpers'

describe('batches', () => {
  it('replays the shelf: packs taken come from the earliest-expiring batch there at the time', () => {
    const r = (batch: string, expiresOn: string, quantity: number) => ({ kind: 'receive', batch, expiresOn, quantity })
    const take = (quantity: number) => ({ kind: 'administer', batch: null, expiresOn: null, quantity: -quantity })
    // 20 of B (Oct) arrive, 17 are used, then 10 of A (Sep) arrive: 3 of B and 10 of A remain.
    expect(batchesLeft([r('B', '2027-10', 20), take(17), r('A', '2027-09', 10)])).toEqual([
      { batch: 'A', expiresOn: '2027-09', left: 10 }, { batch: 'B', expiresOn: '2027-10', left: 3 },
    ])
    // Now 5 more are used: from A first.
    expect(batchesLeft([r('B', '2027-10', 20), take(17), r('A', '2027-09', 10), take(5)])[0]).toEqual({ batch: 'A', expiresOn: '2027-09', left: 5 })
    // A pack returned by a correction goes back to the earliest-expiring batch.
    expect(batchesLeft([r('B', '2027-10', 2), take(2), { kind: 'correction', batch: null, expiresOn: null, quantity: 1 }])).toEqual([{ batch: 'B', expiresOn: '2027-10', left: 1 }])
  })
})

describe('stock and corrections', () => {
  let db: Db
  let nurse: Awaited<ReturnType<typeof login>>['user']
  let other: Awaited<ReturnType<typeof login>>['user']
  let head: Awaited<ReturnType<typeof login>>['user']
  let drugId: string
  let admissionId: string
  const now = new Date()

  beforeEach(async () => {
    db = await freshDb()
    await seedDemo(db, now, { history: false })
    nurse = (await login(db, { login: 'petrenko.o', password: DEMO_PASSWORD }, null)).user
    other = (await login(db, { login: 'humeniuk.t', password: DEMO_PASSWORD }, null)).user
    head = (await login(db, { login: 'shevchuk.l', password: DEMO_PASSWORD }, null)).user
    drugId = (await db.selectFrom('drugs').select('id').where('name', '=', 'Ондансетрон').executeTakeFirstOrThrow()).id
    admissionId = (await db.selectFrom('admissions').select('id').where('discharged_at', 'is', null).executeTakeFirstOrThrow()).id
  })

  it('receives a delivery signed with a PIN and shows it on the drug page', async () => {
    await expect(receive(db, nurse, { drugId, quantity: 10, expiresOn: '2028-03', batch: 'X-1', document: '77', source: 'foundation', pin: '0000' })).rejects.toMatchObject({ code: 'invalid_pin', field: 'pin' })
    const r = await receive(db, nurse, { drugId, quantity: 10, expiresOn: '2028-03', batch: 'X-1', document: '77', source: 'foundation', pin: '1234' })
    expect(r.message).toBe('Отримано 10 ампул: Ондансетрон')
    const drug = await getDrug(db, drugId)
    expect(drug.stock).toBe(48)
    expect(drug.movements[0]).toMatchObject({ kind: 'receive', who: 'Благодійний фонд', note: 'накладна 77, серія X-1, до 03.2028', quantity: 10, balance: 48 })
    expect(drug.batches.at(-1)).toEqual({ batch: 'X-1', expiresOn: '2028-03', left: 10 })
  })

  it('corrects a recount with the difference and a reason', async () => {
    await expect(adjust(db, head, { drugId, actual: 38, reason: 'перерахунок', pin: '3456' })).rejects.toMatchObject({ code: 'no_change' })
    await adjust(db, head, { drugId, actual: 35, reason: 'Перерахунок у кінці місяця', pin: '3456' })
    expect((await stockByDrug(db)).get(drugId)).toBe(35)
    expect((await getDrug(db, drugId)).movements[0]).toMatchObject({ kind: 'adjust', quantity: -3, note: 'Перерахунок у кінці місяця' })
  })

  it('corrects a journal line with a new line; the difference returns to stock', async () => {
    const { id } = await recordWriteOff(db, nurse, { admissionId, drugId, quantity: 3, givenAt: now.toISOString(), pin: '1234' }, now)
    await expect(correctAdministration(db, other, id, { quantity: 2, reason: 'quantity', note: null, pin: '2345' })).rejects.toMatchObject({ code: 'forbidden' })
    const fixed = await correctAdministration(db, nurse, id, { quantity: 2, reason: 'quantity', note: null, pin: '1234' })
    expect(fixed.message).toBe('Виправлено: Ондансетрон, 2 ампули замість 3')
    expect((await stockByDrug(db)).get(drugId)).toBe(36)
    await expect(correctAdministration(db, nurse, id, { quantity: 1, reason: 'quantity', note: null, pin: '1234' })).rejects.toMatchObject({ code: 'already_corrected' })
    const day = await journalForDay(db, localDate(now))
    expect(day.find((r) => r.id === id)?.correctedAt).toBeTruthy()
    expect(day.find((r) => r.id === fixed.id)).toMatchObject({ quantity: 2, original: { quantity: 3 }, reason: 'Помилка в кількості' })
    // A head nurse may correct anyone's line, down to zero.
    await correctAdministration(db, head, fixed.id, { quantity: 0, reason: 'not_given', note: null, pin: '3456' })
    expect((await stockByDrug(db)).get(drugId)).toBe(38)
    const row = (await listStock(db)).find((s) => s.id === drugId)!
    expect(row).toMatchObject({ stock: 38, usedWeek: 0, state: 'ok' })
  })

  it('adds drugs with the clinic’s drug fields', async () => {
    const { id } = await createDrug(db, head, { name: 'Ацикловір', unit: 'фл.', minStock: 6, controlled: false, fields: { detail: '250 мг, флакон' } })
    expect((await listStock(db)).find((s) => s.id === id)).toMatchObject({ detail: '250 мг, флакон', stock: 0, state: 'out' })
  })
})

describe('schemas', () => {
  it('accept what the browser sends after its own parsing (blank optional text as null)', async () => {
    const { receiveInput, correctInput } = await import('#shared/schemas/stock')
    expect(receiveInput.safeParse({ drugId: 'drg_x', quantity: 1, expiresOn: '2027-09', batch: 'A', document: null, source: 'hospital', pin: '1234' }).success).toBe(true)
    expect(correctInput.safeParse({ quantity: 1, reason: 'quantity', note: null, pin: '1234' }).success).toBe(true)
  })
})
