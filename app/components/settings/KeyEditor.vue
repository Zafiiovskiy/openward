<script setup lang="ts">
import { NOT_FOR_KEYS, PATIENT_DATA, PERMISSION_LABEL, ROLE_ONLY, SIGNED_BY_KEY, type Permission } from '#shared/permissions'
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
  <UiFormDialog v-model:open="open" :title="t('admin.keys.editor.title')" :description="t('admin.keys.editor.description')" size="lg" :submit-label="t('admin.keys.create')" :pending="form.pending.value" :error="form.formError.value" @submit="form.submit">
    <UiField v-slot="f" :label="t('admin.keys.editor.name')" :error="form.errors.value['name']" :help="t('admin.keys.editor.nameHelp')">
      <UiInput :id="f.id" v-model="v.name" :invalid="f.invalid" :aria-describedby="f.describedBy" />
    </UiField>
    <fieldset class="flex flex-col gap-0.5">
      <legend class="mb-1 text-sm font-medium">{{ t('admin.keys.editor.settings') }}</legend>
      <div class="grid gap-x-6 sm:grid-cols-2">
        <UiCheckbox v-for="m in models(settingsPerms)" :key="m.p" v-model="m.model.value" :label="t(PERMISSION_LABEL[m.p])" :help="SIGNED_BY_KEY.includes(m.p) ? t('admin.keys.editor.signedByKey') : undefined" />
      </div>
    </fieldset>
    <div class="flex flex-col gap-2 rounded-xl border border-line px-4 py-3">
      <UiCheckbox v-model="patientData" :label="t('admin.keys.editor.patientData')" :help="t('admin.keys.editor.patientDataHelp')" />
      <fieldset v-if="v.patientData" class="flex flex-col gap-0.5 pl-8">
        <legend class="sr-only">{{ t('admin.keys.editor.patientPermissions') }}</legend>
        <div class="grid gap-x-6 sm:grid-cols-2">
          <UiCheckbox v-for="m in models(patientPerms)" :key="m.p" v-model="m.model.value" :label="t(PERMISSION_LABEL[m.p])" />
        </div>
      </fieldset>
      <p v-if="form.errors.value['patientData']" class="text-sm font-medium text-danger">{{ form.errors.value['patientData'] }}</p>
    </div>
    <p v-if="form.errors.value['permissions']" class="text-sm font-medium text-danger">{{ form.errors.value['permissions'] }}</p>
    <UiField v-slot="f" :label="t('admin.keys.editor.expires')">
      <UiSegmented :id="f.id" v-model="expiry" :label="t('admin.keys.editor.expires')" :options="[{ value: '30', label: t('admin.keys.editor.days30') }, { value: '90', label: t('admin.keys.editor.days90') }, { value: '365', label: t('admin.keys.editor.year') }, { value: 'never', label: t('admin.keys.editor.never') }]" />
    </UiField>
    <p class="text-[13px] leading-[18px] text-muted">{{ t('admin.keys.editor.note') }}</p>
  </UiFormDialog>
</template>
