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

/** Doses already given, written down for the nurse who gave them to sign (see prepareWriteOffs). */
export const prepareInput = z.object({
  lines: z.array(writeOffInput.omit({ pin: true }).extend({
    givenBy: z.string().nullish(),
    note: z.string().trim().max(200).nullish(),
  })).min(1, msg('ward.drafts.oneLine')).max(60),
})
/** Sign drafts with one PIN; they become journal lines in the signer's name. */
export const signDraftsInput = z.object({ ids: z.array(z.string()).min(1, msg('ward.drafts.chooseOne')), pin })
export const discardDraftsInput = z.object({ ids: z.array(z.string()).min(1, msg('ward.drafts.chooseOne')) })
export const draftsQuery = z.object({ mine: z.enum(['true', 'false']).optional() })

export const journalQuery = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, msg('ward.journal.dateFormat')),
})
