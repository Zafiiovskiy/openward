import { HOME_PATH, LOGIN_PATH, SETUP_PATH, WELCOME_PATH } from '#shared/routes'

/** Sends people to setup, sign-in or first sign-in as needed, and keeps them out of pages they can't use. */
export default defineNuxtRouteMiddleware(async (to) => {
  const auth = useAuth()
  if (!auth.loaded.value) {
    try {
      await auth.refresh()
    } catch {
      void useNuxtApp().$connectionCheck()
      // The server can't be reached (the app opened from the service worker's copy): the sign-in
      // page says so and carries on by itself when the connection is back.
      return to.meta.public ? undefined : navigateTo({ path: LOGIN_PATH, query: to.path === HOME_PATH ? {} : { next: to.fullPath } })
    }
  }

  if (auth.needsSetup.value) return to.path === SETUP_PATH ? undefined : navigateTo(SETUP_PATH)
  if (!auth.user.value) {
    if (to.meta.public) return
    return navigateTo({ path: LOGIN_PATH, query: to.path === HOME_PATH ? {} : { next: to.fullPath } })
  }
  if (auth.user.value.mustChangePassword) return to.path === WELCOME_PATH ? undefined : navigateTo(WELCOME_PATH)
  if (to.meta.public || to.path === WELCOME_PATH) return navigateTo(HOME_PATH)
  if (to.meta.can && !auth.can(to.meta.can)) return navigateTo(HOME_PATH)
})
