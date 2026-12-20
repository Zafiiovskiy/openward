import { z } from 'zod'
import { MINUTE_MS, HOUR_MS } from '../utils/dates'
import { msg } from '../zod'
import { pin } from './auth'
import { idList, isoDay, isoInstant, NOTE_MAX } from './common'

/** The most of one drug written off (or corrected to) in one journal line. */
export const MAX_DOSE_QUANTITY = 100
/** A dose may be recorded up to 72 hours late… */
export const EARLIEST_BEHIND_MS = 72 * HOUR_MS
/** …and never more than 5 minutes ahead of now (a clock a little fast, a time rounded up). */
export const LATEST_AHEAD_MS = 5 * MINUTE_MS
/** One may correct one's own journal line within a day of recording it. */
export const CORRECTION_WINDOW_MS = 24 * HOUR_MS
/**
 * How far apart two clocks may be: a time "now" from the browser may be this much ahead of the
 * server's and still not be in the future; two doses this close are the same dose.
 */
export const CLOCK_SKEW_MS = MINUTE_MS

/** Write off a dose given to a patient, signed with the PIN of the nurse who gave it. */
export const writeOffInput = z.object({
  admissionId: z.string().min(1),
  drugId: z.string().min(1, msg('ward.writeOff.chooseDrug')),
  quantity: z.number().int().min(1, msg('ward.writeOff.quantityPositive')).max(MAX_DOSE_QUANTITY, msg('ward.writeOff.tooMany')),
  givenAt: isoInstant('ward.writeOff.givenAtRequired'),
  pin,
})

/** Doses already given, written down for the nurse who gave them to sign (see prepareWriteOffs). */
export const prepareInput = z.object({
  lines: z.array(writeOffInput.omit({ pin: true }).extend({
    givenBy: z.string().nullish(),
    note: z.string().trim().max(NOTE_MAX).nullish(),
  })).min(1, msg('ward.drafts.oneLine')).max(60),
})
/** Sign drafts with one PIN; they become journal lines in the signer's name. */
export const signDraftsInput = z.object({ ids: idList('ward.drafts.chooseOne'), pin })
/** Throw drafts away unsigned. */
export const discardDraftsInput = z.object({ ids: idList('ward.drafts.chooseOne') })
/** `mine=true`: only the drafts the signed-in nurse may sign (theirs and those naming nobody). */
export const draftsQuery = z.object({ mine: z.enum(['true', 'false']).optional() })

/** One day of the journal (a local date). */
export const journalQuery = z.object({
  date: isoDay('ward.journal.dateFormat'),
})
