<script setup lang="ts">
import type { Component } from 'vue'

/** The picture in front of a UiIconSelect option: a 3:2 image (a flag) or an icon of the same width. */
defineProps<{ icon?: string | Component }>()
</script>

<template>
  <img v-if="typeof icon === 'string'" :src="icon" alt="" aria-hidden="true" class="h-4 w-6 shrink-0 rounded-[3px] object-cover ring-1 ring-line">
  <component :is="icon" v-else-if="icon" :size="20" :stroke-width="1.75" aria-hidden="true" class="w-6 shrink-0 text-muted" />
</template>
