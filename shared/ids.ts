/**
 * Prefixed, time-sortable ids: `pat_0193f2c4a1b07c3e9a5d4f6b8e2c1a07`.
 * The prefix says what the id points at; the branded type stops a bed id
 * being passed where a patient id is expected.
 */
const PREFIX = {
  user: 'usr',
  ward: 'wrd',
  room: 'rom',
  bed: 'bed',
  patient: 'pat',
  admission: 'adm',
  drug: 'drg',
  movement: 'mov',
  administration: 'adn',
  field: 'fld',
  audit: 'aud',
  invite: 'inv',
  transfer: 'trf',
  status: 'sts',
  report: 'rpt',
  apiKey: 'key',
  station: 'stn',
  draft: 'dft',
} as const

/** What an id can point at: `newId('patient')`. */
export type Entity = keyof typeof PREFIX

declare const brand: unique symbol
/** An id of one kind of record: a plain string at run time, kept apart from other kinds by TypeScript. */
export type Id<E extends Entity> = string & { readonly [brand]: E }

export type UserId = Id<'user'>
export type WardId = Id<'ward'>
export type RoomId = Id<'room'>
export type BedId = Id<'bed'>
export type PatientId = Id<'patient'>
export type AdmissionId = Id<'admission'>
export type DrugId = Id<'drug'>
export type MovementId = Id<'movement'>
export type AdministrationId = Id<'administration'>
export type InviteId = Id<'invite'>
export type TransferId = Id<'transfer'>
export type FieldDefId = Id<'field'>
export type StatusId = Id<'status'>
export type ReportId = Id<'report'>
export type ApiKeyId = Id<'apiKey'>
export type StationId = Id<'station'>
export type DraftId = Id<'draft'>

const hex = (bytes: Uint8Array) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')

/** UUIDv7 layout without dashes: 48-bit millisecond timestamp, then randomness. */
function uuidv7(): string {
  const random = globalThis.crypto.getRandomValues(new Uint8Array(10))
  return Date.now().toString(16).padStart(12, '0') + hex(random)
}

/** A new id for `entity`, "pat_0193f2c4…": ids made later sort after earlier ones. */
export function newId<E extends Entity>(entity: E): Id<E> {
  return `${PREFIX[entity]}_${uuidv7()}` as Id<E>
}

/** Is `value` an id of this kind? Checks the prefix and shape only, not that the record exists. */
export function isId<E extends Entity>(entity: E, value: unknown): value is Id<E> {
  return typeof value === 'string' && /^[a-z]{3}_[0-9a-f]{32}$/.test(value) && value.startsWith(`${PREFIX[entity]}_`)
}
