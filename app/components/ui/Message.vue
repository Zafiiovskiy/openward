<script setup lang="ts">
/**
 * A translated sentence with links or code inside it, so the words keep their own order in every
 * language: `<UiMessage :text="t('admin.security.auditLink')"><template #link><NuxtLink …/></template></UiMessage>`
 * puts the slot named `link` where the message says `{link}`. Placeholders without a slot stay as written.
 */
const { text } = defineProps<{ text: string }>()
const slots = useSlots()
const pieces = computed(() => text.split(/(\{\w+\})/).filter(Boolean).map((piece) => {
  const name = /^\{(\w+)\}$/.exec(piece)?.[1]
  return name && slots[name] ? { slot: name } : { text: piece }
}))
</script>

<template>
  <template v-for="(piece, i) in pieces" :key="i">
    <slot v-if="piece.slot" :name="piece.slot" />
    <template v-else>{{ piece.text }}</template>
  </template>
</template>
