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
  'journal.view',
  'stock.view',
  'stock.receive',
  'drugs.manage',
  'reports.run',
  'fields.manage',
  'config.delete',
  'accounts.manage',
  'settings.manage',
] as const
export type Permission = (typeof PERMISSIONS)[number]

export const ROLES = ['nurse', 'head_nurse', 'doctor', 'admin'] as const
export type Role = (typeof ROLES)[number]

export const ROLE_LABEL: Record<Role, string> = {
  nurse: 'Медсестра',
  head_nurse: 'Старша медсестра',
  doctor: 'Лікар',
  admin: 'Адміністратор',
}

export const ROLE_SUMMARY: Record<Role, string> = {
  nurse: 'Ліжка, прийняття й виписка, списання, склад',
  head_nurse: 'Усе медсестри, плюс виправлення, звіти, склад',
  doctor: 'Пацієнти та їхні поля, перегляд журналу',
  admin: 'Усе, включно з налаштуваннями та обліковими записами',
}

export const PERMISSION_LABEL: Record<Permission, string> = {
  'beds.view': 'ліжка',
  'patients.view': 'перегляд пацієнтів',
  'patients.edit': 'редагування пацієнтів',
  'patients.move': 'прийняття, переведення, виписка',
  'administrations.write': 'списання',
  'administrations.correct': 'виправлення будь-чиїх записів і залишків',
  'journal.view': 'журнал списань',
  'stock.view': 'склад',
  'stock.receive': 'отримання на склад',
  'drugs.manage': 'додавання і зміна препаратів',
  'reports.run': 'звіти',
  'fields.manage': 'налаштування полів і статусів',
  'config.delete': 'видалення полів і статусів назавжди',
  'accounts.manage': 'облікові записи',
  'settings.manage': 'налаштування',
}

const NURSE: Permission[] = ['beds.view', 'patients.view', 'patients.move', 'administrations.write', 'journal.view', 'stock.view', 'stock.receive']

export const ROLE_PERMISSIONS: Record<Role, readonly Permission[]> = {
  nurse: NURSE,
  head_nurse: [...NURSE, 'administrations.correct', 'patients.edit', 'drugs.manage', 'reports.run'],
  doctor: ['beds.view', 'patients.view', 'patients.edit', 'patients.move', 'journal.view', 'stock.view', 'reports.run'],
  admin: PERMISSIONS,
}

export function isPermission(value: unknown): value is Permission {
  return typeof value === 'string' && (PERMISSIONS as readonly string[]).includes(value)
}

/**
 * Permissions that show or change patients' data. An API key with any of them must be marked
 * "може бачити дані пацієнтів": whatever a key reads may leave the hospital (an AI tool, a
 * cloud service), so keys for such tools get settings and stock only.
 */
export const PATIENT_DATA: readonly Permission[] = [
  'beds.view', 'patients.view', 'patients.edit', 'patients.move', 'administrations.write', 'administrations.correct', 'journal.view', 'reports.run',
]

/** Permissions an API key can never have: they mean a PIN signature or managing people. */
export const NOT_FOR_KEYS: readonly Permission[] = ['accounts.manage', 'administrations.write', 'administrations.correct', 'stock.receive']

/** Permissions that come only with a role and can't be given as extras: destroying data is for administrators. */
export const ROLE_ONLY: readonly Permission[] = ['config.delete']

export function permissionsFor(role: Role, extra: readonly Permission[] = []): Permission[] {
  return [...new Set([...ROLE_PERMISSIONS[role], ...extra.filter((p) => !ROLE_ONLY.includes(p))])]
}
