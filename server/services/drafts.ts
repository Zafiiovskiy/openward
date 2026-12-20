import { newId, type AdmissionId, type DraftId, type DrugId, type UserId } from '#shared/ids'
import { t } from '#shared/i18n'
import { CLOCK_SKEW_MS, EARLIEST_BEHIND_MS } from '#shared/schemas/administrations'
import type { CurrentUser } from '#shared/types/auth'
import type { WriteOffDraft } from '#shared/types/administrations'
import { permissionsFor, type Role } from '#shared/permissions'
import { bedLabel } from '#shared/utils/beds'
import { shortName } from '#shared/utils/names'
import type { Db } from '../db/client'
import { checkDose, signedByNurse, writeDose, type DoseInput } from './administrations'
import { audit } from './audit'
import { parsePermissions } from './users'
import { AppError, ValidationError } from './errors'
import { drugDetail, listFieldDefs } from './fields'

/*
 * Write-off drafts: doses prepared by an agent or a person, signed by the nurse who gave them.
 * Until signed they are not in the journal and do not move stock.
 */

type DraftLine = DoseInput & { givenBy?: string | null | undefined; note?: string | null | undefined }

/**
 * Write down doses already given, for the nurse who gave them to sign (from a dictated or
 * photographed list; an agent through its key). Each is checked now as a journal line would be,
 * so what reaches «На підпис» can be signed. givenBy names the nurse (only they can sign it);
 * left out, whoever signs it gave it. All lines or none.
 * @param user who prepares them (a person, or a key's person)
 * @returns `{ ids, drafts, message }`: the drafts in the order of the lines
 * @throws ValidationError 422 with every line's problems: those of a journal line, `not_a_nurse`, `duplicate_dose` (the same stay, drug and quantity within a minute, waiting, journaled or earlier in the list)
 */
export async function prepareWriteOffs(db: Db, user: Pick<CurrentUser, 'id' | 'via'>, input: { lines: DraftLine[] }, now = new Date()) {
  const errors: { field: string | null; code: string; message: string }[] = []
  const signers = new Set((await listSigners(db)).map((s) => s.id))
  const people = new Set((await db.selectFrom('users').select('id').execute()).map((u) => u.id as string))
  const same = (a: { admissionId: string; drugId: string; quantity: number; givenAt: string }, b: typeof a) =>
    a.admissionId === b.admissionId && a.drugId === b.drugId && a.quantity === b.quantity && Math.abs(Date.parse(a.givenAt) - Date.parse(b.givenAt)) < CLOCK_SKEW_MS
  // A dose written down twice (a list sent again, a retry) would be signed twice: refused.
  const waiting = (await openDrafts(db, undefined, now)).map((d) => ({ ...d, where: 'draft' as const }))
  const journaled = (await db.selectFrom('administrations').select(['admission_id', 'drug_id', 'quantity', 'given_at'])
    .where('given_at', '>=', new Date(now.getTime() - EARLIEST_BEHIND_MS - CLOCK_SKEW_MS).toISOString()).where('corrects_id', 'is', null).execute())
    .map((r) => ({ admissionId: r.admission_id as string, drugId: r.drug_id as string, quantity: r.quantity, givenAt: r.given_at, where: 'journal' as const }))
  for (const [i, l] of input.lines.entries()) {
    try { await checkDose(db, l, now, `lines.${i}.`) } catch (e) { if (e instanceof AppError) errors.push({ field: e.field ?? null, code: e.code, message: e.message }); else throw e }
    if (l.givenBy && !people.has(l.givenBy)) errors.push({ field: `lines.${i}.givenBy`, code: 'not_found', message: t('ward.drafts.unknownPerson', { id: l.givenBy }) })
    else if (l.givenBy && !signers.has(l.givenBy)) errors.push({ field: `lines.${i}.givenBy`, code: 'not_a_nurse', message: t('ward.drafts.notANurse') })
    const earlier = [...waiting, ...journaled].find((x) => same(x, l)) ?? (input.lines.slice(0, i).some((x) => same(x, l)) ? { where: 'list' as const } : undefined)
    if (earlier) errors.push({ field: `lines.${i}`, code: 'duplicate_dose', message: t(`ward.drafts.duplicate.${earlier.where}`) })
  }
  if (errors.length) throw new ValidationError(errors)
  const at = now.toISOString()
  const ids = input.lines.map(() => newId('draft'))
  await db.insertInto('writeoff_drafts').values(input.lines.map((l, i) => ({
    id: ids[i]!, admission_id: l.admissionId as AdmissionId, drug_id: l.drugId as DrugId, quantity: l.quantity, given_at: new Date(l.givenAt).toISOString(),
    given_by: (l.givenBy ?? null) as UserId | null, note: l.note ?? null, created_by: user.id as UserId, created_via: user.via?.keyName ?? null, created_at: at,
    administration_id: null, signed_at: null, discarded_at: null, discarded_by: null,
  }))).execute()
  await audit(db, { userId: user.id, action: 'prepare', object: 'administration', objectId: ids[0]!, data: { count: ids.length } }, now)
  // In the order the lines came, like ids.
  const made = await openDrafts(db, undefined, now)
  return { ids: ids as string[], drafts: (ids as string[]).map((id) => made.find((d) => d.id === id)!), message: t('ward.drafts.prepared', { count: ids.length }) }
}

