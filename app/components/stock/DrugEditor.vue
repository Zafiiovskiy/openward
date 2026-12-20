<script setup lang="ts">
import { drugInput } from '#shared/schemas/stock'
import { UNITS, unitText } from '#shared/utils/plural'
import type { DrugCandidate } from '#shared/types/stock'

/** Add or change a drug: name, unit, minimum, and the clinic's drug fields. */
const open = defineModel<boolean>('open', { required: true })
const { drug = null } = defineProps<{ drug?: { id: string; name: string; unit: string; minStock: number; fields: Record<string, unknown> } | null }>()
const emit = defineEmits<{ saved: [id: string] }>()
const toast = useToast()
const fieldDefs = useFieldDefs()
const defs = computed(() => fieldDefs.of('drug').filter((d) => d.type !== 'computed'))

const blank = () => ({ name: '', unit: 'амп.', minStock: 0, fields: {} as Record<string, unknown>, allowSimilar: false })
const form = useForm(drugInput, blank(), async (data) => {
  const result: { id?: string; message: string } = drug
    ? await $fetch<{ message: string }>(`/api/drugs/${drug.id}`, { method: 'PATCH', body: data })
    : await $fetch<{ id: string; message: string }>('/api/drugs', { method: 'POST', body: data })
  toast.success(result.message)
  open.value = false
  emit('saved', drug?.id ?? String(result.id))
})
watch(open, (isOpen) => {
  if (!isOpen) return
  Object.assign(form.values, blank(), drug ? { name: drug.name, unit: drug.unit, minStock: drug.minStock, fields: { ...drug.fields } } : {})
  form.errors.value = {}
  form.formError.value = ''
})
const v = form.values as ReturnType<typeof blank>
const minStock = computed({ get: () => v.minStock, set: (n: number) => { v.minStock = n } })
const fields = computed({ get: () => v.fields, set: (x: Record<string, unknown>) => { v.fields = x } })

/**
 * The ward's drugs this name may already be, asked as people type (the same matcher that checks
 * deliveries from agents): a drug that is the same under another spelling is named under the
 * field, and saving it needs «Це інший препарат».
 */
const matches = ref<DrugCandidate[]>([])
let asking: ReturnType<typeof setTimeout> | undefined
watch(() => [open.value, v.name] as const, ([isOpen, name]) => {
  clearTimeout(asking)
  if (!isOpen || name.trim().length < 3 || (drug && name === drug.name)) { matches.value = []; return }
  asking = setTimeout(async () => {
    const found = await $fetch<DrugCandidate[]>('/api/drugs/match', { query: { name } }).catch(() => [])
    matches.value = found.filter((c) => c.id !== drug?.id)
  }, 300)
})
const same = computed(() => matches.value.filter((c) => c.match === 'same'))
const describe = (list: DrugCandidate[]) => list.slice(0, 3).map((c) => [c.name, c.detail].filter(Boolean).join(', ')).join('; ')
const warning = computed(() => (same.value.length ? t('stock.editor.sameHint', { list: describe(same.value) }) : matches.value.length ? t('stock.editor.closeHint', { list: describe(matches.value) }) : undefined))
const allowSimilar = computed({ get: () => v.allowSimilar, set: (x: boolean) => { v.allowSimilar = x } })
</script>

<template>
  <UiFormDialog
    v-model:open="open"
    :title="drug ? t('stock.editor.editTitle', { name: drug.name }) : t('stock.editor.newTitle')"
    size="md"
    :submit-label="drug ? t('common.save') : t('stock.editor.add')"
    :pending="form.pending.value"
    :error="form.formError.value"
    @submit="form.submit"
  >
    <div class="grid gap-x-4 gap-y-5 sm:grid-cols-2">
      <UiField v-slot="fl" :label="t('stock.editor.name')" :warning="warning" :error="form.errors.value['name']" class="sm:col-span-2">
        <UiInput :id="fl.id" v-model="v.name" :invalid="fl.invalid" :aria-describedby="fl.describedBy" />
      </UiField>
      <UiCheckbox v-if="same.length" v-model="allowSimilar" :label="t('stock.editor.anotherDrug')" :help="t('stock.editor.anotherDrugHelp')" class="sm:col-span-2" />
      <UiField v-slot="fl" :label="t('stock.editor.unit')" :error="form.errors.value['unit']">
        <UiSelect :id="fl.id" v-model="v.unit" :options="UNITS.map((u) => ({ value: u, label: unitText(u) }))" :aria-describedby="fl.describedBy" />
      </UiField>
      <UiField v-slot="fl" :label="t('stock.editor.minStock')" :error="form.errors.value['minStock']" :help="t('stock.editor.minStockHelp')">
        <UiStepper :id="fl.id" v-model="minStock" :label="t('stock.editor.minStock')" :min="0" :max="100000" />
      </UiField>
    </div>
    <FieldsForm v-model="fields" :defs="defs" :errors="form.errors.value" />
  </UiFormDialog>
</template>
