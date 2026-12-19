import { newId, type ReportId, type UserId } from '#shared/ids'
import type { CurrentUser } from '#shared/types/auth'
import { formatValue, isEmpty } from '#shared/fields/engine'
import type { FieldDef, FieldValues } from '#shared/fields/types'
import type { ReportDefinition, ReportFilter, ReportSource } from '#shared/schemas/reports'
import type { Cell, ReportColumn, ReportResult, ReportSourceInfo, SavedReport } from '#shared/types/reports'
import { bedCode } from '#shared/utils/beds'
import { formatDay } from '#shared/utils/dates'
import { fullName } from '#shared/utils/names'
import type { Db } from '../db/client'
import { audit } from './audit'
import { AppError, notFound } from './errors'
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

/** Columns for a clinic's fields, reading the field values through `pick`. */
function fieldColumns<Row>(defs: FieldDef[], prefix: string, group: string, pick: (row: Row) => FieldValues): Column<Row>[] {
  return defs.filter((d) => !d.archived).map((d) => col<Row>({
    key: `${prefix}.${d.key}`, label: d.label, group,
    kind: d.type === 'number' || (d.type === 'computed' && d.compute?.fn !== 'bsa_m2') ? 'number' : d.type === 'date' ? 'date' : 'text',
    options: d.type === 'select' || d.type === 'multiselect' ? d.options.filter((o) => !o.archived).map(({ value, label }) => ({ value, label }))
      : d.type === 'boolean' ? [{ value: 'true', label: 'так' }, { value: 'false', label: 'ні' }] : undefined,
    raw: (r) => { const v = pick(r)[d.key]; return typeof v === 'boolean' ? String(v) : v },
    cell: (r) => {
      const values = pick(r)
      if (d.type === 'number') return typeof values[d.key] === 'number' ? (values[d.key] as number) : null
      if (d.type === 'date') return (values[d.key] as string | null) ?? null
      const shown = formatValue(d, values)
      return shown === '—' ? null : shown
    },
  }))
}

const localStart = (day: string) => new Date(`${day}T00:00:00`).toISOString()
const localEnd = (day: string) => { const d = new Date(`${day}T00:00:00`); d.setDate(d.getDate() + 1); return d.toISOString() }

/* ---------- source: write-offs ---------- */

interface DoseRow {
  givenAt: string; recordedAt: string; quantity: number; unit: string; signer: string; witness: string | null; corrected: boolean; reason: string | null
  patient: string; historyNo: string; patientFields: FieldValues; stayFields: FieldValues; bed: string
  drug: string; controlled: boolean; drugFields: FieldValues
}

async function doseRows(db: Db, from: string, to: string): Promise<DoseRow[]> {
  const rows = await db.selectFrom('administrations as a')
    .innerJoin('admissions', 'admissions.id', 'a.admission_id')
    .innerJoin('patients', 'patients.id', 'admissions.patient_id')
    .innerJoin('drugs', 'drugs.id', 'a.drug_id')
    .innerJoin('users', 'users.id', 'a.given_by')
    .innerJoin('beds', 'beds.id', 'a.bed_id')
    .innerJoin('rooms', 'rooms.id', 'beds.room_id')
    .leftJoin('users as witness', 'witness.id', 'a.witness_id')
    .select([
      'witness.name as witness', 'a.id', 'a.corrects_id', 'a.given_at', 'a.recorded_at', 'a.quantity', 'a.reason',
      'patients.last_name', 'patients.first_name', 'patients.history_no', 'patients.fields as patientFields', 'admissions.fields as stayFields',
      'drugs.name as drug', 'drugs.unit', 'drugs.controlled', 'drugs.fields as drugFields', 'users.name as signer', 'rooms.name as room', 'beds.number as bedNumber',
    ])
    .where('a.given_at', '>=', localStart(from)).where('a.given_at', '<', localEnd(to))
    .orderBy('a.given_at').execute()
  // The journal is append-only; a report shows each dose once, with its corrected quantity.
  const fix = new Map(rows.filter((r) => r.corrects_id).map((r) => [r.corrects_id!, r]))
  const final = (r: (typeof rows)[number]) => { let x = r; for (let n = fix.get(x.id); n; n = fix.get(n.id)) x = n; return x }
  return rows.filter((r) => !r.corrects_id).map((r) => ({ r, f: final(r) })).filter(({ f }) => f.quantity > 0).map(({ r, f }) => ({
    givenAt: r.given_at, recordedAt: r.recorded_at, quantity: f.quantity, unit: r.unit, signer: r.signer, witness: r.witness, corrected: f !== r, reason: f !== r ? f.reason : null,
    patient: fullName(r.last_name, r.first_name), historyNo: r.history_no, patientFields: readFields(r.patientFields), stayFields: readFields(r.stayFields),
    bed: bedCode(r.room, r.bedNumber), drug: r.drug, controlled: r.controlled === 1, drugFields: readFields(r.drugFields),
  }))
}

