import type { z } from 'zod'
import { intlLocale, t, type MessageKey } from '#shared/i18n'
import { newId, type ReportId, type UserId } from '#shared/ids'
import type { CurrentUser } from '#shared/types/auth'
import type { Option } from '#shared/types/common'
import { computeValue, evaluate, formatValue } from '#shared/fields/engine'
import { isChoice, type Condition, type FieldDef, type FieldValues } from '#shared/fields/types'
import { DAY_END, DAY_START, reportDefinition, type ReportDefinition, type ReportFilter, type ReportSource, type RunReportInput, type reportPatch } from '#shared/schemas/reports'
import type { Cell, ReportColumn, ReportResult, ReportSourceInfo, SavedReport } from '#shared/types/reports'
import { isCorrection, isIncoming } from '#shared/types/stock'
import { bedCode } from '#shared/utils/beds'
import { formatDay, periodRange, stayDays } from '#shared/utils/dates'
import { displayName, fullName } from '#shared/utils/names'
import type { Db } from '../db/client'
import { audit } from './audit'
import { AppError, ValidationError, notFound, parseInput } from './errors'
import { listFieldDefs, readFields } from './fields'
import { listStatuses } from './statuses'

/**
 * Reports: a source (what one row is), the columns to show, filters and grouping. Columns
 * come from fixed facts and from the clinic's fields, so a new field is reportable at once.
 * The period is chosen at run time. Rows are built in memory: one ward's month is small.
 */

interface Column<Row> extends ReportColumn {
  /** The stored value, used by filters (an option's value, not its label). */
  raw: (row: Row) => unknown
  /** What the report shows. */
  cell: (row: Row) => Cell
}

const col = <Row>(c: Column<Row>) => c

/** The object a column belongs to, in the reader's language. */
const groupText = (key: 'dose' | 'patient' | 'stay' | 'drug' | 'movement') => t(`reports.groups.${key}`)

/** Choices for a yes-or-no column, in the reader's language. */
const yesNo = () => [{ value: 'true', label: t('reports.yes') }, { value: 'false', label: t('reports.no') }]

/** Columns for a clinic's fields, reading the field values through `pick`. */
function fieldColumns<Row>(defs: FieldDef[], prefix: string, group: string, pick: (row: Row) => FieldValues): Column<Row>[] {
  return defs.filter((d) => !d.archived).map((d) => col<Row>({
    key: `${prefix}.${d.key}`, label: d.label, group,
    kind: d.type === 'number' || d.type === 'computed' ? 'number' : d.type === 'date' ? 'date' : 'text',
    options: isChoice(d.type)
      ? d.options.filter((o) => !o.archived).map(({ value, label }) => ({ value, label }))
      : d.type === 'boolean' ? yesNo() : undefined,
    raw: (r) => { const values = pick(r); if (d.type === 'computed') return computeValue(d, values); const v = values[d.key]; return typeof v === 'boolean' ? String(v) : v },
    cell: (r) => {
      const values = pick(r)
      if (d.type === 'number') return typeof values[d.key] === 'number' ? (values[d.key] as number) : null
      // A computed field is a number (age in years, body surface in m², days), like the field it is computed from.
      if (d.type === 'computed') return computeValue(d, values)
      if (d.type === 'date') return (values[d.key] as string | null) ?? null
      const shown = formatValue(d, values)
      return shown === '—' ? null : shown
    },
  }))
}

/** The period as instants: from the start of its first minute to the end of its last, in the ward's local time. */
type Bounds = ReturnType<typeof periodRange>

/* ---------- source: write-offs ---------- */

interface DoseRow {
  givenAt: string
  recordedAt: string
  quantity: number
  unit: string
  signer: string
  corrected: boolean
  reason: string | null
  patient: string
  historyNo: string
  patientFields: FieldValues
  stayFields: FieldValues
  bed: string
  drug: string
  drugFields: FieldValues
}

