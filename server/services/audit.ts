import { hasMessage, t, type MessageKey } from '#shared/i18n'
import type { AuditKind, AuditObject } from '#shared/schemas/audit'
import type { CurrentUser } from '#shared/types/auth'
import { STATIONS_PATH, drugPath, patientPath, reportPath } from '#shared/routes'
import type { AuditRow } from '#shared/types/audit'
import { dayRange } from '#shared/utils/dates'
import { fullName } from '#shared/utils/names'
import type { Db } from '../db/client'
import { currentContext } from './context'
import { AppError } from './errors'
import { publish } from './events'

/** Who is acting: a signed-in person, or `system` for setup and seeding. */
export interface Actor { id: string }
/** The actor for setup, seeding and templates applied by OpenWard itself; the log shows it as OpenWard. */
export const SYSTEM: Actor = { id: 'system' }

/**
 * Who did what to which record. Written for every sign-in and every change, by people and by keys.
 * @param now when it happened
 */
export async function audit(db: Db, entry: { userId: string | null; action: string; object: AuditObject; objectId: string; data?: Record<string, unknown> }, now = new Date()) {
  await db.insertInto('audit_log').values({
    at: now.toISOString(),
    user_id: entry.userId as never,
    action: entry.action,
    object: entry.object,
    object_id: entry.objectId,
    data: JSON.stringify({ ...(entry.data ?? {}), ...(currentContext().keyId ? { viaKey: currentContext().keyId, viaKeyName: currentContext().keyName } : {}) }),
  }).execute()
  // Every change passes here, so this is where open screens hear about it (live updates).
  publish({ object: entry.object, action: entry.action })
}

/**
 * An action in the words a nurse or a manager would use (`admin.audit.actions.<object>.<action>`),
 * in the reader's language: the log stores codes, so it reads in whoever's language opens it.
 * Saved settings say which ones (`admin.audit.settings.<id>`): security, the ward's language.
 */
function actionText(object: string, action: string, objectId: string): string {
  const specific = `admin.audit.settings.${objectId}`
  if (object === 'settings' && action === 'update' && hasMessage(specific)) return t(specific as MessageKey)
  const key = `admin.audit.actions.${object}.${action}`
  return hasMessage(key) ? t(key as MessageKey) : `${object}: ${action}`
}

/** A record the log points to: its name, and its page when the record's own `link` can't say it. */
interface Named { id: string; name: string; link?: string }

/** How the log shows one kind of record: under which kind it is filtered, its name, its page. */
interface AuditTarget {
  kind: AuditKind
  /** The names of these records (those that still exist), in one query. */
  names?: (db: Db, ids: string[]) => Promise<Named[]>
  link?: (id: string) => string
}

/** Every kind of record the log names or links. A record not listed here counts as settings and shows no name. */
const AUDIT_TARGETS: Partial<Record<AuditObject, AuditTarget>> = {
  patient: {
    kind: 'patients',
    names: async (db, ids) => (await db.selectFrom('patients').select(['id', 'last_name', 'first_name']).where('id', 'in', ids as never[]).execute())
      .map((p) => ({ id: p.id, name: fullName(p.last_name, p.first_name) })),
    link: patientPath,
  },
  administration: {
    kind: 'patients',
    names: async (db, ids) => (await db.selectFrom('administrations as a').innerJoin('admissions', 'admissions.id', 'a.admission_id').innerJoin('patients', 'patients.id', 'admissions.patient_id')
      .innerJoin('drugs', 'drugs.id', 'a.drug_id').select(['a.id', 'patients.id as patientId', 'patients.last_name', 'patients.first_name', 'drugs.name as drug']).where('a.id', 'in', ids as never[]).execute())
      .map((a) => ({ id: a.id, name: `${a.drug}, ${fullName(a.last_name, a.first_name)}`, link: patientPath(a.patientId) })),
  },
  drug: { kind: 'stock', names: (db, ids) => db.selectFrom('drugs').select(['id', 'name']).where('id', 'in', ids as never[]).execute(), link: drugPath },
  user: { kind: 'people', names: (db, ids) => db.selectFrom('users').select(['id', 'name']).where('id', 'in', ids as never[]).execute() },
  invite: { kind: 'people' },
  api_key: { kind: 'people', names: (db, ids) => db.selectFrom('api_keys').select(['id', 'name']).where('id', 'in', ids as never[]).execute() },
  station: { kind: 'people', names: (db, ids) => db.selectFrom('stations').select(['id', 'name']).where('id', 'in', ids as never[]).execute(), link: () => STATIONS_PATH },
  room: { kind: 'settings', names: (db, ids) => db.selectFrom('rooms').select(['id', 'name']).where('id', 'in', ids as never[]).execute() },
  bed: {
    kind: 'settings',
    names: async (db, ids) => (await db.selectFrom('beds').innerJoin('rooms', 'rooms.id', 'beds.room_id').select(['beds.id', 'beds.number', 'rooms.name as room']).where('beds.id', 'in', ids as never[]).execute())
      .map((b) => ({ id: b.id, name: t('admin.audit.bed', { room: b.room, number: b.number }) })),
  },
  field: { kind: 'settings', names: (db, ids) => db.selectFrom('field_defs').select(['id', 'label as name']).where('id', 'in', ids as never[]).execute() },
  status: { kind: 'settings', names: (db, ids) => db.selectFrom('statuses').select(['id', 'label as name']).where('id', 'in', ids as never[]).execute() },
  report: { kind: 'settings', names: (db, ids) => db.selectFrom('reports').select(['id', 'name']).where('id', 'in', ids as never[]).execute(), link: reportPath },
}

