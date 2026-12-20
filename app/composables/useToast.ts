export interface Toast { id: number; text: string }

/**
 * Confirms that an action finished ("Списано 2 ампули: Ондансетрон"). Only for success:
 * errors are shown where the problem is (under the field, or an alert at the top of the form).
 * @returns `success(text)` for pages; `toasts` and `dismiss` for the shell that shows them
 */
export function useToast() {
  const toasts = useState<Toast[]>('toasts', () => [])
  let next = Date.now()

  function dismiss(id: number) {
    toasts.value = toasts.value.filter((t) => t.id !== id)
  }

  /** Shows the toast for 5 s; at most three at a time, the oldest goes first. */
  function success(text: string) {
    const id = next++
    toasts.value = [...toasts.value.slice(-2), { id, text }]
    setTimeout(() => dismiss(id), 5000)
  }

  return { toasts, success, dismiss }
}
