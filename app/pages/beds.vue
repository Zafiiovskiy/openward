<script setup lang="ts">
import type { BoardBed, BoardRoom } from '#shared/types/board'

useHead({ title: 'Ліжка' })

type View = 'rooms' | 'list'
interface BedRow { room: BoardRoom; bed: BoardBed }

const view = ref<View>('rooms')
const search = ref('')
const selectedBedId = ref<string | null>(null)
const { data: board, error } = await useFetch('/api/board')

const matches = (bed: BoardBed) => {
  const q = search.value.trim().toLowerCase()
  return !q || Boolean(bed.patient && (bed.patient.fullName.toLowerCase().includes(q) || bed.patient.historyNo.includes(q)))
}
const rooms = computed(() => (board.value?.rooms ?? []).filter((room) => room.beds.some(matches)))
const rows = computed<BedRow[]>(() => rooms.value.flatMap((room) => room.beds.filter(matches).map((bed) => ({ room, bed }))))

const columns = defineColumns<BedRow>([
  { key: 'bed', label: 'Ліжко', width: '96px', value: ({ room, bed }) => `${room.name.split(' ').pop()}-${bed.number}`, class: 'text-muted' },
  { key: 'patient', label: 'Пацієнт', value: ({ bed }) => bed.patient?.fullName ?? (bed.state === 'free' ? 'Вільне' : 'Закрите'), class: 'font-semibold' },
  { key: 'history', label: 'Історія', width: '110px', value: ({ bed }) => bed.patient?.historyNo },
  { key: 'state', label: 'Стан', width: '200px' },
])
</script>

<template>
  <AppPage title="Ліжка">
    <template #actions>
      <UiSegmented
        v-model="view"
        label="Вигляд"
        :options="[{ value: 'rooms', label: 'Палати' }, { value: 'list', label: 'Список' }]"
      />
      <UiSearchInput v-model="search" label="Пошук пацієнта" placeholder="Прізвище або номер історії" class="w-full sm:w-72" />
    </template>

    <p v-if="error" role="alert" class="rounded-lg bg-danger-soft px-4 py-3 text-danger">Не вдалося завантажити ліжка. Перевірте, чи працює сервер, і оновіть сторінку.</p>

    <div v-else-if="view === 'rooms'" class="flex flex-wrap items-start gap-x-5 gap-y-6">
      <WardRoom
        v-for="room in rooms"
        :key="room.id"
        :room="room"
        :selected-bed-id="selectedBedId"
        @select="(bed) => (selectedBedId = bed.id)"
      />
      <UiEmptyState v-if="!rooms.length" title="Нікого не знайдено" text="Перевірте прізвище або номер історії." />
    </div>

    <UiDataTable
      v-else
      caption="Ліжка відділення"
      :columns="columns"
      :rows="rows"
      :row-key="({ bed }) => bed.id"
      :group-by="({ room }) => room.name"
      :row-class="({ bed }) => (bed.id === selectedBedId ? 'bg-bp-soft' : undefined)"
      min-width="640px"
    >
      <template #cell-state="{ row }">
        <UiBadge :tone="BED_STATE_TONE[row.bed.state]">{{ BED_STATE_LABEL[row.bed.state] }}</UiBadge>
      </template>
    </UiDataTable>
  </AppPage>
</template>
