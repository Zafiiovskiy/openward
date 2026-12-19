import { z } from 'zod'
import { pin } from './auth'

/** A second person who saw a controlled drug given (or corrected), signing with their own PIN. */
export const witness = {
  witnessId: z.string().min(1).nullish().transform((v) => v || null),
  witnessPin: z.string().nullish().transform((v) => v || null),
}

export const writeOffInput = z.object({
  admissionId: z.string().min(1),
  drugId: z.string().min(1, 'Оберіть препарат'),
  quantity: z.number().int().min(1, 'Кількість має бути більшою за нуль').max(100, 'Забагато для одного запису'),
  givenAt: z.iso.datetime({ offset: true, message: 'Вкажіть час введення' }),
  pin,
  ...witness,
})

export const journalQuery = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Дата у форматі РРРР-ММ-ДД'),
})
