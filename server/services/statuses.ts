import { newId, type StatusId } from '#shared/ids'
import { t } from '#shared/i18n'
import type { Actor } from './audit'
import type { BedLook, IgnoredValue, StatusBrief, StatusTone, StayStatus, Usage } from '#shared/fields/types'
import type { z } from 'zod'
import { updateStatusInput, type statusInput, type statusPatch } from '#shared/schemas/fields'
import type { archiveInput, orderInput } from '#shared/schemas/ward'
import type { Db } from '../db/client'
import type { StatusesTable } from '../db/schema'
import { parseJson } from '../utils/json'
import { audit } from './audit'
import { AppError, applyPatch, fullOrder, notFound } from './errors'
import type { Reply } from '#shared/types/reply'

/** A status row as the app and the API read it. */
export function toStatus(row: StatusesTable): StayStatus {
  return {
    id: row.id, key: row.key, label: row.label, tone: row.tone as StatusTone, look: row.look as BedLook,
    endsStay: row.ends_stay === 1, initial: row.initial === 1, next: parseJson<string[]>(row.next, []), sort: row.sort, archived: row.archived_at !== null,
  }
}

/** What a bed, a list row or a menu needs of a status: no id, order or next steps. */
export const brief = (s: StayStatus): StatusBrief => ({ key: s.key, label: s.label, tone: s.tone, look: s.look, endsStay: s.endsStay, initial: s.initial })

/** All stay statuses in order, archived ones included (old stays still show theirs). */
export async function listStatuses(db: Db): Promise<StayStatus[]> {
  return (await db.selectFrom('statuses').selectAll().where('object', '=', 'admission').orderBy('sort').execute()).map(toStatus)
}

/**
 * The statuses a stay may move to from this one: its `next` that are still active, in the order `next` lists them.
 * The one rule for the board and the patient's page.
 * @param all every status (archived ones are skipped)
 */
export function nextSteps(status: StayStatus, all: Iterable<StayStatus>): StatusBrief[] {
  const byKey = new Map([...all].map((s) => [s.key, s]))
  return status.next.map((k) => byKey.get(k)).filter((s): s is StayStatus => Boolean(s && !s.archived)).map(brief)
}

/** Every status by id, archived ones included. */
export async function statusMap(db: Db): Promise<Map<string, StayStatus>> {
  return new Map((await listStatuses(db)).map((s) => [s.id, s]))
}

/**
 * The status every new stay starts in.
 * @throws AppError 409 `no_initial_status` when the ward has none (no template applied yet)
 */
export async function initialStatus(db: Db): Promise<StayStatus> {
  const s = (await listStatuses(db)).find((x) => x.initial && !x.archived)
  if (!s) throw new AppError(409, 'no_initial_status', t('fields.statuses.errors.noInitial'))
  return s
}

/**
 * The first status that ends a stay: what "Виписати" moves to when no other is named.
 * @throws AppError 409 `no_end_status` when no status ends a stay
 */
export async function dischargeStatus(db: Db): Promise<StayStatus> {
  const s = (await listStatuses(db)).find((x) => x.endsStay && !x.archived)
  if (!s) throw new AppError(409, 'no_end_status', t('fields.statuses.errors.noEnd'))
  return s
}

type Input = z.output<typeof statusInput>
type StatusPatch = z.input<typeof statusPatch>

async function checkNext(db: Db, next: string[], self: string) {
  const keys = new Set((await listStatuses(db)).filter((s) => !s.archived).map((s) => s.key))
  const unknown = next.filter((k) => k !== self && !keys.has(k))
  if (unknown.length) throw new AppError(422, 'unknown_status', t('fields.statuses.errors.unknown', { list: unknown.join(', ') }), 'next')
  return next.filter((k) => k !== self)
}

/** What a save did besides itself: the status that stopped being the first one, and `next` not kept on a status that ends the stay. */
function sideEffects(input: { initial: boolean; endsStay: boolean }, sentNext: string[] | undefined, before: StayStatus | undefined) {
  const notes: string[] = []
  const ignored: IgnoredValue[] = []
  if (input.initial && !input.endsStay && before) notes.push(t('fields.statuses.messages.initialMoved', { label: before.label }))
  if (input.endsStay && sentNext?.length) ignored.push({ field: 'next', code: 'ends_stay', message: t('fields.statuses.ignoredNext') })
  return { notes, ignored }
}

/**
 * Adds a stay status at the end of the order. Making it initial takes that from the old one (the message says so).
 * @returns `{ id, status, message, ignored }`: `next` sent to a status that ends the stay comes back in `ignored`
 * @throws AppError 409 `key_taken`, 422 `unknown_status` for a key in `next` that no active status has
 */
