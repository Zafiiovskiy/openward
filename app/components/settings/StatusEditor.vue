<script setup lang="ts">
import { z } from 'zod'
import { BED_LOOKS, BED_LOOK_LABEL, STATUS_TONES, STATUS_TONE_LABEL, type StatusTone, type StayStatus } from '#shared/fields/types'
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
const toneOptions = computed(() => STATUS_TONES.map((tone) => ({ value: tone, label: t(STATUS_TONE_LABEL[tone]) })))
const lookOptions = computed(() => BED_LOOKS.map((look) => ({ value: look, label: t(BED_LOOK_LABEL[look]) })))
const initial = flag('initial')
/** Whether the stay goes on (and how the bed looks) or ends: the one choice the rest depends on. */
const kind = computed({ get: () => (v.endsStay ? 'ends' : 'goes_on'), set: (k: string) => { v.endsStay = k === 'ends'; if (v.endsStay) v.initial = false } })
const kindOptions = computed(() => [
  { value: 'goes_on', label: t('fields.statuses.editor.goesOn'), description: t('fields.statuses.editor.goesOnHelp') },
  { value: 'ends', label: t('fields.statuses.editor.endsStayLabel'), description: t('fields.statuses.editor.endsStayHelp') },
])
/** The statuses that lead here, by their own "next": shown so the way in is as clear as the way out. */
const incoming = computed(() => all.filter((s) => !s.archived && s.key !== v.key && s.next.includes(v.key)).map((s) => s.label))
const others = computed(() => all.filter((s) => !s.archived && s.key !== v.key).map((s) => ({
  ...s,
  model: computed({ get: () => v.next.includes(s.key), set: (on: boolean) => { v.next = on ? [...v.next, s.key] : v.next.filter((k) => k !== s.key) } }),
})))
</script>

<template>
  <UiFormDialog
    v-model:open="open"
    :title="status ? t('fields.statuses.editor.titleEdit', { label: status.label }) : t('fields.statuses.editor.titleNew')"
    size="lg"
    :submit-label="status ? t('common.save') : t('fields.statuses.add')"
    :pending="pending"
    :error="formError"
    @submit="submit"
  >
    <UiFormSection :title="t('fields.statuses.editor.parts.status')" :description="t('fields.statuses.editor.parts.statusText')">
      <div class="grid gap-x-4 gap-y-5 sm:grid-cols-2">
        <UiField v-slot="f" :label="t('common.name')" :error="errors['label']">
          <UiInput :id="f.id" v-model="v.label" :invalid="f.invalid" :aria-describedby="f.describedBy" />
        </UiField>
        <UiField v-slot="f" :label="t('fields.statuses.editor.tone')" :error="errors['tone']">
          <UiSelect :id="f.id" v-model="v.tone" :options="toneOptions" :aria-describedby="f.describedBy" />
        </UiField>
        <UiField v-if="!status" v-slot="f" :label="t('fields.editor.key')" :error="errors['key']" :help="t('fields.statuses.editor.keyHelp')">
          <UiInput :id="f.id" v-model="v.key" autocapitalize="none" :invalid="f.invalid" :aria-describedby="f.describedBy" @input="keyTouched = true" />
        </UiField>
      </div>
      <p class="flex min-w-0 flex-wrap items-center gap-2 text-[15px] text-muted">
        {{ t('fields.statuses.editor.preview') }}
        <UiBadge :tone="v.tone as StatusTone" class="max-w-full truncate">{{ v.label || t('fields.statuses.editor.titleNew') }}</UiBadge>
      </p>
      <p v-if="status" class="text-[15px] leading-[21px] text-muted">
        <UiMessage :text="t('fields.statuses.editor.fixed')">
          <template #key><code class="rounded bg-sheet px-1.5 py-0.5 text-[14px] text-ink">{{ status.key }}</code></template>
        </UiMessage>
      </p>
    </UiFormSection>

    <UiFormSection :title="t('fields.statuses.editor.parts.meaning')" :description="t('fields.statuses.editor.parts.meaningText')">
      <UiChoiceCards v-model="kind" :label="t('fields.statuses.editor.parts.meaning')" min="220px" :options="kindOptions" />
      <template v-if="!v.endsStay">
        <UiField v-slot="f" :label="t('fields.statuses.columns.look')" :error="errors['look']" :help="t('fields.statuses.editor.lookHelp')">
          <UiSelect :id="f.id" v-model="v.look" :options="lookOptions" :aria-describedby="f.describedBy" />
        </UiField>
        <UiCheckbox v-model="initial" :label="t('fields.statuses.editor.initialLabel')" :help="t('fields.statuses.editor.initialHelp')" />
      </template>
    </UiFormSection>

    <UiFormSection :title="t('fields.statuses.editor.parts.steps')" :description="t(v.endsStay ? 'fields.statuses.editor.parts.stepsEnd' : 'fields.statuses.editor.parts.stepsText')">
      <fieldset v-if="!v.endsStay" class="grid min-w-0 gap-x-4 sm:grid-cols-2">
        <legend class="sr-only">{{ t('fields.statuses.editor.next') }}</legend>
        <UiCheckbox v-for="s in others" :key="s.key" v-model="s.model.value" :label="s.label" />
      </fieldset>
      <p v-if="errors['next']" class="text-sm leading-5 font-medium text-danger">{{ errors['next'] }}</p>
      <p class="text-[15px] text-muted">{{ incoming.length ? t('fields.statuses.editor.incoming', { list: incoming.join(', ') }) : t('fields.statuses.editor.incomingNone') }}</p>
    </UiFormSection>
  </UiFormDialog>
</template>
