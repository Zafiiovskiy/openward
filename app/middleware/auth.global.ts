/** Sends people to setup, sign-in or first sign-in as needed, and keeps them out of pages they can't use. */
export default defineNuxtRouteMiddleware(async (to) => {
  const auth = useAuth()
  if (!auth.loaded.value) await auth.refresh()

  if (auth.needsSetup.value) return to.path === '/setup' ? undefined : navigateTo('/setup')
  if (!auth.user.value) {
    if (to.meta.public) return
    return navigateTo({ path: '/login', query: to.path === '/beds' ? {} : { next: to.fullPath } })
  }
  if (auth.user.value.mustChangePassword) return to.path === '/welcome' ? undefined : navigateTo('/welcome')
  if (to.meta.public || to.path === '/welcome') return navigateTo('/beds')
  if (to.meta.can && !auth.can(to.meta.can)) return navigateTo('/beds')
})
