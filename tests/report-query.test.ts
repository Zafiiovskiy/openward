import { describe, expect, it } from 'vitest'
import type { ReportDefinition } from '#shared/schemas/reports'
import { readReportQuery, reportQuery } from '../app/utils/reports'
import { fileNameFrom } from '../app/utils/download'

const definition: ReportDefinition = { source: 'administrations', columns: ['patient.name', 'drug.name'], filters: [], groupBy: null }
const run = { name: 'Списання за грудень', from: '2026-12-01', to: '2026-12-20', fromTime: '00:00', toTime: '23:59', definition }

describe('report address', () => {
  it('keeps whole days short and reads an unsaved definition back', () => {
    const query = reportQuery(run, null, null)
    expect(Object.keys(query)).toEqual(['from', 'to', 'name', 'def'])
    expect(readReportQuery(query)).toEqual({ ...run, fromTime: '', toTime: '', report: '', fromReport: '' })
  })

  it('sends a saved report by id, and the times only when they narrow the days', () => {
    const query = reportQuery({ ...run, fromTime: '08:00' }, 'rep_1', 'rep_1')
    expect(query).toEqual({ from: '2026-12-01', to: '2026-12-20', name: run.name, fromTime: '08:00', report: 'rep_1', from_report: 'rep_1' })
    expect(readReportQuery(query).definition).toBeNull()
  })

  it('ignores a definition that does not parse', () => {
    expect(readReportQuery({ def: 'not-a-definition' }).definition).toBeNull()
  })
})

describe('the Excel file name', () => {
  it('is read from Content-Disposition as the server wrote it, Cyrillic included', () => {
    const name = 'Списання 2026-12-01–2026-12-20.xlsx'
    expect(fileNameFrom(`attachment; filename="report.xlsx"; filename*=UTF-8''${encodeURIComponent(name)}`, 'x.xlsx')).toBe(name)
    expect(fileNameFrom('attachment; filename="report.xlsx"', 'x.xlsx')).toBe('report.xlsx')
    expect(fileNameFrom(null, 'x.xlsx')).toBe('x.xlsx')
  })
})
