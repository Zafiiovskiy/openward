import { z } from 'zod'
import { NOT_FOR_KEYS, PATIENT_DATA, PERMISSIONS, ROLE_ONLY } from '../permissions'

/** Make an API key: what it may do, whether it may see patients' data, and for how long. */
export const createKeyInput = z.object({
  name: z.string().trim().min(1, 'Вкажіть назву').max(60, 'Не довше 60 символів'),
  permissions: z.array(z.enum(PERMISSIONS)).min(1, 'Оберіть хоча б один доступ')
    .refine((list) => !list.some((p) => ROLE_ONLY.includes(p) || NOT_FOR_KEYS.includes(p)), 'Цей доступ не дається ключам: він потребує людини в застосунку'),
  patientData: z.boolean().default(false),
  expiresInDays: z.union([z.literal(30), z.literal(90), z.literal(365)]).nullable().default(90),
}).refine((k) => k.patientData || !k.permissions.some((p) => PATIENT_DATA.includes(p)), {
  message: 'Обрані доступи показують дані пацієнтів. Позначте «Може бачити дані пацієнтів» або приберіть їх.',
  path: ['patientData'],
})
export type CreateKeyInput = z.input<typeof createKeyInput>
