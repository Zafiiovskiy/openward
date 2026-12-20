import { t } from '#shared/i18n'
import { NOT_FOR_KEYS, PATIENT_DATA, PERMISSIONS, PERMISSION_LABEL, ROLE_LABEL, ROLE_ONLY, ROLE_PERMISSIONS, ROLE_SUMMARY, ROLES, SIGNED_BY_KEY, extrasFor } from '#shared/permissions'
import type { PermissionsCatalog } from '#shared/types/auth'

/**
 * Every role and permission with its words in the reader's language: what each role may do, the
 * extras it can be given, and which permissions keys may never have or that mark patient data.
 * Read by Settings › Облікові записи, Ролі та доступ and the key editor, and by agents.
 */
export function permissionsCatalog(): PermissionsCatalog {
  return {
    roles: ROLES.map((role) => ({
      id: role,
      label: t(ROLE_LABEL[role]),
      summary: t(ROLE_SUMMARY[role]),
      permissions: [...ROLE_PERMISSIONS[role]],
      extras: extrasFor(role),
    })),
    permissions: PERMISSIONS.map((p) => {
      const roleOnly = ROLE_ONLY.includes(p)
      const notForKeys = NOT_FOR_KEYS.includes(p)
      return {
        id: p,
        label: t(PERMISSION_LABEL[p]),
        patientData: PATIENT_DATA.includes(p),
        roleOnly,
        notForKeys,
        forKeys: !roleOnly && !notForKeys,
        signedByKey: SIGNED_BY_KEY.includes(p),
      }
    }),
  }
}
