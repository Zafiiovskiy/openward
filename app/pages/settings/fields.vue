<script setup lang="ts">
import { describeCondition } from '#shared/fields/engine'
import { FIELD_OBJECT_LABEL, FIELD_OBJECTS, FIELD_TYPE_LABEL } from '#shared/fields/types'
import type { Usage, FieldDef, FieldObject } from '#shared/fields/types'
import { pluralUk } from '#shared/utils/plural'
import type { MenuItem } from '~/utils/menu'

definePageMeta({ layout: 'settings', can: 'fields.manage' })
useHead({ title: 'Поля' })

/** Settings › Поля: what the clinic records about patients, stays and drugs. */
const toast = useToast()
const auth = useAuth()
const { confirm } = useConfirm()
const fieldDefs = useFieldDefs()
const object = ref<FieldObject>('patient')
const problem = ref('')
const editorOpen = ref(false)
const editing = ref<FieldDef | null>(null)
const templatesOpen = ref(false)

const rows = computed(() => fieldDefs.all.value.filter((d) => d.object === object.value).sort((a, b) => Number(a.archived) - Number(b.archived) || a.sort - b.sort))
const active = computed(() => rows.value.filter((d) => !d.archived))

function edit(def: FieldDef | null) {
  editing.value = def
  editorOpen.value = true
}

async function post(url: string, body: unknown) {
  problem.value = ''
  try {
    const result = await $fetch<{ message: string }>(url, { method: 'POST', body: body as Record<string, unknown> })
    toast.success(result.message)
  } catch (error) {
    problem.value = apiErrors(error)[0]?.message ?? GENERIC_ERROR
  } finally {
    await fieldDefs.refresh()
  }
}

const inRecords = (n: number) => `${n} ${pluralUk(n, ['записі', 'записах', 'записах'])}`
const usageOf = (def: FieldDef) => $fetch<Usage>(`/api/fields/${def.id}/usage`)

/** Archiving hides a field from forms and keeps every value; the question says how many. */
async function archive(def: FieldDef) {
  problem.value = ''
  const usage = await usageOf(def)
  const kept = usage.records ? ` Значення є в ${inRecords(usage.records)}: вони залишаться в картках та історії.` : ''
  const deps = usage.dependents.length ? ` Від нього залежать: ${usage.dependents.join(', ')}.` : ''
  if (await confirm({
    title: 'Архівувати поле?',
    text: `«${def.label}» зникне з форм.${kept}${deps} Поле можна повернути.`,
    confirmLabel: 'Архівувати',
    danger: true,
  })) await post(`/api/fields/${def.id}/archive`, { archived: true })
}

/** Permanent deletion: administrators only, from the archive, with the name typed when it holds data. */
async function remove(def: FieldDef) {
  problem.value = ''
  const usage = await usageOf(def)
  if (usage.dependents.length) {
    problem.value = `«${def.label}» не можна видалити: від нього залежать ${usage.dependents.join(', ')}.`
    return
  }
  const hasData = usage.records > 0 && def.type !== 'computed'
  if (!(await confirm({
    title: 'Видалити поле назавжди?',
    text: hasData
      ? `Значення «${def.label}» в ${inRecords(usage.records)} буде видалено. Відновити їх не можна. Записи в історії змін залишаться.`
      : `«${def.label}» не має збережених значень. Поле буде видалено з налаштувань.`,
    confirmLabel: 'Видалити назавжди',
    danger: true,
    requireText: hasData ? def.label : undefined,
  }))) return
  try {
    const result = await $fetch<{ message: string }>(`/api/fields/${def.id}`, { method: 'DELETE', body: { confirm: def.label } })
    toast.success(result.message)
  } catch (error) {
    problem.value = apiErrors(error)[0]?.message ?? GENERIC_ERROR
  } finally {
    await fieldDefs.refresh()
  }
}

function move(def: FieldDef, by: -1 | 1) {
  const ids = active.value.map((d) => d.id as string)
  const i = ids.indexOf(def.id)
  const j = i + by
  if (j < 0 || j >= ids.length) return
  ;[ids[i], ids[j]] = [ids[j]!, ids[i]!]
  return post('/api/fields/order', { object: object.value, ids })
}

