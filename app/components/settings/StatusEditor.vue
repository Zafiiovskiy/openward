<script setup lang="ts">
import { z } from 'zod'
import { BED_LOOKS, BED_LOOK_LABEL, STATUS_TONES, STATUS_TONE_LABEL, type StayStatus } from '#shared/fields/types'
import { statusInput } from '#shared/schemas/fields'
import { keyFromLabel } from '#shared/utils/translit'

/** Add or change a stay status: its words, colour, how the bed looks, and what may follow it. */
const open = defineModel<boolean>('open', { required: true })
const { status = null, all } = defineProps<{ status?: StayStatus | null; all: StayStatus[] }>()
const emit = defineEmits<{ saved: [] }>()
const toast = useToast()

const blank = () => ({ label: '', key: '', tone: 'neutral', look: 'occupied', endsStay: false, initial: false, next: [] as string[] })
const schema = z.object({}).passthrough().superRefine((raw, ctx) => {
  const result = statusInput.safeParse(raw)
  if (!result.success) for (const i of result.error.issues) ctx.addIssue({ code: 'custom', path: [String(i.path[0])], message: i.message })
})
const { values, errors, formError, pending, submit } = useForm(schema, blank() as Record<string, unknown>, async () => {
  const body = statusInput.parse(values)
  const result = status
    ? await $fetch<{ message: string }>(`/api/statuses/${status.id}`, { method: 'PATCH', body })
    : await $fetch<{ message: string }>('/api/statuses', { method: 'POST', body })
  toast.success(result.message)
  open.value = false
  emit('saved')
})
const v = values as unknown as ReturnType<typeof blank>
let keyTouched = false
watch(open, (isOpen) => {
  if (!isOpen) return
  keyTouched = Boolean(status)
  Object.assign(values, blank(), status ? { label: status.label, key: status.key, tone: status.tone, look: status.look, endsStay: status.endsStay, initial: status.initial, next: [...status.next] } : {})
  errors.value = {}
  formError.value = ''
})
watch(() => v.label, (label) => { if (!keyTouched) v.key = keyFromLabel(label) })

const flag = (key: 'endsStay' | 'initial') => computed({ get: () => v[key], set: (x: boolean) => { v[key] = x } })
const endsStay = flag('endsStay')
const toneOptions = computed(() => STATUS_TONES.map((tone) => ({ value: tone, label: t(STATUS_TONE_LABEL[tone]) })))
const lookOptions = computed(() => BED_LOOKS.map((look) => ({ value: look, label: t(BED_LOOK_LABEL[look]) })))
const initial = flag('initial')
const others = computed(() => all.filter((s) => !s.archived && s.key !== v.key).map((s) => ({
  ...s,
  model: computed({ get: () => v.next.includes(s.key), set: (on: boolean) => { v.next = on ? [...v.next, s.key] : v.next.filter((k) => k !== s.key) } }),
})))
</script>

<template>
  <UiFormDialog
    v-model:open="open"
    :title="status ? t('fields.statuses.editor.titleEdit', { label: status.label }) : t('fields.statuses.editor.titleNew')"
    size="md"
    :submit-label="status ? t('common.save') : t('fields.statuses.add')"
    :pending="pending"
    :error="formError"
    @submit="submit"
  >
    <div class="grid gap-x-4 gap-y-5 sm:grid-cols-2">
      <UiField v-slot="f" :label="t('common.name')" :error="errors['label']">
        <UiInput :id="f.id" v-model="v.label" :invalid="f.invalid" :aria-describedby="f.describedBy" />
      </UiField>
      <UiField v-slot="f" :label="t('fields.editor.key')" :error="errors['key']" :help="t('fields.statuses.editor.keyHelp')">
        <UiInput :id="f.id" v-model="v.key" :readonly="Boolean(status)" :invalid="f.invalid" :aria-describedby="f.describedBy" @input="keyTouched = true" />
      </UiField>
      <UiField v-slot="f" :label="t('fields.statuses.editor.tone')" :error="errors['tone']">
        <UiSelect :id="f.id" v-model="v.tone" :options="toneOptions" :aria-describedby="f.describedBy" />
      </UiField>
      <UiField v-if="!v.endsStay" v-slot="f" :label="t('fields.statuses.columns.look')" :error="errors['look']">
        <UiSelect :id="f.id" v-model="v.look" :options="lookOptions" :aria-describedby="f.describedBy" />
      </UiField>
    </div>
    <div class="flex flex-col">
      <UiCheckbox v-model="endsStay" :label="t('fields.statuses.editor.endsStayLabel')" :help="t('fields.statuses.editor.endsStayHelp')" />
      <UiCheckbox v-if="!v.endsStay" v-model="initial" :label="t('fields.statuses.editor.initialLabel')" :help="t('fields.statuses.editor.initialHelp')" />
    </div>
    <fieldset v-if="!v.endsStay" class="flex flex-col gap-0.5">
      <legend class="mb-1 text-sm leading-[18px] font-medium">{{ t('fields.statuses.editor.next') }}</legend>
      <UiCheckbox v-for="s in others" :key="s.key" v-model="s.model.value" :label="s.label" />
      <p v-if="errors['next']" class="text-sm leading-5 font-medium text-danger">{{ errors['next'] }}</p>
    </fieldset>
  </UiFormDialog>
</template>
