import type { Translation } from '../types'
import type { connection as uk } from '../uk/connection'

export const connection: Translation<typeof uk> = {
  offline: 'No connection to the OpenWard server',
  offlineHint: 'Check that this computer is on the hospital network. Nothing is saved until the connection is back.',
  retrying: 'Trying again…',
  restored: 'Connection restored',
  failed: 'No connection to the server: nothing was saved. Try again when the connection is back.',
}
