import { z } from 'zod'
import { patchOf } from './patch'
import { t, type MessageKey } from '../i18n'
import { msg } from '../zod'
import { fieldValuesInput } from './fields'

import { pin } from './auth'
import { localMonth } from '../utils/dates'
import { MAX_DOSE_QUANTITY } from './administrations'
import { CODE_MAX, LABEL_MAX, NOTE_MAX, optionalText, yearMonth } from './common'

/** Where a delivery came from. Kept as a column: reports sum stock by source. */
export const SOURCES = ['hospital', 'foundation', 'parents', 'other'] as const
export type Source = (typeof SOURCES)[number]
/** Each source's words (a message key; translate where shown). */
export const SOURCE_LABEL: Record<Source, MessageKey> = {
  hospital: 'stock.sources.hospital', foundation: 'stock.sources.foundation', parents: 'stock.sources.parents', other: 'stock.sources.other',
}

/** The most of one drug in one delivery line or opening batch. */
export const MAX_RECEIVE_QUANTITY = 10_000
/** The most of one drug a count or a minimum stock may say. */
export const MAX_STOCK = 100_000

const maxLength = (n: number) => msg('stock.validation.maxLength', { n })
const monthYear = yearMonth('stock.validation.monthYear')

/** One line of a delivery, as printed on the pack. Expiry is a month ("2027-08"). */
export const deliveryLine = z.object({
  drugId: z.string().min(1, msg('stock.validation.chooseDrug')),
  quantity: z.number().int().min(1, msg('stock.validation.atLeast', { n: 1 })).max(MAX_RECEIVE_QUANTITY, msg('stock.validation.atMost10000')),
  // A pack whose month has passed doesn't go on the shelf: the month it expires in is still fine.
  expiresOn: monthYear.refine((m) => m >= localMonth(), msg('stock.validation.expired')),
  // The batch as printed; left empty when it can't be read (a photo, a dictated line).
  batch: optionalText(CODE_MAX, maxLength(CODE_MAX)),
})

/** The app's receive dialog: one line, its document and source; sent as a `deliveryInput` of one line. */
export const receiveDetails = deliveryLine.extend({
  document: optionalText(CODE_MAX, maxLength(CODE_MAX)),
  source: z.enum(SOURCES, msg('stock.validation.source')),
})

/**
 * A delivery note: one document and source, its lines (one from the app's dialog, a whole invoice
 * from an agent). Signed with the receiver's PIN in the app; by the key that sends it otherwise.
 */
export const deliveryInput = z.object({
  document: receiveDetails.shape.document,
  source: receiveDetails.shape.source,
  lines: z.array(deliveryLine).min(1, msg('stock.validation.oneLine')).max(60),
  pin: pin.optional(),
})

/**
 * What is on the shelf when the ward starts using OpenWard, batch by batch. Only for a drug
 * with nothing recorded yet; after that the count changes by deliveries, write-offs and recounts.
 */
export const openingInput = z.object({
  drugId: z.string().min(1, msg('stock.validation.chooseDrug')),
  batches: z.array(z.object({
    quantity: z.number().int().min(1, msg('stock.validation.atLeast', { n: 1 })).max(MAX_RECEIVE_QUANTITY, msg('stock.validation.atMost10000')),
    expiresOn: monthYear.nullish().transform((v) => v || null),
    batch: optionalText(CODE_MAX, maxLength(CODE_MAX)),
  })).min(1, msg('stock.validation.oneBatch')).max(30),
})

/** One drug counted on the shelf: the amount there really is, and why it differs from the books. */
export const adjustDetails = z.object({
  drugId: z.string().min(1),
  actual: z.number().int().min(0, msg('stock.validation.atLeast', { n: 0 })).max(MAX_STOCK),
  reason: z.string().trim().min(3, msg('stock.validation.reason')).max(NOTE_MAX, maxLength(NOTE_MAX)),
})

