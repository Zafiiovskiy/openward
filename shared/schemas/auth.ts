import { z } from 'zod'
import { PERMISSIONS, ROLE_ONLY, ROLES } from '../permissions'
import { msg } from '../zod'

/**
 * A login: 3–40 lower-case Latin letters, digits, dots, _ and -. Shared by the forms and the API,
 * like the schemas below, so both reject the same input with the same words.
 */
export const loginName = z.string().trim().toLowerCase()
  .min(3, msg('app.validation.loginTooShort'))
  .max(40, msg('app.validation.loginTooLong'))
  .regex(/^[a-z0-9._-]+$/, msg('app.validation.loginChars'))
/** A password of at least 8 characters. */
export const password = z.string().min(8, msg('app.validation.passwordTooShort')).max(200)
/**
 * A PIN has 4 or 6 digits: the ward chooses which in Settings › Безпека. Each person's PIN keeps
 * its own length until they change it, so the code input shows a cell per digit of theirs.
 */
export const PIN_LENGTHS = [4, 6] as const
export type PinLength = (typeof PIN_LENGTHS)[number]
/** The length of a new PIN until the ward chooses, and of a PIN set before lengths were kept. */
export const DEFAULT_PIN_LENGTH: PinLength = 4
/** A PIN as typed: 4 or 6 digits (`PIN_LENGTHS`). */
export const pin = z.string().regex(new RegExp(`^(${PIN_LENGTHS.map((n) => `\\d{${n}}`).join('|')})$`), msg('app.validation.pinFormat'))
/** A person's whole name in one string, as accounts and invites take it. */
export const personName = z.string().trim().min(2, msg('app.validation.nameRequired')).max(120)
export const role = z.enum(ROLES)
export const permission = z.enum(PERMISSIONS)

/** Sign in with a login and password. */
export const loginInput = z.object({ login: loginName, password: z.string().min(1, msg('app.validation.passwordRequired')) })
/** First run: the administrator, and the template the clinic starts from (fields and statuses). */
export const setupInput = z.object({ name: personName, login: loginName, password, template: z.string().min(1, msg('app.validation.templateRequired')).default('base') })
/** Hand the shared station to someone: who, and their PIN. */
export const switchInput = z.object({ userId: z.string(), pin: z.string().min(1, msg('app.validation.pinRequired')) })
/** The first sign-in: a password of one's own and a PIN. */
export const firstLoginInput = z.object({ password, pin })
/** Choose a new PIN, of the length the ward now asks for; `currentPin` is the one they have, if any. */
export const changePinInput = z.object({ pin, currentPin: z.string().min(1, msg('app.validation.pinRequired')).optional() })

/** Roles anyone who manages settings, or an agent, may add people with: every role but administrator. */
export const STAFF_ROLES = ['nurse', 'head_nurse', 'doctor', 'head_of_ward'] as const
/** One person to add: whole name, role and, optionally, a login (made from the name otherwise). */
export const staffPerson = z.object({
  name: personName,
  role,
  login: loginName.optional(),
})
/**
 * People to add, one or many, by the app (Settings › Облікові записи), the API or MCP. Someone with
 * `accounts.manage` in the app gets a temporary password for each and may add administrators; anyone
 * else who manages settings, and every API key, adds people without passwords and never administrators.
 */
export const addStaffInput = z.object({
  people: z.array(staffPerson).min(1, msg('app.validation.staffRequired')).max(200),
})
export type AddStaffInput = z.output<typeof addStaffInput>
/** Change a person's role or extra permissions, or switch the account off; role-only permissions can't be extras. */
export const updateAccountInput = z.object({
  role: role.optional(),
  extraPermissions: z.array(permission).refine((list) => !list.some((p) => ROLE_ONLY.includes(p)), msg('app.validation.adminOnly')).optional(),
  active: z.boolean().optional(),
})

/** An invite link: the role it gives, how many days it lasts, and how many may use it (null: any number). */
export const createInviteInput = z.object({
  role,
  label: z.string().trim().max(120).optional(),
  expiresInDays: z.number().int().min(1).max(30),
  maxUses: z.number().int().min(1).max(100).nullable(),
})
export type CreateInviteInput = z.output<typeof createInviteInput>
/** Join through an invite with one's own name, login, password and PIN. */
export const acceptInviteInput = z.object({ token: z.string().min(10), name: personName, login: loginName, password, pin })
