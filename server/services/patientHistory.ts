import { formatValue } from '#shared/fields/engine'
import type { FieldDef, FieldValues, StayStatus } from '#shared/fields/types'
import { t, type MessageKey } from '#shared/i18n'
import type { FieldChange, PatientAuditData, PatientAuditEntry } from '#shared/types/audit'
import type { StayEvent } from '#shared/types/patients'

/**
 * The patient's history in words, from rows already read: no database here, so every rule
 * about what the page says can be tested with plain arrays.
 */

/** An action on a patient as the history reads it: when, by whom, and what. */
export type PatientAudit = PatientAuditEntry & { at: string; by: string | null }
type AuditOf<A extends keyof PatientAuditData> = Extract<PatientAudit, { action: A }>

/** A stay as the history needs it (its `admissions` row). */
export interface HistoryStay { id: string; bed_id: string; status_id: string; admitted_at: string; discharged_at: string | null }
/** A move between beds (its `transfers` row) and who made it. */
export interface HistoryTransfer { admission_id: string; moved_at: string; from_bed_id: string; to_bed_id: string; by: string | null }

/**
 * An `audit_log` row about a patient with its stored JSON read as the data its action wrote.
 * @param row `data` as stored
 */
export function readPatientAudit(row: { at: string; action: string; data: string; by: string | null }): PatientAudit {
  return { at: row.at, by: row.by, action: row.action, data: JSON.parse(row.data) } as PatientAudit
}

const COLUMN_LABEL: Record<string, MessageKey> = { lastName: 'ward.patient.lastName', firstName: 'ward.patient.firstName', isolation: 'ward.bedStates.isolation' }
/** Entries written before these became fields (migration 0004) used the old column names. */
const LEGACY: Record<string, string> = { patronymic: 'fields.patronymic', birthDate: 'fields.birth_date', plannedDischargeOn: 'stayFields.planned_discharge' }

/** What changed between two sets of values, for an `update` entry ("fields.weight: 27.9 → 27.4"). */
export function fieldChanges(prefix: string, before: Record<string, unknown>, after: Record<string, unknown>): FieldChange[] {
  const keys = new Set([...Object.keys(before), ...Object.keys(after)])
  return [...keys].filter((k) => JSON.stringify(before[k] ?? null) !== JSON.stringify(after[k] ?? null))
    .map((k) => ({ field: prefix ? `${prefix}.${k}` : k, from: before[k] ?? null, to: after[k] ?? null }))
}

/**
 * One audit entry as lines a nurse can read, in the words of the clinic's own fields.
 * @param defs the clinic's field definitions, for labels and values
 */
export function describeEntry(entry: PatientAuditEntry, defs: FieldDef[]): string[] {
  const defOf = (field: string) => defs.find((d) => `${d.object === 'patient' ? 'fields' : 'stayFields'}.${d.key}` === field)
  const shown = (raw: string, value: unknown) => {
    if (typeof value === 'boolean') return t(value ? 'common.yes' : 'common.no').toLowerCase()
    const def = defOf(LEGACY[raw] ?? raw)
    if (!def) return value === null || value === undefined || value === '' ? '—' : String(value)
    return formatValue(def, { [def.key]: value as FieldValues[string] })
  }
  const label = (raw: string) => {
    const field = LEGACY[raw] ?? raw
    const key = COLUMN_LABEL[field]
    return (key && t(key)) ?? defOf(field)?.label ?? field
  }
  switch (entry.action) {
    case 'admit': return [t(entry.data.readmitted ? 'ward.history.readmitted' : 'ward.history.admitted', { bed: String(entry.data.bed) })]
    case 'transfer': return [t('ward.history.transferredFrom', { from: String(entry.data.from), to: String(entry.data.to) })]
    case 'status': return [t('ward.history.status', { from: String(entry.data.from), to: String(entry.data.to) })]
    case 'discharge': return [t('ward.history.discharged')]
    case 'update': return (entry.data.changes ?? []).map((c) => `${label(c.field)}: ${shown(c.field, c.from)} → ${shown(c.field, c.to)}`)
    default: return [(entry as { action: string }).action]
  }
}

function ofStay<A extends 'admit' | 'status' | 'discharge'>(audits: PatientAudit[], action: A, admissionId: string): AuditOf<A>[] {
  return audits.filter((a): a is AuditOf<A> => a.action === action && (a.data as { admissionId?: string }).admissionId === admissionId)
}

/**
 * Each stay's admission, moves, statuses and end, oldest first.
 * @param audits the patient's audit entries, newest first
 * @param statuses the ward's statuses, for the label a stay ended with
 * @param bedLabel a bed's id in words
 */
export function stayEvents(
  stays: HistoryStay[],
  transfers: HistoryTransfer[],
  audits: PatientAudit[],
  statuses: Pick<StayStatus, 'id' | 'label'>[],
  bedLabel: (bedId: string) => string,
): StayEvent[] {
  const events: StayEvent[] = []
  for (const s of stays) {
    const moves = transfers.filter((m) => m.admission_id === s.id).sort((a, b) => a.moved_at.localeCompare(b.moved_at))
    events.push({ at: s.admitted_at, text: t('ward.history.admitted', { bed: bedLabel(moves[0]?.from_bed_id ?? s.bed_id) }), by: ofStay(audits, 'admit', s.id)[0]?.by ?? null })
    for (const m of moves) events.push({ at: m.moved_at, text: t('ward.history.transferred', { bed: bedLabel(m.to_bed_id) }), by: m.by })
    const changes = ofStay(audits, 'status', s.id)
    // A status set while moving the ward to OpenWard carries the time it really happened.
    for (const a of changes) if (!a.data.ends) events.push({ at: a.data.at ?? a.at, text: String(a.data.to), by: a.by })
    if (s.discharged_at) {
      const ended = changes.find((a) => a.data.ends) ?? ofStay(audits, 'discharge', s.id)[0]
      events.push({ at: s.discharged_at, text: statuses.find((st) => st.id === s.status_id)?.label ?? t('ward.history.discharged'), by: ended?.by ?? null })
    }
  }
  return events.sort((a, b) => a.at.localeCompare(b.at))
}
