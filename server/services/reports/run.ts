import { t } from '#shared/i18n'
import type { FieldObject } from '#shared/fields/types'
import { REPORT_SOURCES, DAY_END, DAY_START, type RunReportInput } from '#shared/schemas/reports'
import type { ReportResult, ReportSourceInfo } from '#shared/types/reports'
import { periodRange } from '#shared/utils/dates'
import { reportToXlsx } from '../xlsx'
import type { Db } from '../../db/client'
import { AppError } from '../errors'
import { FIELD_PREFIX, strip, type Column } from './columns'
import { checkDefinition, reportSummary, tabulate } from './engine'
import { savedReport } from './saved'
import { columnsFor, SOURCES, sourceText } from './sources'

/** Everything the setup page offers: each source with its columns and the ones a new report starts with. */
export async function reportCatalog(db: Db, now = new Date()): Promise<ReportSourceInfo[]> {
  return Promise.all(REPORT_SOURCES.map(async (key) => ({
    key, ...sourceText(key),
    columns: (await columnsFor(db, key, undefined, now)).map(strip),
    defaultColumns: SOURCES[key].defaultColumns,
  })))
}

/** The column keys of every field ever defined, archived ones too: a saved report may still name them. */
async function knownFieldKeys(db: Db) {
  return new Set((await db.selectFrom('field_defs').select(['object', 'key']).execute()).map((f) => `${FIELD_PREFIX[f.object as FieldObject]}.${f.key}`))
}

/**
 * Run a report for a period: rows, totals, per-group counts and sums, and a plain summary of what
 * was asked. A definition is checked strictly; a saved report (reportId) runs as saved. Columns of
 * archived fields are skipped, and the summary names them.
 * @throws AppError 404 for an unknown reportId, 422 `definition_required`, 422 `no_columns`, ValidationError 422 (`unknown_column`, `option`)
 */
export async function runReport(db: Db, input: RunReportInput, now = new Date()): Promise<ReportResult> {
  const saved = input.reportId ? await savedReport(db, input.reportId) : null
  const def = saved?.definition ?? input.definition
  if (!def) throw new AppError(422, 'definition_required', t('reports.validation.definitionOrId'), 'definition')
  const { from, to, fromTime = DAY_START, toTime = DAY_END } = input
  const period = { from, to, fromTime, toTime }
  const sourceLabel = sourceText(def.source).label
  const all = await columnsFor(db, def.source, period, now)
  const byKey = new Map(all.map((c) => [c.key, c]))
  const archived = await knownFieldKeys(db)
  for (const key of byKey.keys()) archived.delete(key)
  checkDefinition(def, byKey, archived, sourceLabel)
  const skipped = def.columns.filter((k) => !byKey.has(k))
  const columns = def.columns.map((k) => byKey.get(k)).filter((c): c is Column<never> => Boolean(c))
  if (!columns.length) throw new AppError(422, 'no_columns', t('reports.errors.noColumns'), 'columns')

  const group = def.groupBy ? byKey.get(def.groupBy) : undefined
  const rows = await SOURCES[def.source].rows(db, periodRange(from, to, fromTime, toTime), now)
  const table = tabulate(rows, { byKey, columns, filters: def.filters, group })

  return {
    name: input.name || saved?.name || t('reports.defaultName'), from, to, fromTime, toTime, generatedAt: now.toISOString(),
    groupBy: group?.key ?? null,
    columns: table.shown.map((c) => (c === group && !columns.includes(c) ? { ...strip(c), groupOnly: true } : strip(c))),
    rows: input.rows === false ? [] : table.rows, count: table.rows.length, totals: table.totals, groups: table.groups,
    summary: reportSummary({ sourceLabel, period, group, filters: def.filters, byKey, skipped }),
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
  }
}

/**
 * A report as an Excel file, named after the report and its period («Списання 2026-12-01–2026-12-19.xlsx»).
 * @returns `{ fileName, bytes }`: the route sends the bytes and names the file in Content-Disposition
 * @throws as `runReport`
 */
export async function reportFile(db: Db, input: RunReportInput, now = new Date()): Promise<{ fileName: string; bytes: Uint8Array }> {
  const result = await runReport(db, input, now)
  return { fileName: `${result.name} ${result.from}–${result.to}.xlsx`, bytes: reportToXlsx(result) }
}
