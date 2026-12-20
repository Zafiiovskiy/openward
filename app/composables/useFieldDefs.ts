import { activeDefs } from '#shared/fields/engine'
import type { FieldDef, FieldObject, StayStatus } from '#shared/fields/types'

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

/** The clinic's stay statuses, with what may follow each. A stay's own next steps come from the server (`next` on the board and the patient's page). */
export function useStatuses() {
  const { data, refresh } = useFetch('/api/statuses', { key: 'statuses', default: () => [] as StayStatus[] })
  const all = computed(() => data.value as StayStatus[])
  return { all, refresh }
}
