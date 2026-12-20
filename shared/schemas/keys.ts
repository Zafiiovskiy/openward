import { z } from 'zod'
import { msg } from '../zod'
import { NOT_FOR_KEYS, PATIENT_DATA, PERMISSIONS, ROLE_ONLY } from '../permissions'

/** Make an API key: what it may do, whether it may see patients' data, and for how long. */
export const createKeyInput = z.object({
  name: z.string().trim().min(1, msg('admin.keys.errors.nameRequired')).max(60, msg('admin.keys.errors.nameTooLong')),
  permissions: z.array(z.enum(PERMISSIONS)).min(1, msg('admin.keys.errors.permissionsRequired'))
    .refine((list) => !list.some((p) => ROLE_ONLY.includes(p) || NOT_FOR_KEYS.includes(p)), msg('admin.keys.errors.notForKeys')),
  patientData: z.boolean().default(false),
  expiresInDays: z.union([z.literal(30), z.literal(90), z.literal(365)]).nullable().default(90),
}).refine((k) => k.patientData || !k.permissions.some((p) => PATIENT_DATA.includes(p)), {
  ...msg('admin.keys.errors.patientData'),
  path: ['patientData'],
})
export type CreateKeyInput = z.input<typeof createKeyInput>
