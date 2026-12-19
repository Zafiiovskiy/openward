/** Per-browser preferences: night shift theme and the collapsed sidebar. */
export function usePreferences() {
  const night = useState('pref-night', () => localStorage.getItem('openward:night') === '1')
  const collapsed = useState('pref-collapsed', () => localStorage.getItem('openward:collapsed') === '1')
  return { night, collapsed }
}
