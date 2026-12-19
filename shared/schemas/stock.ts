import { z } from 'zod'
import { fieldValuesInput } from './fields'

import { pin } from './auth'

/** Where a delivery came from. Kept as a column: reports sum stock by source. */
export const SOURCES = ['hospital', 'foundation', 'parents', 'other'] as const
export type Source = (typeof SOURCES)[number]
export const SOURCE_LABEL: Record<Source, string> = { hospital: 'Лікарняний склад', foundation: 'Благодійний фонд', parents: 'Батьки пацієнта', other: 'Інше' }

/** Receive a delivery, signed with a PIN. Expiry is a month ("2027-08"), as printed on packs. */
export const receiveDetails = z.object({
  drugId: z.string().min(1, 'Оберіть препарат'),
  quantity: z.number().int().min(1, 'Не менше 1').max(10_000, 'Не більше 10 000'),
  expiresOn: z.string().regex(/^\d{4}-\d{2}$/, 'Вкажіть місяць і рік'),
  batch: z.string().trim().min(1, 'Вкажіть серію').max(40, 'Не довше 40 символів'),
  document: z.string().trim().max(40, 'Не довше 40 символів').nullish().transform((v) => v || null),
  source: z.enum(SOURCES, { message: 'Оберіть, звідки' }),
})
export const receiveInput = receiveDetails.extend({ pin })

/**
 * What is on the shelf when the ward starts using OpenWard, batch by batch. Only for a drug
 * with nothing recorded yet; after that the count changes by deliveries, write-offs and recounts.
 */
export const openingInput = z.object({
  drugId: z.string().min(1, 'Оберіть препарат'),
  batches: z.array(z.object({
    quantity: z.number().int().min(1, 'Не менше 1').max(10_000, 'Не більше 10 000'),
    expiresOn: z.string().regex(/^\d{4}-\d{2}$/, 'Вкажіть місяць і рік').nullish().transform((v) => v || null),
    batch: z.string().trim().max(40, 'Не довше 40 символів').nullish().transform((v) => v || null),
  })).min(1, 'Вкажіть хоча б одну серію').max(30),
})

/** Correct the count after counting the shelf: the difference becomes a movement with a reason. */
export const adjustDetails = z.object({
  drugId: z.string().min(1),
  actual: z.number().int().min(0, 'Не менше 0').max(100_000),
  reason: z.string().trim().min(3, 'Напишіть причину').max(200, 'Не довше 200 символів'),
})
export const adjustInput = adjustDetails.extend({ pin })

/** Correct a journal line: the right quantity (0 if not given at all) and why. */
export const CORRECTION_REASONS = ['quantity', 'not_given', 'wrong_patient', 'other'] as const
export const CORRECTION_REASON_LABEL: Record<(typeof CORRECTION_REASONS)[number], string> = {
  quantity: 'Помилка в кількості', not_given: 'Препарат не введено', wrong_patient: 'Записано не тому пацієнту', other: 'Інше',
}
const correctFields = z.object({
  quantity: z.number().int().min(0, 'Не менше 0').max(100, 'Не більше 100'),
  reason: z.enum(CORRECTION_REASONS, { message: 'Оберіть причину' }),
  note: z.string().trim().max(200, 'Не довше 200 символів').nullish().transform((v) => v || null),
})
const noteForOther = (v: { reason: string; note: string | null }) => v.reason !== 'other' || Boolean(v.note)
const noteMessage = { message: 'Опишіть причину', path: ['note'] }
export const correctDetails = correctFields.refine(noteForOther, noteMessage)
export const correctInput = correctFields.extend({ pin }).refine(noteForOther, noteMessage)

/** Add or change a drug: its columns, and the clinic's drug fields. */
export const drugInput = z.object({
  name: z.string().trim().min(1, 'Вкажіть назву').max(80, 'Не довше 80 символів'),
  unit: z.string().trim().min(1, 'Оберіть одиницю').max(12),
  minStock: z.number().int().min(0, 'Не менше 0').max(100_000),
  fields: fieldValuesInput,
})

export const drugQuery = z.object({ month: z.string().regex(/^\d{4}-\d{2}$/).optional() })
