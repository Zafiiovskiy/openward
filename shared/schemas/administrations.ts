import { z } from 'zod'
import { MINUTE_MS, HOUR_MS } from '../utils/dates'
import { msg } from '../zod'
import { pin } from './auth'
import { hhmm, idList, isoDay, isoInstant, NOTE_MAX } from './common'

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

const drugId = z.string().min(1, msg('ward.writeOff.chooseDrug'))
const quantity = z.number().int().min(1, msg('ward.writeOff.quantityPositive')).max(MAX_DOSE_QUANTITY, msg('ward.writeOff.tooMany'))
/** The time of day a dose was given, "HH:MM": the server decides whether it was today or last night (`givenAtFrom`). */
const givenTime = hhmm('ward.writeOff.givenAtRequired')

/** The write-off dialog's first step: what, how much and at what time; the stay and the PIN come with it. */
export const writeOffDetails = z.object({ drugId, quantity, givenTime })

/**
 * Write off a dose given to a patient, signed with the PIN of the nurse who gave it. When: `givenAt`
 * (an ISO instant) or `givenTime` ("HH:MM", today, or yesterday when later than now), one of them.
 */
export const writeOffInput = z.object({
  admissionId: z.string().min(1),
  drugId,
  quantity,
  givenAt: isoInstant('ward.writeOff.givenAtRequired').optional(),
  givenTime: givenTime.optional(),
  pin,
}).refine((w) => Boolean(w.givenAt) !== Boolean(w.givenTime), { ...msg('ward.writeOff.givenAtRequired'), path: ['givenAt'] })

/** Doses already given, written down for the nurse who gave them to sign (see prepareWriteOffs). */
export const prepareInput = z.object({
  lines: z.array(z.object({
    admissionId: z.string().min(1),
    drugId,
    quantity,
    givenAt: isoInstant('ward.writeOff.givenAtRequired'),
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
/** The stay a write-off is for: the write-off dialog's drugs and this stay's recent ones. */
export const writeOffOptionsQuery = z.object({ admissionId: z.string().min(1) })

/** One day of the journal (a local date). */
export const journalQuery = z.object({
  date: isoDay('ward.journal.dateFormat'),
})