function doseColumns(defs: FieldDef[]): Column<DoseRow>[] {
  const yesNo = [{ value: 'true', label: 'так' }, { value: 'false', label: 'ні' }]
  return [
    col<DoseRow>({ key: 'dose.givenAt', label: 'Дата і час', group: 'Списання', kind: 'datetime', raw: (r) => r.givenAt, cell: (r) => r.givenAt }),
    col<DoseRow>({ key: 'dose.quantity', label: 'Кількість', group: 'Списання', kind: 'number', summable: true, raw: (r) => r.quantity, cell: (r) => r.quantity }),
    col<DoseRow>({ key: 'dose.unit', label: 'Одиниця', group: 'Списання', kind: 'text', raw: (r) => r.unit, cell: (r) => r.unit }),
    col<DoseRow>({ key: 'dose.signer', label: 'Підпис', group: 'Списання', kind: 'text', raw: (r) => r.signer, cell: (r) => r.signer }),
    col<DoseRow>({ key: 'dose.witness', label: 'Свідок', group: 'Списання', kind: 'text', raw: (r) => r.witness, cell: (r) => r.witness }),
    col<DoseRow>({ key: 'dose.recordedAt', label: 'Записано', group: 'Списання', kind: 'datetime', raw: (r) => r.recordedAt, cell: (r) => r.recordedAt }),
    col<DoseRow>({ key: 'dose.corrected', label: 'Виправлено', group: 'Списання', kind: 'text', options: yesNo, raw: (r) => String(r.corrected), cell: (r) => (r.corrected ? `так${r.reason ? `: ${r.reason}` : ''}` : 'ні') }),
    col<DoseRow>({ key: 'dose.bed', label: 'Ліжко', group: 'Списання', kind: 'text', raw: (r) => r.bed, cell: (r) => r.bed }),
    col<DoseRow>({ key: 'patient.name', label: 'Прізвище та ім’я', group: 'Пацієнт', kind: 'text', raw: (r) => r.patient, cell: (r) => r.patient }),
    col<DoseRow>({ key: 'patient.historyNo', label: 'Номер історії', group: 'Пацієнт', kind: 'text', raw: (r) => r.historyNo, cell: (r) => r.historyNo }),
    ...fieldColumns<DoseRow>(defs.filter((d) => d.object === 'patient'), 'patient', 'Пацієнт', (r) => r.patientFields),
    ...fieldColumns<DoseRow>(defs.filter((d) => d.object === 'admission'), 'stay', 'Перебування', (r) => r.stayFields),
    col<DoseRow>({ key: 'drug.name', label: 'Назва препарату', group: 'Препарат', kind: 'text', raw: (r) => r.drug, cell: (r) => r.drug }),
    col<DoseRow>({ key: 'drug.controlled', label: 'Наркотичний', group: 'Препарат', kind: 'text', options: yesNo, raw: (r) => String(r.controlled), cell: (r) => (r.controlled ? 'так' : 'ні') }),
    ...fieldColumns<DoseRow>(defs.filter((d) => d.object === 'drug'), 'drug', 'Препарат', (r) => r.drugFields),
  ]
}

/* ---------- source: stock movement per drug ---------- */

interface StockMonthRow { drug: string; unit: string; controlled: boolean; drugFields: FieldValues; opening: number; received: number; writtenOff: number; corrections: number; closing: number }

async function stockRows(db: Db, from: string, to: string): Promise<StockMonthRow[]> {
  const [drugs, moves] = await Promise.all([
    db.selectFrom('drugs').selectAll().orderBy('name').execute(),
    db.selectFrom('stock_movements').select(['drug_id', 'kind', 'quantity', 'created_at']).execute(),
  ])
  const start = localStart(from)
  const end = localEnd(to)
  return drugs.map((d) => {
    const own = moves.filter((m) => m.drug_id === d.id)
    const sum = (f: (m: (typeof own)[number]) => boolean) => own.filter(f).reduce((s, m) => s + m.quantity, 0)
    const inPeriod = (m: (typeof own)[number]) => m.created_at >= start && m.created_at < end
    const opening = sum((m) => m.created_at < start)
    const received = sum((m) => inPeriod(m) && m.kind === 'receive')
    const writtenOff = -sum((m) => inPeriod(m) && m.kind === 'administer')
    const corrections = sum((m) => inPeriod(m) && (m.kind === 'correction' || m.kind === 'adjust'))
    return { drug: d.name, unit: d.unit, controlled: d.controlled === 1, drugFields: readFields(d.fields), opening, received, writtenOff, corrections, closing: opening + received - writtenOff + corrections }
  }).filter((r) => r.opening || r.received || r.writtenOff || r.corrections || r.closing)
}

