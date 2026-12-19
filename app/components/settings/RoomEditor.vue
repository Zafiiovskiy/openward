<script setup lang="ts">
import { createRoomInput, ROOM_KIND_LABEL } from '#shared/schemas/ward'
import type { RoomKind } from '#shared/types/board'

/** Add a room (with its beds) or rename it / change its kind. */
const open = defineModel<boolean>('open', { required: true })
const { room = null } = defineProps<{ room?: { id: string; name: string; kind: RoomKind } | null }>()
const emit = defineEmits<{ saved: [] }>()
const toast = useToast()
const blank = () => ({ name: '', kind: 'ward_room' as RoomKind, beds: 3 })
const form = useForm(createRoomInput, blank(), async (data) => {
  const result = room
    ? await $fetch<{ message: string }>(`/api/rooms/${room.id}`, { method: 'PATCH', body: { name: data.name, kind: data.kind } })
    : await $fetch<{ message: string }>('/api/rooms', { method: 'POST', body: data })
  toast.success(result.message)
  open.value = false
  emit('saved')
})
watch(open, (isOpen) => {
  if (!isOpen) return
  Object.assign(form.values, blank(), room ? { name: room.name, kind: room.kind } : {})
  form.errors.value = {}
  form.formError.value = ''
})
const v = form.values as ReturnType<typeof blank>
const kind = computed({ get: () => v.kind, set: (k: RoomKind) => { v.kind = k; if (!room && k === 'box') v.beds = 1 } })
const beds = computed({ get: () => v.beds, set: (n: number) => { v.beds = n } })
</script>

<template>
  <UiFormDialog v-model:open="open" :title="room ? `Палата: ${room.name}` : 'Нова палата'" size="md" :submit-label="room ? 'Зберегти' : 'Додати палату'" :pending="form.pending.value" :error="form.formError.value" @submit="form.submit">
    <UiField v-slot="f" label="Назва" :error="form.errors.value['name']" help="Як на дверях: «Палата 510», «Бокс 511»">
      <UiInput :id="f.id" v-model="v.name" :invalid="f.invalid" :aria-describedby="f.describedBy" />
    </UiField>
    <UiField v-slot="f" label="Тип" :error="form.errors.value['kind']">
      <UiChoiceCards :id="f.id" v-model="kind" label="Тип" min="200px" :options="(['ward_room', 'box'] as const).map((k) => ({ value: k, label: ROOM_KIND_LABEL[k] }))" />
    </UiField>
    <UiField v-if="!room" v-slot="f" label="Ліжок" :error="form.errors.value['beds']" help="Нумеруються з 1. Додати чи прибрати ліжко можна пізніше.">
      <UiStepper :id="f.id" v-model="beds" label="Ліжок" :min="0" :max="12" />
    </UiField>
  </UiFormDialog>
</template>
