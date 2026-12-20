<script setup lang="ts">
import { ROOM_KIND_LABEL } from '#shared/schemas/ward'
import { bedLabel } from '#shared/utils/beds'
import type { WardBedSetup, WardRoomSetup, WardSetup } from '#shared/types/ward'
import type { MenuItem } from '~/utils/menu'

definePageMeta({ can: 'settings.manage' })
useHead({ title: () => t('plan.rooms.title') })

/** Settings › Палати та ліжка: the ward's rooms and beds. The plan is drawn in Settings › План поверху. */
const toast = useToast()
const { confirm } = useConfirm()
const { data: ward, refresh } = await useFetch<WardSetup>('/api/ward')
const problem = ref('')
const editorOpen = ref(false)
const editing = ref<WardRoomSetup | null>(null)

interface Row { room: WardRoomSetup; bed: WardBedSetup | null }
const rooms = computed(() => [...(ward.value?.rooms ?? [])].sort((a, b) => Number(a.archived) - Number(b.archived) || a.sort - b.sort))
const rows = computed<Row[]>(() => rooms.value.flatMap((room): Row[] => {
  const beds = [...room.beds].sort((a, b) => Number(a.archived) - Number(b.archived) || a.number - b.number)
  return beds.length ? beds.map((bed) => ({ room, bed })) : [{ room, bed: null }]
}))
const active = computed(() => rooms.value.filter((r) => !r.archived))

async function call(url: string, body: Record<string, unknown>, method: 'POST' | 'PATCH' = 'POST') {
  problem.value = ''
  try {
    const result = await $fetch<{ message: string }>(url, { method, body })
    toast.success(result.message)
  } catch (error) {
    problem.value = apiErrors(error)[0]?.message ?? genericError()
  } finally {
    await refresh()
  }
}

function move(room: WardRoomSetup, by: -1 | 1) {
  const ids = active.value.map((r) => r.id as string)
  const i = ids.indexOf(room.id)
  const j = i + by
  if (j < 0 || j >= ids.length) return
  ;[ids[i], ids[j]] = [ids[j]!, ids[i]!]
  return call('/api/rooms/order', { ids })
}
async function archiveRoom(room: WardRoomSetup) {
  if (await confirm({ title: t('plan.rooms.archiveRoom.title'), text: t('plan.rooms.archiveRoom.text', { room: room.name }), confirmLabel: t('plan.rooms.menu.archiveRoom'), danger: true })) {
    await call(`/api/rooms/${room.id}/archive`, { archived: true })
  }
}
async function archiveBed(room: WardRoomSetup, bed: WardBedSetup) {
  if (await confirm({ title: t('plan.rooms.archiveBed.title'), text: t('plan.rooms.archiveBed.text', { bed: bedLabel(room.name, bed.number) }), confirmLabel: t('plan.rooms.menu.archiveBed'), danger: true })) {
    await call(`/api/beds/${bed.id}/archive`, { archived: true })
  }
}

const roomActions = (room: WardRoomSetup): MenuItem[] => room.archived
  ? [{ label: t('plan.rooms.menu.restoreRoom'), select: () => call(`/api/rooms/${room.id}/archive`, { archived: false }) }]
  : [
      { label: t('common.change'), select: () => { editing.value = room; editorOpen.value = true } },
      { label: t('plan.rooms.menu.addBed'), select: () => call(`/api/rooms/${room.id}/beds`, { count: 1 }) },
      { label: t('common.up'), select: () => move(room, -1) },
      { label: t('common.down'), select: () => move(room, 1) },
      { label: t('plan.rooms.menu.archiveRoom'), danger: true, select: () => archiveRoom(room) },
    ]
