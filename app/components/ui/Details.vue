<script setup lang="ts">
/** Read-only label and value pairs, in as many even columns as fit. Empty values show "—". */

/** One pair; `note` is a muted line under the value. */
export interface DetailItem { label: string; value: string | null | undefined; note?: string }
defineProps<{ items: DetailItem[] }>()
</script>

<template>
  <dl class="grid grid-cols-[repeat(auto-fill,minmax(min(200px,100%),1fr))] gap-x-6 gap-y-4">
    <div v-for="item in items" :key="item.label" class="flex min-w-0 flex-col gap-0.5">
      <dt class="text-[13px] leading-[18px] text-muted">{{ item.label }}</dt>
      <dd class="font-semibold break-words">{{ item.value || '—' }}</dd>
      <dd v-if="item.note" class="text-[13px] leading-[18px] text-muted">{{ item.note }}</dd>
    </div>
  </dl>
</template>
