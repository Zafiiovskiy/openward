<script setup lang="ts">
import { Building2 } from 'lucide-vue-next'

import { LOCALES, LOCALE_NAME, type Locale } from '#shared/i18n'
import { ROLE_LABEL } from '#shared/permissions'
import { AVATAR_SOURCE_MAX_BYTES, nameParts, profileInput } from '#shared/schemas/account'

useHead({ title: () => t('account.title') })

/**
 * Your own account: the photo people see in the menu, at the station and beside your signature;
 * your name; and the language the app speaks to you. Opened from your name at the bottom of
 * the menu. Passwords and PINs stay where they are (first sign-in, the PIN prompt).
 */
const auth = useAuth()
const i18n = useI18n()
const toast = useToast()
const { confirm } = useConfirm()
const me = computed(() => auth.user.value!)
const problem = ref('')

/* ---- photo ---- */
const picked = ref<ImageBitmap | null>(null)
const cropping = ref(false)
const photoPending = ref(false)

/** A photo chosen, dropped or pasted (UiImageUpload has checked it is an image and its size). */
async function pick(file: File) {
  problem.value = ''
  try {
    picked.value?.close()
    picked.value = await createImageBitmap(file)
    cropping.value = true
  } catch {
    problem.value = t('account.avatar.unreadable')
  }
}
function photoProblem(message: string) {
  problem.value = message
}

async function savePhoto(image: string) {
  photoPending.value = true
  try {
    const result = await $fetch('/api/account/avatar', { method: 'PUT', body: { image } })
    cropping.value = false
    await auth.refresh()
    toast.success(result.message)
  } catch (error) {
    problem.value = apiErrors(error)[0]?.message ?? genericError()
    cropping.value = false
  } finally {
    photoPending.value = false
  }
}

async function removePhoto() {
  if (!(await confirm({ title: t('account.avatar.remove'), text: t('account.avatar.removeConfirm'), confirmLabel: t('account.avatar.remove'), danger: true }))) return
  try {
    const result = await $fetch('/api/account/avatar', { method: 'DELETE' })
    await auth.refresh()
    toast.success(result.message)
  } catch (error) {
    problem.value = apiErrors(error)[0]?.message ?? genericError()
  }
}
onBeforeUnmount(() => picked.value?.close())

/* ---- name ---- */
const editingName = ref(false)
const initialName = () => nameParts(me.value.name)
const nameForm = useForm(profileInput, initialName(), async (body) => {
  const result = await $fetch('/api/account', { method: 'PATCH', body })
  await auth.refresh()
  toast.success(result.message)
  editingName.value = false
})
const nameValues = nameForm.values as { lastName: string; firstName: string; patronymic: string }
const nameDirty = computed(() => JSON.stringify({ ...nameForm.values }) !== JSON.stringify(initialName()))
watch(editingName, (on) => {
  if (!on) return
  Object.assign(nameForm.values, initialName())
  nameForm.errors.value = {}
  nameForm.formError.value = ''
})
const nameDetails = computed(() => {
  const parts = nameParts(me.value.name)
  return [
    { label: t('account.name.lastName'), value: parts.lastName },
    { label: t('account.name.firstName'), value: parts.firstName },
    { label: t('account.name.patronymic'), value: parts.patronymic },
    { label: t('account.name.login'), value: me.value.login },
    { label: t('account.name.role'), value: t(ROLE_LABEL[me.value.role]) },
  ]
})

/* ---- language ---- */
type LanguageChoice = 'ward' | Locale
const language = computed<LanguageChoice>({
  get: () => i18n.info.value?.preference ?? 'ward',
  set: (choice) => { void chooseLanguage(choice === 'ward' ? null : choice) },
})
const languageOptions = computed(() => {
  const ward = i18n.info.value?.ward ?? i18n.locale.value
  return [
    { value: 'ward' as const, label: t('account.language.ward'), hint: LOCALE_NAME[ward], icon: Building2 },
    ...LOCALES.map((locale) => ({ value: locale, label: LOCALE_NAME[locale], icon: LOCALE_FLAG[locale] })),
  ]
})
async function chooseLanguage(preference: Locale | null) {
  problem.value = ''
  try {
    toast.success(await i18n.choose(preference))
  } catch (error) {
    problem.value = apiErrors(error)[0]?.message ?? genericError()
  }
}
</script>

<template>
  <AppPage :title="t('account.title')">
    <div class="flex max-w-3xl flex-col gap-5">
      <UiAlert v-if="problem">{{ problem }}</UiAlert>

      <UiEditableSection :editing="false" :title="t('account.avatar.title')">
        <UiImageUpload v-slot="upload" :max-bytes="AVATAR_SOURCE_MAX_BYTES" :disabled="photoPending || cropping" @pick="pick" @error="photoProblem">
          <div class="flex flex-wrap items-center gap-5">
            <UiAvatar :name="me.name" :src="me.avatar" size="xl" :label="t('account.avatar.alt', { name: me.name })" />
            <div class="flex min-w-0 grow basis-60 flex-col gap-3">
              <p class="text-[15px] text-muted">{{ t('account.avatar.help') }}</p>
              <div class="flex flex-wrap gap-3">
                <UiButton size="sm" class="h-11" :disabled="photoPending" @click="upload.open">{{ me.avatar ? t('account.avatar.change') : t('account.avatar.choose') }}</UiButton>
                <UiButton v-if="me.avatar" variant="quiet" size="sm" class="h-11 text-danger hover:bg-danger-soft" @click="removePhoto">{{ t('account.avatar.remove') }}</UiButton>
              </div>
              <p class="hidden text-[13px] text-muted pointer-fine:block">{{ upload.hint }}</p>
            </div>
          </div>
        </UiImageUpload>
      </UiEditableSection>

      <UiEditableSection
        v-model:editing="editingName"
        :title="t('account.name.title')"
        can-edit
        :pending="nameForm.pending.value"
        :error="nameForm.formError.value"
        :dirty="nameDirty"
        @submit="nameForm.submit"
      >
        <UiDetails :items="nameDetails" />
        <template #edit>
          <p class="text-[15px] text-muted">{{ t('account.name.help') }}</p>
          <div class="grid gap-x-4 gap-y-5 sm:grid-cols-3">
            <UiField v-slot="f" :label="t('account.name.lastName')" :error="nameForm.errors.value['lastName']">
              <UiInput :id="f.id" v-model="nameValues.lastName" autocomplete="family-name" :invalid="f.invalid" :aria-describedby="f.describedBy" />
            </UiField>
            <UiField v-slot="f" :label="t('account.name.firstName')" :error="nameForm.errors.value['firstName']">
              <UiInput :id="f.id" v-model="nameValues.firstName" autocomplete="given-name" :invalid="f.invalid" :aria-describedby="f.describedBy" />
            </UiField>
            <UiField v-slot="f" :label="t('account.name.patronymic')" optional :error="nameForm.errors.value['patronymic']">
              <UiInput :id="f.id" v-model="nameValues.patronymic" autocomplete="additional-name" :invalid="f.invalid" :aria-describedby="f.describedBy" />
            </UiField>
          </div>
        </template>
      </UiEditableSection>

      <UiEditableSection :editing="false" :title="t('account.language.title')">
        <UiField v-slot="f" :label="t('account.language.label')" :help="t('account.language.help')">
          <UiIconSelect :id="f.id" v-model="language" class="sm:max-w-sm" :options="languageOptions" :aria-describedby="f.describedBy" />
        </UiField>
      </UiEditableSection>
    </div>
    <AccountAvatarCrop v-model:open="cropping" :image="picked" @save="savePhoto" />
  </AppPage>
</template>