/**
 * A count of the shelf: each drug counted (one from the app's dialog, a whole inventory from an
 * agent). Signed with the PIN of whoever counted in the app; by the key that sends it otherwise.
 */
export const recountInput = z.object({
  // Each drug once: two counts of one drug would both be measured from the same books.
  counts: z.array(adjustDetails).min(1, msg('stock.validation.oneLine')).max(200).superRefine((counts, ctx) => {
    counts.forEach((c, i) => { if (counts.findIndex((x) => x.drugId === c.drugId) !== i) ctx.addIssue({ code: 'custom', path: [i, 'drugId'], ...msg('stock.validation.countedTwice') }) })
  }),
  /** Refuse a count that matches the books (`no_change`) instead of listing it as unchanged: a correction, not an inventory. */
  requireChange: z.boolean().optional(),
  pin: pin.optional(),
})

/** Why a journal line is corrected: the quantity, not given at all (quantity 0), the wrong patient, or something else (said in a note). */
export const CORRECTION_REASONS = ['quantity', 'not_given', 'wrong_patient', 'other'] as const
type CorrectionReason = (typeof CORRECTION_REASONS)[number]
/** Each reason's message key. */
export const CORRECTION_REASON_KEY: Record<CorrectionReason, MessageKey> = {
  quantity: 'stock.correction.reasons.quantity',
  not_given: 'stock.correction.reasons.not_given',
  wrong_patient: 'stock.correction.reasons.wrong_patient',
  other: 'stock.correction.reasons.other',
}
/**
 * Each reason in the reader's language. Every read translates afresh (a getter), never when the
 * module loads, so `CORRECTION_REASON_LABEL[r]` in a template or a request is in the right language.
 */
export const CORRECTION_REASON_LABEL = Object.defineProperties({} as Record<CorrectionReason, string>, Object.fromEntries(
  CORRECTION_REASONS.map((r) => [r, { enumerable: true, get: () => t(CORRECTION_REASON_KEY[r]) }]),
))
const correctFields = z.object({
  quantity: z.number().int().min(0, msg('stock.validation.atLeast', { n: 0 })).max(MAX_DOSE_QUANTITY, msg('stock.validation.atMost', { n: MAX_DOSE_QUANTITY })),
  reason: z.enum(CORRECTION_REASONS, msg('stock.validation.chooseReason')),
  note: optionalText(NOTE_MAX, maxLength(NOTE_MAX)),
})
const noteForOther = (v: { reason: string; note: string | null }) => v.reason !== 'other' || Boolean(v.note)
const noteMessage = { ...msg('stock.validation.describeReason'), path: ['note'] }
/** Correct a journal line: the right quantity (0 if not given at all), why, and a note (needed for `other`). */
export const correctDetails = correctFields.refine(noteForOther, noteMessage)
/** A correction with the PIN of whoever corrects it. */
export const correctInput = correctFields.extend({ pin }).refine(noteForOther, noteMessage)

/** Add or change a drug: its columns, and the clinic's drug fields. */
export const drugInput = z.object({
  name: z.string().trim().min(1, msg('stock.validation.name')).max(LABEL_MAX, maxLength(LABEL_MAX)),
  unit: z.string().trim().min(1, msg('stock.validation.unit')).max(12),
  minStock: z.number().int().min(0, msg('stock.validation.atLeast', { n: 0 })).max(MAX_STOCK),
  fields: fieldValuesInput,
  /** Save it even though the ward has a drug of that name: it is another drug (a form or maker the ward keeps apart). */
  allowSimilar: z.boolean().optional(),
})

/** A change to a drug: only what changes; `fields` only the keys sent. */
export const drugPatch = patchOf(drugInput)

/** The month of movements a drug's page shows (YYYY-MM); this month when left out. */
export const drugQuery = z.object({ month: yearMonth().optional() })

/** A drug's name as typed, dictated or read off a pack, and its strength if known: which of the ward's drugs it means. */
export const drugMatchQuery = z.object({ name: z.string().trim().min(1), detail: z.string().optional() })
