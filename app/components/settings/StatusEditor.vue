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
const initial = flag('initial')
const others = computed(() => all.filter((s) => !s.archived && s.key !== v.key).map((s) => ({
  ...s,
  model: computed({ get: () => v.next.includes(s.key), set: (on: boolean) => { v.next = on ? [...v.next, s.key] : v.next.filter((k) => k !== s.key) } }),
})))
</script>

<template>
  <UiFormDialog
    v-model:open="open"
    :title="status ? `Статус: ${status.label}` : 'Новий статус'"
    size="md"
    :submit-label="status ? 'Зберегти' : 'Додати статус'"
    :pending="pending"
    :error="formError"
    @submit="submit"
  >
    <div class="grid gap-x-4 gap-y-5 sm:grid-cols-2">
      <UiField v-slot="f" label="Назва" :error="errors['label']">
        <UiInput :id="f.id" v-model="v.label" :invalid="f.invalid" :aria-describedby="f.describedBy" />
      </UiField>
      <UiField v-slot="f" label="Ключ" :error="errors['key']" help="Після створення не змінюється.">
        <UiInput :id="f.id" v-model="v.key" :readonly="Boolean(status)" :invalid="f.invalid" :aria-describedby="f.describedBy" @input="keyTouched = true" />
      </UiField>
      <UiField v-slot="f" label="Колір слів" :error="errors['tone']">
        <UiSelect :id="f.id" v-model="v.tone" :options="STATUS_TONES.map((t) => ({ value: t, label: STATUS_TONE_LABEL[t] }))" :aria-describedby="f.describedBy" />
      </UiField>
      <UiField v-if="!v.endsStay" v-slot="f" label="Ліжко на дошці" :error="errors['look']">
        <UiSelect :id="f.id" v-model="v.look" :options="BED_LOOKS.map((l) => ({ value: l, label: BED_LOOK_LABEL[l] }))" :aria-describedby="f.describedBy" />
      </UiField>
    </div>
    <div class="flex flex-col">
      <UiCheckbox v-model="endsStay" label="Завершує перебування" help="Як «Виписано»: ліжко звільняється, пацієнт переходить у виписані." />
      <UiCheckbox v-if="!v.endsStay" v-model="initial" label="Початковий статус" help="З нього починається кожне нове перебування. Такий статус один." />
    </div>
    <fieldset v-if="!v.endsStay" class="flex flex-col gap-0.5">
      <legend class="mb-1 text-sm leading-[18px] font-medium">Далі можна перейти до</legend>
      <UiCheckbox v-for="s in others" :key="s.key" v-model="s.model.value" :label="s.label" />
      <p v-if="errors['next']" class="text-sm leading-5 font-medium text-danger">{{ errors['next'] }}</p>
    </fieldset>
  </UiFormDialog>
</template>
