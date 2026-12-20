import { t } from '#shared/i18n'
import type { BedId } from '#shared/ids'
import type { BedRef } from '#shared/types/patients'
import { bedCode, bedLabel } from '#shared/utils/beds'
import type { Db } from '../db/client'
import { bedClosed, bedTaken, notFound } from './errors'

/** A bed with its room, and whether a patient can be put in it (open and not archived). */
export type BedEntry = BedRef & { inUse: boolean }

/** Every bed with its room in board order, so ids can become "Палата 506, ліжко 1" without another query. */
export async function bedRefs(db: Db): Promise<Map<string, BedEntry>> {
  const rows = await db.selectFrom('beds').innerJoin('rooms', 'rooms.id', 'beds.room_id')
    .select(['beds.id', 'beds.number', 'beds.in_use', 'beds.archived_at', 'rooms.name as roomName'])
    .orderBy('rooms.sort').orderBy('beds.sort').execute()
  return new Map(rows.map((r) => [r.id, {
    id: r.id, roomName: r.roomName, number: r.number, code: bedCode(r.roomName, r.number), label: bedLabel(r.roomName, r.number), inUse: r.in_use === 1 && r.archived_at === null,
  }]))
}

/** The bed as replies carry it, without `inUse`. */
export const plainRef = ({ inUse: _inUse, ...ref }: BedEntry): BedRef => ref

/** Beds a patient can be put in: open for use and nobody on them. */
export async function freeBeds(db: Db): Promise<BedRef[]> {
  const [beds, taken] = await Promise.all([
    bedRefs(db),
    db.selectFrom('admissions').select('bed_id').where('discharged_at', 'is', null).execute(),
  ])
  const busy = new Set(taken.map((s) => s.bed_id))
  return [...beds.values()].filter((b) => b.inUse && !busy.has(b.id)).map(plainRef)
}

/**
 * A bed a patient can be put in, whoever lies there now.
 * @param beds from `bedRefs`
 * @throws AppError 404, 409 `bed_closed`
 */
export function requireOpenBed(beds: Map<string, BedEntry>, bedId: string): BedEntry {
  const bed = beds.get(bedId)
  if (!bed) throw notFound(t('ward.nouns.bed'))
  if (!bed.inUse) throw bedClosed(bed.label)
  return bed
}

/**
 * A bed open for use with nobody on it.
 * @throws AppError 404, 409 `bed_closed`, 409 `bed_taken`
 */
export async function requireFreeBed(db: Db, bedId: string): Promise<BedRef> {
  const bed = requireOpenBed(await bedRefs(db), bedId)
  if (await openStaysIn(db, [bed.id])) throw bedTaken(bed.label)
  return plainRef(bed)
}

/**
 * A bed with its room's name, archived or closed ones included, for setting the ward up.
 * @throws AppError 404
 */
export async function requireBed(db: Db, id: string) {
  const bed = await db.selectFrom('beds').innerJoin('rooms', 'rooms.id', 'beds.room_id')
    .select(['beds.id', 'beds.number', 'beds.in_use', 'beds.archived_at', 'rooms.name as room']).where('beds.id', '=', id as BedId).executeTakeFirst()
  if (!bed) throw notFound(t('plan.nouns.bed'))
  return bed
}

/** How many open stays lie in these beds. */
export async function openStaysIn(db: Db, bedIds: string[]): Promise<number> {
  if (!bedIds.length) return 0
  const r = await db.selectFrom('admissions').select((eb) => eb.fn.countAll<number>().as('n')).where('bed_id', 'in', bedIds as BedId[]).where('discharged_at', 'is', null).executeTakeFirstOrThrow()
  return Number(r.n)
}