async function doseRows(db: Db, { start, end }: Bounds): Promise<DoseRow[]> {
  const rows = await db.selectFrom('administrations as a')
    .innerJoin('admissions', 'admissions.id', 'a.admission_id')
    .innerJoin('patients', 'patients.id', 'admissions.patient_id')
    .innerJoin('drugs', 'drugs.id', 'a.drug_id')
    .innerJoin('users', 'users.id', 'a.given_by')
    .innerJoin('beds', 'beds.id', 'a.bed_id')
    .innerJoin('rooms', 'rooms.id', 'beds.room_id')
    .select([
      'a.id', 'a.corrects_id', 'a.given_at', 'a.recorded_at', 'a.quantity', 'a.reason',
      'patients.last_name', 'patients.first_name', 'patients.history_no', 'patients.fields as patientFields', 'admissions.fields as stayFields',
      'drugs.name as drug', 'drugs.unit', 'drugs.fields as drugFields', 'users.name as signer', 'rooms.name as room', 'beds.number as bedNumber',
    ])
    .where('a.given_at', '>=', start).where('a.given_at', '<', end)
    .orderBy('a.given_at').execute()
  // The journal is append-only; a report shows each dose once, with its corrected quantity.
  const fix = new Map(rows.filter((r) => r.corrects_id).map((r) => [r.corrects_id!, r]))
  const final = (r: (typeof rows)[number]) => { let x = r; for (let n = fix.get(x.id); n; n = fix.get(n.id)) x = n; return x }
  return rows.filter((r) => !r.corrects_id).map((r) => ({ r, f: final(r) })).filter(({ f }) => f.quantity > 0).map(({ r, f }) => ({
    givenAt: r.given_at, recordedAt: r.recorded_at, quantity: f.quantity, unit: r.unit, signer: displayName(r.signer), corrected: f !== r, reason: f !== r ? f.reason : null,
    patient: fullName(r.last_name, r.first_name), historyNo: r.history_no, patientFields: readFields(r.patientFields), stayFields: readFields(r.stayFields),
    bed: bedCode(r.room, r.bedNumber), drug: r.drug, drugFields: readFields(r.drugFields),
  }))
}

function doseColumns(defs: FieldDef[]): Column<DoseRow>[] {
  return [
    col<DoseRow>({ key: 'dose.givenAt', label: t('reports.columns.dose.givenAt'), group: groupText('dose'), kind: 'datetime', raw: (r) => r.givenAt, cell: (r) => r.givenAt }),
    col<DoseRow>({ key: 'dose.quantity', label: t('reports.columns.dose.quantity'), group: groupText('dose'), kind: 'number', summable: true, raw: (r) => r.quantity, cell: (r) => r.quantity }),
    col<DoseRow>({ key: 'dose.unit', label: t('reports.columns.dose.unit'), group: groupText('dose'), kind: 'text', raw: (r) => r.unit, cell: (r) => r.unit }),
    col<DoseRow>({ key: 'dose.signer', label: t('reports.columns.dose.signer'), group: groupText('dose'), kind: 'text', raw: (r) => r.signer, cell: (r) => r.signer }),
    col<DoseRow>({ key: 'dose.recordedAt', label: t('reports.columns.dose.recordedAt'), group: groupText('dose'), kind: 'datetime', raw: (r) => r.recordedAt, cell: (r) => r.recordedAt }),
    col<DoseRow>({ key: 'dose.corrected', label: t('reports.columns.dose.corrected'), group: groupText('dose'), kind: 'text', options: yesNo(), raw: (r) => String(r.corrected), cell: (r) => (r.corrected ? (r.reason ? t('reports.correctedBecause', { reason: r.reason }) : t('reports.yes')) : t('reports.no')) }),
    col<DoseRow>({ key: 'dose.bed', label: t('reports.columns.dose.bed'), group: groupText('dose'), kind: 'text', raw: (r) => r.bed, cell: (r) => r.bed }),
    col<DoseRow>({ key: 'patient.name', label: t('reports.columns.patient.name'), group: groupText('patient'), kind: 'text', raw: (r) => r.patient, cell: (r) => r.patient }),
    col<DoseRow>({ key: 'patient.historyNo', label: t('reports.columns.patient.historyNo'), group: groupText('patient'), kind: 'text', raw: (r) => r.historyNo, cell: (r) => r.historyNo }),
    ...fieldColumns<DoseRow>(defs.filter((d) => d.object === 'patient'), 'patient', groupText('patient'), (r) => r.patientFields),
    ...fieldColumns<DoseRow>(defs.filter((d) => d.object === 'admission'), 'stay', groupText('stay'), (r) => r.stayFields),
    col<DoseRow>({ key: 'drug.name', label: t('reports.columns.drug.name'), group: groupText('drug'), kind: 'text', raw: (r) => r.drug, cell: (r) => r.drug }),
    ...fieldColumns<DoseRow>(defs.filter((d) => d.object === 'drug'), 'drug', groupText('drug'), (r) => r.drugFields),
  ]
}

