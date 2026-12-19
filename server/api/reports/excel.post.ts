import { runReportInput } from '#shared/schemas/reports'
import { runReport } from '../../services/reports'
import { reportToXlsx } from '../../services/xlsx'

/** The same report as an Excel file. */
export default defineApi({
  can: 'reports.run',
  body: runReportInput,
  handler: async ({ event, db, body }) => {
    const result = await runReport(db, body)
    const file = `${result.name} ${body.from}–${body.to}.xlsx`
    setResponseHeaders(event, {
      'content-type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'content-disposition': `attachment; filename="report.xlsx"; filename*=UTF-8''${encodeURIComponent(file)}`,
    })
    return Buffer.from(reportToXlsx(result))
  },
})
