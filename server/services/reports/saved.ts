import type { z } from 'zod'
import { t, type MessageKey } from '#shared/i18n'
import { newId, type ReportId, type UserId } from '#shared/ids'
import type { CurrentUser } from '#shared/types/auth'
import { reportDefinition, type ReportDefinition, type reportPatch } from '#shared/schemas/reports'
import type { SavedReport } from '#shared/types/reports'
import type { Db } from '../../db/client'
import { audit } from '../audit'
import { AppError, notFound, parseInput } from '../errors'
import { checkDefinition } from './engine'
import { columnsFor, sourceText } from './sources'

/** Ready-made reports every ward starts with; they can be run and copied. Names are translated when listed. */
export const BUILT_IN: (Omit<SavedReport, 'name'> & { name: MessageKey })[] = [
  {
    id: 'builtin:writeoffs', name: 'reports.builtin.writeoffs', builtIn: true, archived: false, updatedAt: null,
    definition: { source: 'administrations', columns: ['dose.givenAt', 'patient.name', 'patient.historyNo', 'stay.diagnosis', 'drug.name', 'drug.detail', 'dose.quantity', 'dose.unit', 'dose.signer'], filters: [], groupBy: null },
  },
  {
    id: 'builtin:monthly_stock', name: 'reports.builtin.monthlyStock', builtIn: true, archived: false, updatedAt: null,
    definition: { source: 'stock', columns: ['drug.name', 'drug.detail', 'drug.unit', 'stock.opening', 'stock.received', 'stock.writtenOff', 'stock.corrections', 'stock.closing'], filters: [], groupBy: null },
  },
]

const isBuiltIn = (id: string) => id.startsWith('builtin:')

/**
 * Built-in reports (in the reader's language), then the ward's saved ones by name.
 * @param query.archived 'true': only the ward's archived reports, to restore one
 */
export async function listReports(db: Db, query: { archived?: 'true' | 'false' | undefined } = {}): Promise<SavedReport[]> {
  const archived = query.archived === 'true'
  const rows = await db.selectFrom('reports').selectAll().where('archived_at', archived ? 'is not' : 'is', null).orderBy('name').execute()
  const saved = rows.map((r) => ({ id: r.id, name: r.name, definition: JSON.parse(r.definition) as ReportDefinition, builtIn: false, archived, updatedAt: r.updated_at }))
  return archived ? saved : [...BUILT_IN.map((r) => ({ ...r, name: t(r.name) })), ...saved]
}

/**
 * A saved report (built-in or the ward's own) by id.
 * @throws AppError 404
 */
export async function savedReport(db: Db, id: string): Promise<SavedReport> {
  const report = (await listReports(db)).find((r) => r.id === id)
  if (!report) throw notFound(t('reports.nouns.report'))
  return report
}

/** One name per saved report, so "run «Антибіотики: тиждень»" means one report. */
async function uniqueReportName(db: Db, name: string, self?: string) {
  const taken = (await listReports(db)).some((r) => r.id !== self && r.name.toLocaleLowerCase() === name.toLocaleLowerCase())
  if (taken) throw new AppError(409, 'name_taken', t('reports.errors.nameTaken', { name }), 'name')
}

/** A definition is saved only if it would run: the same check as running it. */
async function checkSaved(db: Db, def: ReportDefinition, now: Date) {
  const byKey = new Map((await columnsFor(db, def.source, undefined, now)).map((c) => [c.key, c]))
  checkDefinition(def, byKey, new Set(), sourceText(def.source).label)
}

/**
 * Save a new report. Built-in reports are copied this way: same definition, a name of its own.
 * @returns `{ id, report, message }`
 * @throws AppError 409 `name_taken`, ValidationError 422 for a definition that wouldn't run
 */
export async function saveReport(db: Db, user: CurrentUser, input: { name: string; definition: ReportDefinition }, now = new Date()) {
  await checkSaved(db, input.definition, now)
  await uniqueReportName(db, input.name)
  const at = now.toISOString()
  const id = newId('report')
  await db.insertInto('reports').values({ id, name: input.name, definition: JSON.stringify(input.definition), created_by: user.id as UserId, created_at: at, updated_at: at, archived_at: null }).execute()
  await audit(db, { userId: user.id, action: 'create', object: 'report', objectId: id, data: { name: input.name } }, now)
  return { id: id as string, report: await savedReport(db, id), message: t('reports.saved', { name: input.name }) }
}

/**
 * Change a saved report: only what the patch sends; in the definition, only the parts sent
 * (columns, filters, groupBy), so renaming keeps its filters. Built-in reports don't change.
 * @returns `{ id, report, message }`
 * @throws AppError 409 `built_in`, 404, 409 `name_taken`, ValidationError 422
 */
export async function updateReport(db: Db, user: CurrentUser, id: string, patch: z.input<typeof reportPatch>, now = new Date()) {
  if (isBuiltIn(id)) throw new AppError(409, 'built_in', t('reports.errors.builtIn'))
  const current = await savedReport(db, id)
  const name = patch.name ?? current.name
  const definition = parseInput(reportDefinition, { ...current.definition, ...Object.fromEntries(Object.entries(patch.definition ?? {}).filter(([, v]) => v !== undefined)) })
  await checkSaved(db, definition, now)
  await uniqueReportName(db, name, id)
  await db.updateTable('reports').set({ name, definition: JSON.stringify(definition), updated_at: now.toISOString() }).where('id', '=', id as ReportId).execute()
  await audit(db, { userId: user.id, action: 'update', object: 'report', objectId: id, data: { name } }, now)
  return { id, report: await savedReport(db, id), message: t('reports.saved', { name }) }
}

/**
 * Take a saved report off the list (archived: true) or bring it back (false). Reports are archived,
 * not deleted: the audit log may refer to them.
 * @returns `{ id, message }`
 * @throws AppError 409 `built_in`, 404, 409 `name_taken` when another report took its name meanwhile
 */
export async function setReportArchived(db: Db, user: CurrentUser, id: string, archived: boolean, now = new Date()) {
  if (isBuiltIn(id)) throw new AppError(409, 'built_in', t('reports.errors.builtIn'))
  const row = await db.selectFrom('reports').select(['id', 'name', 'archived_at']).where('id', '=', id as ReportId).executeTakeFirst()
  if (!row) throw notFound(t('reports.nouns.report'))
  if (!archived) await uniqueReportName(db, row.name, row.id)
  if ((row.archived_at !== null) !== archived) {
    await db.updateTable('reports').set({ archived_at: archived ? now.toISOString() : null }).where('id', '=', row.id).execute()
    await audit(db, { userId: user.id, action: archived ? 'archive' : 'restore', object: 'report', objectId: row.id, data: { name: row.name } }, now)
  }
  return { id, message: t(archived ? 'reports.archived' : 'reports.restored', { name: row.name }) }
}
