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
