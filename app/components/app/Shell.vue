<script setup lang="ts">
import { Menu } from 'lucide-vue-next'
import { HOME_PATH } from '#shared/routes'

/**
 * The frame of every signed-in page: the sidebar on the page background and the page in
 * its own card. Phones get a top bar whose button opens the menu as a drawer; an optional
 * second menu (Settings) sits between the sidebar and the page, or above it on small screens.
 *
 * From sm up the frame is exactly as tall as the screen: the menus stay put and only the page
 * card scrolls (a menu taller than the screen scrolls inside itself). On phones the whole
 * document scrolls, as the browser expects.
 */
defineProps<{ sidebarCollapsed?: boolean }>()
const route = useRoute()
const menuOpen = ref(false)
watch(() => route.fullPath, () => (menuOpen.value = false))

/**
 * The page card stands in for the window, so it does what the browser does for one: a new page
 * starts at the top, and Back or Forward returns to where you were on that page.
 */
const page = useTemplateRef('page')
const router = useRouter()
const historyPosition = () => (window.history.state as { position?: number } | null)?.position ?? 0
const left = new Map<number, number>()
let here = historyPosition()
let viaHistory = false
let next: number | null = null
const onPopState = () => (viaHistory = true)
const stopSaving = router.beforeEach(() => {
  if (page.value) left.set(here, page.value.scrollTop)
})
const stopPlanning = router.afterEach((to, from, failure) => {
  const restore = viaHistory
  viaHistory = false
  if (failure) return
  here = historyPosition()
  if (to.path !== from.path) next = restore ? (left.get(here) ?? 0) : 0
})
// Applied once the new page is in the card, so a place far down a long list can be reached.
const stopScrolling = useNuxtApp().hook('page:finish', () => {
  if (next === null || !page.value) return
  page.value.scrollTop = next
  next = null
})
onMounted(() => window.addEventListener('popstate', onPopState))
onBeforeUnmount(() => {
  window.removeEventListener('popstate', onPopState)
  stopSaving()
  stopPlanning()
  stopScrolling()
})
</script>

<template>
  <div class="flex min-h-dvh flex-col sm:h-dvh sm:flex-row print:h-auto!">
    <header class="flex items-center gap-3 px-3 pt-3 sm:hidden print:hidden">
      <button type="button" class="grid size-11 place-items-center rounded-lg border border-line bg-paper" :aria-label="t('app.shell.openMenu')" @click="menuOpen = true">
        <Menu :size="22" :stroke-width="1.75" aria-hidden="true" />
      </button>
      <NuxtLink :to="HOME_PATH" class="flex items-center gap-2 text-ink no-underline" :aria-label="t('menu.home')" data-no-ripple>
        <AppLogo :size="28" />
        <span class="text-xl font-semibold tracking-[-0.02em]">OpenWard</span>
      </NuxtLink>
    </header>
    <UiDrawer v-model:open="menuOpen" :title="t('menu.main')">
      <AppSidebar in-drawer />
    </UiDrawer>

    <div class="hidden shrink-0 sm:flex print:hidden">
      <AppSidebar :start-collapsed="sidebarCollapsed" />
    </div>
    <div class="flex min-h-0 min-w-0 flex-1 flex-col md:flex-row">
      <!-- The second menu opens beside the page at the pace the main menu folds; above the page (small screens) it fades. -->
      <Transition
        enter-active-class="overflow-hidden transition-[width,opacity] duration-300 ease-glide"
        leave-active-class="overflow-hidden transition-[width,opacity] duration-300 ease-glide"
        enter-from-class="opacity-0 md:w-0!"
        leave-to-class="opacity-0 md:w-0!"
      >
        <div v-if="$slots['aside']" class="grid shrink-0 md:w-[276px] md:grid-rows-[minmax(0,1fr)]"><slot name="aside" /></div>
      </Transition>
      <main ref="page" class="m-3 min-h-0 min-w-0 flex-1 rounded-2xl border border-line bg-paper sm:ml-0 sm:overflow-y-auto print:m-0 print:overflow-visible! print:border-0">
        <slot />
      </main>
    </div>
    <AppConfirmHost />
    <AppToasts />
  </div>
</template>
