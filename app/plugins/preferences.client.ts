export default defineNuxtPlugin(() => {
  const { night, sidebar } = usePreferences()
  watchEffect(() => {
    document.documentElement.dataset['theme'] = night.value ? 'night' : 'day'
    localStorage.setItem('openward:night', night.value ? '1' : '0')
  })
  watchEffect(() => {
    if (sidebar.value) localStorage.setItem('openward:sidebar', sidebar.value)
    else localStorage.removeItem('openward:sidebar')
  })
})