/* ---------- source: stock movement per drug ---------- */

interface StockMonthRow { drug: string; unit: string; drugFields: FieldValues; opening: number; received: number; writtenOff: number; corrections: number; closing: number }

async function stockRows(db: Db, { start, end }: Bounds): Promise<StockMonthRow[]> {
  const [drugs, moves] = await Promise.all([
    db.selectFrom('drugs').selectAll().orderBy('name').execute(),
    db.selectFrom('stock_movements').select(['drug_id', 'kind', 'quantity', 'created_at']).execute(),
  ])
  return drugs.map((d) => {
    const own = moves.filter((m) => m.drug_id === d.id)
    const sum = (f: (m: (typeof own)[number]) => boolean) => own.filter(f).reduce((s, m) => s + m.quantity, 0)
    const inPeriod = (m: (typeof own)[number]) => m.created_at >= start && m.created_at < end
    const opening = sum((m) => m.created_at < start)
    const received = sum((m) => inPeriod(m) && isIncoming(m.kind))
    const writtenOff = -sum((m) => inPeriod(m) && m.kind === 'administer')
    const corrections = sum((m) => inPeriod(m) && isCorrection(m.kind))
    return { drug: d.name, unit: d.unit, drugFields: readFields(d.fields), opening, received, writtenOff, corrections, closing: opening + received - writtenOff + corrections }
  }).filter((r) => r.opening || r.received || r.writtenOff || r.corrections || r.closing)
}

function stockColumns(defs: FieldDef[], p?: Period): Column<StockMonthRow>[] {
  // "На 01.12", or "На 01.12 08:00" when the period starts or ends inside a day (English "On 01/12"); "На початок" and "На кінець" in the catalog, before a period is chosen.
  const at = (d: string, time: string) => t('reports.columns.stock.at', { date: `${formatDay(d).slice(0, 5)}${p!.fromTime === DAY_START && p!.toTime === DAY_END ? '' : ` ${time}`}` })
  const n = (key: keyof StockMonthRow, label: string) => col<StockMonthRow>({ key: `stock.${key}`, label, group: groupText('movement'), kind: 'number', summable: key !== 'opening' && key !== 'closing', raw: (r) => r[key], cell: (r) => r[key] as number })
  return [
    col<StockMonthRow>({ key: 'drug.name', label: t('reports.columns.drug.name'), group: groupText('drug'), kind: 'text', raw: (r) => r.drug, cell: (r) => r.drug }),
    col<StockMonthRow>({ key: 'drug.unit', label: t('reports.columns.drug.unit'), group: groupText('drug'), kind: 'text', raw: (r) => r.unit, cell: (r) => r.unit }),
    ...fieldColumns<StockMonthRow>(defs.filter((d) => d.object === 'drug'), 'drug', groupText('drug'), (r) => r.drugFields),
    n('opening', p ? at(p.from, p.fromTime) : t('reports.columns.stock.opening')),
    n('received', t('reports.columns.stock.received')),
    n('writtenOff', t('reports.columns.stock.writtenOff')),
    n('corrections', t('reports.columns.stock.corrections')),
    n('closing', p ? at(p.to, p.toTime) : t('reports.columns.stock.closing')),
  ]
}

/* ---------- source: stays ---------- */

interface StayRow { patient: string; historyNo: string; patientFields: FieldValues; stayFields: FieldValues; admittedAt: string; endedAt: string | null; status: string; statusKey: string; bed: string; days: number; doses: number }

