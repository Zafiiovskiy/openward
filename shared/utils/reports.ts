import { t } from '../i18n'
import type { ReportFilter, ReportPeriod } from '../schemas/reports'
import type { ReportColumn } from '../types/reports'
import { DAY_END, DAY_START, formatDay } from './dates'

/**
 * A filter in words, as its line on the setup page and the report's summary write it: "Виправлено = ні",
 * "Статус одне з Ізоляція, Лікування", "Діагноз заповнено". Choices read as their labels.
 * @param column the filter's column, when the source still has it (else its key is shown)
 */
export function describeFilter(filter: ReportFilter, column?: Pick<ReportColumn, 'label' | 'options'>): string {
  const word = (x: unknown) => column?.options?.find((o) => o.value === String(x))?.label ?? String(x)
  const head = `${column?.label ?? filter.column} ${t(`reports.ops.${filter.op}`)}`
  if (filter.op === 'empty' || filter.op === 'notEmpty') return head
  return `${head} ${Array.isArray(filter.value) ? filter.value.map(word).join(', ') : word(filter.value)}`
}

/**
 * One end of a period without its year, for a column header: "01.12", or "01.12 08:00" when the
 * period starts or ends inside a day ("01/12" in English).
 */
export function periodEdge(period: ReportPeriod, edge: 'from' | 'to'): string {
  const [day, time] = edge === 'from' ? [period.from, period.fromTime] : [period.to, period.toTime]
  const wholeDays = period.fromTime === DAY_START && period.toTime === DAY_END
  return `${formatDay(day).slice(0, 5)}${wholeDays ? '' : ` ${time}`}`
}
