import type { z } from 'zod'

/**
 * Every form in OpenWard: values, the same zod schema the API uses, per-field errors
 * from either side (cleared when that field changes), a form-level error, and a pending
 * flag for the submit button.
 * @param onSubmit sends the parsed values; an API error it throws lands under its field or in `formError`
 * @returns `values` to bind, `errors` keyed by field path, `formError`, `pending`, `submit()` (true when sent), `reset`
 */
export function useForm<S extends z.ZodType<Record<string, unknown>>>(
  schema: S,
  initial: z.input<S>,
  onSubmit: (data: z.output<S>) => Promise<unknown>,
) {
  const values = reactive({ ...(initial as object) }) as z.input<S>
  const errors = ref<Record<string, string>>({})
  const formError = ref('')
  const pending = ref(false)

  // A field's error goes away as soon as that field changes, so it never outlives the fix.
  // Nested groups (custom `fields`) are compared one level down: "fields.weight".
  const flat = () => {
    const out: Record<string, string> = {}
    for (const [key, value] of Object.entries(values as Record<string, unknown>)) {
      if (value && typeof value === 'object' && !Array.isArray(value)) for (const [k, v] of Object.entries(value)) out[`${key}.${k}`] = JSON.stringify(v ?? null)
      else out[key] = JSON.stringify(value ?? null)
    }
    return out
  }
  let last = flat()
  watch(flat, (now) => {
    const changed = new Set(Object.keys(now).filter((key) => now[key] !== last[key]))
    if (Object.keys(errors.value).some((key) => changed.has(key))) {
      errors.value = Object.fromEntries(Object.entries(errors.value).filter(([key]) => !changed.has(key)))
    }
    last = now
  })

  async function submit(): Promise<boolean> {
    errors.value = {}
    formError.value = ''
    const parsed = schema.safeParse(values)
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        const key = issue.path.map(String).join('.')
        if (key && !errors.value[key]) errors.value[key] = issue.message
      }
      return false
    }
    pending.value = true
    try {
      await onSubmit(parsed.data)
      return true
    } catch (error) {
      const items = apiErrors(error)
      for (const item of items) {
        if (item.field && !errors.value[item.field]) errors.value[item.field] = item.message
        else formError.value ||= item.message
      }
      if (!items.length) formError.value = genericError()
      return false
    } finally {
      pending.value = false
    }
  }

  /**
   * Starts the form again (a dialog opening, an edit beginning): no errors, and these values if given.
   * @param next values laid over the current ones, usually the blank form and the record being edited
   */
  function reset(next?: Partial<z.input<S>>) {
    if (next) Object.assign(values as object, next)
    errors.value = {}
    formError.value = ''
  }

  return { values, errors, formError, pending, submit, reset }
}
