<script setup lang="ts">
const route = useRoute()
const item = computed(() => findSettingsItem(String(route.params['section'] ?? '')))
const title = computed(() => t(item.value?.label ?? 'menu.settingsMenu.title'))
useHead({ title })
</script>

<template>
  <AppPage :title="title">
    <UiEmptyState :title="t('menu.settingsMenu.building')" :text="t('menu.settingsMenu.buildingText')" />
  </AppPage>
</template>