async function stayRows(db: Db, { start, end }: Bounds): Promise<StayRow[]> {
  const [stays, statuses, doses] = await Promise.all([
    db.selectFrom('admissions').innerJoin('patients', 'patients.id', 'admissions.patient_id')
      .innerJoin('beds', 'beds.id', 'admissions.bed_id').innerJoin('rooms', 'rooms.id', 'beds.room_id')
      .select(['admissions.id', 'admissions.admitted_at', 'admissions.discharged_at', 'admissions.status_id', 'admissions.fields as stayFields',
        'patients.last_name', 'patients.first_name', 'patients.history_no', 'patients.fields as patientFields', 'rooms.name as room', 'beds.number as bedNumber'])
      .where('admissions.admitted_at', '<', end)
      .where((eb) => eb.or([eb('admissions.discharged_at', 'is', null), eb('admissions.discharged_at', '>=', start)]))
      .orderBy('admissions.admitted_at').execute(),
    listStatuses(db),
    db.selectFrom('administrations').select(['admission_id', 'corrects_id']).where('given_at', '>=', start).where('given_at', '<', end).execute(),
  ])
  const byId = new Map(statuses.map((s) => [s.id, s]))
  const count = new Map<string, number>()
  for (const d of doses) if (!d.corrects_id) count.set(d.admission_id, (count.get(d.admission_id) ?? 0) + 1)
  return stays.map((s) => ({
    patient: fullName(s.last_name, s.first_name), historyNo: s.history_no, patientFields: readFields(s.patientFields), stayFields: readFields(s.stayFields),
    admittedAt: s.admitted_at, endedAt: s.discharged_at, status: byId.get(s.status_id)?.label ?? '', statusKey: byId.get(s.status_id)?.key ?? '', bed: bedCode(s.room, s.bedNumber),
    days: stayDays(s.admitted_at, s.discharged_at),
    doses: count.get(s.id) ?? 0,
  }))
}

function stayColumns(defs: FieldDef[], statuses: Option[]): Column<StayRow>[] {
  return [
    col<StayRow>({ key: 'patient.name', label: t('reports.columns.patient.name'), group: groupText('patient'), kind: 'text', raw: (r) => r.patient, cell: (r) => r.patient }),
    col<StayRow>({ key: 'patient.historyNo', label: t('reports.columns.patient.historyNo'), group: groupText('patient'), kind: 'text', raw: (r) => r.historyNo, cell: (r) => r.historyNo }),
    ...fieldColumns<StayRow>(defs.filter((d) => d.object === 'patient'), 'patient', groupText('patient'), (r) => r.patientFields),
    col<StayRow>({ key: 'stay.admittedAt', label: t('reports.columns.stay.admittedAt'), group: groupText('stay'), kind: 'datetime', raw: (r) => r.admittedAt, cell: (r) => r.admittedAt }),
    col<StayRow>({ key: 'stay.endedAt', label: t('reports.columns.stay.endedAt'), group: groupText('stay'), kind: 'datetime', raw: (r) => r.endedAt, cell: (r) => r.endedAt }),
    col<StayRow>({ key: 'stay.status', label: t('reports.columns.stay.status'), group: groupText('stay'), kind: 'text', options: statuses, raw: (r) => r.statusKey, cell: (r) => r.status }),
    col<StayRow>({ key: 'stay.bed', label: t('reports.columns.stay.bed'), group: groupText('stay'), kind: 'text', raw: (r) => r.bed, cell: (r) => r.bed }),
    col<StayRow>({ key: 'stay.days', label: t('reports.columns.stay.days'), group: groupText('stay'), kind: 'number', raw: (r) => r.days, cell: (r) => r.days }),
    col<StayRow>({ key: 'stay.doses', label: t('reports.columns.stay.doses'), group: groupText('stay'), kind: 'number', summable: true, raw: (r) => r.doses, cell: (r) => r.doses }),
    ...fieldColumns<StayRow>(defs.filter((d) => d.object === 'admission'), 'stay', groupText('stay'), (r) => r.stayFields),
  ]
}

/* ---------- catalog and running ---------- */

/** A source's words in the reader's language, read when the catalog is asked for or a report runs. */
const sourceText = (source: ReportSource) => ({ label: t(`reports.sources.${source}.label`), description: t(`reports.sources.${source}.description`) })

interface Period { from: string; to: string; fromTime: string; toTime: string }

async function columnsFor(db: Db, source: ReportSource, period?: Period): Promise<Column<never>[]> {
  const defs = await listFieldDefs(db)
  if (source === 'administrations') return doseColumns(defs) as Column<never>[]
  if (source === 'stock') return stockColumns(defs, period) as Column<never>[]
  // Filtered by key, like every other status tool; shown by label.
  const statuses = (await listStatuses(db)).filter((s) => !s.archived).map((s) => ({ value: s.key, label: s.label }))
  return stayColumns(defs, statuses) as Column<never>[]
}

const strip = ({ raw: _r, cell: _c, ...c }: Column<never>): ReportColumn => c

