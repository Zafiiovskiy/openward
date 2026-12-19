import { z } from 'zod'

/** What the Журнал дій can show at once: patients and write-offs, stock, settings, or people and access. */
export const AUDIT_KINDS = ['patients', 'stock', 'settings', 'people'] as const
export type AuditKind = (typeof AUDIT_KINDS)[number]
export const AUDIT_KIND_LABEL: Record<AuditKind, string> = { patients: 'Пацієнти й списання', stock: 'Склад', settings: 'Налаштування', people: 'Люди й доступ' }

/** One day of the log (local date), optionally one person's actions or one kind. */
export const auditQuery = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Дата у форматі РРРР-ММ-ДД'),
  userId: z.string().min(1).optional(),
  kind: z.enum(AUDIT_KINDS).optional(),
})
