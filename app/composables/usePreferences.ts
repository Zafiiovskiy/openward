export type SidebarPreference = 'collapsed' | 'expanded' | null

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
  return { night, sidebar }
}