/** Who can sign write-offs (the nurse who gave a dose names it in a draft): active people with administrations.write. */
export async function listSigners(db: Db) {
  const rows = await db.selectFrom('users').select(['id', 'name', 'role', 'extra_permissions']).where('active', '=', 1).orderBy('name').execute()
  return rows.filter((u) => permissionsFor(u.role as Role, parsePermissions(u.extra_permissions)).includes('administrations.write'))
    .map((u) => ({ id: u.id as string, name: u.name, role: u.role }))
}

/**
 * Drafts waiting to be signed, as «На підпис» and agents list them.
 * @param viewer who asks: `mine` keeps the drafts they may sign
 * @param query.mine 'true': only theirs and those naming nobody
 */
export const listDrafts = (db: Db, viewer: Pick<CurrentUser, 'id'>, query: { mine?: 'true' | 'false' | undefined } = {}, now = new Date()): Promise<WriteOffDraft[]> =>
  openDrafts(db, query.mine === 'true' ? viewer.id : undefined, now)

/**
 * Drafts waiting to be signed, oldest dose first.
 * @param forUser only the drafts this nurse may sign: theirs and those naming nobody
 * @param now the clock: a dose past 72 hours before it is `stale`
 */
async function openDrafts(db: Db, forUser?: string, now = new Date()): Promise<WriteOffDraft[]> {
  const defs = await listFieldDefs(db, 'drug')
  let q = db.selectFrom('writeoff_drafts as w')
    .innerJoin('admissions', 'admissions.id', 'w.admission_id')
    .innerJoin('patients', 'patients.id', 'admissions.patient_id')
    .innerJoin('beds', 'beds.id', 'admissions.bed_id')
    .innerJoin('rooms', 'rooms.id', 'beds.room_id')
    .innerJoin('drugs', 'drugs.id', 'w.drug_id')
    .innerJoin('users as maker', 'maker.id', 'w.created_by')
    .leftJoin('users as giver', 'giver.id', 'w.given_by')
    .select(['w.id', 'w.admission_id', 'w.drug_id', 'w.quantity', 'w.given_at', 'w.given_by', 'w.note', 'w.created_at', 'w.created_via',
      'patients.last_name', 'patients.first_name', 'patients.history_no', 'rooms.name as room', 'beds.number as bedNumber',
      'drugs.name as drug', 'drugs.unit', 'drugs.fields as drugFields', 'maker.name as maker', 'giver.name as giver', 'admissions.discharged_at'])
    .where('w.signed_at', 'is', null).where('w.discarded_at', 'is', null)
  if (forUser) q = q.where((eb) => eb.or([eb('w.given_by', 'is', null), eb('w.given_by', '=', forUser as UserId)]))
  const rows = await q.orderBy('w.given_at').execute()
  return rows.map((r) => ({
    id: r.id, admissionId: r.admission_id, drugId: r.drug_id, quantity: r.quantity, givenAt: r.given_at, note: r.note,
    patient: shortName(r.last_name, r.first_name), historyNo: r.history_no, bed: bedLabel(r.room, r.bedNumber),
    drug: r.drug, detail: drugDetail(defs, r.drugFields), unit: r.unit,
    givenBy: r.given_by, givenByName: r.giver, preparedBy: r.maker, preparedVia: r.created_via, preparedAt: r.created_at,
    // Past the 72 hours a dose can still be journaled, or the stay has ended: it can only be discarded.
    stale: Date.parse(r.given_at) < now.getTime() - EARLIEST_BEHIND_MS || r.discharged_at !== null,
  }))
}

