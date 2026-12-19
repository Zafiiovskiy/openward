<script setup lang="ts">
definePageMeta({ layout: 'settings' })
const route = useRoute()
const item = computed(() => findSettingsItem(String(route.params['section'] ?? '')))
useHead({ title: () => item.value?.label ?? 'Налаштування' })
</script>

<template>
  <AppPage :title="item?.label ?? 'Налаштування'">
    <UiEmptyState title="Цей розділ ще будується" text="Дизайн готовий, реалізація йде наступними кроками." />
  </AppPage>
</template>
