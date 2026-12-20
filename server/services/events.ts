import { EventEmitter } from 'node:events'
import type { AuditObject } from '#shared/schemas/audit'
import { LIVE_EVENT, type Change } from '#shared/types/events'

/**
 * Live updates. Every change already goes through `audit()`, which publishes it here; open
 * browsers listen on GET /api/events and refresh what they show. Only the kind of record and
 * the action travel (no ids, no names): the browser asks the API again, with its own access.
 * One process serves the whole ward, so an in-memory bus is all it takes.
 */
const bus = new EventEmitter()
bus.setMaxListeners(0)

/** Sign-ins and checks change nothing anyone is looking at. */
const QUIET = new Set<`${AuditObject}.${string}`>(['user.login', 'user.switch_user', 'user.first_login', 'user.change_pin', 'user.setup', 'backup.restore_check'])

/** Tells open screens that a kind of record changed; sign-ins and checks stay quiet. Only `audit()` calls it. */
export function publish(change: Change) {
  if (!QUIET.has(`${change.object}.${change.action}`)) bus.emit(LIVE_EVENT, change)
}

/**
 * Listens for changes, for the /api/events stream.
 * @returns a function that stops listening (call it when the browser goes away)
 */
export function onChange(listener: (change: Change) => void): () => void {
  bus.on(LIVE_EVENT, listener)
  return () => bus.off(LIVE_EVENT, listener)
}