function stockColumns(defs: FieldDef[], from: string, to: string): Column<StockMonthRow>[] {
  const yesNo = [{ value: 'true', label: 'так' }, { value: 'false', label: 'ні' }]
  const n = (key: keyof StockMonthRow, label: string) => col<StockMonthRow>({ key: `stock.${key}`, label, group: 'Рух', kind: 'number', summable: key !== 'opening' && key !== 'closing', raw: (r) => r[key], cell: (r) => r[key] as number })
  return [
    col<StockMonthRow>({ key: 'drug.name', label: 'Назва препарату', group: 'Препарат', kind: 'text', raw: (r) => r.drug, cell: (r) => r.drug }),
    col<StockMonthRow>({ key: 'drug.unit', label: 'Одиниця', group: 'Препарат', kind: 'text', raw: (r) => r.unit, cell: (r) => r.unit }),
    col<StockMonthRow>({ key: 'drug.controlled', label: 'Наркотичний', group: 'Препарат', kind: 'text', options: yesNo, raw: (r) => String(r.controlled), cell: (r) => (r.controlled ? 'так' : 'ні') }),
    ...fieldColumns<StockMonthRow>(defs.filter((d) => d.object === 'drug'), 'drug', 'Препарат', (r) => r.drugFields),
    n('opening', `На ${formatDay(from).slice(0, 5)}`),
    n('received', 'Отримано'),
    n('writtenOff', 'Списано'),
    n('corrections', 'Виправлення'),
    n('closing', `На ${formatDay(to).slice(0, 5)}`),
  ]
}

/* ---------- source: stays ---------- */

interface StayRow { patient: string; historyNo: string; patientFields: FieldValues; stayFields: FieldValues; admittedAt: string; endedAt: string | null; status: string; bed: string; days: number; doses: number }

async function stayRows(db: Db, from: string, to: string): Promise<StayRow[]> {
  const start = localStart(from)
  const end = localEnd(to)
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
  const label = new Map(statuses.map((s) => [s.id, s.label]))
  const count = new Map<string, number>()
  for (const d of doses) if (!d.corrects_id) count.set(d.admission_id, (count.get(d.admission_id) ?? 0) + 1)
  return stays.map((s) => ({
    patient: fullName(s.last_name, s.first_name), historyNo: s.history_no, patientFields: readFields(s.patientFields), stayFields: readFields(s.stayFields),
    admittedAt: s.admitted_at, endedAt: s.discharged_at, status: label.get(s.status_id) ?? '', bed: bedCode(s.room, s.bedNumber),
    days: Math.max(0, Math.floor(((s.discharged_at ? Date.parse(s.discharged_at) : Date.now()) - Date.parse(s.admitted_at)) / 86_400_000)),
    doses: count.get(s.id) ?? 0,
  }))
}

function stayColumns(defs: FieldDef[], statuses: { value: string; label: string }[]): Column<StayRow>[] {
  return [
    col<StayRow>({ key: 'patient.name', label: 'Прізвище та ім’я', group: 'Пацієнт', kind: 'text', raw: (r) => r.patient, cell: (r) => r.patient }),
    col<StayRow>({ key: 'patient.historyNo', label: 'Номер історії', group: 'Пацієнт', kind: 'text', raw: (r) => r.historyNo, cell: (r) => r.historyNo }),
    ...fieldColumns<StayRow>(defs.filter((d) => d.object === 'patient'), 'patient', 'Пацієнт', (r) => r.patientFields),
    col<StayRow>({ key: 'stay.admittedAt', label: 'Прийнято', group: 'Перебування', kind: 'datetime', raw: (r) => r.admittedAt, cell: (r) => r.admittedAt }),
    col<StayRow>({ key: 'stay.endedAt', label: 'Завершено', group: 'Перебування', kind: 'datetime', raw: (r) => r.endedAt, cell: (r) => r.endedAt }),
    col<StayRow>({ key: 'stay.status', label: 'Статус', group: 'Перебування', kind: 'text', options: statuses, raw: (r) => r.status, cell: (r) => r.status }),
    col<StayRow>({ key: 'stay.bed', label: 'Ліжко', group: 'Перебування', kind: 'text', raw: (r) => r.bed, cell: (r) => r.bed }),
    col<StayRow>({ key: 'stay.days', label: 'Днів', group: 'Перебування', kind: 'number', raw: (r) => r.days, cell: (r) => r.days }),
    col<StayRow>({ key: 'stay.doses', label: 'Списань за період', group: 'Перебування', kind: 'number', summable: true, raw: (r) => r.doses, cell: (r) => r.doses }),
    ...fieldColumns<StayRow>(defs.filter((d) => d.object === 'admission'), 'stay', 'Перебування', (r) => r.stayFields),
  ]
}

