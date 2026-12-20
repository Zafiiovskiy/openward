import type { DrugId } from '../ids'
import type { FieldValues } from '../fields/types'

/** `low` is under the drug's minimum, `out` is none left. */
export type StockState = 'ok' | 'low' | 'out'

/**
 * What moved stock: a delivery, a write-off, a write-off's correction, a recount, or what was on
 * the shelf when the ward started.
 */
export const MOVEMENT_KINDS = ['receive', 'administer', 'correction', 'adjust', 'opening'] as const
export type MovementKind = (typeof MOVEMENT_KINDS)[number]
/** Stock that came onto the shelf: a delivery or the opening count. */
export const isIncoming = (kind: string): boolean => kind === 'receive' || kind === 'opening'
/** A correction of the books: of a write-off, or after a recount. */
export const isCorrection = (kind: string): boolean => kind === 'correction' || kind === 'adjust'

/** A drug on the stock page. */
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

/** A batch still on the shelf: its number and expiry as printed, and how many are left. */
export interface Batch { batch: string | null; expiresOn: string | null; left: number }

/** One movement on a drug's page. */
export interface MovementRow {
  id: string
  at: string
  kind: MovementKind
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

/** A drug's page: its stock, the batches left, and one month's movements. */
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
  /** The month `movements` and `summary` cover (YYYY-MM). */
  month: string
  movements: MovementRow[]
  summary: { received: number; writtenOff: number; corrections: number }
  /** `fields` as people read them. */
  fieldsText: Record<string, string>
}

/** A drug a typed or dictated name may mean (findDrugs): words people read, whether it's still on the list, how close. */
export interface DrugCandidate { id: string; name: string; detail: string; unit: string; active: boolean; stock: number | null; score: number; match: import('../utils/drugMatch').MatchKind }
