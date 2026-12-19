export type SidebarPreference = 'collapsed' | 'expanded' | null

/** How long the whole screen takes to cross from one theme to the other (matches main.css). */
const THEME_FADE_MS = 400

/**
 * Per-browser preferences: the night shift theme, and the sidebar when the person chose
 * a state with its button. Without a choice the sidebar follows the screen size.
 */
export function usePreferences() {
  const night = useState('pref-night', () => localStorage.getItem('openward:night') === '1')
  const sidebar = useState<SidebarPreference>('pref-sidebar', () => {
    const stored = localStorage.getItem('openward:sidebar')
    return stored === 'collapsed' || stored === 'expanded' ? stored : null
  })

  /**
   * Switches the theme with one soft crossfade of the whole screen instead of a jump. Where the
   * browser has view transitions, the old screen fades into the new one; `keepLive` (the switch
   * that was pressed) is lifted out of the fade so its own motion stays visible. Elsewhere every
   * colour eases for the same time. Under reduced motion the theme simply changes.
   */
  async function setNight(value: boolean, keepLive?: HTMLElement | null) {
    if (value === night.value) return
    const root = document.documentElement
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      night.value = value
      return
    }
    if (!document.startViewTransition) {
      root.classList.add('theme-fading')
      night.value = value
      setTimeout(() => root.classList.remove('theme-fading'), THEME_FADE_MS)
      return
    }
    if (keepLive) keepLive.style.viewTransitionName = 'theme-switch'
    const transition = document.startViewTransition(async () => {
      night.value = value
      await nextTick()
    })
    await transition.finished.catch(() => {})
    if (keepLive) keepLive.style.viewTransitionName = ''
  }

  return { night, sidebar, setNight }
}
