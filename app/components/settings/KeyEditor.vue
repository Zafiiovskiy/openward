<script setup lang="ts">
import { NOT_FOR_KEYS, PATIENT_DATA, PERMISSION_LABEL, ROLE_ONLY, type Permission } from '#shared/permissions'
import { createKeyInput } from '#shared/schemas/keys'

/** Make an API key: name, what it may do (never more than you can), patients' data or not, how long. */
const open = defineModel<boolean>('open', { required: true })
const emit = defineEmits<{ created: [token: string, name: string] }>()
const auth = useAuth()
const toast = useToast()

type Expiry = '30' | '90' | '365' | 'never'
const blank = () => ({ name: '', permissions: [] as Permission[], patientData: false, expiresInDays: 90 as 30 | 90 | 365 | null })
const form = useForm(createKeyInput, blank(), async (data) => {
  const result = await $fetch<{ token: string; message: string }>('/api/keys', { method: 'POST', body: data })
  toast.success(result.message)
  open.value = false
  emit('created', result.token, data.name)
})
watch(open, (isOpen) => { if (isOpen) { Object.assign(form.values, blank()); form.errors.value = {}; form.formError.value = '' } })
const v = form.values as ReturnType<typeof blank>

const mine = computed(() => (auth.user.value?.permissions ?? []).filter((p) => !ROLE_ONLY.includes(p) && !NOT_FOR_KEYS.includes(p)))
const settingsPerms = computed(() => mine.value.filter((p) => !PATIENT_DATA.includes(p)))
const patientPerms = computed(() => mine.value.filter((p) => PATIENT_DATA.includes(p)))
const pick = (p: Permission) => computed({
  get: () => v.permissions.includes(p),
  set: (on: boolean) => { v.permissions = on ? [...v.permissions, p] : v.permissions.filter((x) => x !== p) },
})
const models = (list: Permission[]) => list.map((p) => ({ p, model: pick(p) }))
const patientData = computed({ get: () => v.patientData, set: (b: boolean) => { v.patientData = b; if (!b) v.permissions = v.permissions.filter((p) => !PATIENT_DATA.includes(p)) } })
const expiry = computed<Expiry>({ get: () => (v.expiresInDays ? String(v.expiresInDays) as Expiry : 'never'), set: (e) => { v.expiresInDays = e === 'never' ? null : (Number(e) as 30 | 90 | 365) } })
</script>

<template>
  <UiFormDialog v-model:open="open" title="Новий ключ доступу" description="Для скриптів і ШІ-агентів (MCP). Ключ діє від вашого імені й не може більше, ніж ви." size="lg" submit-label="Створити ключ" :pending="form.pending.value" :error="form.formError.value" @submit="form.submit">
    <UiField v-slot="f" label="Назва" :error="form.errors.value['name']" help="Для кого чи чого він, наприклад «Claude Code, старша медсестра» або «Звітність DHIS2»">
      <UiInput :id="f.id" v-model="v.name" :invalid="f.invalid" :aria-describedby="f.describedBy" />
    </UiField>
    <fieldset class="flex flex-col gap-0.5">
      <legend class="mb-1 text-sm font-medium">Налаштування й склад</legend>
      <div class="grid gap-x-6 sm:grid-cols-2">
        <UiCheckbox v-for="m in models(settingsPerms)" :key="m.p" v-model="m.model.value" :label="PERMISSION_LABEL[m.p]" />
      </div>
    </fieldset>
    <div class="flex flex-col gap-2 rounded-xl border border-line px-4 py-3">
      <UiCheckbox v-model="patientData" label="Може бачити дані пацієнтів" help="Усе, що прочитає ключ, може піти за межі лікарні: наприклад, до постачальника ШІ. Позначайте лише для систем у мережі лікарні." />
      <fieldset v-if="v.patientData" class="flex flex-col gap-0.5 pl-8">
        <legend class="sr-only">Доступи до даних пацієнтів</legend>
        <div class="grid gap-x-6 sm:grid-cols-2">
          <UiCheckbox v-for="m in models(patientPerms)" :key="m.p" v-model="m.model.value" :label="PERMISSION_LABEL[m.p]" />
        </div>
      </fieldset>
      <p v-if="form.errors.value['patientData']" class="text-sm font-medium text-danger">{{ form.errors.value['patientData'] }}</p>
    </div>
    <p v-if="form.errors.value['permissions']" class="text-sm font-medium text-danger">{{ form.errors.value['permissions'] }}</p>
    <UiField v-slot="f" label="Діє">
      <UiSegmented :id="f.id" v-model="expiry" label="Діє" :options="[{ value: '30', label: '30 днів' }, { value: '90', label: '90 днів' }, { value: '365', label: 'Рік' }, { value: 'never', label: 'Без терміну' }]" />
    </UiField>
    <p class="text-[13px] leading-[18px] text-muted">Підписи PIN (списання, отримання, виправлення), облікові записи й видалення назавжди ключам недоступні: це робить людина в застосунку.</p>
  </UiFormDialog>
</template>
