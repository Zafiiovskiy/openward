/** One item of a UiMenu: `label` already in the reader's words, `danger` shows it in red (confirm it with useConfirm). */
export interface MenuItem { label: string; danger?: boolean; select: () => void }
