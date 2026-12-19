<script setup lang="ts">
import { BED_LOOK_LABEL } from '#shared/fields/types'
import type { Usage, StayStatus } from '#shared/fields/types'
import { pluralUk } from '#shared/utils/plural'
import type { MenuItem } from '~/utils/menu'

definePageMeta({ can: 'fields.manage' })
useHead({ title: 'Статуси перебування' })

/** Settings › Статуси: the steps a stay goes through, like a booking's statuses. */
const toast = useToast()
const auth = useAuth()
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

const stays = (n: number) => `${n} ${pluralUk(n, ['перебування', 'перебування', 'перебувань'])}`
const usageOf = (s: StayStatus) => $fetch<Usage>(`/api/statuses/${s.id}/usage`)

async function setArchived(s: StayStatus, archived: boolean) {
  problem.value = ''
  if (archived) {
    const usage = await usageOf(s)
    if (usage.open) {
      problem.value = `«${s.label}» зараз мають ${stays(usage.open)}. Спершу змініть їхній статус, потім архівуйте.`
      return
    }
    const had = usage.records ? ` Його мали ${stays(usage.records)}: вони його збережуть.` : ''
    const leads = usage.dependents.length ? ` До нього ведуть: ${usage.dependents.map((d) => d.split(':')[0]).join(', ')}.` : ''
    if (!(await confirm({
      title: 'Архівувати статус?',
      text: `«${s.label}» більше не можна буде обрати.${had}${leads} Статус можна повернути.`,
      confirmLabel: 'Архівувати',
      danger: true,
    }))) return
  }
  try {
    const result = await $fetch<{ message: string }>(`/api/statuses/${s.id}/archive`, { method: 'POST', body: { archived } })
    toast.success(result.message)
  } catch (error) {
    problem.value = apiErrors(error)[0]?.message ?? GENERIC_ERROR
  } finally {
    await statuses.refresh()
  }
}

/** Permanent deletion: administrators only, archived statuses no stay has ever had. */
async function remove(s: StayStatus) {
  problem.value = ''
  const usage = await usageOf(s)
  if (usage.records) {
    problem.value = `«${s.label}» мали ${stays(usage.records)}, тож він залишиться в архіві, щоб їхня історія не зламалася.`
    return
  }
  if (!(await confirm({
    title: 'Видалити статус назавжди?',
    text: `Жодне перебування не мало статусу «${s.label}». Його буде видалено з налаштувань і з кроків інших статусів.`,
    confirmLabel: 'Видалити назавжди',
    danger: true,
  }))) return
  try {
    const result = await $fetch<{ message: string }>(`/api/statuses/${s.id}`, { method: 'DELETE' })
    toast.success(result.message)
  } catch (error) {
    problem.value = apiErrors(error)[0]?.message ?? GENERIC_ERROR
  } finally {
    await statuses.refresh()
  }
}

/** Same as fields: "Вище" and "Нижче" in the row's menu move it one place among the active statuses. */
async function move(s: StayStatus, by: -1 | 1) {
  const ids = rows.value.filter((x) => !x.archived).map((x) => x.id as string)
  const i = ids.indexOf(s.id)
  const j = i + by
  if (j < 0 || j >= ids.length) return
  ;[ids[i], ids[j]] = [ids[j]!, ids[i]!]
  problem.value = ''
  try {
    const result = await $fetch<{ message: string }>('/api/statuses/order', { method: 'POST', body: { ids } })
    toast.success(result.message)
  } catch (error) {
    problem.value = apiErrors(error)[0]?.message ?? GENERIC_ERROR
  } finally {
    await statuses.refresh()
  }
}

const actions = (s: StayStatus): MenuItem[] => s.archived
  ? [
      { label: 'Повернути', select: () => setArchived(s, false) },
      ...(auth.can('config.delete') ? [{ label: 'Видалити назавжди', danger: true, select: () => remove(s) }] : []),
    ]
  : [
      { label: 'Змінити', select: () => edit(s) },
      { label: 'Вище', select: () => move(s, -1) },
      { label: 'Нижче', select: () => move(s, 1) },
      { label: 'Архівувати', danger: true, select: () => setArchived(s, true) },
    ]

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
