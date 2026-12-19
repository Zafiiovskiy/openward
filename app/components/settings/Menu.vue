<script setup lang="ts">
/** The second menu that opens beside the sidebar in Settings, in its own card. */
const route = useRoute()
const { can } = useAuth()
const query = ref('')

const groups = computed(() => {
  const q = query.value.trim().toLowerCase()
  return SETTINGS_GROUPS
    .map((group) => ({
      ...group,
      items: group.items.filter((item) => can(item.can) && (!q || item.label.toLowerCase().includes(q) || group.label.toLowerCase().includes(q))),
    }))
    .filter((group) => group.items.length)
})
</script>

<template>
  <nav aria-label="Налаштування" class="m-3 ml-0 flex w-[264px] shrink-0 flex-col gap-1 rounded-2xl border border-line bg-paper px-3 py-[18px]">
    <span class="px-2.5 pb-2 text-xl leading-[26px] font-semibold">Налаштування</span>
    <UiSearchInput v-model="query" label="Пошук у налаштуваннях" placeholder="Знайти налаштування" class="mb-2 min-w-0" />
    <p v-if="!groups.length" class="px-2.5 py-1 text-sm text-muted">Нічого не знайдено</p>
    <div v-for="(group, index) in groups" :key="group.id" class="flex flex-col gap-0.5 pt-2 pb-1.5" :class="index > 0 && 'border-t border-line'">
      <span class="px-2.5 pt-0.5 pb-1 text-[13px] leading-[18px] text-muted">{{ group.label }}</span>
      <NuxtLink
        v-for="item in group.items"
        :key="item.id"
        :to="`/settings/${item.id}`"
        class="flex min-h-[42px] items-center rounded-lg px-2.5 text-base text-ink no-underline"
        :class="route.path === `/settings/${item.id}` ? 'bg-bp-soft font-semibold' : 'hover:bg-sheet'"
      >
        {{ item.label }}
      </NuxtLink>
    </div>
  </nav>
</template>
