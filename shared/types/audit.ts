import type { AuditKind } from '../schemas/audit'

/** One line of the Журнал дій: who did what to which record, and through which key if not in the app. */
export interface AuditRow {
  id: number
  at: string
  userId: string | null
  who: string | null
  /** Set when an API key (an agent, a script) did it on the person's behalf. */
  viaKey: string | null
  kind: AuditKind
  object: string
  objectId: string
  action: string
  /** The action in words, in the reader's language: "Прийняття", "Списання", "Вхід за PIN". */
  text: string
  /** The record's name, when it still exists: a patient, a drug, a room, a field. */
  target: string | null
  /** The record's page in the app, if it has one. */
  link: string | null
  data: Record<string, unknown>
}

/** One changed value in an `update` entry: `field` is `lastName`, `fields.<key>` or `stayFields.<key>`. */
export interface FieldChange { field: string; from: unknown; to: unknown }

/** What `audit()` keeps for each action on a patient, by action. The patient's history reads it back. */
export interface PatientAuditData {
  /** `bed` is the bed in words. */
  admit: { admissionId: string; bed: string; readmitted: boolean }
  /** `from` and `to` are bed codes. */
  transfer: { admissionId: string; from: string; to: string }
  /** `from` and `to` are status labels; `at` is when it really happened, set only while setting a ward up. */
  status: { admissionId: string; from: string; to: string; ends: boolean; at?: string }
  /** Written by releases before discharge became a status; read only. */
  discharge: { admissionId: string }
  update: { changes: FieldChange[] }
}
export type PatientAuditAction = keyof PatientAuditData
/** An action on a patient with its data, narrowed by `action`. */
export type PatientAuditEntry = { [A in PatientAuditAction]: { action: A; data: PatientAuditData[A] } }[PatientAuditAction]
