<script setup lang="ts">
/**
 * One frame for every signed-in page, so the menus stay on screen and glide between states
 * instead of being rebuilt. Settings folds the main menu and opens its own beside it.
 */
const route = useRoute()
const settings = computed(() => route.path === '/settings' || route.path.startsWith('/settings/'))
</script>

<template>
  <AppShell :sidebar-collapsed="settings">
    <template v-if="settings" #aside><SettingsMenu /></template>
    <slot />
  </AppShell>
</template>