/* ---------- catalog and running ---------- */

const SOURCE_TEXT: Record<ReportSource, { label: string; description: string }> = {
  administrations: { label: 'Списання', description: 'Кожен запис журналу окремим рядком, з виправленою кількістю' },
  stock: { label: 'Рух складу', description: 'По препаратах: на початок, отримано, списано, на кінець' },
  stays: { label: 'Перебування', description: 'Пацієнти, що лежали у відділенні за період' },
}

async function columnsFor(db: Db, source: ReportSource, from = '2000-01-01', to = '2000-01-31'): Promise<Column<never>[]> {
  const defs = await listFieldDefs(db)
  if (source === 'administrations') return doseColumns(defs) as Column<never>[]
  if (source === 'stock') return stockColumns(defs, from, to) as Column<never>[]
  const statuses = (await listStatuses(db)).map((s) => ({ value: s.label, label: s.label }))
  return stayColumns(defs, statuses) as Column<never>[]
}

const strip = ({ raw: _r, cell: _c, ...c }: Column<never>): ReportColumn => c

/** Everything the setup page offers: each source with its columns. */
export async function reportCatalog(db: Db): Promise<ReportSourceInfo[]> {
  const out: ReportSourceInfo[] = []
  for (const key of ['administrations', 'stock', 'stays'] as const) out.push({ key, ...SOURCE_TEXT[key], columns: (await columnsFor(db, key)).map(strip) })
  return out
}

function matches(f: ReportFilter, value: unknown): boolean {
  const list = Array.isArray(value) ? value.map(String) : [value === null || value === undefined ? '' : String(value)]
  switch (f.op) {
    case 'empty': return isEmpty(value)
    case 'notEmpty': return !isEmpty(value)
    case 'eq': return list.includes(String(f.value ?? ''))
    case 'neq': return !list.includes(String(f.value ?? ''))
    case 'in': return Array.isArray(f.value) && list.some((x) => (f.value as string[]).includes(x))
  }
}

const OP_TEXT: Record<ReportFilter['op'], string> = { eq: '=', neq: '≠', in: 'одне з', notEmpty: 'заповнено', empty: 'не заповнено' }

/** Run a report for a period: rows, totals and a plain summary of what was asked. */
export async function runReport(db: Db, input: { name?: string; definition: ReportDefinition; from: string; to: string }): Promise<ReportResult> {
  const { definition: def, from, to } = input
  const all = await columnsFor(db, def.source, from, to)
  const byKey = new Map(all.map((c) => [c.key, c]))
  const unknown = def.columns.filter((k) => !byKey.has(k))
  const columns = def.columns.map((k) => byKey.get(k)).filter((c): c is Column<never> => Boolean(c))
  if (!columns.length) throw new AppError(422, 'no_columns', 'Жодне з обраних полів більше не існує. Додайте поля.', 'columns')

  const source = def.source === 'administrations' ? await doseRows(db, from, to) : def.source === 'stock' ? await stockRows(db, from, to) : await stayRows(db, from, to)
  let rows = source as never[]
  for (const f of def.filters) {
    const c = byKey.get(f.column)
    if (c) rows = rows.filter((r) => matches(f, c.raw(r)))
  }
  const group = def.groupBy ? byKey.get(def.groupBy) : undefined
  if (group) rows = [...rows].sort((a, b) => String(group.cell(a) ?? '').localeCompare(String(group.cell(b) ?? ''), 'uk'))

  const out = rows.map((r) => Object.fromEntries([...columns, ...(group && !columns.includes(group) ? [group] : [])].map((c) => [c.key, c.cell(r)])))
  const totals: Record<string, number> = {}
  for (const c of columns.filter((x) => x.summable)) totals[c.key] = out.reduce((s, r) => s + (typeof r[c.key] === 'number' ? (r[c.key] as number) : 0), 0)

  const filterText = def.filters.map((f) => {
    const c = byKey.get(f.column)
    const value = Array.isArray(f.value) ? f.value.map((v) => c?.options?.find((o) => o.value === v)?.label ?? v).join(', ') : c?.options?.find((o) => o.value === String(f.value))?.label ?? f.value
    return `${c?.label ?? f.column} ${OP_TEXT[f.op]}${f.op === 'empty' || f.op === 'notEmpty' ? '' : ` ${String(value)}`}`
  })
  const summary = [
    `Що: ${SOURCE_TEXT[def.source].label.toLowerCase()}.`,
    group ? `Групування: ${group.label}.` : 'Без групування.',
    filterText.length ? `Фільтри: ${filterText.join('; ')}.` : 'Фільтрів немає.',
    unknown.length ? `Пропущено поля, яких уже немає: ${unknown.length}.` : '',
  ].filter(Boolean).join(' ')

  return {
    name: input.name || 'Звіт', from, to, generatedAt: new Date().toISOString(),
    columns: [...columns, ...(group && !columns.includes(group) ? [group] : [])].map(strip),
    rows: out, totals, summary,
  }
}

