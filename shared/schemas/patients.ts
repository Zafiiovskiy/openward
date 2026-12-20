import { z } from 'zod'
import { msg } from '../zod'
import type { MessageKey } from '../i18n'
import type { FieldDef } from '../fields/types'
import { fieldKey, fieldValuesInput } from './fields'
import { isoInstant, NAME_MAX } from './common'

const name = (required: MessageKey) => z.string().trim().min(1, msg(required)).max(NAME_MAX, msg('ward.validation.nameTooLong'))
/** A history number as written on the card: up to 20 letters (Latin or Ukrainian), digits, / and -. */
export const historyNo = z.string().trim().regex(/^[0-9A-Za-zА-Яа-яІіЇїЄєҐґ/-]{1,20}$/, msg('ward.validation.historyNo'))

/** A history number in an address (/api/history-numbers/…), percent-encoded or not. */
export const historyNoParam = z.object({
  number: z.string().transform((raw) => {
    try { return decodeURIComponent(raw) } catch { return raw }
  }).pipe(historyNo),
})

/** The person's columns. Everything else about them is the clinic's fields. */
export const patientName = z.object({ lastName: name('ward.validation.lastName'), firstName: name('ward.validation.firstName') })

/** Admit someone to a free bed. A known history number re-admits that patient. */
export const admitInput = patientName.extend({
  bedId: z.string().min(1, msg('ward.admit.chooseBed')),
  historyNo,
  fields: fieldValuesInput,
  stayFields: fieldValuesInput,
  /** When the patient actually came: for a ward moving to OpenWard with patients already in their beds. Now by default. */
  admittedAt: isoInstant('ward.validation.admittedAt').optional(),
})
export type AdmitInput = z.input<typeof admitInput>

/** Save one section of the patient page: name columns and/or some fields. */
export const updatePatientInput = patientName.partial().extend({ fields: fieldValuesInput })
/** Save some of the stay's fields. */
export const updateStayInput = z.object({ fields: fieldValuesInput })

/** Move a stay to a bed; swap: true when the bed is taken, to change places with the one there in one step. */
export const transferInput = z.object({ bedId: z.string().min(1, msg('ward.admit.chooseBed')), swap: z.boolean().optional() })
/** `at`: when it happened, for setting up a ward whose patients changed status before OpenWard. Now by default. */
export const changeStatusInput = z.object({
  status: fieldKey,
  at: isoInstant('ward.validation.statusAt').optional(),
})

/** Patients on the ward now (`in`), discharged (`out`), or both. */
export const patientsQuery = z.object({ status: z.enum(['in', 'out', 'all']).default('in') })
export type PatientStatus = z.infer<typeof patientsQuery>['status']

/** A name, history number or bed, as a nurse says it (?q=…): see `findPatients`. */
export const findPatientsQuery = z.object({ q: z.string().trim().min(1) })

/** The fields the admission form asks: those marked to ask on admission and every one that is or may become required; never computed ones. */
export const askedOnAdmission = (d: Pick<FieldDef, 'type' | 'askOnAdmit' | 'required' | 'requiredWhen'>): boolean =>
  d.type !== 'computed' && (d.askOnAdmit || d.required || Boolean(d.requiredWhen))
