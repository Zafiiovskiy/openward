export default defineNuxtPlugin(() => {
  const { night, collapsed } = usePreferences()
  watchEffect(() => {
    document.documentElement.dataset['theme'] = night.value ? 'night' : 'day'
    localStorage.setItem('openward:night', night.value ? '1' : '0')
  })
  watchEffect(() => localStorage.setItem('openward:collapsed', collapsed.value ? '1' : '0'))
})
