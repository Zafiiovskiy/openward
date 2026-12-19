<script setup lang="ts">
/**
 * The one way to lay out a set of cards: columns fill the width at a minimum card
 * width and every row is as tall as the tallest card, so all cards are the same size
 * and the grid reflows from a wide nurse-station screen down to a phone.
 */
const { min = '220px', tag = 'div' } = defineProps<{ min?: string; tag?: string }>()
</script>

<template>
  <component :is="tag" class="grid auto-rows-fr gap-2" :style="{ gridTemplateColumns: `repeat(auto-fill, minmax(min(${min}, 100%), 1fr))` }">
    <slot />
  </component>
</template>
