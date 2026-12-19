<script setup lang="ts">
/** Header and body of every page inside the page card: title on the left, tools on the right. */
defineProps<{ title: string }>()
</script>

<template>
  <div class="flex flex-col">
    <header class="flex flex-wrap items-center gap-4 px-7 py-5">
      <h1 class="mr-auto text-[32px] leading-10 font-semibold">{{ title }}</h1>
      <slot name="actions" />
    </header>
    <div class="px-7 pt-2 pb-10"><slot /></div>
  </div>
</template>
