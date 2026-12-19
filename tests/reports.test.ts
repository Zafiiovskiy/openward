import { beforeEach, describe, expect, it } from 'vitest'
import { unzipSync, strFromU8 } from 'fflate'
import { localDate } from '#shared/utils/dates'
import type { Db } from '../server/db/client'
import { DEMO_PASSWORD, seedDemo } from '../server/db/seed'
import { correctAdministration, recordWriteOff } from '../server/services/administrations'
import { login } from '../server/services/auth'
import { BUILT_IN, archiveReport, listReports, reportCatalog, runReport, saveReport } from '../server/services/reports'
import { reportToXlsx } from '../server/services/xlsx'
import { freshDb } from './helpers'

describe('reports', () => {
  let db: Db
  let head: Awaited<ReturnType<typeof login>>['user']
  const today = localDate()
  const monthStart = `${today.slice(0, 8)}01`
  const built = (id: string) => BUILT_IN.find((r) => r.id === id)!.definition

  beforeEach(async () => {
    db = await freshDb()
    await seedDemo(db)
    head = (await login(db, { login: 'shevchuk.l', password: DEMO_PASSWORD }, null)).user
  })

  it('offers the clinic’s fields as columns', async () => {
    const catalog = await reportCatalog(db)
    const doses = catalog.find((s) => s.key === 'administrations')!
    expect(doses.columns.find((c) => c.key === 'stay.diagnosis')).toMatchObject({ label: 'Діагноз', group: 'Перебування' })
    expect(doses.columns.find((c) => c.key === 'drug.controlled')?.options).toHaveLength(2)
  })

  it('counts each dose once, with its corrected quantity, and leaves out doses corrected to zero', async () => {
    const drugId = (await db.selectFrom('drugs').select('id').where('name', '=', 'Ондансетрон').executeTakeFirstOrThrow()).id
    const admissionId = (await db.selectFrom('admissions').select('id').where('discharged_at', 'is', null).executeTakeFirstOrThrow()).id
    const before = await runReport(db, { definition: built('builtin:writeoffs'), from: today, to: today })
    const a = await recordWriteOff(db, head, { admissionId, drugId, quantity: 3, givenAt: new Date().toISOString(), pin: '3456' })
    const b = await recordWriteOff(db, head, { admissionId, drugId, quantity: 1, givenAt: new Date().toISOString(), pin: '3456' })
    await correctAdministration(db, head, a.id, { quantity: 2, reason: 'quantity', note: null, pin: '3456' })
    await correctAdministration(db, head, b.id, { quantity: 0, reason: 'not_given', note: null, pin: '3456' })
    const after = await runReport(db, { definition: built('builtin:writeoffs'), from: today, to: today })
    expect(after.rows.length).toBe(before.rows.length + 1)
    expect(after.totals['dose.quantity']).toBe((before.totals['dose.quantity'] ?? 0) + 2)
    expect(after.rows.some((r) => r['stay.diagnosis'] && String(r['stay.diagnosis']).includes('лейкоз'))).toBe(true)
  })

  it('makes the monthly stock report add up: opening + received − written off + corrections = closing', async () => {
    const r = await runReport(db, { name: 'Місячний', definition: built('builtin:monthly_stock'), from: monthStart, to: today })
    for (const row of r.rows) {
      expect((row['stock.opening'] as number) + (row['stock.received'] as number) - (row['stock.writtenOff'] as number) + (row['stock.corrections'] as number)).toBe(row['stock.closing'])
    }
  })

  it('filters and groups, and says so in words', async () => {
    const r = await runReport(db, { definition: { source: 'administrations', columns: ['drug.name', 'dose.quantity'], filters: [{ column: 'drug.controlled', op: 'eq', value: 'false' }], groupBy: 'drug.name' }, from: monthStart, to: today })
    const names = r.rows.map((x) => String(x['drug.name']))
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b, 'uk')))
    expect(r.summary).toBe('Що: списання. Групування: Назва препарату. Фільтри: Наркотичний = ні.')
  })

  it('saves, lists and archives reports; built-in ones come first', async () => {
    const { id } = await saveReport(db, head, { name: 'Мій', definition: built('builtin:controlled') })
    expect((await listReports(db)).map((r) => r.name)).toEqual(['Списання з даними пацієнта', 'Місячний звіт для складу', 'Наркотичні засоби', 'Мій'])
    await archiveReport(db, head, id)
    expect((await listReports(db)).some((r) => r.id === id)).toBe(false)
  })

  it('writes a valid Excel file with numbers as numbers', async () => {
    const r = await runReport(db, { name: 'Склад', definition: built('builtin:monthly_stock'), from: monthStart, to: today })
    const files = unzipSync(reportToXlsx(r))
    const sheet = strFromU8(files['xl/worksheets/sheet1.xml']!)
    expect(Object.keys(files)).toContain('xl/workbook.xml')
    expect(sheet).toContain('<t xml:space="preserve">Склад</t>')
    expect(sheet).toMatch(/<c r="D5"><v>-?\d+<\/v><\/c>/)
  })
})
