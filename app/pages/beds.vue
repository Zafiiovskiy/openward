<script setup lang="ts">
import { FOUND, personScore } from '#shared/utils/personMatch'
import type { BoardBed, BoardRoom } from '#shared/types/board'
import { bedStateText } from '~/utils/beds'
import type { BedRef } from '#shared/types/patients'
import { bedCode, bedLabel } from '#shared/utils/beds'
import type { StayRef } from '~/composables/usePatientActions'
import type { MenuItem } from '~/utils/menu'

useHead({ title: () => t('ward.beds.title') })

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
  if (!(await confirm({ title: t('ward.beds.reopen.title'), text: t('ward.beds.reopen.text', { bed: bedLabel(room.name, bed.number) }), confirmLabel: t('ward.beds.reopen.confirm') }))) return
  await setInUse(bed, true)
}
async function setInUse(bed: BoardBed, inUse: boolean) {
  problem.value = ''
  try {
    const result = await $fetch<{ message: string }>(`/api/beds/${bed.id}`, { method: 'PATCH', body: { inUse } })
    toast.success(result.message)
    await refresh()
  } catch (error) {
    problem.value = apiErrors(error)[0]?.message ?? genericError()
  }
}

function startTransfer(bed: BoardBed, room: BoardRoom) {
  transferStay.value = stayOf(bed, room)
  transferOpen.value = true
}

const { data: board, error, refresh } = await useFetch('/api/board')

/** The same matching as find_patients: a name in any case or order, half typed, or the history number. */
const matches = (bed: BoardBed) => {
  const q = search.value.trim()
  return !q || Boolean(bed.patient && personScore(q, { name: bed.patient.fullName, historyNo: bed.patient.historyNo }) >= FOUND)
}
const rooms = computed(() => (board.value?.rooms ?? []).filter((room) => room.beds.some(matches)))
const rows = computed<BedRow[]>(() => rooms.value.flatMap((room) => room.beds.filter(matches).map((bed) => ({ room, bed }))))

/** What else can be done for the patient on a bed: their card, a transfer, the next statuses. */
const rowActions = (bed: BoardBed, room: BoardRoom): MenuItem[] => {
  const stay = stayOf(bed, room)
  return [
    ...(bed.patient && auth.can('patients.view') ? [{ label: t('ward.beds.patientCard'), select: () => navigateTo(`/patients/${bed.patient!.id}`) }] : []),
    ...(stay && auth.can('patients.move') ? [
      { label: t('ward.transferAction'), select: () => startTransfer(bed, room) },
      ...statusItems(stay, nextFor(bed.status?.key), async (result) => {
        problem.value = result.error ?? ''
        if (result.done) await refresh()
      }),
    ] : []),
  ]
}

const columns = computed(() => defineColumns<BedRow>([
  { key: 'bed', label: t('ward.beds.columns.bed'), width: '96px', value: ({ room, bed }) => bedCode(room.name, bed.number), class: 'text-muted' },
  { key: 'patient', label: t('ward.beds.columns.patient'), value: ({ bed }) => bed.patient?.fullName ?? t(bed.state === 'free' ? 'ward.bed.free' : 'ward.bed.closed'), class: 'font-semibold' },
  { key: 'history', label: t('ward.beds.columns.history'), width: '110px', value: ({ bed }) => bed.patient?.historyNo },
  { key: 'state', label: t('ward.beds.columns.state'), width: '200px', sort: ({ bed }) => bed.status?.label ?? bedStateText(bed.state) },
  { key: 'action', label: t('ward.beds.columns.actions'), width: '200px', srOnly: true, align: 'right' },
]))
</script>

<template>
  <AppPage :title="t('ward.beds.title')">
    <template #actions>
      <UiSegmented
        v-model="view"
        :label="t('ward.beds.view')"
        :options="[{ value: 'rooms', label: t('ward.beds.views.rooms') }, { value: 'plan', label: t('ward.beds.views.plan') }, { value: 'list', label: t('ward.beds.views.list') }]"
      />
      <UiSearchInput v-model="search" :label="t('ward.beds.search')" :placeholder="t('ward.beds.searchPlaceholder')" class="w-full sm:w-72" />
    </template>

    <UiAlert v-if="error">{{ t('ward.beds.loadError') }}</UiAlert>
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
      <UiEmptyState v-if="!rooms.length" :title="t('ward.beds.nobody')" :text="t('ward.beds.nobodyText')" />
    </div>

    <WardPlan v-else-if="!error && view === 'plan' && board" :board="board" :selected-bed-id="selectedBedId" :matches="matches" @select="select" />
    <UiDataTable
      v-else-if="!error"
      :caption="t('ward.beds.caption')"
      :columns="columns"
      :rows="rows"
      :row-key="({ bed }) => bed.id"
      :group-by="({ room }) => room.name"
      :row-class="({ bed }) => (bed.id === selectedBedId ? 'bg-bp-soft' : undefined)"
      min-width="640px"
    >
      <template #cell-state="{ row }">
        <UiBadge v-if="row.bed.status" :tone="row.bed.status.tone">{{ row.bed.status.label }}</UiBadge>
        <UiBadge v-else :tone="BED_STATE_TONE[row.bed.state]">{{ bedStateText(row.bed.state) }}</UiBadge>
      </template>
      <template #cell-action="{ row }">
        <span class="flex items-center justify-end gap-1">
          <UiButton v-if="row.bed.patient && auth.can('administrations.write')" size="sm" :aria-label="t('ward.beds.writeOffAria', { name: row.bed.patient.fullName })" @click="select(row.bed, row.room)">{{ t('ward.beds.writeOff') }}</UiButton>
          <UiButton v-else-if="row.bed.state === 'free' && auth.can('patients.move')" size="sm" :aria-label="t('ward.beds.admitAria', { bed: bedLabel(row.room.name, row.bed.number) })" @click="select(row.bed, row.room)">{{ t('ward.beds.admit') }}</UiButton>
          <UiButton v-else-if="row.bed.state === 'closed' && auth.can('patients.move')" size="sm" variant="quiet" :aria-label="t('ward.beds.openAria', { bed: bedLabel(row.room.name, row.bed.number) })" @click="reopen(row.bed, row.room)">{{ t('ward.beds.open') }}</UiButton>
          <UiMenu v-if="row.bed.state === 'free' && auth.can('patients.move')" :label="t('ward.moreActions', { name: bedLabel(row.room.name, row.bed.number) })" :items="[{ label: t('ward.beds.close'), select: () => setInUse(row.bed, false) }]" />
          <UiMenu v-if="row.bed.patient && rowActions(row.bed, row.room).length" :label="t('ward.moreActions', { name: row.bed.patient.fullName })" :items="rowActions(row.bed, row.room)" />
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
