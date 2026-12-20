import type { DrugId } from '../ids'
import type { FieldValues } from '../fields/types'
import type { MessageKey } from '../i18n'

/** `low` is under the drug's minimum, `out` is none left. */
export type StockState = 'ok' | 'low' | 'out'

/**
 * What moved stock: a delivery, a write-off, a write-off's correction, a recount, or what was on
 * the shelf when the ward started.
 */
export const MOVEMENT_KINDS = ['receive', 'administer', 'correction', 'adjust', 'opening'] as const
export type MovementKind = (typeof MOVEMENT_KINDS)[number]

/** The terms of the month-end equation: opening balance + received − written off ± corrections = closing. */
export type MovementTerm = 'received' | 'writtenOff' | 'corrections'

/** What the code asks of a kind of movement. */
export interface MovementTraits {
  /** The one term of the month-end equation it is counted in. */
  term: MovementTerm
  /** Puts a batch of its own on the shelf, with a number and an expiry. */
  incoming: boolean
  /** Counts as use: the week's use and the days left on the stock page. */
  use: boolean
  label: MessageKey
}

/**
 * Every kind of movement and what it is. Each kind is in exactly one term of the month-end
 * equation, so a month always closes: opening balance + received − written off ± corrections =
 * closing. «Received» is everything that came onto the shelf, deliveries and the opening count
 * alike: an opening count made during a month is stock that month starts holding, and leaving it
 * out would leave the month's closing balance unexplained. The drug page and the month-end report
 * both count by this table.
 */
export const MOVEMENT_KIND: Record<MovementKind, MovementTraits> = {
  receive: { term: 'received', incoming: true, use: false, label: 'stock.kinds.receive' },
  opening: { term: 'received', incoming: true, use: false, label: 'stock.kinds.opening' },
  administer: { term: 'writtenOff', incoming: false, use: true, label: 'stock.kinds.administer' },
  correction: { term: 'corrections', incoming: false, use: true, label: 'stock.kinds.correction' },
  adjust: { term: 'corrections', incoming: false, use: false, label: 'stock.kinds.adjust' },
}

/** A batch "expires soon" when its month is this one or within this many after it. */
export const EXPIRES_SOON_MONTHS = 2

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
  /** The nearest expiry is this month or within EXPIRES_SOON_MONTHS after it. */
  expiresSoon: boolean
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
  /** The month's received and written off, counted as the month-end report counts them (MOVEMENT_KIND); corrections is how many lines. */
  summary: { received: number; writtenOff: number; corrections: number }
  /** `fields` as people read them. */
  fieldsText: Record<string, string>
}

/** A drug a typed or dictated name may mean (findDrugs): words people read, whether it's still on the list, how close. */
export interface DrugCandidate { id: string; name: string; detail: string; unit: string; active: boolean; stock: number | null; score: number; match: import('../utils/drugMatch').MatchKind }
