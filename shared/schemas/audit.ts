import { z } from 'zod'
import type { MessageKey } from '../i18n'
import { isoDay } from './common'

/** The kinds of record the log speaks about: `audit()`'s `object`, with words under `admin.audit.actions.<object>`. */
export const AUDIT_OBJECTS = ['patient', 'administration', 'drug', 'user', 'invite', 'api_key', 'station', 'room', 'bed', 'ward', 'field', 'status', 'report', 'template', 'settings', 'backup'] as const
export type AuditObject = (typeof AUDIT_OBJECTS)[number]

/** What the Журнал дій can show at once: patients and write-offs, stock, settings, or people and access. */
export const AUDIT_KINDS = ['patients', 'stock', 'settings', 'people'] as const
export type AuditKind = (typeof AUDIT_KINDS)[number]
/** Words for each kind (message keys). */
export const AUDIT_KIND_LABEL: Record<AuditKind, MessageKey> = { patients: 'admin.audit.kinds.patients', stock: 'admin.audit.kinds.stock', settings: 'admin.audit.kinds.settings', people: 'admin.audit.kinds.people' }

/** One day of the log (local date), optionally one person's actions or one kind. */
export const auditQuery = z.object({
  date: isoDay('admin.audit.dateFormat'),
  userId: z.string().min(1).optional(),
  kind: z.enum(AUDIT_KINDS).optional(),
})
