/**
 * Reports: a source (what one row is), the columns to show, filters and grouping. Columns come
 * from fixed facts and from the clinic's fields, so a new field is reportable at once. The period
 * is chosen at run time. Rows are built in memory: one ward's month is small.
 *
 * `sources/` says what each source reads, `engine.ts` filters, groups and sums without a database,
 * `saved.ts` keeps the ward's saved reports, `run.ts` puts them together.
 */
export { reportCatalog, reportFile, runReport } from './run'
export { BUILT_IN, listReports, saveReport, setReportArchived, updateReport } from './saved'
export { CATALOG_ABOUT } from './sources'
