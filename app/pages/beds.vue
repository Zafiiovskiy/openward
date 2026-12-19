<script setup lang="ts">
import type { BoardBed, BoardRoom } from '#shared/types/board'
import type { BedRef } from '#shared/types/patients'
import { bedCode, bedLabel } from '#shared/utils/beds'
import type { StayRef } from '~/composables/usePatientActions'
import type { MenuItem } from '~/utils/menu'

useHead({ title: 'Ліжка' })

type View = 'rooms' | 'plan' | 'list'
interface BedRow { room: BoardRoom; bed: BoardBed }

const auth = useAuth()
const { statusItems } = usePatientActions()
const { confirm } = useConfirm()
const toast = useToast()
const { nextFor } = useStatuses()
const view = ref<View>('rooms')
const search = ref('')
const selectedBedId = ref<string | null>(null)
const problem = ref('')

const writeOffOpen = ref(false)
const writeOffBed = ref<{ bed: BoardBed; room: BoardRoom } | null>(null)
const admitOpen = ref(false)
const admitBed = ref<BedRef | null>(null)
const transferOpen = ref(false)
const transferStay = ref<StayRef | null>(null)

const refOf = (bed: BoardBed, room: BoardRoom): BedRef => ({ id: bed.id, roomName: room.name, number: bed.number, code: bedCode(room.name, bed.number), label: bedLabel(room.name, bed.number) })
const stayOf = (bed: BoardBed, room: BoardRoom): StayRef | null =>
  bed.patient && bed.admissionId ? { admissionId: bed.admissionId, name: bed.patient.fullName, bedLabel: bedLabel(room.name, bed.number) } : null

/** A bed with a patient opens the write-off (with the other actions in its menu); a free bed admits. */
function select(bed: BoardBed, room: BoardRoom) {
  selectedBedId.value = bed.id
  if (bed.patient && bed.admissionId) {
    if (auth.can('administrations.write')) {
      writeOffBed.value = { bed, room }
      writeOffOpen.value = true
    } else if (auth.can('patients.view')) navigateTo(`/patients/${bed.patient.id}`)
  } else if (bed.state === 'free' && auth.can('patients.move')) {
    admitBed.value = refOf(bed, room)
    admitOpen.value = true
  } else if (bed.state === 'closed' && auth.can('patients.move')) {
    void reopen(bed, room)
  }
}

/** A closed bed (repair, cleaning) opens again from the board, after asking. */
async function reopen(bed: BoardBed, room: BoardRoom) {
  if (!(await confirm({ title: 'Відкрити ліжко?', text: `${bedLabel(room.name, bed.number)} знову прийматиме пацієнтів.`, confirmLabel: 'Відкрити ліжко' }))) return
  await setInUse(bed, true)
}
async function setInUse(bed: BoardBed, inUse: boolean) {
  problem.value = ''
  try {
    const result = await $fetch<{ message: string }>(`/api/beds/${bed.id}`, { method: 'PATCH', body: { inUse } })
    toast.success(result.message)
    await refresh()
  } catch (error) {
    problem.value = apiErrors(error)[0]?.message ?? GENERIC_ERROR
  }
}

function startTransfer(bed: BoardBed, room: BoardRoom) {
  transferStay.value = stayOf(bed, room)
  transferOpen.value = true
}

const { data: board, error, refresh } = await useFetch('/api/board')

const matches = (bed: BoardBed) => {
  const q = search.value.trim().toLowerCase()
  return !q || Boolean(bed.patient && (bed.patient.fullName.toLowerCase().includes(q) || bed.patient.historyNo.includes(q)))
}
const rooms = computed(() => (board.value?.rooms ?? []).filter((room) => room.beds.some(matches)))
const rows = computed<BedRow[]>(() => rooms.value.flatMap((room) => room.beds.filter(matches).map((bed) => ({ room, bed }))))

/** What else can be done for the patient on a bed: their card, a transfer, the next statuses. */
const rowActions = (bed: BoardBed, room: BoardRoom): MenuItem[] => {
  const stay = stayOf(bed, room)
  return [
    ...(bed.patient && auth.can('patients.view') ? [{ label: 'Картка пацієнта', select: () => navigateTo(`/patients/${bed.patient!.id}`) }] : []),
    ...(stay && auth.can('patients.move') ? [
      { label: 'Перевести', select: () => startTransfer(bed, room) },
      ...statusItems(stay, nextFor(bed.status?.key), async (result) => {
        problem.value = result.error ?? ''
        if (result.done) await refresh()
      }),
    ] : []),
  ]
}

