import { z } from 'zod'

const name = (label: string) => z.string().trim().min(1, `Вкажіть ${label}`).max(60, 'Не довше 60 символів')
const optionalText = z.string().trim().max(60, 'Не довше 60 символів').optional().transform((v) => v || null)
const isoDay = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Вкажіть дату')
const optionalDay = z.union([isoDay, z.literal('')]).optional().transform((v) => v || null)
export const historyNo = z.string().trim().regex(/^[0-9A-Za-zА-Яа-яІіЇїЄєҐґ/-]{1,20}$/, 'Номер історії: цифри, літери, / або -')

/** The person: the same fields on admission and on the patient's page. */
export const patientFields = z.object({
  lastName: name('прізвище'),
  firstName: name('ім’я'),
  patronymic: optionalText,
  birthDate: optionalDay.refine((v) => !v || v <= new Date().toISOString().slice(0, 10), 'Дата народження не може бути в майбутньому'),
})

/** Admit someone to a free bed. A known history number re-admits that patient. */
export const admitInput = patientFields.extend({
  bedId: z.string().min(1, 'Оберіть ліжко'),
  historyNo,
  isolation: z.boolean().default(false),
})
export type AdmitInput = z.input<typeof admitInput>

export const transferInput = z.object({ bedId: z.string().min(1, 'Оберіть ліжко') })

/** The stay: things that change while the patient is on the ward. */
export const stayInput = z.object({
  plannedDischargeOn: optionalDay,
  isolation: z.boolean(),
})

export const patientsQuery = z.object({ status: z.enum(['in', 'out', 'all']).default('in') })
export type PatientStatus = z.infer<typeof patientsQuery>['status']