const bedActions = (room: WardRoomSetup, bed: WardBedSetup): MenuItem[] => room.archived ? [] : bed.archived
  ? [{ label: t('plan.rooms.menu.restoreBed'), select: () => call(`/api/beds/${bed.id}/archive`, { archived: false }) }]
  : [
      bed.inUse
        ? { label: t('plan.rooms.menu.closeBed'), select: () => call(`/api/beds/${bed.id}`, { inUse: false }, 'PATCH') }
        : { label: t('plan.rooms.menu.openBed'), select: () => call(`/api/beds/${bed.id}`, { inUse: true }, 'PATCH') },
      { label: t('plan.rooms.menu.archiveBed'), danger: true, select: () => archiveBed(room, bed) },
    ]

type RowState = 'none' | 'archived' | 'closed' | 'occupied' | 'free'
const state = (r: Row): RowState => (!r.bed ? 'none' : r.bed.archived || r.room.archived ? 'archived' : !r.bed.inUse ? 'closed' : r.bed.occupied ? 'occupied' : 'free')
const columns = computed(() => defineColumns<Row>([
  { key: 'bed', label: t('plan.rooms.columns.bed'), width: '120px', value: (r) => (r.bed ? t('plan.rooms.bedNumber', { number: r.bed.number }) : t('common.empty')), sort: (r) => r.bed?.number },
  { key: 'state', label: t('plan.rooms.columns.state'), width: '160px', sort: (r) => t(`plan.rooms.states.${state(r)}`) },
  { key: 'plan', label: t('plan.rooms.columns.plan'), value: (r) => (!r.bed ? '' : r.bed.place ? t('plan.rooms.placed') : t('plan.rooms.notPlaced')), class: 'text-muted' },
  { key: 'menu', label: t('common.actions'), width: '64px', srOnly: true, align: 'right' },
]))
const roomOf = (label: string) => rooms.value.find((r) => r.id === label)
</script>

<template>
  <AppPage :title="t('plan.rooms.title')">
    <template #actions>
      <UiButton class="h-12" @click="navigateTo('/settings/floor-plan')">{{ t('plan.rooms.floorPlan') }}</UiButton>
      <UiButton variant="primary" class="h-12" @click="editing = null; editorOpen = true">{{ t('plan.rooms.add') }}</UiButton>
    </template>
    <div class="flex flex-col gap-4">
      <p class="max-w-[70ch] text-muted">{{ t('plan.rooms.intro') }}</p>
      <UiAlert v-if="problem">{{ problem }}</UiAlert>
      <UiDataTable :caption="t('plan.rooms.title')" :columns="columns" :rows="rows" :row-key="(r) => `${r.room.id}-${r.bed?.id ?? 'none'}`" :group-by="(r) => r.room.id" :row-class="(r) => (r.room.archived || r.bed?.archived ? 'text-muted' : undefined)" min-width="620px" :empty-text="t('plan.rooms.empty')">
        <template #group="{ label }">
          <span class="flex min-w-0 items-center gap-3">
            <span class="truncate" :class="roomOf(label)?.archived && 'text-muted'">{{ roomOf(label)?.name }}</span>
            <span class="text-[13px] font-normal text-muted">{{ roomOf(label) ? t(ROOM_KIND_LABEL[roomOf(label)!.kind]) : '' }}{{ roomOf(label)?.archived ? t('plan.rooms.archivedSuffix') : '' }}</span>
            <span v-if="roomOf(label)" class="ml-auto"><UiMenu :label="t('plan.rooms.roomActions', { room: roomOf(label)!.name })" :items="roomActions(roomOf(label)!)" /></span>
          </span>
        </template>
        <template #cell-state="{ row }">
          <UiBadge :tone="state(row) === 'closed' ? 'marigold' : state(row) === 'occupied' ? 'ballpoint' : 'neutral'">{{ t(`plan.rooms.states.${state(row)}`) }}</UiBadge>
        </template>
        <template #cell-menu="{ row }">
          <UiMenu v-if="row.bed && bedActions(row.room, row.bed).length" :label="t('plan.rooms.bedActions', { number: row.bed.number, room: row.room.name })" :items="bedActions(row.room, row.bed)" />
        </template>
      </UiDataTable>
    </div>
    <SettingsRoomEditor v-model:open="editorOpen" :room="editing" @saved="refresh()" />
  </AppPage>
</template>
