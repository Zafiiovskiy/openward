<script setup lang="ts">
/**
 * A selectable card in a UiCardGrid: optional avatar, a title and a subtitle, each kept
 * to one line (full text in the tooltip), filling the grid cell so every card matches.
 */
const { title, subtitle, avatar, selected = false } = defineProps<{ title: string; subtitle?: string; avatar?: string; selected?: boolean }>()
</script>

<template>
  <button
    type="button"
    :title="subtitle ? `${title}, ${subtitle}` : title"
    class="flex h-full min-h-16 w-full min-w-0 items-center gap-3 rounded-xl border px-3.5 py-3 text-left select-motion"
    :class="selected ? 'selected-edge bg-bp-soft' : 'border-line-strong bg-paper hover:border-bp hover:bg-bp-soft'"
  >
    <span v-if="avatar" aria-hidden="true" class="grid size-10 shrink-0 place-items-center rounded-full bg-bp-soft text-sm font-semibold text-bp">{{ avatar }}</span>
    <span class="flex min-w-0 flex-1 flex-col">
      <span class="truncate font-semibold">{{ title }}</span>
      <span v-if="subtitle" class="truncate text-[13px] leading-[18px] text-muted"><slot name="subtitle">{{ subtitle }}</slot></span>
    </span>
  </button>
</template>
