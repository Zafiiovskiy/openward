import { z } from 'zod'
import type { MessageKey } from '../i18n'
import { msg } from '../zod'

/** What the Журнал дій can show at once: patients and write-offs, stock, settings, or people and access. */
export const AUDIT_KINDS = ['patients', 'stock', 'settings', 'people'] as const
export type AuditKind = (typeof AUDIT_KINDS)[number]
export const AUDIT_KIND_LABEL: Record<AuditKind, MessageKey> = { patients: 'admin.audit.kinds.patients', stock: 'admin.audit.kinds.stock', settings: 'admin.audit.kinds.settings', people: 'admin.audit.kinds.people' }

/** One day of the log (local date), optionally one person's actions or one kind. */
export const auditQuery = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, msg('admin.audit.dateFormat')),
  userId: z.string().min(1).optional(),
  kind: z.enum(AUDIT_KINDS).optional(),
})
