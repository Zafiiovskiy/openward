export interface ConfirmOptions {
  title: string
  text: string
  confirmLabel: string
  cancelLabel?: string
  danger?: boolean
  /** For destroying data: the person types this (usually the item's name) before confirming. */
  requireText?: string
}

interface ConfirmState extends ConfirmOptions { open: boolean; resolve: ((ok: boolean) => void) | null }

/**
 * Ask before something that's hard to undo: `if (await confirm({ ... })) …`.
 * One dialog for the whole app (AppConfirmHost in the shell) keeps every confirmation identical.
 * @returns `confirm` for pages; `state` and `settle` for the host dialog only
 */
export function useConfirm() {
  const state = useState<ConfirmState>('confirm', () => ({ open: false, title: '', text: '', confirmLabel: '', resolve: null }))

  function confirm(options: ConfirmOptions): Promise<boolean> {
    state.value.resolve?.(false)
    return new Promise((resolve) => {
      state.value = { ...options, open: true, resolve }
    })
  }

  function settle(ok: boolean) {
    state.value.resolve?.(ok)
    state.value = { ...state.value, open: false, resolve: null }
  }

  return { state, confirm, settle }
}