export async function createStatus(db: Db, user: Actor, input: Input, now = new Date()): Promise<{ id: string; status: StayStatus; message: string; ignored: IgnoredValue[] }> {
  const all = await listStatuses(db)
  const { notes, ignored } = sideEffects(input, input.next, input.initial ? all.find((s) => s.initial && !s.archived) : undefined)
  if (all.some((s) => s.key === input.key)) throw new AppError(409, 'key_taken', t('fields.statuses.errors.keyTaken'), 'key')
  const next = await checkNext(db, input.next, input.key)
  const id = newId('status')
  await db.transaction().execute(async (trx) => {
    if (input.initial) await trx.updateTable('statuses').set({ initial: 0 }).where('object', '=', 'admission').execute()
    await trx.insertInto('statuses').values({
      id, object: 'admission', key: input.key, label: input.label, tone: input.tone, look: input.look, ends_stay: input.endsStay ? 1 : 0,
      initial: input.initial && !input.endsStay ? 1 : 0, next: JSON.stringify(input.endsStay ? [] : next), sort: Math.max(0, ...all.map((s) => s.sort)) + 10, archived_at: null,
    }).execute()
  })
  await audit(db, { userId: user.id, action: 'create', object: 'status', objectId: id, data: { key: input.key } }, now)
  return { id, status: toStatus(await db.selectFrom('statuses').selectAll().where('id', '=', id).executeTakeFirstOrThrow()), message: [t('fields.statuses.messages.added', { label: input.label }), ...notes].join(' '), ignored }
}

/**
 * Change a status: only what the patch sends; the rest stays.
 * @throws AppError 404, 422 `initial_required` when the initial status would stop being initial or end the stay, 409 `status_in_use` when `endsStay` changes while stays are in it, 422 `unknown_status`
 */
export async function updateStatus(db: Db, user: Actor, id: string, patch: StatusPatch, now = new Date()): Promise<{ status: StayStatus; message: string; ignored: IgnoredValue[] }> {
  const row = await db.selectFrom('statuses').selectAll().where('id', '=', id as StatusId).executeTakeFirst()
  if (!row) throw notFound(t('fields.nouns.status'))
  const current = toStatus(row)
  const input = applyPatch(updateStatusInput, { ...current }, patch)
  if (current.initial && !input.initial) throw new AppError(422, 'initial_required', t('fields.statuses.errors.initialRequired'), 'initial')
  // The first status of every stay can't end it: that would leave the ward without one.
  if (current.initial && input.endsStay) throw new AppError(422, 'initial_required', t('fields.statuses.errors.initialEnds'), 'endsStay')
  const { notes, ignored } = sideEffects(input, patch.next, input.initial && !current.initial ? (await listStatuses(db)).find((s) => s.initial && !s.archived) : undefined)
  if (input.endsStay !== current.endsStay) {
    const open = await db.selectFrom('admissions').select('id').where('status_id', '=', current.id).where('discharged_at', 'is', null).executeTakeFirst()
    if (open) throw new AppError(409, 'status_in_use', t('fields.statuses.errors.inUse'), 'endsStay')
  }
  const next = await checkNext(db, input.next, current.key)
  await db.transaction().execute(async (trx) => {
    if (input.initial && !current.initial) await trx.updateTable('statuses').set({ initial: 0 }).where('object', '=', 'admission').execute()
    await trx.updateTable('statuses').set({
      label: input.label, tone: input.tone, look: input.look, ends_stay: input.endsStay ? 1 : 0,
      initial: input.initial && !input.endsStay ? 1 : 0, next: JSON.stringify(input.endsStay ? [] : next),
    }).where('id', '=', current.id).execute()
  })
  await audit(db, { userId: user.id, action: 'update', object: 'status', objectId: current.id, data: { key: current.key } }, now)
  return { status: toStatus(await db.selectFrom('statuses').selectAll().where('id', '=', current.id).executeTakeFirstOrThrow()), message: [t('fields.statuses.messages.saved', { label: input.label }), ...notes].join(' '), ignored }
}

/**
 * Archive a status (it can't be chosen; history keeps it) or bring it back. The message names the statuses that lead to it.
 * @throws AppError 409 `status_initial` for the initial status, 409 `status_in_use` while stays are in it
 */