const actions = (def: FieldDef): MenuItem[] => def.archived
  ? [
      { label: 'Повернути', select: () => post(`/api/fields/${def.id}/archive`, { archived: false }) },
      ...(auth.can('config.delete') ? [{ label: 'Видалити назавжди', danger: true, select: () => remove(def) }] : []),
    ]
  : [
      { label: 'Змінити', select: () => edit(def) },
      { label: 'Вище', select: () => move(def, -1) },
      { label: 'Нижче', select: () => move(def, 1) },
      { label: 'Архівувати', danger: true, select: () => archive(def) },
    ]

const requiredText = (d: FieldDef) => (d.required ? 'так' : d.requiredWhen ? `коли ${describeCondition(d.requiredWhen, rows.value)}` : '—')
const marks = (d: FieldDef) => [
  d.visibleWhen && `показується, коли ${describeCondition(d.visibleWhen, rows.value)}`,
  d.askOnAdmit && 'під час прийняття',
  d.showInList && (d.object === 'drug' ? 'під назвою' : 'у списку'),
  d.personal && 'особисті дані',
].filter(Boolean).join('; ')

const columns = defineColumns<FieldDef>([
  { key: 'label', label: 'Поле' },
  { key: 'type', label: 'Тип', width: '150px', value: (d) => FIELD_TYPE_LABEL[d.type] },
  { key: 'section', label: 'Розділ', width: '170px', value: (d) => d.section, class: 'truncate' },
  { key: 'required', label: 'Обов’язкове', width: '200px' },
  { key: 'marks', label: 'Ще', width: '260px' },
  { key: 'menu', label: 'Дії', width: '64px', srOnly: true, align: 'right' },
])
</script>

<template>
  <AppPage title="Поля">
    <template #actions>
      <UiButton class="h-12" @click="templatesOpen = true">Шаблони відділень</UiButton>
      <UiButton variant="primary" class="h-12" @click="edit(null)">Додати поле</UiButton>
    </template>

    <div class="flex flex-col gap-4">
      <p class="max-w-[70ch] text-muted">Що відділення записує про пацієнтів, перебування і препарати. Прізвище, ім’я та номер історії є завжди; усе інше налаштовується тут.</p>
      <UiSegmented v-model="object" label="Чиї поля" :options="FIELD_OBJECTS.map((o) => ({ value: o, label: FIELD_OBJECT_LABEL[o], count: fieldDefs.of(o).length }))" />
      <UiAlert v-if="problem">{{ problem }}</UiAlert>
      <UiDataTable
        caption="Поля"
        :columns="columns"
        :rows="rows"
        :row-key="(d) => d.id"
        :row-class="(d) => (d.archived ? 'text-muted' : undefined)"
        min-width="980px"
        empty-text="Полів ще немає. Додайте поле або застосуйте шаблон відділення."
      >
        <template #cell-label="{ row }">
          <span class="flex min-w-0 flex-col">
            <span class="truncate font-semibold" :title="row.label">{{ row.label }}<span v-if="row.archived" class="font-normal"> · в архіві</span></span>
            <span class="truncate text-[13px] leading-[18px] text-muted">{{ row.key }}</span>
          </span>
        </template>
        <template #cell-required="{ row }">
          <span class="line-clamp-2 text-[15px]" :title="requiredText(row)">{{ requiredText(row) }}</span>
        </template>
        <template #cell-marks="{ row }">
          <span class="line-clamp-2 text-[15px] text-muted" :title="marks(row)">{{ marks(row) || '—' }}</span>
        </template>
        <template #cell-menu="{ row }">
          <UiMenu :label="`Дії з полем ${row.label}`" :items="actions(row)" />
        </template>
      </UiDataTable>
    </div>

    <SettingsFieldEditor v-model:open="editorOpen" :object="object" :field="editing" :siblings="rows" @saved="fieldDefs.refresh()" />
    <SettingsTemplates v-model:open="templatesOpen" @applied="fieldDefs.refresh()" />
  </AppPage>
</template>
