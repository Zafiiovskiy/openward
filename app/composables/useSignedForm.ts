import type { z } from 'zod'

/**
 * State for a UiSignDialog form: useForm over the details schema (the shared one without the
 * PIN), then the PIN. A wrong PIN stays on
 * the PIN step; any other problem goes back to the details, under its field or on top.
 */
export function useSignedForm<S extends z.ZodType<Record<string, unknown>>>(
  schema: S,
  initial: z.input<S>,
  send: (data: z.output<S>, pin: string) => Promise<{ message: string }>,
  done: () => void,
) {
  const toast = useToast()
  const step = ref<'details' | 'sign'>('details')
  const pinError = ref('')
  const form = useForm(schema, initial, async () => {})

  /** Details step: validate with the shared schema, then ask for the PIN. */
  async function next() {
    if (await form.submit()) { pinError.value = ''; step.value = 'sign' }
  }

  async function sign(pin: string) {
    const parsed = schema.safeParse({ ...(form.values as Record<string, unknown>) })
    if (!parsed.success) { step.value = 'details'; await form.submit(); return }
    form.pending.value = true
    pinError.value = ''
    try {
      const result = await send(parsed.data, pin)
      toast.success(result.message)
      done()
    } catch (error) {
      const items = apiErrors(error)
      const pinItem = items.find((e) => e.field === 'pin')
      if (pinItem) { pinError.value = pinItem.message; return }
      form.errors.value = Object.fromEntries(items.filter((e) => e.field).map((e) => [e.field!, e.message]))
      form.formError.value = items.find((e) => !e.field)?.message ?? (items.length ? '' : genericError())
      step.value = 'details'
    } finally {
      form.pending.value = false
    }
  }

  function reset(values: z.input<S>) {
    Object.assign(form.values as Record<string, unknown>, values as Record<string, unknown>)
    form.errors.value = {}
    form.formError.value = ''
    pinError.value = ''
    step.value = 'details'
  }

  return { ...form, step, pinError, next, sign, reset }
}
