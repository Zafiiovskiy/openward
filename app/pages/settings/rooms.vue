<script setup lang="ts">
import { ROOM_KIND_LABEL } from '#shared/schemas/ward'
import type { WardBedSetup, WardRoomSetup, WardSetup } from '#shared/types/ward'
import type { MenuItem } from '~/utils/menu'

definePageMeta({ layout: 'settings', can: 'settings.manage' })
useHead({ title: 'Палати та ліжка' })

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
    problem.value = apiErrors(error)[0]?.message ?? GENERIC_ERROR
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
  if (await confirm({ title: 'Прибрати палату?', text: `«${room.name}» і її ліжка зникнуть з дошки та плану. Історія перебувань і журнал залишаться. Палату можна повернути.`, confirmLabel: 'Прибрати палату', danger: true })) {
    await call(`/api/rooms/${room.id}/archive`, { archived: true })
  }
}
async function archiveBed(room: WardRoomSetup, bed: WardBedSetup) {
  if (await confirm({ title: 'Прибрати ліжко?', text: `${room.name}, ліжко ${bed.number} зникне з дошки та плану. Історія залишиться. Ліжко можна повернути.`, confirmLabel: 'Прибрати ліжко', danger: true })) {
    await call(`/api/beds/${bed.id}/archive`, { archived: true })
  }
}

const roomActions = (room: WardRoomSetup): MenuItem[] => room.archived
  ? [{ label: 'Повернути палату', select: () => call(`/api/rooms/${room.id}/archive`, { archived: false }) }]
  : [
      { label: 'Змінити', select: () => { editing.value = room; editorOpen.value = true } },
      { label: 'Додати ліжко', select: () => call(`/api/rooms/${room.id}/beds`, { count: 1 }) },
      { label: 'Вище', select: () => move(room, -1) },
      { label: 'Нижче', select: () => move(room, 1) },
      { label: 'Прибрати палату', danger: true, select: () => archiveRoom(room) },
    ]
const bedActions = (room: WardRoomSetup, bed: WardBedSetup): MenuItem[] => room.archived ? [] : bed.archived
  ? [{ label: 'Повернути ліжко', select: () => call(`/api/beds/${bed.id}/archive`, { archived: false }) }]
  : [
      bed.inUse
        ? { label: 'Закрити ліжко', select: () => call(`/api/beds/${bed.id}`, { inUse: false }, 'PATCH') }
        : { label: 'Відкрити ліжко', select: () => call(`/api/beds/${bed.id}`, { inUse: true }, 'PATCH') },
      { label: 'Прибрати ліжко', danger: true, select: () => archiveBed(room, bed) },
    ]

const state = (r: Row) => (!r.bed ? 'ліжок немає' : r.bed.archived || r.room.archived ? 'прибрано' : !r.bed.inUse ? 'закрите' : r.bed.occupied ? 'зайняте' : 'вільне')
const columns = defineColumns<Row>([
  { key: 'bed', label: 'Ліжко', width: '120px', value: (r) => (r.bed ? `ліжко ${r.bed.number}` : '—') },
  { key: 'state', label: 'Стан', width: '160px' },
  { key: 'plan', label: 'На плані', value: (r) => (!r.bed ? '' : r.bed.place ? 'розставлено' : 'ще не розставлено'), class: 'text-muted' },
  { key: 'menu', label: 'Дії', width: '64px', srOnly: true, align: 'right' },
])
const roomOf = (label: string) => rooms.value.find((r) => r.id === label)
</script>

<template>
  <AppPage title="Палати та ліжка">
    <template #actions>
      <UiButton class="h-12" @click="navigateTo('/settings/floor-plan')">План поверху</UiButton>
      <UiButton variant="primary" class="h-12" @click="editing = null; editorOpen = true">Додати палату</UiButton>
    </template>
    <div class="flex flex-col gap-4">
      <p class="max-w-[70ch] text-muted">Палати і ліжка відділення. Закрите ліжко видно на дошці, але в нього не приймають; прибране зникає з дошки, а його історія залишається.</p>
      <UiAlert v-if="problem">{{ problem }}</UiAlert>
      <UiDataTable caption="Палати та ліжка" :columns="columns" :rows="rows" :row-key="(r) => `${r.room.id}-${r.bed?.id ?? 'none'}`" :group-by="(r) => r.room.id" :row-class="(r) => (r.room.archived || r.bed?.archived ? 'text-muted' : undefined)" min-width="620px" empty-text="Палат ще немає. Додайте першу.">
        <template #group="{ label }">
          <span class="flex min-w-0 items-center gap-3">
            <span class="truncate" :class="roomOf(label)?.archived && 'text-muted'">{{ roomOf(label)?.name }}</span>
            <span class="text-[13px] font-normal text-muted">{{ roomOf(label) ? ROOM_KIND_LABEL[roomOf(label)!.kind] : '' }}{{ roomOf(label)?.archived ? ', прибрано' : '' }}</span>
            <span v-if="roomOf(label)" class="ml-auto"><UiMenu :label="`Дії з палатою ${roomOf(label)!.name}`" :items="roomActions(roomOf(label)!)" /></span>
          </span>
        </template>
        <template #cell-state="{ row }">
          <UiBadge :tone="state(row) === 'закрите' ? 'marigold' : state(row) === 'зайняте' ? 'ballpoint' : 'neutral'">{{ state(row) }}</UiBadge>
        </template>
        <template #cell-menu="{ row }">
          <UiMenu v-if="row.bed && bedActions(row.room, row.bed).length" :label="`Дії з ліжком ${row.bed.number}, ${row.room.name}`" :items="bedActions(row.room, row.bed)" />
        </template>
      </UiDataTable>
    </div>
    <SettingsRoomEditor v-model:open="editorOpen" :room="editing" @saved="refresh()" />
  </AppPage>
</template>
