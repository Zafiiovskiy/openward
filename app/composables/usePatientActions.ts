import type { StatusBrief } from '#shared/fields/types'
import type { MenuItem } from '~/utils/menu'

/** The stay an action is about, with the words the confirmation names it by. */
export interface StayRef { admissionId: string; name: string; bedLabel: string }

/**
 * Actions on a patient's stay that several screens offer (bed board, list, patient page),
 * so they ask and answer the same way everywhere.
 * @returns `statusItems` for a UiMenu, and `changeStatus` for a single button
 */
export function usePatientActions() {
  const { confirm } = useConfirm()
  const toast = useToast()

  /**
   * Move the stay to another status. One that ends the stay asks first. A failure comes
   * back as words for the page's alert, never a toast.
   */
  async function changeStatus(stay: StayRef, to: StatusBrief): Promise<{ done: boolean; error?: string }> {
    if (to.endsStay && !(await confirm({
      title: t('ward.status.endTitle', { status: to.label }),
      text: t('ward.status.endText', { name: stay.name, bed: stay.bedLabel.toLowerCase() }),
      confirmLabel: t('ward.status.endConfirm'),
    }))) return { done: false }
    try {
      const result = await $fetch<{ message: string }>(`/api/admissions/${stay.admissionId}/status`, { method: 'POST', body: { status: to.key } })
      toast.success(result.message)
      return { done: true }
    } catch (error) {
      return { done: false, error: firstError(error) }
    }
  }

  /**
   * Menu items for the statuses a stay may move to, for UiMenu.
   * @param after gets each item's outcome: refresh on `done`, put `error` in the page's alert
   */
  const statusItems = (stay: StayRef, next: StatusBrief[], after: (result: { done: boolean; error?: string }) => void): MenuItem[] =>
    next.map((s) => ({ label: s.label, select: async () => after(await changeStatus(stay, s)) }))

  return { changeStatus, statusItems }
}
