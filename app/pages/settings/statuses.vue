<script setup lang="ts">
import { BED_LOOK_LABEL, type StayStatus } from '#shared/fields/types'
import type { MenuItem } from '~/utils/menu'

definePageMeta({ layout: 'settings', can: 'fields.manage' })
useHead({ title: 'Статуси перебування' })

/** Settings › Статуси: the steps a stay goes through, like a booking's statuses. */
const toast = useToast()
const { confirm } = useConfirm()
const statuses = useStatuses()
const problem = ref('')
const editorOpen = ref(false)
const editing = ref<StayStatus | null>(null)

const rows = computed(() => [...statuses.all.value].sort((a, b) => Number(a.archived) - Number(b.archived) || a.sort - b.sort))
const labelOf = (key: string) => statuses.all.value.find((s) => s.key === key)?.label ?? key

function edit(s: StayStatus | null) {
  editing.value = s
  editorOpen.value = true
}

async function setArchived(s: StayStatus, archived: boolean) {
  if (archived && !(await confirm({
    title: 'Архівувати статус?',
    text: `«${s.label}» більше не можна буде обрати. Перебування, які вже мали цей статус, його збережуть. Статус можна повернути.`,
    confirmLabel: 'Архівувати',
    danger: true,
  }))) return
  problem.value = ''
  try {
    const result = await $fetch<{ message: string }>(`/api/statuses/${s.id}/archive`, { method: 'POST', body: { archived } })
    toast.success(result.message)
  } catch (error) {
    problem.value = apiErrors(error)[0]?.message ?? GENERIC_ERROR
  } finally {
    await statuses.refresh()
  }
}

const actions = (s: StayStatus): MenuItem[] => s.archived
  ? [{ label: 'Повернути', select: () => setArchived(s, false) }]
  : [{ label: 'Змінити', select: () => edit(s) }, { label: 'Архівувати', danger: true, select: () => setArchived(s, true) }]

const columns = defineColumns<StayStatus>([
  { key: 'label', label: 'Статус', width: '260px' },
  { key: 'look', label: 'Ліжко на дошці', width: '220px', value: (s) => (s.endsStay ? 'звільняється' : BED_LOOK_LABEL[s.look]) },
  { key: 'next', label: 'Далі', value: (s) => (s.next.length ? s.next.map(labelOf).join(', ') : '—'), class: 'truncate' },
  { key: 'kind', label: 'Позначки', width: '200px', value: (s) => [s.initial && 'початковий', s.endsStay && 'завершує перебування', s.archived && 'в архіві'].filter(Boolean).join(', ') || '—' },
  { key: 'menu', label: 'Дії', width: '64px', srOnly: true, align: 'right' },
])
</script>

<template>
  <AppPage title="Статуси перебування">
    <template #actions>
      <UiButton variant="primary" class="h-12" @click="edit(null)">Додати статус</UiButton>
    </template>
    <div class="flex flex-col gap-4">
      <p class="max-w-[70ch] text-muted">Кроки, якими йде перебування пацієнта: з якого статусу до якого можна перейти, як виглядає ліжко на дошці і які статуси завершують перебування.</p>
      <UiAlert v-if="problem">{{ problem }}</UiAlert>
      <UiDataTable caption="Статуси перебування" :columns="columns" :rows="rows" :row-key="(s) => s.id" :row-class="(s) => (s.archived ? 'text-muted' : undefined)" min-width="860px">
        <template #cell-label="{ row }">
          <UiBadge :tone="row.tone">{{ row.label }}</UiBadge>
        </template>
        <template #cell-menu="{ row }">
          <UiMenu :label="`Дії зі статусом ${row.label}`" :items="actions(row)" />
        </template>
      </UiDataTable>
    </div>
    <SettingsStatusEditor v-model:open="editorOpen" :status="editing" :all="statuses.all.value" @saved="statuses.refresh()" />
  </AppPage>
</template>