/** Everything the setup page offers: each source with its columns. */
export async function reportCatalog(db: Db): Promise<ReportSourceInfo[]> {
  const out: ReportSourceInfo[] = []
  for (const key of ['administrations', 'stock', 'stays'] as const) out.push({ key, ...sourceText(key), columns: (await columnsFor(db, key)).map(strip) })
  return out
}

/**
 * Does a row's stored value pass a filter: the same engine and operators as a field's conditions.
 * Values compare as the column stores them (an option's value, "true"/"false"); numbers and dates
 * also compare by size.
 */
function matches(f: ReportFilter, value: unknown): boolean {
  const numeric = typeof value === 'number'
  const asStored = (x: unknown) => (numeric && x !== '' && !Number.isNaN(Number(x)) ? Number(x) : String(x))
  const stored = Array.isArray(value) ? value.map(String) : value === null || value === undefined ? null : numeric ? value : String(value)
  const target = Array.isArray(f.value) ? f.value.map(asStored) : f.value === undefined ? true : asStored(f.value)
  return evaluate({ field: 'v', [f.op]: target } as Condition, { v: stored as FieldValues[string] })
}

/** The keys of every field ever defined, archived ones too: a saved report may still name them. */
async function knownFieldKeys(db: Db) {
  return new Set((await db.selectFrom('field_defs').select(['object', 'key']).execute()).map((f) => `${f.object === 'admission' ? 'stay' : f.object}.${f.key}`))
}

/**
 * Check a definition against its source's columns, the same for running, saving and the app:
 * a column, a grouping or a filter that the source doesn't have is refused (a typo must not give
 * every row back), and so is a choice that isn't one of the column's options. Columns of archived
 * fields are only skipped (a saved report may name them); the summary names them.
 */
function checkDefinition(def: ReportDefinition, byKey: Map<string, Column<never>>, archived: Set<string>) {
  const errors: ConstructorParameters<typeof ValidationError>[0] = []
  const unknown = (key: string) => !byKey.has(key) && !archived.has(key)
  const source = sourceText(def.source).label
  for (const [i, key] of def.columns.entries()) if (unknown(key)) errors.push({ field: `definition.columns.${i}`, code: 'unknown_column', message: t('reports.errors.unknownColumn', { key, source }) })
  if (def.groupBy && unknown(def.groupBy)) errors.push({ field: 'definition.groupBy', code: 'unknown_column', message: t('reports.errors.unknownColumn', { key: def.groupBy, source }) })
  for (const [i, f] of def.filters.entries()) {
    const c = byKey.get(f.column)
    if (!c) { if (unknown(f.column)) errors.push({ field: `definition.filters.${i}.column`, code: 'unknown_column', message: t('reports.errors.unknownColumn', { key: f.column, source }) }); continue }
    const values = f.value === undefined ? [] : Array.isArray(f.value) ? f.value : [f.value]
    const bad = c.options ? values.map(String).filter((v) => !c.options!.some((o) => o.value === v)) : []
    if (bad.length) errors.push({ field: `definition.filters.${i}.value`, code: 'option', message: t('reports.errors.filterOption', { column: c.label, value: bad.join(', ') }), allowed: c.options })
  }
  if (errors.length) throw new ValidationError(errors)
}

/** A saved report (built-in or the ward's own) by id. */
async function savedReport(db: Db, id: string): Promise<SavedReport> {
  const report = (await listReports(db)).find((r) => r.id === id)
  if (!report) throw notFound(t('reports.nouns.report'))
  return report
}

/**
 * Run a report for a period: rows, totals, per-group counts and sums, and a plain summary of what
 * was asked. A definition is checked strictly; a saved report (reportId) runs as saved.
 * @throws AppError 404 for an unknown reportId, 422 `definition_required`, 422 `no_columns`, ValidationError 422 (`unknown_column`, `option`)
 */
