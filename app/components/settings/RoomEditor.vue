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
  <UiFormDialog v-model:open="open" :title="room ? t('plan.rooms.editor.editTitle', { room: room.name }) : t('plan.rooms.editor.newTitle')" size="md" :submit-label="room ? t('common.save') : t('plan.rooms.add')" :pending="form.pending.value" :error="form.formError.value" @submit="form.submit">
    <UiField v-slot="f" :label="t('common.name')" :error="form.errors.value['name']" :help="t('plan.rooms.editor.nameHelp')">
      <UiInput :id="f.id" v-model="v.name" :invalid="f.invalid" :aria-describedby="f.describedBy" />
    </UiField>
    <UiField v-slot="f" :label="t('common.type')" :error="form.errors.value['kind']">
      <UiChoiceCards :id="f.id" v-model="kind" :label="t('common.type')" min="200px" :options="(Object.keys(ROOM_KIND_LABEL) as RoomKind[]).map((k) => ({ value: k, label: t(ROOM_KIND_LABEL[k]) }))" />
    </UiField>
    <UiField v-if="!room" v-slot="f" :label="t('plan.rooms.editor.beds')" :error="form.errors.value['beds']" :help="t('plan.rooms.editor.bedsHelp')">
      <UiStepper :id="f.id" v-model="beds" :label="t('plan.rooms.editor.beds')" :min="0" :max="12" />
    </UiField>
  </UiFormDialog>
</template>
