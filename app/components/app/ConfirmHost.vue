<script setup lang="ts">
const { state, settle } = useConfirm()
const open = computed({ get: () => state.value.open, set: (value) => { if (!value) settle(false) } })
</script>

<template>
  <UiConfirmDialog
    v-model:open="open"
    :title="state.title"
    :text="state.text"
    :confirm-label="state.confirmLabel"
    :cancel-label="state.cancelLabel"
    :danger="state.danger"
    :require-text="state.requireText"
    @confirm="settle(true)"
    @cancel="settle(false)"
  />
</template>
