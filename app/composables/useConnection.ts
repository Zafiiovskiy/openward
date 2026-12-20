/** `offline` while the server can't be reached, `restored` for a moment after it comes back, else `online`. */
export type ConnectionState = 'online' | 'offline' | 'restored'

/**
 * Whether the OpenWard server can be reached from this browser. Set by the connection plugin
 * (app/plugins/connection.client.ts); shown by AppConnection.
 * @returns `state`, and `offline` for templates that only need the yes or no
 */
export function useConnection() {
  const state = useState<ConnectionState>('connection', () => 'online')
  return { state, offline: computed(() => state.value === 'offline') }
}
