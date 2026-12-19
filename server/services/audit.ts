import type { AuditKind } from '#shared/schemas/audit'
import type { AuditRow } from '#shared/types/audit'
import { fullName } from '#shared/utils/names'
import type { Db } from '../db/client'
import { currentContext } from './context'

/** Who is acting: a signed-in person, or `system` for setup and seeding. */
export interface Actor { id: string }
export const SYSTEM: Actor = { id: 'system' }

/** Who did what to which record. Written for every sign-in and every change, by people and by keys. */
export async function audit(db: Db, entry: { userId: string | null; action: string; object: string; objectId: string; data?: Record<string, unknown> }) {
  await db.insertInto('audit_log').values({
    at: new Date().toISOString(),
    user_id: entry.userId as never,
    action: entry.action,
    object: entry.object,
    object_id: entry.objectId,
    data: JSON.stringify({ ...(entry.data ?? {}), ...(currentContext().keyId ? { viaKey: currentContext().keyId, viaKeyName: currentContext().keyName } : {}) }),
  }).execute()
}

const KIND_OF: Record<string, AuditKind> = {
  patient: 'patients', administration: 'patients',
  drug: 'stock',
  user: 'people', invite: 'people', api_key: 'people',
}
const kindOf = (object: string): AuditKind => KIND_OF[object] ?? 'settings'

/** Actions in the words a nurse or a manager would use. */
const TEXT: Record<string, string> = {
  'user.login': 'Вхід паролем', 'user.switch_user': 'Вхід за PIN', 'user.setup': 'Перше налаштування OpenWard', 'user.first_login': 'Перший вхід',
  'user.change_pin': 'Новий PIN', 'user.create': 'Новий обліковий запис', 'user.update': 'Зміна облікового запису', 'user.reset_password': 'Новий тимчасовий пароль',
  'user.add_staff': 'Додано до персоналу',
  'invite.create': 'Запрошення', 'invite.revoke': 'Запрошення скасовано', 'invite.accept_invite': 'Прийнято запрошення',
  'api_key.create': 'Новий ключ доступу', 'api_key.revoke': 'Ключ доступу відкликано',
  'patient.admit': 'Прийняття', 'patient.transfer': 'Переведення', 'patient.status': 'Зміна статусу', 'patient.update': 'Зміна даних пацієнта',
  'administration.create': 'Списання', 'administration.correct': 'Виправлення списання',
  'drug.create': 'Новий препарат', 'drug.update': 'Зміна препарату', 'drug.receive': 'Отримання на склад', 'drug.adjust': 'Перерахунок', 'drug.opening': 'Початковий залишок',
  'field.create': 'Нове поле', 'field.update': 'Зміна поля', 'field.reorder': 'Порядок полів', 'field.archive': 'Поле в архіві', 'field.restore': 'Поле повернуто', 'field.delete': 'Поле видалено назавжди',
  'status.create': 'Новий статус', 'status.update': 'Зміна статусу перебування', 'status.archive': 'Статус в архіві', 'status.restore': 'Статус повернуто', 'status.reorder': 'Порядок статусів', 'status.delete': 'Статус видалено назавжди',
  'room.create': 'Нова палата', 'room.update': 'Зміна палати', 'room.add_beds': 'Нові ліжка', 'room.reorder': 'Порядок палат', 'room.archive': 'Палата в архіві', 'room.restore': 'Палату повернуто',
  'bed.close': 'Ліжко закрито', 'bed.open': 'Ліжко відкрито', 'bed.archive': 'Ліжко в архіві', 'bed.restore': 'Ліжко повернуто',
  'ward.update': 'Дані відділення', 'ward.layout': 'План поверху',
  'report.create': 'Новий звіт', 'report.update': 'Зміна звіту', 'report.archive': 'Звіт в архіві',
  'template.apply_template': 'Застосовано шаблон', 'settings.update': 'Налаштування безпеки', 'backup.restore_check': 'Перевірка резервної копії',
}