const columns = defineColumns<BedRow>([
  { key: 'bed', label: 'Ліжко', width: '96px', value: ({ room, bed }) => bedCode(room.name, bed.number), class: 'text-muted' },
  { key: 'patient', label: 'Пацієнт', value: ({ bed }) => bed.patient?.fullName ?? (bed.state === 'free' ? 'Вільне' : 'Закрите'), class: 'font-semibold' },
  { key: 'history', label: 'Історія', width: '110px', value: ({ bed }) => bed.patient?.historyNo },
  { key: 'state', label: 'Стан', width: '200px' },
  { key: 'action', label: 'Дії', width: '200px', srOnly: true, align: 'right' },
])
</script>

<template>
  <AppPage title="Ліжка">
    <template #actions>
      <UiSegmented
        v-model="view"
        label="Вигляд"
        :options="[{ value: 'rooms', label: 'Палати' }, { value: 'plan', label: 'План' }, { value: 'list', label: 'Список' }]"
      />
      <UiSearchInput v-model="search" label="Пошук пацієнта" placeholder="Прізвище або номер історії" class="w-full sm:w-72" />
    </template>

    <UiAlert v-if="error">Не вдалося завантажити ліжка. Перевірте, чи працює сервер, і оновіть сторінку.</UiAlert>
    <UiAlert v-if="problem" class="mb-5">{{ problem }}</UiAlert>

    <div v-if="!error && view === 'rooms'" class="flex flex-wrap items-start gap-x-5 gap-y-6">
      <WardRoom
        v-for="room in rooms"
        :key="room.id"
        :room="room"
        :selected-bed-id="selectedBedId"
        :can-open-closed="auth.can('patients.move')"
        @select="(bed) => select(bed, room)"
      />
      <UiEmptyState v-if="!rooms.length" title="Нікого не знайдено" text="Перевірте прізвище або номер історії." />
    </div>

    <WardPlan v-else-if="!error && view === 'plan' && board" :board="board" :selected-bed-id="selectedBedId" :matches="matches" @select="select" />
    <UiDataTable
      v-else-if="!error"
      caption="Ліжка відділення"
      :columns="columns"
      :rows="rows"
      :row-key="({ bed }) => bed.id"
      :group-by="({ room }) => room.name"
      :row-class="({ bed }) => (bed.id === selectedBedId ? 'bg-bp-soft' : undefined)"
      min-width="640px"
    >
      <template #cell-state="{ row }">
        <UiBadge v-if="row.bed.status" :tone="row.bed.status.tone">{{ row.bed.status.label }}</UiBadge>
        <UiBadge v-else :tone="BED_STATE_TONE[row.bed.state]">{{ BED_STATE_LABEL[row.bed.state] }}</UiBadge>
      </template>
      <template #cell-action="{ row }">
        <span class="flex items-center justify-end gap-1">
          <UiButton v-if="row.bed.patient && auth.can('administrations.write')" size="sm" :aria-label="`Списати препарат: ${row.bed.patient.fullName}`" @click="select(row.bed, row.room)">Списати</UiButton>
          <UiButton v-else-if="row.bed.state === 'free' && auth.can('patients.move')" size="sm" :aria-label="`Прийняти пацієнта: ${bedLabel(row.room.name, row.bed.number)}`" @click="select(row.bed, row.room)">Прийняти</UiButton>
          <UiButton v-else-if="row.bed.state === 'closed' && auth.can('patients.move')" size="sm" variant="quiet" :aria-label="`Відкрити ліжко: ${bedLabel(row.room.name, row.bed.number)}`" @click="reopen(row.bed, row.room)">Відкрити</UiButton>
          <UiMenu v-if="row.bed.state === 'free' && auth.can('patients.move')" :label="`Інші дії: ${bedLabel(row.room.name, row.bed.number)}`" :items="[{ label: 'Закрити ліжко', select: () => setInUse(row.bed, false) }]" />
          <UiMenu v-if="row.bed.patient && rowActions(row.bed, row.room).length" :label="`Інші дії: ${row.bed.patient.fullName}`" :items="rowActions(row.bed, row.room)" />
        </span>
      </template>
    </UiDataTable>

    <WardWriteOff
      v-model:open="writeOffOpen"
      :bed="writeOffBed?.bed ?? null"
      :room-name="writeOffBed?.room.name ?? ''"
      :actions="writeOffBed ? rowActions(writeOffBed.bed, writeOffBed.room) : []"
      @saved="refresh()"
    />
    <WardAdmit v-model:open="admitOpen" :bed="admitBed" @saved="refresh()" />
    <WardTransfer v-model:open="transferOpen" :stay="transferStay" @saved="refresh()" />
  </AppPage>
</template>
