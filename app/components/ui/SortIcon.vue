<script setup lang="ts">
import type { SortDir } from '~/utils/table'

/**
 * The sort mark beside a column's name. One drawing in three poses that morph into each other:
 * unsorted, two chevrons apart (shown faintly while the header is pointed at); descending, the
 * top chevron flips down onto the bottom one and a shaft draws in between, an arrow down;
 * ascending, the bottom chevron flips up onto the top one, an arrow up. Each part only moves and
 * turns (no path morphing), so it looks the same in every browser. Always 16px wide: the header
 * never shifts.
 */
defineProps<{ dir: SortDir | null }>()
</script>

<template>
  <svg class="sort-icon size-4 shrink-0" :data-dir="dir ?? 'none'" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path class="sort-shaft" d="M8 3.5v9" />
    <path class="sort-up" d="M4.75 6.25 8 3l3.25 3.25" />
    <path class="sort-down" d="M4.75 9.75 8 13l3.25-3.25" />
  </svg>
</template>

<style scoped>
.sort-icon {
  opacity: 0;
  transition: opacity 200ms ease-out;
}
.sort-icon path {
  transform-box: fill-box;
  transform-origin: center;
  transition: transform 320ms var(--ease-glide), opacity 200ms ease-out;
}

/* Unsorted: the chevrons stand apart, no shaft; shows only as a hint. */
.sort-icon[data-dir='none'] .sort-shaft { transform: scaleY(0); opacity: 0; }
.sort-icon[data-dir='none'] .sort-up { transform: translateY(0.5px); }
.sort-icon[data-dir='none'] .sort-down { transform: translateY(-0.5px); }
:where(button:hover, button:focus-visible) > .sort-icon[data-dir='none'] { opacity: 0.45; }

/* Sorted: one arrow, fully drawn. */
.sort-icon:not([data-dir='none']) { opacity: 1; }
.sort-icon[data-dir='desc'] .sort-up { transform: translateY(6.75px) rotate(180deg); }
.sort-icon[data-dir='asc'] .sort-down { transform: translateY(-6.75px) rotate(-180deg); }
</style>
