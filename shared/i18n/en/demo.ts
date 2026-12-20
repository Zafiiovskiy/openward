import type { Translation } from '../types'
import type { demo as uk } from '../uk/demo'

export const demo: Translation<typeof uk> = {
  notice: 'Demo: patients are made up, don’t enter real data',
  hide: 'Hide the demo notice for the rest of this visit',
}
