import { z } from 'zod'
import type { MessageKey } from '../i18n'
import { msg } from '../zod'

/** A name: a person's name part, a station, a key, an option's value. */
export const NAME_MAX = 60
/** A label: a field's or an option's words, a drug, a saved report. */
export const LABEL_MAX = 80
/** A note or a reason in free words. */
export const NOTE_MAX = 200
/** A code as printed: a batch, a delivery note's number, a login. */
export const CODE_MAX = 40

const message = (key?: MessageKey) => (key ? msg(key) : undefined)

/** A calendar day, "2026-12-19". @param key the message when it isn't one */
export const isoDay = (key?: MessageKey) => z.string().regex(/^\d{4}-\d{2}-\d{2}$/, message(key))

/** A time of day on a 24-hour clock, "07:52". @param key the message when it isn't one */
export const hhmm = (key?: MessageKey) => z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, message(key))

/** A month, "2027-08" (an expiry as printed on packs, a month of movements). @param key the message when it isn't one */
export const yearMonth = (key?: MessageKey) => z.string().regex(/^\d{4}-\d{2}$/, message(key))

/** An instant with its offset, "2026-12-19T07:52:00.000Z". @param key the message when it isn't one */
export const isoInstant = (key?: MessageKey) => z.iso.datetime({ offset: true, ...message(key) })

/**
 * Optional free text, trimmed; empty or left out becomes null.
 * @param max the most characters
 * @param tooLong the message when it is longer (zod's own otherwise)
 */
export const optionalText = (max: number, tooLong?: ReturnType<typeof msg>) => z.string().trim().max(max, tooLong).nullish().transform((v) => v || null)

/** At least one id. @param key the message when the list is empty */
export const idList = (key?: MessageKey) => z.array(z.string()).min(1, message(key))
