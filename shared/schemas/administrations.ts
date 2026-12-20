import { z } from 'zod'
import { msg } from '../zod'
import { pin } from './auth'

export const writeOffInput = z.object({
  admissionId: z.string().min(1),
  drugId: z.string().min(1, msg('ward.writeOff.chooseDrug')),
  quantity: z.number().int().min(1, msg('ward.writeOff.quantityPositive')).max(100, msg('ward.writeOff.tooMany')),
  givenAt: z.iso.datetime({ offset: true, ...msg('ward.writeOff.givenAtRequired') }),
  pin,
})

export const journalQuery = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, msg('ward.journal.dateFormat')),
})
