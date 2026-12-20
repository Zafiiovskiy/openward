/** The ward's and hospital's names, as `/api/ward/info` gives them. */
export interface WardInfo { name: string; hospital: string | null }

/**
 * The ward's and hospital's names (the sidebar, printed headers, Settings › Відділення), fetched
 * once and shared under one key, so a rename refreshes every place.
 * @returns useFetch's result; await it on pages that need the names before they render
 */
export function useWardInfo() {
  return useFetch<WardInfo>('/api/ward/info', { key: 'ward-info', default: (): WardInfo => ({ name: '', hospital: null }) })
}
