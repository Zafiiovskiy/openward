import type { AuditObject } from '../schemas/audit'

/** The Server-Sent Event a change arrives as on GET /api/events. */
export const LIVE_EVENT = 'change'
/** The event that keeps a quiet stream open. */
export const PING_EVENT = 'ping'

/** What a live update says: the kind of record and the action, never ids or data. */
export interface Change { object: AuditObject; action: string }
