import type { Permission } from '#shared/permissions'
import { DEFAULT_SECURITY, type Security } from '#shared/schemas/settings'
import type { CurrentUser } from '#shared/types/auth'
import { LOGIN_PATH } from '#shared/routes'

/**
 * The signed-in person, loaded once per page load and refreshed after sign-in changes.
 * @returns `user`, `can(permission)` for showing or hiding actions, `refresh` after a sign-in change, `logout`
 */
export function useAuth() {
  const user = useState<CurrentUser | null>('auth-user', () => null)
  const loaded = useState('auth-loaded', () => false)
  const needsSetup = useState('auth-needs-setup', () => false)
  /** The ward's lock time and the length new PINs have. */
  const security = useState<Security>('auth-security', () => DEFAULT_SECURITY)
  const i18n = useI18n()

  async function refresh() {
    const result = await $fetch('/api/auth/me')
    user.value = result.user
    needsSetup.value = result.needsSetup
    security.value = result.security
    i18n.apply(result.locale)
    loaded.value = true
  }

  const can = (permission: Permission) => Boolean(user.value?.permissions.includes(permission))

  async function logout() {
    await $fetch('/api/auth/logout', { method: 'POST' })
    user.value = null
    await navigateTo(LOGIN_PATH)
  }

  return { user, loaded, needsSetup, security, refresh, can, logout }
}
