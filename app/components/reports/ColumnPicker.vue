<script setup lang="ts">
import type { ReportColumn } from '#shared/types/reports'

/** Choose a report's fields, grouped by object; already chosen ones keep their order. */
const open = defineModel<boolean>('open', { required: true })
const { columns, chosen } = defineProps<{ columns: ReportColumn[]; chosen: string[] }>()
const emit = defineEmits<{ done: [keys: string[]] }>()
const picked = ref<string[]>([])
const search = ref('')
watch(open, (isOpen) => { if (isOpen) { picked.value = [...chosen]; search.value = '' } })

const groups = computed(() => {
  const q = search.value.trim().toLowerCase()
  const out = new Map<string, ReportColumn[]>()
  for (const c of columns.filter((x) => !q || `${x.group} ${x.label}`.toLowerCase().includes(q))) out.set(c.group, [...(out.get(c.group) ?? []), c])
  return [...out.entries()].map(([group, list]) => ({
    group,
    items: list.map((c) => ({ ...c, model: computed({ get: () => picked.value.includes(c.key), set: (on: boolean) => { picked.value = on ? [...picked.value, c.key] : picked.value.filter((k) => k !== c.key) } }) })),
  }))
})
function submit() {
  emit('done', picked.value)
  open.value = false
}
</script>

<template>
  <UiFormDialog v-model:open="open" :title="t('reports.picker.title')" size="lg" :submit-label="t('common.done')" @submit="submit">
    <UiSearchInput v-model="search" :label="t('reports.picker.search')" :placeholder="t('reports.picker.search')" />
    <div class="grid gap-x-6 gap-y-4 sm:grid-cols-2">
      <fieldset v-for="g in groups" :key="g.group" class="flex min-w-0 flex-col">
        <legend class="mb-1 text-sm font-semibold">{{ g.group }}</legend>
        <UiCheckbox v-for="c in g.items" :key="c.key" v-model="c.model.value" :label="c.label" />
      </fieldset>
    </div>
    <p v-if="!groups.length" class="text-muted">{{ t('reports.picker.nothing') }}</p>
  </UiFormDialog>
</template>
