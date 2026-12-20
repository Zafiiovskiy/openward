/**
 * Whether the OpenWard server can be reached from this browser. `offline` while it can't,
 * `restored` for a moment after it comes back, else `online`. Watched by the connection plugin
 * (app/plugins/connection.client.ts); shown by AppConnection.
 */
export type ConnectionState = 'online' | 'offline' | 'restored'

export function useConnection() {
  const state = useState<ConnectionState>('connection', () => 'online')
  return { state, offline: computed(() => state.value === 'offline') }
}