export async function runReport(db: Db, input: RunReportInput): Promise<ReportResult> {
  const saved = input.reportId ? await savedReport(db, input.reportId) : null
  const def = saved?.definition ?? input.definition
  if (!def) throw new AppError(422, 'definition_required', t('reports.validation.definitionOrId'), 'definition')
  const { from, to, fromTime = DAY_START, toTime = DAY_END } = input
  const period = { from, to, fromTime, toTime }
  const all = await columnsFor(db, def.source, period)
  const byKey = new Map(all.map((c) => [c.key, c]))
  const archived = await knownFieldKeys(db)
  for (const key of byKey.keys()) archived.delete(key)
  checkDefinition(def, byKey, archived)
  const skipped = def.columns.filter((k) => !byKey.has(k))
  const columns = def.columns.map((k) => byKey.get(k)).filter((c): c is Column<never> => Boolean(c))
  if (!columns.length) throw new AppError(422, 'no_columns', t('reports.errors.noColumns'), 'columns')

  const range = periodRange(from, to, fromTime, toTime)
  const source = def.source === 'administrations' ? await doseRows(db, range) : def.source === 'stock' ? await stockRows(db, range) : await stayRows(db, range)
  let rows = source as never[]
  for (const f of def.filters) {
    const c = byKey.get(f.column)
    if (c) rows = rows.filter((r) => matches(f, c.raw(r)))
  }
  const group = def.groupBy ? byKey.get(def.groupBy) : undefined
  if (group) rows = [...rows].sort((a, b) => String(group.cell(a) ?? '').localeCompare(String(group.cell(b) ?? ''), intlLocale()))

  const shown = [...columns, ...(group && !columns.includes(group) ? [group] : [])]
  const out = rows.map((r) => Object.fromEntries(shown.map((c) => [c.key, c.cell(r)])))
  const summable = columns.filter((x) => x.summable)
  const sums = (list: typeof out) => Object.fromEntries(summable.map((c) => [c.key, list.reduce((s, r) => s + (typeof r[c.key] === 'number' ? (r[c.key] as number) : 0), 0)]))
  const groups: ReportResult['groups'] = []
  if (group) {
    for (const row of out) {
      const value = row[group.key] ?? null
      const last = groups.at(-1)
      if (last && last.value === value) last.count++
      else groups.push({ value, count: 1, totals: {} })
    }
    let at = 0
    for (const g of groups) { g.totals = sums(out.slice(at, at + g.count)); at += g.count }
  }

  const filterText = def.filters.map((f) => {
    const c = byKey.get(f.column)
    const value = Array.isArray(f.value) ? f.value.map((v) => c?.options?.find((o) => o.value === v)?.label ?? v).join(', ') : c?.options?.find((o) => o.value === String(f.value))?.label ?? f.value
    return `${c?.label ?? f.column} ${t(`reports.ops.${f.op}`)}${f.op === 'empty' || f.op === 'notEmpty' ? '' : ` ${String(value)}`}`
  })
  const whole = fromTime === DAY_START && toTime === DAY_END
  const summary = [
    t('reports.summary.what', { source: sourceText(def.source).label.toLowerCase() }),
    t('reports.summary.period', { from: `${formatDay(from)}${whole ? '' : ` ${fromTime}`}`, to: `${formatDay(to)}${whole ? '' : ` ${toTime}`}` }),
    group ? t('reports.summary.grouping', { column: group.label }) : t('reports.summary.noGrouping'),
    filterText.length ? t('reports.summary.filters', { filters: filterText.join('; ') }) : t('reports.summary.noFilters'),
    skipped.length ? t('reports.summary.skipped', { list: skipped.join(', ') }) : '',
  ].filter(Boolean).join(' ')

  return {
    name: input.name || saved?.name || t('reports.defaultName'), from, to, fromTime, toTime, generatedAt: new Date().toISOString(),
    columns: shown.map(strip),
    rows: input.rows === false ? [] : out, count: out.length, totals: sums(out), groups, summary,
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
  }
}

/* ---------- saved reports ---------- */

/** Ready-made reports every ward starts with; they can be run and copied. Names are translated when listed. */
export const BUILT_IN: (Omit<SavedReport, 'name'> & { name: MessageKey })[] = [
  {
    id: 'builtin:writeoffs', name: 'reports.builtin.writeoffs', builtIn: true, updatedAt: null,
    definition: { source: 'administrations', columns: ['dose.givenAt', 'patient.name', 'patient.historyNo', 'stay.diagnosis', 'drug.name', 'drug.detail', 'dose.quantity', 'dose.unit', 'dose.signer'], filters: [], groupBy: null },
  },
  {
    id: 'builtin:monthly_stock', name: 'reports.builtin.monthlyStock', builtIn: true, updatedAt: null,
    definition: { source: 'stock', columns: ['drug.name', 'drug.detail', 'drug.unit', 'stock.opening', 'stock.received', 'stock.writtenOff', 'stock.corrections', 'stock.closing'], filters: [], groupBy: null },
  },
]

