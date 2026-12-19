<script setup lang="ts">
import { Building2, ChevronsUpDown, CloudCheck, Moon, PanelLeft, Settings } from 'lucide-vue-next'

const route = useRoute()
const { night, collapsed } = usePreferences()
const isCurrent = (to: string) => route.path === to || route.path.startsWith(`${to}/`)
const row = 'flex min-h-12 items-center gap-3.5 rounded-lg px-3 text-ink no-underline'
</script>

<template>
  <nav aria-label="Головне меню" class="flex shrink-0 flex-col gap-1.5 p-3 py-4" :class="collapsed ? 'w-[76px]' : 'w-[284px]'">
    <div class="flex min-h-12 items-center gap-2 px-1 pb-2" :class="collapsed ? 'flex-col' : 'justify-between'">
      <NuxtLink to="/beds" class="flex items-center gap-2.5 text-ink no-underline" aria-label="OpenWard, на головну">
        <AppLogo />
        <span v-if="!collapsed" class="text-[22px] leading-7 font-semibold tracking-[-0.02em]">OpenWard</span>
      </NuxtLink>
      <button
        type="button"
        class="grid size-11 place-items-center rounded-lg border border-line bg-paper"
        :aria-label="collapsed ? 'Розгорнути меню' : 'Згорнути меню'"
        :aria-expanded="!collapsed"
        @click="collapsed = !collapsed"
      >
        <PanelLeft :size="20" :stroke-width="1.75" aria-hidden="true" />
      </button>
    </div>

    <div v-for="(group, index) in NAV_GROUPS" :key="group.id" class="flex flex-col gap-0.5 pt-2.5" :class="index > 0 && 'border-t border-line'">
      <span v-if="!collapsed" class="px-3 pb-1 text-[13px] text-muted">{{ group.label }}</span>
      <NuxtLink
        v-for="item in group.items"
        :key="item.id"
        :to="item.to"
        :aria-label="collapsed ? item.label : undefined"
        :class="[row, collapsed && 'justify-center', isCurrent(item.to) ? 'bg-bp-soft font-semibold' : 'hover:bg-paper']"
      >
        <component :is="item.icon" :size="22" :stroke-width="1.75" aria-hidden="true" :class="isCurrent(item.to) && 'text-bp'" />
        <span v-if="!collapsed">{{ item.label }}</span>
      </NuxtLink>
    </div>

    <div class="min-h-6 flex-1" />

    <div class="flex flex-col overflow-hidden rounded-xl border border-line bg-paper">
      <button type="button" :class="[row, 'rounded-none', collapsed && 'justify-center']" aria-label="Відділення. Змінити">
        <Building2 :size="22" :stroke-width="1.75" aria-hidden="true" />
        <span v-if="!collapsed" class="flex-1 text-left text-[15px] font-semibold">Відділення, 5 поверх</span>
      </button>
      <button type="button" role="switch" :aria-checked="night" aria-label="Нічна зміна" :class="[row, 'rounded-none border-t border-line', collapsed && 'justify-center']" @click="night = !night">
        <Moon :size="22" :stroke-width="1.75" aria-hidden="true" />
        <template v-if="!collapsed">
          <span class="flex-1 text-left text-[15px]">Нічна зміна</span>
          <span aria-hidden="true" class="flex h-[26px] w-11 rounded-full p-[3px]" :class="night ? 'justify-end bg-bp' : 'bg-line-strong'"><span class="size-5 rounded-full bg-paper" /></span>
        </template>
      </button>
      <NuxtLink to="/settings" :class="[row, 'rounded-none border-t border-line', collapsed && 'justify-center']" aria-label="Резервна копія">
        <CloudCheck :size="22" :stroke-width="1.75" aria-hidden="true" />
        <span v-if="!collapsed" class="flex-1 text-[15px]">Резервні копії</span>
      </NuxtLink>
      <NuxtLink to="/settings" :class="[row, 'rounded-none border-t border-line', collapsed && 'justify-center', isCurrent('/settings') && 'bg-bp-soft']" aria-label="Налаштування">
        <Settings :size="22" :stroke-width="1.75" aria-hidden="true" />
        <span v-if="!collapsed" class="flex-1 text-[15px] font-semibold">Налаштування</span>
      </NuxtLink>
    </div>

    <button type="button" class="flex min-h-15 items-center gap-3 px-2 pt-2 text-left" :class="collapsed && 'justify-center'" aria-label="Змінити користувача">
      <span aria-hidden="true" class="grid size-[42px] shrink-0 place-items-center rounded-full bg-bp-soft text-[15px] font-semibold text-bp">ОП</span>
      <template v-if="!collapsed">
        <span class="flex flex-1 flex-col"><span class="text-base font-semibold">Петренко О. В.</span><span class="text-sm text-muted">Медсестра</span></span>
        <ChevronsUpDown :size="20" :stroke-width="1.75" aria-hidden="true" />
      </template>
    </button>
  </nav>
</template>
