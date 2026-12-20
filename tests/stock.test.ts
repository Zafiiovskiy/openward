import { beforeEach, describe, expect, it } from 'vitest'
import type { Db } from '../server/db/client'
import { DEMO_PASSWORD, seedDemo } from '../server/db/seed'
import { correctAdministration, journalForDay, recordWriteOff } from '../server/services/administrations'
import { login } from '../server/services/auth'
import { batchesLeft, stockByDrug } from '../server/services/ledger'
import { runReport } from '../server/services/reports'
import { createDrug, findDrugs, getDrug, listStock, receiveDelivery, recount, setDrugArchived, setOpeningStock } from '../server/services/stock'
import { addMonths, localDate, localMonth } from '#shared/utils/dates'
import { deliveryInput, recountInput } from '#shared/schemas/stock'
import { freshDb } from './helpers'

describe('batches', () => {
  it('replays the shelf: packs taken come from the earliest-expiring batch there at the time', () => {
    const r = (batch: string, expiresOn: string, quantity: number) => ({ kind: 'receive' as const, batch, expiresOn, quantity })
    const take = (quantity: number) => ({ kind: 'administer' as const, batch: null, expiresOn: null, quantity: -quantity })
    // 20 of B (Oct) arrive, 17 are used, then 10 of A (Sep) arrive: 3 of B and 10 of A remain.
    expect(batchesLeft([r('B', '2027-10', 20), take(17), r('A', '2027-09', 10)])).toEqual([
      { batch: 'A', expiresOn: '2027-09', left: 10 }, { batch: 'B', expiresOn: '2027-10', left: 3 },
    ])
    // Now 5 more are used: from A first.
    expect(batchesLeft([r('B', '2027-10', 20), take(17), r('A', '2027-09', 10), take(5)])[0]).toEqual({ batch: 'A', expiresOn: '2027-09', left: 5 })
    // A pack returned by a correction goes back to the earliest-expiring batch.
    expect(batchesLeft([r('B', '2027-10', 2), take(2), { kind: 'correction' as const, batch: null, expiresOn: null, quantity: 1 }])).toEqual([{ batch: 'B', expiresOn: '2027-10', left: 1 }])
  })

  it('counts the opening shelf as a delivery, and taking more than is there leaves no batch below zero', () => {
    const opening = { kind: 'opening' as const, batch: 'O', expiresOn: '2027-06', quantity: 4 }
    const recountDown = { kind: 'adjust' as const, batch: null, expiresOn: null, quantity: -6 }
    expect(batchesLeft([opening, { kind: 'receive', batch: 'N', expiresOn: '2027-12', quantity: 5 }, recountDown])).toEqual([{ batch: 'N', expiresOn: '2027-12', left: 3 }])
    expect(batchesLeft([opening, { kind: 'administer', batch: null, expiresOn: null, quantity: -9 }])).toEqual([])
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

  const delivery = (pin: string) => ({ document: '77', source: 'foundation' as const, lines: [{ drugId, quantity: 10, expiresOn: '2028-03', batch: 'X-1' }], pin })

  it('receives a delivery of one line signed with a PIN and shows it on the drug page', async () => {
    await expect(receiveDelivery(db, nurse, delivery('0000'))).rejects.toMatchObject({ code: 'invalid_pin', field: 'pin' })
    const r = await receiveDelivery(db, nurse, delivery('1234'))
    expect(r.message).toBe('Отримано 10 ампул: Ондансетрон')
    const drug = await getDrug(db, drugId)
    expect(drug.stock).toBe(48)
    expect(drug.movements[0]).toMatchObject({ kind: 'receive', who: 'Благодійний фонд', note: 'накладна 77, серія X-1, до 03.2028', quantity: 10, balance: 48 })
    expect(drug.batches.at(-1)).toEqual({ batch: 'X-1', expiresOn: '2028-03', left: 10 })
  })

  it('corrects a count of one drug with the difference and a reason; a correction that changes nothing is refused', async () => {
    const correction = (actual: number) => ({ counts: [{ drugId, actual, reason: 'Перерахунок у кінці місяця' }], requireChange: true, pin: '3456' })
    await expect(recount(db, head, correction(38))).rejects.toMatchObject({ errors: [{ field: 'counts.0.actual', code: 'no_change' }] })
    expect((await recount(db, head, correction(35))).message).toBe('Залишок виправлено: Ондансетрон, тепер 35 амп.')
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
    const day = await journalForDay(db, nurse, localDate(now))
    const at = day.findIndex((r) => r.id === id)
    expect(day[at]).toMatchObject({ canCorrect: false })
    expect(day[at]?.correctedAt).toBeTruthy()
    expect(day[at + 1]).toMatchObject({ id: fixed.id, canCorrect: true })
    expect((await journalForDay(db, other, localDate(now))).find((r) => r.id === fixed.id)?.canCorrect).toBe(false)
    expect(day.find((r) => r.id === fixed.id)).toMatchObject({ quantity: 2, original: { quantity: 3 }, reason: 'Помилка в кількості' })
    // A head nurse may correct anyone's line, down to zero.
    await correctAdministration(db, head, fixed.id, { quantity: 0, reason: 'not_given', note: null, pin: '3456' })
    expect((await stockByDrug(db)).get(drugId)).toBe(38)
    const row = (await listStock(db)).find((s) => s.id === drugId)!
    expect(row).toMatchObject({ stock: 38, usedWeek: 0, state: 'ok' })
  })

  it('says which drugs expire soon: this month or the next two', async () => {
    const { id } = await createDrug(db, head, { name: 'Цефтріаксон', unit: 'фл.', minStock: 0, fields: {} }, now)
    const receiveExpiring = (months: number) => receiveDelivery(db, nurse, { document: null, source: 'hospital', lines: [{ drugId: id, quantity: 1, expiresOn: addMonths(localMonth(now), months), batch: null }], pin: '1234' }, now)
    const row = async () => (await listStock(db, now)).find((s) => s.id === id)!
    await receiveExpiring(3)
    expect(await row()).toMatchObject({ expiresSoon: false })
    await receiveExpiring(2)
    expect(await row()).toMatchObject({ nearestExpiry: addMonths(localMonth(now), 2), expiresSoon: true })
  })

  it('counts «received» on the drug page as the month-end report does: deliveries and the opening count', async () => {
    const { id } = await createDrug(db, head, { name: 'Цефтріаксон', unit: 'фл.', minStock: 0, fields: {} }, now)
    await setOpeningStock(db, head, { drugId: id, batches: [{ quantity: 5, expiresOn: '2027-06', batch: 'O-1' }] }, now)
    await receiveDelivery(db, nurse, { document: '77', source: 'hospital', lines: [{ drugId: id, quantity: 10, expiresOn: '2028-03', batch: 'X-1' }], pin: '1234' }, now)
    await recordWriteOff(db, nurse, { admissionId, drugId: id, quantity: 2, givenAt: now.toISOString(), pin: '1234' }, now)
    const page = await getDrug(db, id, localMonth(now))
    const report = await runReport(db, { definition: { source: 'stock', columns: ['drug.name', 'stock.received', 'stock.writtenOff', 'stock.closing'], filters: [], groupBy: null }, from: `${localMonth(now)}-01`, to: localDate(now) }, now)
    const row = report.rows.find((r) => r['drug.name'] === 'Цефтріаксон')!
    expect(page.summary).toMatchObject({ received: 15, writtenOff: 2 })
    expect(row).toMatchObject({ 'stock.received': page.summary.received, 'stock.writtenOff': page.summary.writtenOff, 'stock.closing': page.stock })
  })

  it('adds drugs with the clinic’s drug fields', async () => {
    const { id } = await createDrug(db, head, { name: 'Ацикловір', unit: 'фл.', minStock: 6, controlled: false, fields: { detail: '250 мг, флакон' } })
    expect((await listStock(db)).find((s) => s.id === id)).toMatchObject({ detail: '250 мг, флакон', stock: 0, state: 'out' })
  })

  it('takes a drug off the list only when none is left, refuses doses of it, and brings it back', async () => {
    const left = (await stockByDrug(db)).get(drugId)!
    await expect(setDrugArchived(db, head, drugId, true)).rejects.toMatchObject({ code: 'drug_in_stock' })
    await recount(db, head, { counts: [{ drugId, actual: 0, reason: 'Списано за актом' }], pin: '3456' })
    expect(left).toBeGreaterThan(0)
    await setDrugArchived(db, head, drugId, true)
    expect((await listStock(db)).some((d) => d.id === drugId)).toBe(false)
    await expect(recordWriteOff(db, nurse, { admissionId, drugId, quantity: 1, givenAt: now.toISOString(), pin: '1234' }, now)).rejects.toMatchObject({ code: 'drug_archived' })
    await setDrugArchived(db, head, drugId, false)
    expect((await listStock(db)).find((d) => d.id === drugId)).toMatchObject({ stock: 0, state: 'out' })
  })
})

describe('schemas', () => {
  it('accept what the browser sends after its own parsing (blank optional text as null)', async () => {
    const { correctInput } = await import('#shared/schemas/stock')
    expect(deliveryInput.safeParse({ document: null, source: 'hospital', lines: [{ drugId: 'drg_x', quantity: 1, expiresOn: '2027-09', batch: null }], pin: '1234' }).success).toBe(true)
    expect(correctInput.safeParse({ quantity: 1, reason: 'quantity', note: null, pin: '1234' }).success).toBe(true)
  })
})

describe('deliveries and counts from an agent', () => {
  let db: Db
  let admin: Awaited<ReturnType<typeof login>>['user']
  beforeEach(async () => {
    db = await freshDb()
    await seedDemo(db)
    admin = (await login(db, { login: 'admin', password: DEMO_PASSWORD }, null)).user
  })
  const asKey = () => ({ ...admin, via: { keyId: 'key_x', keyName: 'Агент складу', patientData: false } }) as typeof admin

  it('finds a drug however it is written, and refuses adding it twice', async () => {
    const heparin = (await listStock(db)).find((d) => d.name.startsWith('Гепарин'))!
    expect((await findDrugs(db, { name: 'Геприн', detail: '100мл' }))[0]).toMatchObject({ id: heparin.id })
    expect((await findDrugs(db, { name: 'Heparin' }))[0]).toMatchObject({ id: heparin.id, match: 'same' })
    await expect(createDrug(db, admin, { name: 'гепарин', unit: 'фл.', minStock: 0, fields: {} })).rejects.toMatchObject({ errors: [{ field: 'name', code: 'similar_drug', similar: [{ id: heparin.id }] }] })
    // Said to be another drug: saved, and the close one is named.
    const kept = await createDrug(db, admin, { name: 'гепарин', unit: 'фл.', minStock: 0, fields: {}, allowSimilar: true })
    expect(kept.similar[0]).toMatchObject({ id: heparin.id })
  })

  it('takes a whole delivery note signed by the key, all lines or none', async () => {
    const [a, b] = await listStock(db)
    const line = (drugId: string, quantity: number) => ({ drugId, quantity, batch: 'NK-7', expiresOn: '2027-11' })
    await expect(receiveDelivery(db, admin, { document: 'НК-1', source: 'hospital', lines: [line(a!.id, 5)] })).rejects.toMatchObject({ code: 'invalid_pin' })
    await expect(receiveDelivery(db, asKey(), { document: 'НК-1', source: 'hospital', lines: [line(a!.id, 5), line('drg_nope', 1)] })).rejects.toMatchObject({ errors: [{ field: 'lines.1.drugId' }] })
    expect((await listStock(db)).find((d) => d.id === a!.id)!.stock).toBe(a!.stock)
    const done = await receiveDelivery(db, asKey(), { document: 'НК-1', source: 'hospital', lines: [line(a!.id, 5), line(b!.id, 3)] })
    expect(done.lines.map((l) => l.stock)).toEqual([a!.stock + 5, b!.stock + 3])
  })

  it('records a count: what differs is corrected, what matches is listed', async () => {
    const [a, b] = await listStock(db)
    const r = await recount(db, asKey(), { counts: [{ drugId: a!.id, actual: a!.stock - 2, reason: 'Інвентаризація' }, { drugId: b!.id, actual: b!.stock, reason: 'Інвентаризація' }] })
    expect(r.changed).toEqual([expect.objectContaining({ drugId: a!.id, from: a!.stock, to: a!.stock - 2 })])
    expect(r.unchanged).toEqual([expect.objectContaining({ drugId: b!.id })])
    // A drug counted twice in one count would be measured twice from the same books: refused.
    const twice = { counts: [{ drugId: a!.id, actual: 1, reason: 'Інвентаризація' }, { drugId: a!.id, actual: 2, reason: 'Інвентаризація' }] }
    expect(recountInput.safeParse(twice).success).toBe(false)
    await expect(recount(db, asKey(), twice)).rejects.toMatchObject({ errors: [{ field: 'counts.1.drugId', code: 'counted_twice' }] })
  })

  it('takes no expired stock, and a batch that can’t be read', async () => {
    const [a] = await listStock(db)
    const line = { drugId: a!.id, quantity: 1, batch: null, expiresOn: '2020-03' }
    expect(deliveryInput.safeParse({ document: null, source: 'hospital', lines: [line] }).success).toBe(false)
    expect(deliveryInput.safeParse({ document: null, source: 'hospital', lines: [{ ...line, expiresOn: '2099-01' }] }).success).toBe(true)
  })
})