/**
 * Sign drafts with the nurse's PIN: each becomes a journal line in their name, in one go. A draft
 * naming another nurse, past 72 hours, or for a stay that ended is refused, and nothing is signed.
 * @param user the nurse who signs: each line is in their name
 * @returns `{ administrationIds, message }`
 * @throws ValidationError 422 (`not_found`, `not_yours`), the dose checks of `recordWriteOff`, 401 `invalid_pin`
 */
export async function signDrafts(db: Db, user: Pick<CurrentUser, 'id' | 'via'>, input: { ids: string[]; pin: string }, now = new Date()) {
  const open = await openDrafts(db, undefined, now)
  const errors: { field: string | null; code: string; message: string }[] = []
  const drafts = input.ids.map((id, i) => {
    const d = open.find((x) => x.id === id)
    if (!d) errors.push({ field: `ids.${i}`, code: 'not_found', message: t('ward.drafts.gone') })
    else if (d.givenBy && d.givenBy !== user.id) errors.push({ field: `ids.${i}`, code: 'not_yours', message: t('ward.drafts.notYours', { nurse: d.givenByName ?? '' }) })
    return d
  })
  if (errors.length) throw new ValidationError(errors)
  const checked = await Promise.all(drafts.map((d, i) => checkDose(db, { admissionId: d!.admissionId, drugId: d!.drugId, quantity: d!.quantity, givenAt: d!.givenAt }, now, `ids.${i}.`)))
  await signedByNurse(db, user, input.pin)
  const at = now.toISOString()
  const done = await db.transaction().execute(async (trx) => {
    const out: string[] = []
    for (const [i, d] of drafts.entries()) {
      const id = await writeDose(trx as unknown as Db, user, checked[i]!, now)
      await trx.updateTable('writeoff_drafts').set({ administration_id: id, signed_at: at }).where('id', '=', d!.id as DraftId).execute()
      out.push(id)
    }
    return out
  })
  for (const [i, id] of done.entries()) await audit(db, { userId: user.id, action: 'create', object: 'administration', objectId: id, data: { drug: checked[i]!.drug.id, quantity: checked[i]!.quantity, draft: drafts[i]!.id } }, now)
  return { administrationIds: done, message: t('ward.drafts.signed', { count: done.length }) }
}

/**
 * Discard drafts that are wrong or not to be signed; nothing reaches the journal.
 * @throws ValidationError 422 `not_found` for a draft already signed, discarded or unknown
 */
export async function discardDrafts(db: Db, user: Pick<CurrentUser, 'id' | 'via'>, input: { ids: string[] }, now = new Date()) {
  const open = new Set((await openDrafts(db, undefined, now)).map((d) => d.id))
  const missing = input.ids.map((id, i) => (open.has(id) ? null : { field: `ids.${i}`, code: 'not_found', message: t('ward.drafts.gone') })).filter((e) => e !== null)
  if (missing.length) throw new ValidationError(missing)
  await db.updateTable('writeoff_drafts').set({ discarded_at: now.toISOString(), discarded_by: user.id as UserId }).where('id', 'in', input.ids as DraftId[]).execute()
  await audit(db, { userId: user.id, action: 'discard', object: 'administration', objectId: input.ids[0]!, data: { count: input.ids.length } }, now)
  return { message: t('ward.drafts.discarded', { count: input.ids.length }) }
}
