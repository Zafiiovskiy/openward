<script setup lang="ts">
import { ChevronDown } from 'lucide-vue-next'

/**
 * The second menu that opens beside the sidebar in Settings, in its own card. Beside the page it is
 * as tall as the screen; above the page it never takes more than most of it. Either way a list
 * that does not fit scrolls inside the card.
 */
const route = useRoute()
const { can } = useAuth()
const query = ref('')
/** On small screens the menu folds into a button showing where you are. */
const expanded = ref(false)
watch(() => route.path, () => (expanded.value = false))
const current = computed(() => {
  const item = findSettingsItem(route.path.split('/')[2] ?? '')
  return item && t(item.label)
})

const groups = computed(() => {
  const q = query.value.trim().toLowerCase()
  return SETTINGS_GROUPS
    .map((group) => ({
      ...group,
      items: group.items.filter((item) => can(item.can) && (!q || t(item.label).toLowerCase().includes(q) || t(group.label).toLowerCase().includes(q))),
    }))
    .filter((group) => group.items.length)
})
</script>

<template>
  <nav :aria-label="t('menu.settingsMenu.title')" class="mx-3 mt-3 flex shrink-0 flex-col gap-1 overflow-y-auto rounded-2xl [scrollbar-width:thin] sm:max-md:max-h-[70dvh] border border-line bg-paper px-3 py-3 sm:ml-0 md:mb-3 md:w-[264px] md:py-[18px]">
    <button
      type="button"
      class="flex min-h-11 items-center justify-between gap-2 px-2.5 text-left md:hidden"
      :aria-expanded="expanded"
      @click="expanded = !expanded"
    >
      <span class="min-w-0 truncate"><span class="font-semibold">{{ t('menu.settingsMenu.title') }}</span><span v-if="current" class="text-muted"> › {{ current }}</span></span>
      <ChevronDown :size="20" :stroke-width="1.75" aria-hidden="true" :class="expanded && 'rotate-180'" />
    </button>
    <span class="hidden px-2.5 pb-2 text-xl leading-[26px] font-semibold md:block">{{ t('menu.settingsMenu.title') }}</span>
    <div class="flex-col gap-1 md:flex" :class="expanded ? 'flex' : 'hidden'">
    <UiSearchInput v-model="query" :label="t('menu.settingsMenu.search')" :placeholder="t('menu.settingsMenu.searchPlaceholder')" class="mb-2 min-w-0" />
    <p v-if="!groups.length" class="px-2.5 py-1 text-sm text-muted">{{ t('menu.settingsMenu.nothing') }}</p>
    <div v-for="(group, index) in groups" :key="group.id" class="flex flex-col gap-0.5 pt-2 pb-1.5" :class="index > 0 && 'border-t border-line'">
      <span class="px-2.5 pt-0.5 pb-1 text-[13px] leading-[18px] text-muted">{{ t(group.label) }}</span>
      <NuxtLink
        v-for="item in group.items"
        :key="item.id"
        :to="`/settings/${item.id}`"
        class="flex min-h-[42px] items-center rounded-lg px-2.5 text-base text-ink no-underline"
        :class="route.path === `/settings/${item.id}` ? 'bg-bp-soft font-semibold' : 'hover:bg-sheet'"
      >
        {{ t(item.label) }}
      </NuxtLink>
    </div>
    </div>
  </nav>
</template>