export async function setStatusArchived(db: Db, user: Actor, id: string, { archived }: z.output<typeof archiveInput>, now = new Date()): Promise<Reply> {
  const row = await db.selectFrom('statuses').selectAll().where('id', '=', id as StatusId).executeTakeFirst()
  if (!row) throw notFound(t('fields.nouns.status'))
  const s = toStatus(row)
  if (archived) {
    if (s.initial) throw new AppError(409, 'status_initial', t('fields.statuses.errors.initialArchive'))
    const open = await db.selectFrom('admissions').select('id').where('status_id', '=', s.id).where('discharged_at', 'is', null).executeTakeFirst()
    if (open) throw new AppError(409, 'status_in_use', t('fields.statuses.errors.inUse'))
  }
  await db.updateTable('statuses').set({ archived_at: archived ? now.toISOString() : null }).where('id', '=', s.id).execute()
  await audit(db, { userId: user.id, action: archived ? 'archive' : 'restore', object: 'status', objectId: s.id, data: { key: s.key } }, now)
  // Other statuses keep its key in their next steps, so bringing it back restores the way in; while archived it isn't offered.
  const leading = (await listStatuses(db)).filter((x) => !x.archived && x.next.includes(s.key)).map((x) => x.label)
  const steps = leading.length ? t(archived ? 'fields.statuses.messages.noLongerStep' : 'fields.statuses.messages.stepAgain', { list: leading.join(', ') }) : ''
  return { message: [t(archived ? 'fields.statuses.messages.archived' : 'fields.statuses.messages.restored'), steps].filter(Boolean).join(' ') }
}

/** Stays that had this status (ever, and now), and statuses that lead to it. */
export async function statusUsage(db: Db, id: string): Promise<Usage> {
  const row = await db.selectFrom('statuses').selectAll().where('id', '=', id as StatusId).executeTakeFirst()
  if (!row) throw notFound(t('fields.nouns.status'))
  const s = toStatus(row)
  const [total, open] = await Promise.all([
    db.selectFrom('admissions').select((eb) => eb.fn.countAll<number>().as('n')).where('status_id', '=', s.id).executeTakeFirstOrThrow(),
    db.selectFrom('admissions').select((eb) => eb.fn.countAll<number>().as('n')).where('status_id', '=', s.id).where('discharged_at', 'is', null).executeTakeFirstOrThrow(),
  ])
  const leadHere = (await listStatuses(db)).filter((x) => !x.archived && x.next.includes(s.key)).map((x) => t('fields.usage.next', { label: x.label }))
  return { records: Number(total.n), open: Number(open.n), dependents: leadHere }
}

/**
 * Delete a status for good (administrators only, after archiving). Only a status no stay has
 * ever had: otherwise those stays would lose their history, so it stays archived instead.
 * Other statuses lose it from their next steps.
 * @throws AppError 409 `not_archived`, 409 `status_in_use`
 */
export async function deleteStatus(db: Db, user: Actor, id: string, now = new Date()): Promise<Reply> {
  const row = await db.selectFrom('statuses').selectAll().where('id', '=', id as StatusId).executeTakeFirst()
  if (!row) throw notFound(t('fields.nouns.status'))
  const s = toStatus(row)
  if (!s.archived) throw new AppError(409, 'not_archived', t('fields.statuses.errors.notArchived'))
  const usage = await statusUsage(db, id)
  if (usage.records > 0) throw new AppError(409, 'status_in_use', t('fields.statuses.errors.hadStays', { count: usage.records }))
  const pointing = (await listStatuses(db)).filter((x) => x.next.includes(s.key))
  await db.transaction().execute(async (trx) => {
    for (const other of pointing) {
      await trx.updateTable('statuses').set({ next: JSON.stringify(other.next.filter((k) => k !== s.key)) }).where('id', '=', other.id).execute()
    }
    await trx.deleteFrom('statuses').where('id', '=', s.id).execute()
  })
  await audit(db, { userId: user.id, action: 'delete', object: 'status', objectId: s.id, data: { key: s.key, label: s.label } }, now)
  return { message: t('fields.statuses.messages.deleted', { label: s.label }) }
}

/** Set the order statuses appear in (menus, Settings › Статуси): the ids sent first, every other one (archived too) after them in its old order. */
export async function reorderStatuses(db: Db, user: Actor, input: z.output<typeof orderInput>, now = new Date()): Promise<Reply> {
  const ids = fullOrder((await listStatuses(db)).sort((a, b) => a.sort - b.sort).map((s) => s.id as string), input.ids)
  await db.transaction().execute(async (trx) => {
    for (const [i, id] of ids.entries()) await trx.updateTable('statuses').set({ sort: (i + 1) * 10 }).where('id', '=', id as StatusId).where('object', '=', 'admission').execute()
  })
  await audit(db, { userId: user.id, action: 'reorder', object: 'status', objectId: 'admission' }, now)
  return { message: t('fields.messages.orderSaved') }
}
