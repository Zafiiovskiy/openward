import { runReportInput } from '#shared/schemas/reports'
import { reportFile } from '../../services/reports'

/** The same report as an Excel file, its name (the report's and the period) in Content-Disposition. */
export default defineApi({
  can: 'reports.run',
  body: runReportInput,
  handler: async ({ event, db, body }) => {
    const file = await reportFile(db, body)
    setResponseHeaders(event, {
      'content-type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'content-disposition': `attachment; filename="report.xlsx"; filename*=UTF-8''${encodeURIComponent(file.fileName)}`,
    })
    return Buffer.from(file.bytes)
  },
})
