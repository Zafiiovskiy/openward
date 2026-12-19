<script setup lang="ts">
import type { BackupStatus, RestoreCheck } from '#shared/types/backups'
import { pluralUk } from '#shared/utils/plural'

definePageMeta({ layout: 'settings', can: 'settings.manage' })
useHead({ title: 'Резервні копії' })

/**
 * Settings › Резервні копії: is the database being copied, when it last caught up, and a
 * restore check that proves the copy can be brought back. Set up in docs/INSTALL.md.
 */
const toast = useToast()
const { data: status, refresh, error } = await useFetch<BackupStatus>('/api/backups')
const check = ref<RestoreCheck | null>(null)
const checking = ref(false)
const problem = ref('')

type State = 'ok' | 'behind' | 'off' | 'broken'
const state = computed<State>(() => {
  const s = status.value
  if (!s?.configured || !s.litestream) return 'off'
  if (s.problem || !s.lastCopyAt) return 'broken'
  return (s.lagSeconds ?? 0) > 600 ? 'behind' : 'ok'
})
const STATE: Record<State, { label: string; tone: 'ballpoint' | 'marigold' | 'danger' | 'neutral' }> = {
  ok: { label: 'працює', tone: 'ballpoint' }, behind: { label: 'відстає', tone: 'marigold' }, off: { label: 'не налаштовано', tone: 'danger' }, broken: { label: 'помилка', tone: 'danger' },
}
const mb = (b: number) => `${(b / 1024 / 1024).toFixed(1).replace('.', ',')} МБ`
const lag = (s: number | null) => (s === null ? '—' : s < 60 ? 'кілька секунд' : s < 3600 ? `${Math.round(s / 60)} хв` : `${Math.round(s / 3600)} год`)
const countItems = (c: BackupStatus['counts']) => [
  { label: 'Пацієнтів', value: String(c.patients) }, { label: 'Перебувань', value: String(c.stays) },
  { label: 'Записів журналу', value: String(c.administrations) }, { label: 'Рухів складу', value: String(c.movements) },
]

async function runCheck() {
  checking.value = true
  problem.value = ''
  check.value = null
  try {
    check.value = await $fetch<RestoreCheck>('/api/backups/check', { method: 'POST' })
    if (check.value.ok) toast.success('Копію перевірено')
    else problem.value = check.value.message
  } catch (e) {
    problem.value = apiErrors(e)[0]?.message ?? GENERIC_ERROR
  } finally {
    checking.value = false
    await refresh()
  }
}
</script>

<template>
  <AppPage title="Резервні копії">
    <template #actions>
      <UiButton class="h-12" @click="refresh()">Оновити</UiButton>
      <UiButton variant="primary" class="h-12" :disabled="checking || state === 'off'" @click="runCheck">{{ checking ? 'Перевіряємо…' : 'Перевірити відновлення' }}</UiButton>
    </template>
    <div class="flex max-w-4xl flex-col gap-5">
      <p class="max-w-[72ch] text-muted">Дані пацієнтів зберігаються лише на цьому сервері. Кожну зміну одразу копіює Litestream: у теку на Synology, на інший сервер чи в сховище. Копії зберігаються 30 днів.</p>
      <UiAlert v-if="error">Не вдалося дізнатися стан копій. Оновіть сторінку.</UiAlert>
      <UiAlert v-if="problem">{{ problem }}</UiAlert>
      <UiAlert v-if="status?.problem">{{ status.problem }}</UiAlert>

      <section v-if="status" class="flex flex-col gap-4 rounded-2xl border border-line px-5 py-4 sm:px-6">
        <div class="flex flex-wrap items-center gap-3">
          <h2 class="text-xl font-semibold">Копіювання</h2>
          <UiBadge :tone="STATE[state].tone">{{ STATE[state].label }}</UiBadge>
        </div>
        <template v-if="state === 'off'">
          <p class="max-w-[70ch]">Копії зараз не робляться. Якщо сервер зламається, дані буде втрачено.</p>
          <ol class="ml-5 list-decimal space-y-1 text-[15px]">
            <li>Створіть на Synology спільну теку для копій або обліковий запис SFTP.</li>
            <li>Запустіть контейнер OpenWard зі змінною <code class="rounded bg-sheet px-1">LITESTREAM_REPLICA_URL</code>, наприклад <code class="rounded bg-sheet px-1">file:///backup/openward</code> або <code class="rounded bg-sheet px-1">sftp://openward@nas/volume1/openward</code>.</li>
            <li>Поверніться сюди й натисніть «Перевірити відновлення».</li>
          </ol>
          <p class="text-[15px] text-muted">Покроково — у docs/INSTALL.md.</p>
        </template>
        <UiDetails
v-else :items="[
          { label: 'Куди', value: status.target },
          { label: 'Остання копія', value: status.lastCopyAt ? formatWhen(status.lastCopyAt) : 'ще немає', note: status.lagSeconds !== null ? `відставання: ${lag(status.lagSeconds)}` : undefined },
          { label: 'Розмір бази', value: mb(status.database.sizeBytes), note: status.database.walBytes ? `ще ${mb(status.database.walBytes)} у журналі змін` : undefined },
        ]" />
        <UiDetails :items="countItems(status.counts)" />
      </section>

      <section v-if="check" class="flex flex-col gap-3 rounded-2xl border px-5 py-4 sm:px-6" :class="check.ok ? 'border-line' : 'border-danger'">
        <div class="flex flex-wrap items-center gap-3">
          <h2 class="text-xl font-semibold">Перевірка відновлення</h2>
          <UiBadge :tone="check.ok ? 'ballpoint' : 'danger'">{{ check.ok ? 'усе гаразд' : 'проблема' }}</UiBadge>
        </div>
        <p>{{ check.message }}.</p>
        <UiDetails
:items="[
          { label: 'Стан копії', value: check.restoredTo ? formatWhen(check.restoredTo) : '—' },
          { label: 'Цілісність', value: check.integrity === 'ok' ? 'ціла' : check.integrity },
          ...countItems(check.counts),
        ]" />
        <p class="text-[13px] text-muted">Копію відновлено в тимчасовий файл і видалено після перевірки. Робоча база не змінювалась. {{ check.counts.patients }} {{ pluralUk(check.counts.patients, ['пацієнт', 'пацієнти', 'пацієнтів']) }} у копії.</p>
      </section>
    </div>
  </AppPage>
</template>