/** Names and pages for the records the log points to, read in one query per kind of record. */
async function targets(db: Db, rows: { object: string; object_id: string }[]) {
  const ids = (object: string) => [...new Set(rows.filter((r) => r.object === object).map((r) => r.object_id))]
  const out = new Map<string, { name: string; link: string | null }>()
  const put = (object: string, id: string, name: string, link: string | null = null) => out.set(`${object}:${id}`, { name, link })
  const q = async <T>(list: string[], run: (list: string[]) => Promise<T[]>) => (list.length ? run(list) : [])
  const [patients, doses, drugs, users, rooms, beds, fields, statuses, reports, keys] = await Promise.all([
    q(ids('patient'), (l) => db.selectFrom('patients').select(['id', 'last_name', 'first_name']).where('id', 'in', l as never[]).execute()),
    q(ids('administration'), (l) => db.selectFrom('administrations as a').innerJoin('admissions', 'admissions.id', 'a.admission_id').innerJoin('patients', 'patients.id', 'admissions.patient_id')
      .innerJoin('drugs', 'drugs.id', 'a.drug_id').select(['a.id', 'patients.id as patientId', 'patients.last_name', 'patients.first_name', 'drugs.name as drug']).where('a.id', 'in', l as never[]).execute()),
    q(ids('drug'), (l) => db.selectFrom('drugs').select(['id', 'name']).where('id', 'in', l as never[]).execute()),
    q(ids('user'), (l) => db.selectFrom('users').select(['id', 'name']).where('id', 'in', l as never[]).execute()),
    q(ids('room'), (l) => db.selectFrom('rooms').select(['id', 'name']).where('id', 'in', l as never[]).execute()),
    q(ids('bed'), (l) => db.selectFrom('beds').innerJoin('rooms', 'rooms.id', 'beds.room_id').select(['beds.id', 'beds.number', 'rooms.name as room']).where('beds.id', 'in', l as never[]).execute()),
    q(ids('field'), (l) => db.selectFrom('field_defs').select(['id', 'label']).where('id', 'in', l as never[]).execute()),
    q(ids('status'), (l) => db.selectFrom('statuses').select(['id', 'label']).where('id', 'in', l as never[]).execute()),
    q(ids('report'), (l) => db.selectFrom('reports').select(['id', 'name']).where('id', 'in', l as never[]).execute()),
    q(ids('api_key'), (l) => db.selectFrom('api_keys').select(['id', 'name']).where('id', 'in', l as never[]).execute()),
  ])
  for (const p of patients) put('patient', p.id, fullName(p.last_name, p.first_name), `/patients/${p.id}`)
  for (const a of doses) put('administration', a.id, `${a.drug}, ${fullName(a.last_name, a.first_name)}`, `/patients/${a.patientId}`)
  for (const d of drugs) put('drug', d.id, d.name, `/stock/${d.id}`)
  for (const u of users) put('user', u.id, u.name)
  for (const r of rooms) put('room', r.id, r.name)
  for (const b of beds) put('bed', b.id, `${b.room}, ліжко ${b.number}`)
  for (const f of fields) put('field', f.id, f.label)
  for (const s of statuses) put('status', s.id, s.label)
  for (const r of reports) put('report', r.id, r.name, `/reports/${r.id}`)
  for (const k of keys) put('api_key', k.id, k.name)
  return out
}

const dayStart = (day: string) => new Date(`${day}T00:00:00`).toISOString()
const dayEnd = (day: string) => { const d = new Date(`${day}T00:00:00`); d.setDate(d.getDate() + 1); return d.toISOString() }

/** One day of the Журнал дій, newest first: who did what, in words, with the record's name and page. */
export async function listAudit(db: Db, query: { date: string; userId?: string | undefined; kind?: AuditKind | undefined }): Promise<AuditRow[]> {
  let q = db.selectFrom('audit_log').leftJoin('users', 'users.id', 'audit_log.user_id')
    .select(['audit_log.id', 'audit_log.at', 'audit_log.user_id', 'audit_log.action', 'audit_log.object', 'audit_log.object_id', 'audit_log.data', 'users.name as who'])
    .where('audit_log.at', '>=', dayStart(query.date)).where('audit_log.at', '<', dayEnd(query.date))
  if (query.userId) q = q.where('audit_log.user_id', '=', query.userId as never)
  const rows = (await q.orderBy('audit_log.at', 'desc').orderBy('audit_log.id', 'desc').limit(5000).execute())
    .filter((r) => !query.kind || kindOf(r.object) === query.kind)
  const named = await targets(db, rows)
  return rows.map((r) => {
    const data = JSON.parse(r.data) as Record<string, unknown>
    // A sign-in or a PIN change is about the person who did it: no need to name them twice.
    const target = r.object === 'user' && r.object_id === r.user_id ? undefined : named.get(`${r.object}:${r.object_id}`)
    return {
      id: r.id, at: r.at, userId: r.user_id, who: r.who ?? (r.user_id === 'system' ? 'OpenWard' : null),
      viaKey: typeof data['viaKeyName'] === 'string' ? data['viaKeyName'] : null,
      kind: kindOf(r.object), object: r.object, objectId: r.object_id, action: r.action,
      text: TEXT[`${r.object}.${r.action}`] ?? `${r.object}: ${r.action}`,
      target: target?.name ?? null, link: target?.link ?? null, data,
    }
  })
}
