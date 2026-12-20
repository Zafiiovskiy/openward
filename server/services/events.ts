import { EventEmitter } from 'node:events'

/**
 * Live updates. Every change already goes through `audit()`, which publishes it here; open
 * browsers listen on GET /api/events and refresh what they show. Only the kind of record and
 * the action travel (no ids, no names): the browser asks the API again, with its own access.
 * One process serves the whole ward, so an in-memory bus is all it takes.
 */
export interface Change { object: string; action: string }

const bus = new EventEmitter()
bus.setMaxListeners(0)

/** Sign-ins and checks change nothing anyone is looking at. */
const QUIET = new Set(['user.login', 'user.switch_user', 'user.first_login', 'user.change_pin', 'user.setup', 'backup.restore_check'])

export function publish(change: Change) {
  if (!QUIET.has(`${change.object}.${change.action}`)) bus.emit('change', change)
}

export function onChange(listener: (change: Change) => void): () => void {
  bus.on('change', listener)
  return () => bus.off('change', listener)
}
