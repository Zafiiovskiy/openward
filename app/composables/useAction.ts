/**
 * Buttons and menu items that call the API and answer with a toast: one place for the
 * success toast (the reply's `message`), the page's alert (`problem`, shown in a UiAlert at
 * the top) and a `busy` flag for the buttons that would start it again.
 * @returns `{ run, problem, busy }`
 */
export function useAction() {
  const toast = useToast()
  const problem = ref('')
  const busy = ref(false)

  /**
   * Runs one call: clears the alert, toasts the reply's message, or puts the first error in `problem`.
   * @param call the request; its reply's `message` is the toast
   * @param after runs whether it worked or not, usually a refresh
   * @returns whether the call worked
   */
  async function run(call: () => Promise<{ message: string }>, after?: () => unknown): Promise<boolean> {
    problem.value = ''
    busy.value = true
    try {
      const result = await call()
      toast.success(result.message)
      return true
    } catch (error) {
      problem.value = firstError(error)
      return false
    } finally {
      busy.value = false
      await after?.()
    }
  }

  return { problem, busy, run }
}
