import type { DrugId } from '../ids'
import type { FieldValues } from '../fields/types'

export type StockState = 'ok' | 'low' | 'out'

export interface StockRow {
  id: DrugId
  name: string
  detail: string
  unit: string
  controlled: boolean
  stock: number
  minStock: number
  /** Written off in the last 7 days. */
  usedWeek: number
  /** Days the stock lasts at last week's pace; null when nothing was used. */
  daysLeft: number | null
  /** The nearest expiry (YYYY-MM) among batches still on the shelf. */
  nearestExpiry: string | null
  state: StockState
  active: boolean
}

export interface Batch { batch: string | null; expiresOn: string | null; left: number }

export interface MovementRow {
  id: string
  at: string
  kind: 'receive' | 'administer' | 'correction' | 'adjust'
  /** Patient (for write-offs and corrections) or source (for deliveries). */
  who: string
  note: string
  quantity: number
  /** Stock right after this movement. */
  balance: number
  by: string
  /** A write-off that was later corrected. */
  corrected: boolean
}

export interface DrugDetail {
  id: DrugId
  name: string
  detail: string
  unit: string
  minStock: number
  controlled: boolean
  active: boolean
  fields: FieldValues
  stock: number
  state: StockState
  batches: Batch[]
  month: string
  movements: MovementRow[]
  summary: { received: number; writtenOff: number; corrections: number }
}