/* ---------- saved reports ---------- */

/** Ready-made reports every ward starts with; they can be run and copied. */
export const BUILT_IN: SavedReport[] = [
  {
    id: 'builtin:writeoffs', name: 'Списання з даними пацієнта', builtIn: true, updatedAt: null,
    definition: { source: 'administrations', columns: ['dose.givenAt', 'patient.name', 'patient.historyNo', 'stay.diagnosis', 'drug.name', 'drug.detail', 'dose.quantity', 'dose.unit', 'dose.signer'], filters: [], groupBy: null },
  },
  {
    id: 'builtin:monthly_stock', name: 'Місячний звіт для складу', builtIn: true, updatedAt: null,
    definition: { source: 'stock', columns: ['drug.name', 'drug.detail', 'drug.unit', 'stock.opening', 'stock.received', 'stock.writtenOff', 'stock.corrections', 'stock.closing'], filters: [], groupBy: null },
  },
  {
    id: 'builtin:controlled', name: 'Наркотичні засоби', builtIn: true, updatedAt: null,
    definition: { source: 'administrations', columns: ['dose.givenAt', 'patient.name', 'patient.historyNo', 'drug.name', 'dose.quantity', 'dose.unit', 'dose.signer', 'dose.witness'], filters: [{ column: 'drug.controlled', op: 'eq', value: 'true' }], groupBy: 'drug.name' },
  },
]

export async function listReports(db: Db): Promise<SavedReport[]> {
  const rows = await db.selectFrom('reports').selectAll().where('archived_at', 'is', null).orderBy('name').execute()
  return [...BUILT_IN, ...rows.map((r) => ({ id: r.id, name: r.name, definition: JSON.parse(r.definition) as ReportDefinition, builtIn: false, updatedAt: r.updated_at }))]
}

export async function saveReport(db: Db, user: CurrentUser, input: { name: string; definition: ReportDefinition }, id?: string) {
  const at = new Date().toISOString()
  if (id) {
    const row = await db.selectFrom('reports').select('id').where('id', '=', id as ReportId).where('archived_at', 'is', null).executeTakeFirst()
    if (!row) throw notFound('Звіт')
    await db.updateTable('reports').set({ name: input.name, definition: JSON.stringify(input.definition), updated_at: at }).where('id', '=', row.id).execute()
    await audit(db, { userId: user.id, action: 'update', object: 'report', objectId: row.id, data: { name: input.name } })
    return { id: row.id as string, message: `Звіт збережено: ${input.name}` }
  }
  const newIdValue = newId('report')
  await db.insertInto('reports').values({ id: newIdValue, name: input.name, definition: JSON.stringify(input.definition), created_by: user.id as UserId, created_at: at, updated_at: at, archived_at: null }).execute()
  await audit(db, { userId: user.id, action: 'create', object: 'report', objectId: newIdValue, data: { name: input.name } })
  return { id: newIdValue as string, message: `Звіт збережено: ${input.name}` }
}

/** Saved reports are archived, not deleted: the audit log may refer to them. */
export async function archiveReport(db: Db, user: CurrentUser, id: string) {
  const row = await db.selectFrom('reports').select(['id', 'name']).where('id', '=', id as ReportId).where('archived_at', 'is', null).executeTakeFirst()
  if (!row) throw notFound('Звіт')
  await db.updateTable('reports').set({ archived_at: new Date().toISOString() }).where('id', '=', row.id).execute()
  await audit(db, { userId: user.id, action: 'archive', object: 'report', objectId: row.id, data: { name: row.name } })
  return { message: `Звіт прибрано: ${row.name}` }
}
