import type { DrugId } from '../ids'
import type { FieldValues } from '../fields/types'

export type StockState = 'ok' | 'low' | 'out'

export interface StockRow {
  id: DrugId
  name: string
  detail: string
  unit: string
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
  kind: 'receive' | 'administer' | 'correction' | 'adjust' | 'opening'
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
  active: boolean
  fields: FieldValues
  stock: number
  state: StockState
  batches: Batch[]
  month: string
  movements: MovementRow[]
  summary: { received: number; writtenOff: number; corrections: number }
}

/** A drug a typed or dictated name may mean (findDrugs): words people read, whether it's still on the list, how close. */
export interface DrugCandidate { id: string; name: string; detail: string; unit: string; active: boolean; stock: number | null; score: number; match: import('../utils/drugMatch').MatchKind }
