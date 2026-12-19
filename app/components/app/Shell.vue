<script setup lang="ts">
import { Menu } from 'lucide-vue-next'

/**
 * The frame of every signed-in page: the sidebar on the page background and the page in
 * its own card. Phones get a top bar whose button opens the menu as a drawer; an optional
 * second menu (Settings) sits between the sidebar and the page, or above it on small screens.
 */
defineProps<{ sidebarCollapsed?: boolean }>()
const route = useRoute()
const menuOpen = ref(false)
watch(() => route.fullPath, () => (menuOpen.value = false))
</script>

<template>
  <div class="flex min-h-screen flex-col sm:flex-row">
    <header class="flex items-center gap-3 px-3 pt-3 sm:hidden print:hidden">
      <button type="button" class="grid size-11 place-items-center rounded-lg border border-line bg-paper" aria-label="Відкрити меню" @click="menuOpen = true">
        <Menu :size="22" :stroke-width="1.75" aria-hidden="true" />
      </button>
      <NuxtLink to="/beds" class="flex items-center gap-2 text-ink no-underline" aria-label="OpenWard, на головну">
        <AppLogo :size="28" />
        <span class="text-xl font-semibold tracking-[-0.02em]">OpenWard</span>
      </NuxtLink>
    </header>
    <UiDrawer v-model:open="menuOpen" title="Головне меню">
      <AppSidebar in-drawer />
    </UiDrawer>

    <div class="hidden shrink-0 sm:flex print:hidden">
      <AppSidebar :start-collapsed="sidebarCollapsed" />
    </div>
    <div class="flex min-w-0 flex-1 flex-col md:flex-row">
      <slot name="aside" />
      <main class="m-3 min-w-0 flex-1 rounded-2xl border border-line bg-paper sm:ml-0 print:m-0 print:border-0">
        <slot />
      </main>
    </div>
    <AppConfirmHost />
    <AppToasts />
  </div>
</template>
