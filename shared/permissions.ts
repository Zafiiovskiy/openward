import type { MessageKey } from './i18n'

/**
 * Roles and what they allow. A person has one role plus optional extra permissions
 * (Settings › Облікові записи). Checked on the server for every request and used by
 * the app only to hide what someone can't do.
 */
export const PERMISSIONS = [
  'beds.view',
  'patients.view',
  'patients.edit',
  'patients.move',
  'administrations.write',
  'administrations.correct',
  'administrations.prepare',
  'journal.view',
  'stock.view',
  'stock.receive',
  'stock.recount',
  'drugs.manage',
  'reports.run',
  'fields.manage',
  'config.delete',
  'accounts.manage',
  'settings.manage',
] as const
export type Permission = (typeof PERMISSIONS)[number]

/** Every role a person can have; each person has exactly one. */
export const ROLES = ['nurse', 'head_nurse', 'doctor', 'head_of_ward', 'admin'] as const
export type Role = (typeof ROLES)[number]

/** Each role's name, as a message key: show it with `t(ROLE_LABEL[role])`. */
export const ROLE_LABEL: Record<Role, MessageKey> = {
  nurse: 'admin.roles.nurse',
  head_nurse: 'admin.roles.head_nurse',
  doctor: 'admin.roles.doctor',
  head_of_ward: 'admin.roles.head_of_ward',
  admin: 'admin.roles.admin',
}

/** What each role may do, in a line: `t(ROLE_SUMMARY[role])`. */
export const ROLE_SUMMARY: Record<Role, MessageKey> = {
  nurse: 'admin.roleSummary.nurse',
  head_nurse: 'admin.roleSummary.head_nurse',
  doctor: 'admin.roleSummary.doctor',
  head_of_ward: 'admin.roleSummary.head_of_ward',
  admin: 'admin.roleSummary.admin',
}

/** Each permission in words (lower case, listed after commas): `t(PERMISSION_LABEL[permission])`. */
export const PERMISSION_LABEL: Record<Permission, MessageKey> = {
  'beds.view': 'admin.permissions.beds.view',
  'patients.view': 'admin.permissions.patients.view',
  'patients.edit': 'admin.permissions.patients.edit',
  'patients.move': 'admin.permissions.patients.move',
  'administrations.write': 'admin.permissions.administrations.write',
  'administrations.correct': 'admin.permissions.administrations.correct',
  'administrations.prepare': 'admin.permissions.administrations.prepare',
  'journal.view': 'admin.permissions.journal.view',
  'stock.view': 'admin.permissions.stock.view',
  'stock.receive': 'admin.permissions.stock.receive',
  'stock.recount': 'admin.permissions.stock.recount',
  'drugs.manage': 'admin.permissions.drugs.manage',
  'reports.run': 'admin.permissions.reports.run',
  'fields.manage': 'admin.permissions.fields.manage',
  'config.delete': 'admin.permissions.config.delete',
  'accounts.manage': 'admin.permissions.accounts.manage',
  'settings.manage': 'admin.permissions.settings.manage',
}

const DOCTOR: Permission[] = ['beds.view', 'patients.view', 'patients.edit', 'patients.move', 'journal.view', 'stock.view', 'reports.run']
const NURSE: Permission[] = ['beds.view', 'patients.view', 'patients.move', 'administrations.write', 'administrations.prepare', 'journal.view', 'stock.view', 'stock.receive']

/** What each role may do; a person's extras are added by `permissionsFor`. */
export const ROLE_PERMISSIONS: Record<Role, readonly Permission[]> = {
  nurse: NURSE,
  head_nurse: [...NURSE, 'administrations.correct', 'stock.recount', 'patients.edit', 'drugs.manage', 'reports.run'],
  doctor: DOCTOR,
  /** Завідувач відділення: a doctor who also decides what the ward records and which drugs it keeps. */
  head_of_ward: [...DOCTOR, 'drugs.manage', 'fields.manage'],
  admin: PERMISSIONS,
}

/** Is it one of `PERMISSIONS`? For values read from the database or a request. */
export function isPermission(value: unknown): value is Permission {
  return typeof value === 'string' && (PERMISSIONS as readonly string[]).includes(value)
}

/**
 * Permissions that show or change patients' data. An API key with any of them must be marked
 * "може бачити дані пацієнтів": whatever a key reads may leave the hospital (an AI tool, a
 * cloud service), so keys for such tools get settings and stock only.
 */
export const PATIENT_DATA: readonly Permission[] = [
  'beds.view', 'patients.view', 'patients.edit', 'patients.move', 'administrations.write', 'administrations.correct', 'administrations.prepare', 'journal.view', 'reports.run',
]

/** Permissions an API key can never have: a dose given to a patient is signed by the nurse who gave it, and people are managed by people. */
export const NOT_FOR_KEYS: readonly Permission[] = ['accounts.manage', 'administrations.write', 'administrations.correct']
/**
 * Stock changes a key may make without a PIN (a delivery note or a count dictated to an agent):
 * recorded in the name of the key's person, with the key's name in the action log. Never by
 * default: the person ticks them when making the key.
 */
export const SIGNED_BY_KEY: readonly Permission[] = ['stock.receive', 'stock.recount']

/** Permissions that come only with a role and can't be given as extras: destroying data is for administrators. */
export const ROLE_ONLY: readonly Permission[] = ['config.delete']

/**
 * Everything a person may do: their role's permissions plus the extras they were given.
 * Role-only permissions among the extras are dropped, whatever the database holds.
 */
export function permissionsFor(role: Role, extra: readonly Permission[] = []): Permission[] {
  return [...new Set([...ROLE_PERMISSIONS[role], ...extra.filter((p) => !ROLE_ONLY.includes(p))])]
}

/** The extras a person with this role can be given: what the role lacks, role-only permissions aside. */
export function extrasFor(role: Role): Permission[] {
  return PERMISSIONS.filter((p) => !ROLE_PERMISSIONS[role].includes(p) && !ROLE_ONLY.includes(p))
}
