import type { z } from 'zod'

/**
 * Every form in OpenWard: values, the same zod schema the API uses, per-field errors
 * from either side (cleared when that field changes), a form-level error, and a pending
 * flag for the submit button.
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
  let last: Record<string, unknown> = { ...(values as Record<string, unknown>) }
  watch(() => ({ ...(values as Record<string, unknown>) }), (now) => {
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
        const key = String(issue.path[0] ?? '')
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
      if (!items.length) formError.value = GENERIC_ERROR
      return false
    } finally {
      pending.value = false
    }
  }

  return { values, errors, formError, pending, submit }
}
