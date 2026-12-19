/**
 * Actions on a patient's stay that several screens offer (bed board, list, patient page),
 * so they ask and answer the same way everywhere.
 */
export interface StayRef { admissionId: string; name: string; bedLabel: string }

export function usePatientActions() {
  const { confirm } = useConfirm()
  const toast = useToast()

  /** Asks, then discharges. A failure comes back as words for the page's alert, never a toast. */
  async function discharge(stay: StayRef): Promise<{ done: boolean; error?: string }> {
    const ok = await confirm({
      title: 'Виписати пацієнта?',
      text: `${stay.name} буде виписано зараз, ${stay.bedLabel.toLowerCase()} звільниться. Записи в журналі залишаться. Якщо помилилися, прийміть знову за тим самим номером історії.`,
      confirmLabel: 'Виписати',
    })
    if (!ok) return { done: false }
    try {
      const result = await $fetch(`/api/admissions/${stay.admissionId}/discharge`, { method: 'POST' })
      toast.success(result.message)
      return { done: true }
    } catch (error) {
      return { done: false, error: apiErrors(error)[0]?.message ?? GENERIC_ERROR }
    }
  }

  return { discharge }
}