const kindOf = (object: string): AuditKind => AUDIT_TARGETS[object as AuditObject]?.kind ?? 'settings'

/** Names and pages for the records the log points to, read in one query per kind of record. */
async function targets(db: Db, rows: { object: string; object_id: string }[]) {
  const out = new Map<string, { name: string; link: string | null }>()
  await Promise.all(Object.entries(AUDIT_TARGETS).map(async ([object, target]) => {
    const ids = [...new Set(rows.filter((r) => r.object === object).map((r) => r.object_id))]
    if (!ids.length || !target.names) return
    for (const n of await target.names(db, ids)) out.set(`${object}:${n.id}`, { name: n.name, link: n.link ?? target.link?.(n.id) ?? null })
  }))
  return out
}

/**
 * One day of the Журнал дій, newest first: who did what, in words, with the record's name and page.
 * The log names patients, so a key without the patient-data mark is refused.
 * @param viewer who is reading it
 * @throws AppError 403 `patient_data` for a key without patient data
 */
export async function listAudit(db: Db, viewer: Pick<CurrentUser, 'via'>, query: { date: string; userId?: string | undefined; kind?: AuditKind | undefined }): Promise<AuditRow[]> {
  if (viewer.via && !viewer.via.patientData) throw new AppError(403, 'patient_data', t('admin.audit.needsPatientData'))
  const [from, to] = dayRange(query.date)
  let q = db.selectFrom('audit_log').leftJoin('users', 'users.id', 'audit_log.user_id')
    .select(['audit_log.id', 'audit_log.at', 'audit_log.user_id', 'audit_log.action', 'audit_log.object', 'audit_log.object_id', 'audit_log.data', 'users.name as who'])
    .where('audit_log.at', '>=', from).where('audit_log.at', '<', to)
  if (query.userId) q = q.where('audit_log.user_id', '=', query.userId as never)
  const rows = (await q.orderBy('audit_log.at', 'desc').orderBy('audit_log.id', 'desc').limit(5000).execute())
    .filter((r) => !query.kind || kindOf(r.object) === query.kind)
  const named = await targets(db, rows)
  return rows.map((r) => {
    const data = JSON.parse(r.data) as Record<string, unknown>
    // A sign-in or a PIN change is about the person who did it: no need to name them twice.
    const target = r.object === 'user' && r.object_id === r.user_id ? undefined : named.get(`${r.object}:${r.object_id}`)
    return {
      id: r.id, at: r.at, userId: r.user_id, who: r.who ?? (r.user_id === SYSTEM.id ? 'OpenWard' : null),
      viaKey: typeof data['viaKeyName'] === 'string' ? data['viaKeyName'] : null,
      kind: kindOf(r.object), object: r.object, objectId: r.object_id, action: r.action,
      text: actionText(r.object, r.action, r.object_id),
      target: target?.name ?? null, link: target?.link ?? null, data,
    }
  })
}
