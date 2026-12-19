import { z } from 'zod'
import { pin } from './auth'

export const writeOffInput = z.object({
  admissionId: z.string().min(1),
  drugId: z.string().min(1, 'Оберіть препарат'),
  quantity: z.number().int().min(1, 'Кількість має бути більшою за нуль').max(100, 'Забагато для одного запису'),
  givenAt: z.iso.datetime({ offset: true, message: 'Вкажіть час введення' }),
  pin,
})

export const journalQuery = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Дата у форматі РРРР-ММ-ДД'),
})