/** Built-in reports (in the reader's language), then the ward's saved ones by name; archived ones are left out. */
export async function listReports(db: Db): Promise<SavedReport[]> {
  const rows = await db.selectFrom('reports').selectAll().where('archived_at', 'is', null).orderBy('name').execute()
  return [...BUILT_IN.map((r) => ({ ...r, name: t(r.name) })), ...rows.map((r) => ({ id: r.id, name: r.name, definition: JSON.parse(r.definition) as ReportDefinition, builtIn: false, updatedAt: r.updated_at }))]
}

/** One name per saved report, so "run «Антибіотики: тиждень»" means one report. */
async function uniqueReportName(db: Db, name: string, self?: string) {
  const taken = (await listReports(db)).some((r) => r.id !== self && r.name.toLocaleLowerCase() === name.toLocaleLowerCase())
  if (taken) throw new AppError(409, 'name_taken', t('reports.errors.nameTaken', { name }), 'name')
}

/** A definition is saved only if it would run: the same check as running it. */
async function checkSaved(db: Db, def: ReportDefinition) {
  const byKey = new Map((await columnsFor(db, def.source)).map((c) => [c.key, c]))
  checkDefinition(def, byKey, new Set())
}

/**
 * Save a new report. Built-in reports are copied this way: same definition, a name of its own.
 * @returns `{ id, report, message }`
 * @throws AppError 409 `name_taken`, ValidationError 422 for a definition that wouldn't run
 */
export async function saveReport(db: Db, user: CurrentUser, input: { name: string; definition: ReportDefinition }) {
  await checkSaved(db, input.definition)
  await uniqueReportName(db, input.name)
  const at = new Date().toISOString()
  const id = newId('report')
  await db.insertInto('reports').values({ id, name: input.name, definition: JSON.stringify(input.definition), created_by: user.id as UserId, created_at: at, updated_at: at, archived_at: null }).execute()
  await audit(db, { userId: user.id, action: 'create', object: 'report', objectId: id, data: { name: input.name } })
  return { id: id as string, report: await savedReport(db, id), message: t('reports.saved', { name: input.name }) }
}

/**
 * Change a saved report: only what the patch sends; in the definition, only the parts sent
 * (columns, filters, groupBy), so renaming keeps its filters. Built-in reports don't change.
 * @returns `{ id, report, message }`
 * @throws AppError 409 `built_in`, 404, 409 `name_taken`, ValidationError 422
 */
export async function updateReport(db: Db, user: CurrentUser, id: string, patch: z.input<typeof reportPatch>) {
  if (id.startsWith('builtin:')) throw new AppError(409, 'built_in', t('reports.errors.builtIn'))
  const current = await savedReport(db, id)
  const name = patch.name ?? current.name
  const definition = parseInput(reportDefinition, { ...current.definition, ...Object.fromEntries(Object.entries(patch.definition ?? {}).filter(([, v]) => v !== undefined)) })
  await checkSaved(db, definition)
  await uniqueReportName(db, name, id)
  await db.updateTable('reports').set({ name, definition: JSON.stringify(definition), updated_at: new Date().toISOString() }).where('id', '=', id as ReportId).execute()
  await audit(db, { userId: user.id, action: 'update', object: 'report', objectId: id, data: { name } })
  return { id, report: await savedReport(db, id), message: t('reports.saved', { name }) }
}

/**
 * Saved reports are archived, not deleted: the audit log may refer to them.
 * @throws AppError 409 `built_in`, 404
 */
export async function archiveReport(db: Db, user: CurrentUser, id: string) {
  if (id.startsWith('builtin:')) throw new AppError(409, 'built_in', t('reports.errors.builtIn'))
  const row = await db.selectFrom('reports').select(['id', 'name']).where('id', '=', id as ReportId).where('archived_at', 'is', null).executeTakeFirst()
  if (!row) throw notFound(t('reports.nouns.report'))
  await db.updateTable('reports').set({ archived_at: new Date().toISOString() }).where('id', '=', row.id).execute()
  await audit(db, { userId: user.id, action: 'archive', object: 'report', objectId: row.id, data: { name: row.name } })
  return { message: t('reports.archived', { name: row.name }) }
}
