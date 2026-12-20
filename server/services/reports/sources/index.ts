import { t } from '#shared/i18n'
import { localDate } from '#shared/utils/dates'
import { FIELD_OBJECTS } from '#shared/fields/types'
import type { ReportPeriod, ReportSource } from '#shared/schemas/reports'
import type { Db } from '../../../db/client'
import { listFieldDefs } from '../../fields'
import { listStatuses } from '../../statuses'
import { FIELD_PREFIX, type AnySource, type Column } from '../columns'
import { administrations } from './administrations'
import { stays } from './stays'
import { stock } from './stock'

/** Every source a report can read; a source added to `REPORT_SOURCES` doesn't compile until it is here. */
export const SOURCES: Record<ReportSource, AnySource> = { administrations, stock, stays }

/** A source's words in the reader's language. */
export const sourceText = (source: ReportSource) => ({ label: t(`reports.sources.${source}.label`), description: t(`reports.sources.${source}.description`) })

/** The sources and how field columns are named, in English, for the agents' tool description. */
export const CATALOG_ABOUT = {
  sources: Object.entries(SOURCES).map(([key, s]) => `${key}: ${s.about}`).join('; '),
  fieldColumns: FIELD_OBJECTS.map((o) => `${FIELD_PREFIX[o]}.<field key>`).join(', '),
}

/**
 * A source's columns with the ward's fields and statuses.
 * @param period set when a report runs, so headers can name its dates
 */
export async function columnsFor(db: Db, source: ReportSource, period?: ReportPeriod, now = new Date()): Promise<Column<never>[]> {
  const [defs, statuses] = await Promise.all([listFieldDefs(db), listStatuses(db)])
  return SOURCES[source].columns({
    defs,
    statuses: statuses.filter((s) => !s.archived).map((s) => ({ value: s.key, label: s.label })),
    period,
    today: localDate(now),
  })
}
