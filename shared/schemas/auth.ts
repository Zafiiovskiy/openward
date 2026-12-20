import { z } from 'zod'
import { PERMISSIONS, ROLE_ONLY, ROLES } from '../permissions'
import { msg } from '../zod'

/** Shared by the forms and the API, so both reject the same input with the same words. */
export const loginName = z.string().trim().toLowerCase()
  .min(3, msg('app.validation.loginTooShort'))
  .max(40, msg('app.validation.loginTooLong'))
  .regex(/^[a-z0-9._-]+$/, msg('app.validation.loginChars'))
export const password = z.string().min(8, msg('app.validation.passwordTooShort')).max(200)
/**
 * A PIN has 4 or 6 digits: the ward chooses which in Settings › Безпека. Each person's PIN keeps
 * its own length until they change it, so the code input shows a cell per digit of theirs.
 */
export const PIN_LENGTHS = [4, 6] as const
export type PinLength = (typeof PIN_LENGTHS)[number]
export const pin = z.string().regex(/^(\d{4}|\d{6})$/, msg('app.validation.pinFormat'))
export const personName = z.string().trim().min(2, msg('app.validation.nameRequired')).max(120)
export const role = z.enum(ROLES)
export const permission = z.enum(PERMISSIONS)

export const loginInput = z.object({ login: loginName, password: z.string().min(1, msg('app.validation.passwordRequired')) })
/** First run: the administrator, and the template the clinic starts from (fields and statuses). */
export const setupInput = z.object({ name: personName, login: loginName, password, template: z.string().min(1, msg('app.validation.templateRequired')).default('base') })
export const switchInput = z.object({ userId: z.string(), pin: z.string().min(1, msg('app.validation.pinRequired')) })
export const firstLoginInput = z.object({ password, pin })
export const changePinInput = z.object({ pin })

export const createAccountInput = z.object({ name: personName, login: loginName, role })

/**
 * Staff added in bulk by a manager or an agent (API, MCP): name, role and, optionally, a login
 * (made from the name otherwise). Never administrators, and never with a password.
 */
export const STAFF_ROLES = ['nurse', 'head_nurse', 'doctor', 'head_of_ward'] as const
export const addStaffInput = z.object({
  people: z.array(z.object({
    name: personName,
    role: z.enum(STAFF_ROLES, msg('app.validation.staffRole')),
    login: loginName.optional(),
  })).min(1, msg('app.validation.staffRequired')).max(200),
})
export const updateAccountInput = z.object({
  role: role.optional(),
  extraPermissions: z.array(permission).refine((list) => !list.some((p) => ROLE_ONLY.includes(p)), msg('app.validation.adminOnly')).optional(),
  active: z.boolean().optional(),
})

export const createInviteInput = z.object({
  role,
  label: z.string().trim().max(120).optional(),
  expiresInDays: z.number().int().min(1).max(30),
  maxUses: z.number().int().min(1).max(100).nullable(),
})
export const acceptInviteInput = z.object({ token: z.string().min(10), name: personName, login: loginName, password, pin })
