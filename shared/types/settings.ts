import type { Security } from '../schemas/settings'

/** Settings › Безпека: the settings, and how many people still have a PIN of the other length. */
export interface SecurityOverview {
  settings: Security
  people: { withPin: number; otherLength: number }
}
