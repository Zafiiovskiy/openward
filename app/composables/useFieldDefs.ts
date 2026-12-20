import { activeDefs } from '#shared/fields/engine'
import type { FieldDef, FieldObject, StatusBrief, StayStatus } from '#shared/fields/types'

/**
 * The clinic's field definitions, loaded once and shared by every form and page.
 * @returns `all` (archived included), `of(object)` for the active ones, `refresh`, `pending`
 */
export function useFieldDefs() {
  const { data, refresh, status } = useFetch('/api/fields', { key: 'field-defs', default: () => [] as FieldDef[] })
  const all = computed(() => data.value as FieldDef[])
  /** Active fields of one object, in page order. */
  const of = (object: FieldObject) => activeDefs(all.value, object)
  return { all, of, refresh, pending: computed(() => status.value === 'pending') }
}

/** The clinic's stay statuses, with what may follow each. */
export function useStatuses() {
  const { data, refresh } = useFetch('/api/statuses', { key: 'statuses', default: () => [] as StayStatus[] })
  const all = computed(() => data.value as StayStatus[])
  /** The statuses a stay in `key` may move to. */
  const nextFor = (key: string | undefined): StatusBrief[] => {
    const current = all.value.find((s) => s.key === key)
    return (current?.next ?? []).map((k) => all.value.find((s) => s.key === k && !s.archived)).filter((s): s is StayStatus => Boolean(s))
  }
  return { all, nextFor, refresh }
}
