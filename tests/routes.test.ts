import { describe, expect, it } from 'vitest'
import { reportPath } from '#shared/routes'
import { readReportQuery } from '../app/utils/reports'

describe('routes', () => {
  it('opens a saved report on the reports page, the way the page reads it back', () => {
    const url = new URL(reportPath('report_1'), 'http://ward')
    expect(url.pathname).toBe('/reports')
    expect(readReportQuery(Object.fromEntries(url.searchParams)).report).toBe('report_1')
  })
})
