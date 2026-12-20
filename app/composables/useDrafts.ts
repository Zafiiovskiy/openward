import type { WriteOffDraft } from '#shared/types/administrations'

/**
 * Write-offs waiting for the signed-in nurse's signature (theirs, and those naming nobody). One
 * fetch shared by the sidebar's count and «На підпис»; live updates refresh it with the page's data.
 */
export function useDrafts() {
  const auth = useAuth()
  const { data, refresh, pending } = useFetch<WriteOffDraft[]>('/api/drafts', {
    key: 'drafts-mine',
    query: { mine: 'true' },
    default: () => [],
    immediate: auth.can('administrations.write'),
    watch: false,
  })
  return { list: data, refresh, pending, count: computed(() => data.value?.filter((d) => !d.stale).length ?? 0) }
}
