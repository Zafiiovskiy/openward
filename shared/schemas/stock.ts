import { z } from 'zod'
import { patchOf } from './patch'
import { t, type MessageKey } from '../i18n'
import { msg } from '../zod'
import { fieldValuesInput } from './fields'

import { pin } from './auth'
import { localDate } from '../utils/dates'

/** Where a delivery came from. Kept as a column: reports sum stock by source. */
export const SOURCES = ['hospital', 'foundation', 'parents', 'other'] as const
export type Source = (typeof SOURCES)[number]
/** Each source's words (a message key; translate where shown). */
export const SOURCE_LABEL: Record<Source, MessageKey> = {
  hospital: 'stock.sources.hospital', foundation: 'stock.sources.foundation', parents: 'stock.sources.parents', other: 'stock.sources.other',
}

const maxLength = (n: number) => msg('stock.validation.maxLength', { n })
const monthYear = /^\d{4}-\d{2}$/

/** Receive a delivery, signed with a PIN. Expiry is a month ("2027-08"), as printed on packs. */
export const receiveDetails = z.object({
  drugId: z.string().min(1, msg('stock.validation.chooseDrug')),
  quantity: z.number().int().min(1, msg('stock.validation.atLeast', { n: 1 })).max(10_000, msg('stock.validation.atMost10000')),
  // A pack whose month has passed doesn't go on the shelf: the month it expires in is still fine.
  expiresOn: z.string().regex(monthYear, msg('stock.validation.monthYear')).refine((m) => m >= localDate().slice(0, 7), msg('stock.validation.expired')),
  // The batch as printed; left empty when it can't be read (a photo, a dictated line).
  batch: z.string().trim().max(40, maxLength(40)).nullish().transform((v) => v || null),
  document: z.string().trim().max(40, maxLength(40)).nullish().transform((v) => v || null),
  source: z.enum(SOURCES, msg('stock.validation.source')),
})
export const receiveInput = receiveDetails.extend({ pin })

/**
 * What is on the shelf when the ward starts using OpenWard, batch by batch. Only for a drug
 * with nothing recorded yet; after that the count changes by deliveries, write-offs and recounts.
 */
export const openingInput = z.object({
  drugId: z.string().min(1, msg('stock.validation.chooseDrug')),
  batches: z.array(z.object({
    quantity: z.number().int().min(1, msg('stock.validation.atLeast', { n: 1 })).max(10_000, msg('stock.validation.atMost10000')),
    expiresOn: z.string().regex(monthYear, msg('stock.validation.monthYear')).nullish().transform((v) => v || null),
    batch: z.string().trim().max(40, maxLength(40)).nullish().transform((v) => v || null),
  })).min(1, msg('stock.validation.oneBatch')).max(30),
})

/** Correct the count after counting the shelf: the difference becomes a movement with a reason. */
export const adjustDetails = z.object({
  drugId: z.string().min(1),
  actual: z.number().int().min(0, msg('stock.validation.atLeast', { n: 0 })).max(100_000),
  reason: z.string().trim().min(3, msg('stock.validation.reason')).max(200, maxLength(200)),
})
export const adjustInput = adjustDetails.extend({ pin })

/**
 * A whole delivery note at once (an agent reading an invoice): one document and source, its lines.
 * Signed by the key that sends it; in the app, by the receiver's PIN.
 */
export const deliveryInput = z.object({
  document: receiveDetails.shape.document,
  source: receiveDetails.shape.source,
  lines: z.array(receiveDetails.pick({ drugId: true, quantity: true, expiresOn: true, batch: true })).min(1, msg('stock.validation.oneLine')).max(60),
  pin: pin.optional(),
})
/** A whole count of the shelf: each drug's counted amount and why it differs. */
export const recountInput = z.object({
  // Each drug once: two counts of one drug would both be measured from the same books.
  counts: z.array(adjustDetails).min(1, msg('stock.validation.oneLine')).max(200).superRefine((counts, ctx) => {
    counts.forEach((c, i) => { if (counts.findIndex((x) => x.drugId === c.drugId) !== i) ctx.addIssue({ code: 'custom', path: [i, 'drugId'], ...msg('stock.validation.countedTwice') }) })
  }),
  pin: pin.optional(),
})

/** Correct a journal line: the right quantity (0 if not given at all) and why. */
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
  quantity: z.number().int().min(0, msg('stock.validation.atLeast', { n: 0 })).max(100, msg('stock.validation.atMost', { n: 100 })),
  reason: z.enum(CORRECTION_REASONS, msg('stock.validation.chooseReason')),
  note: z.string().trim().max(200, maxLength(200)).nullish().transform((v) => v || null),
})
const noteForOther = (v: { reason: string; note: string | null }) => v.reason !== 'other' || Boolean(v.note)
const noteMessage = { ...msg('stock.validation.describeReason'), path: ['note'] }
export const correctDetails = correctFields.refine(noteForOther, noteMessage)
export const correctInput = correctFields.extend({ pin }).refine(noteForOther, noteMessage)

/** Add or change a drug: its columns, and the clinic's drug fields. */
export const drugInput = z.object({
  name: z.string().trim().min(1, msg('stock.validation.name')).max(80, maxLength(80)),
  unit: z.string().trim().min(1, msg('stock.validation.unit')).max(12),
  minStock: z.number().int().min(0, msg('stock.validation.atLeast', { n: 0 })).max(100_000),
  fields: fieldValuesInput,
  /** Save it even though the ward has a drug of that name: it is another drug (a form or maker the ward keeps apart). */
  allowSimilar: z.boolean().optional(),
})

/** A change to a drug: only what changes; `fields` only the keys sent. */
export const drugPatch = patchOf(drugInput)

export const drugQuery = z.object({ month: z.string().regex(monthYear).optional() })
