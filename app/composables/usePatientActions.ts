import type { StatusBrief } from '#shared/fields/types'
import type { MenuItem } from '~/utils/menu'

/**
 * Actions on a patient's stay that several screens offer (bed board, list, patient page),
 * so they ask and answer the same way everywhere.
 */
export interface StayRef { admissionId: string; name: string; bedLabel: string }

export function usePatientActions() {
  const { confirm } = useConfirm()
  const toast = useToast()

  /**
   * Move the stay to another status. One that ends the stay asks first. A failure comes
   * back as words for the page's alert, never a toast.
   */
  async function changeStatus(stay: StayRef, to: StatusBrief): Promise<{ done: boolean; error?: string }> {
    if (to.endsStay && !(await confirm({
      title: `${to.label}?`,
      text: `Перебування ${stay.name} завершиться зараз, ${stay.bedLabel.toLowerCase()} звільниться. Записи в журналі залишаться. Якщо помилилися, прийміть знову за тим самим номером історії.`,
      confirmLabel: 'Завершити перебування',
    }))) return { done: false }
    try {
      const result = await $fetch<{ message: string }>(`/api/admissions/${stay.admissionId}/status`, { method: 'POST', body: { status: to.key } })
      toast.success(result.message)
      return { done: true }
    } catch (error) {
      return { done: false, error: apiErrors(error)[0]?.message ?? GENERIC_ERROR }
    }
  }

  /** Menu items for the statuses a stay may move to, for UiMenu. */
  const statusItems = (stay: StayRef, next: StatusBrief[], after: (result: { done: boolean; error?: string }) => void): MenuItem[] =>
    next.map((s) => ({ label: s.label, select: async () => after(await changeStatus(stay, s)) }))

  return { changeStatus, statusItems }
}
