<script setup lang="ts">
import type { BoardBed, BoardRoom } from '#shared/types/board'

/** A room drawn as a small floor plan: walls, a window, a door, and its beds in order. */
const { room, selectedBedId = null, canOpenClosed = false } = defineProps<{ room: BoardRoom; selectedBedId?: string | null; canOpenClosed?: boolean }>()
const emit = defineEmits<{ select: [bed: BoardBed] }>()

/** The stay's status in words, unless it is the plain starting one. */
const note = (bed: BoardBed) => (bed.status && !bed.status.initial ? bed.status : null)
const label = (bed: BoardBed) => {
  const who = bed.patient ? `${bed.patient.shortName}, історія ${bed.patient.historyNo}` : BED_STATE_LABEL[bed.state]
  const extra = note(bed) ? `, ${note(bed)!.label.toLowerCase()}` : ''
  return `${room.name}, ліжко ${bed.number}, ${who}${extra}`
}
</script>

<template>
  <section :aria-label="room.name" class="flex flex-col gap-2.5">
    <div class="flex items-baseline gap-2.5">
      <h2 class="text-lg leading-6 font-semibold">{{ room.name }}</h2>
      <span class="text-sm text-muted">{{ room.taken }} з {{ room.open }}</span>
    </div>
    <div class="relative flex flex-wrap gap-3 border-8 border-ink bg-raised px-3 pt-[18px] pb-[60px] sm:px-[18px]">
      <span aria-hidden="true" class="absolute -top-2 left-7 h-2 w-24 border-y-2 border-ink bg-raised" />
      <svg aria-hidden="true" width="52" height="60" viewBox="0 0 52 60" class="absolute right-5 -bottom-2">
        <rect x="0" y="52" width="52" height="8" fill="var(--raised)" />
        <!-- The logo's swing as a line: the arc is centred on the hinge (bottom right), so it bulges away from it. -->
        <path d="M51 52 V1 A51 51 0 0 0 0 52" fill="none" stroke="var(--line-strong)" stroke-width="1.5" />
      </svg>
      <button
        v-for="bed in room.beds"
        :key="bed.id"
        type="button"
        class="group flex w-20 min-w-0 flex-col items-center gap-1.5 text-center disabled:cursor-default sm:w-24"
        :aria-label="label(bed)"
        :aria-pressed="bed.id === selectedBedId"
        :disabled="bed.state === 'closed' && !canOpenClosed"
        @click="emit('select', bed)"
      >
        <WardBed :state="bed.state" :number="bed.number" :selected="bed.id === selectedBedId" />
        <span class="flex w-full min-w-0 flex-col">
          <span class="truncate text-sm leading-[18px] font-semibold" :title="bed.patient?.fullName" :class="!bed.patient && 'text-muted'">{{ bed.patient?.shortName ?? (bed.state === 'free' ? 'Вільне' : 'Закрите') }}</span>
          <span v-if="bed.patient" class="text-[13px] leading-[18px] text-muted">{{ bed.patient.historyNo }}</span>
          <span v-if="note(bed)" class="line-clamp-2 text-[13px] leading-[18px] font-medium" :class="TONE_TEXT[note(bed)!.tone]" :title="note(bed)!.label">{{ note(bed)!.label }}</span>
          <span v-else-if="bed.state === 'closed'" class="line-clamp-2 text-[13px] leading-[18px] font-medium text-muted">{{ BED_STATE_LABEL.closed }}</span>
        </span>
      </button>
    </div>
  </section>
</template>

<style scoped>
.group:not(:disabled):hover :deep(.frame) { stroke: var(--ballpoint); }
</style>
