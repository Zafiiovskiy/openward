<script setup lang="ts">
import type { NavItem } from '~/utils/navigation'
import { Building2, ChevronsUpDown, CloudCheck, Moon, PanelLeft, Settings, Sun } from 'lucide-vue-next'
import { ROLE_LABEL } from '#shared/permissions'
import { HOME_PATH } from '#shared/routes'

const route = useRoute()
/**
 * The main menu. In a drawer (phones) it is always full; otherwise it is folded when the
 * person chose so, in Settings (which adds its own menu), or on screens narrower than lg.
 */
const { startCollapsed = false, inDrawer = false } = defineProps<{ startCollapsed?: boolean; inDrawer?: boolean }>()
const { night, sidebar, setNight } = usePreferences()
const nightSwitch = useTemplateRef<HTMLElement>('nightSwitch')
const wide = useMinWidth(BREAKPOINT.lg)
const override = ref<boolean | null>(null)
const collapsed = computed({
  get: () => {
    if (inDrawer) return false
    if (override.value !== null) return override.value
    if (startCollapsed) return true
    return sidebar.value ? sidebar.value === 'collapsed' : !wide.value
  },
  set: (value) => {
    override.value = value
    if (!startCollapsed) sidebar.value = value ? 'collapsed' : 'expanded'
  },
})
// Settings folds the menu while it is open; leaving it returns the menu to the person's own choice.
watch(() => startCollapsed, () => (override.value = null))
const auth = useAuth()
const switching = ref(false)
/** The ward's own name, as set in Settings › Відділення (shared with that page, so a rename shows here at once). */
const { data: ward } = useWardInfo()
const canSettings = computed(() => auth.can('accounts.manage') || auth.can('settings.manage') || auth.can('fields.manage'))
const isCurrent = (to: string) => route.path === to || route.path.startsWith(`${to}/`)
/* The backups card opens Settings › Резервні копії, which needs the same right as that page. */
const canBackups = computed(() => auth.can('settings.manage'))
/** The menu as this person may use it: items they can't open are left out, and so is a group left empty. */
const groups = computed(() => NAV_GROUPS
  .map((g) => ({ ...g, items: g.items.filter((i) => !i.can || auth.can(i.can)) }))
  .filter((g) => g.items.length))
/** Write-offs waiting for this nurse's signature: refreshed with the page's data on every change. */
const drafts = useDrafts()
const countOf = (item: NavItem) => (item.count === 'drafts' ? drafts.count.value : 0)
const onBackups = computed(() => isCurrent('/settings/backups'))
/**
 * Folding is one motion: the width, the paddings that keep each icon centred and the header all
 * share `glide`. The words stay in the page and fade, clipped by their row, so no icon jumps;
 * while hidden they are skipped by screen readers and each control is named by its aria-label.
 *
 * The menu is as tall as the screen. On a screen too short for it, it scrolls inside itself
 * (no scrollbar, which would push the folded icons off centre) and nothing in it is squeezed.
 */
const glide = 'duration-300 ease-glide'
const row = `flex min-h-12 items-center gap-3.5 rounded-lg text-ink no-underline transition-[padding] ${glide}`
const pad = computed(() => (collapsed.value ? 'px-[15px]' : 'px-3'))
const cardRow = computed(() => [row, 'rounded-none', collapsed.value ? 'px-[14px]' : 'px-3'])
const fade = computed(() => ['transition-[opacity,visibility]', collapsed.value ? 'invisible opacity-0 duration-100' : 'delay-100 duration-200'])
const words = computed(() => ['min-w-0 overflow-hidden whitespace-nowrap', ...fade.value])
</script>

<template>
  <nav :aria-label="t('menu.main')" class="flex shrink-0 flex-col gap-1.5 overflow-x-hidden overflow-y-auto p-3 py-4 [scrollbar-width:none]" :class="inDrawer ? 'min-h-full w-full' : ['transition-[width]', glide, collapsed ? 'w-[76px]' : 'w-[284px]']">
    <!-- Open: the mark and name on the left, the button on the right. Folded: the button slides under the mark. -->
    <div class="relative shrink-0 transition-[height]" :class="[glide, collapsed ? 'h-[92px]' : 'h-[52px]']">
      <NuxtLink
        :to="HOME_PATH"
        class="absolute top-1.5 left-1 flex items-center gap-2.5 text-ink no-underline transition-transform"
        :class="[glide, collapsed && 'w-8 translate-x-1.5 -translate-y-1.5']"
        :aria-label="t('menu.home')"
        data-no-ripple
      >
        <AppLogo />
        <span class="shrink-0 text-[22px] leading-7 font-semibold tracking-[-0.02em]" :class="fade">OpenWard</span>
      </NuxtLink>
      <button
        v-if="!inDrawer"
        type="button"
        class="absolute top-0 right-1 grid size-11 place-items-center rounded-lg border border-line bg-paper transition-transform"
        :class="[glide, collapsed && 'translate-y-10']"
        :aria-label="collapsed ? t('menu.expand') : t('menu.collapse')"
        :aria-expanded="!collapsed"
        @click="collapsed = !collapsed"
      >
        <PanelLeft :size="20" :stroke-width="1.75" aria-hidden="true" />
      </button>
    </div>

    <div v-for="(group, index) in groups" :key="group.id" class="flex flex-col gap-0.5 pt-2.5" :class="index > 0 && 'border-t border-line'">
      <span
        class="overflow-hidden px-3 text-[13px] leading-[26px] whitespace-nowrap text-muted transition-[height,margin,opacity,visibility]"
        :class="[glide, collapsed ? 'invisible -mb-0.5 h-0 opacity-0' : 'h-[30px]']"
      >{{ t(group.label) }}</span>
      <NuxtLink
        v-for="item in group.items"
        :key="item.id"
        :to="item.to"
        :aria-label="collapsed || countOf(item) ? `${t(item.label)}${countOf(item) ? `: ${countOf(item)}` : ''}` : undefined"
        :class="[row, pad, isCurrent(item.to) ? 'bg-bp-soft font-semibold' : 'hover:bg-paper']"
      >
        <span class="relative shrink-0">
          <component :is="item.icon" :size="22" :stroke-width="1.75" aria-hidden="true" :class="isCurrent(item.to) && 'text-bp'" />
          <span v-if="countOf(item) && collapsed" aria-hidden="true" class="absolute -top-1.5 -right-2 min-w-5 rounded-full bg-bp px-1 text-center text-[12px] leading-5 font-semibold text-on-ballpoint">{{ countOf(item) }}</span>
        </span>
        <span :class="words">{{ t(item.label) }}</span>
        <span v-if="countOf(item) && !collapsed" aria-hidden="true" class="ml-auto min-w-6 shrink-0 rounded-full bg-bp px-1.5 text-center text-[13px] leading-6 font-semibold text-on-ballpoint">{{ countOf(item) }}</span>
      </NuxtLink>
    </div>

    <div class="min-h-6 flex-1" />

    <div class="flex shrink-0 flex-col overflow-hidden rounded-xl border border-line bg-paper">
      <button type="button" :class="cardRow" :aria-label="t('menu.wardChange')">
        <Building2 :size="22" :stroke-width="1.75" aria-hidden="true" class="shrink-0" />
        <span class="min-w-0 flex-1 truncate text-left text-[15px] font-semibold" :class="words" :title="ward.name">{{ ward.name || t('menu.ward') }}</span>
      </button>
      <!--
        The switch: the knob glides across with a sun that turns into a moon, and the screen
        crossfades to the other theme around it (usePreferences().setNight).
      -->
      <button type="button" role="switch" :aria-checked="night" :aria-label="t('menu.night')" :class="[cardRow, 'group border-t border-line']" @click="setNight(!night, nightSwitch)">
        <span aria-hidden="true" class="relative size-[22px] shrink-0">
          <Sun :size="22" :stroke-width="1.75" class="absolute inset-0 transition-[opacity,rotate,scale] duration-500 ease-glide" :class="night ? 'scale-50 -rotate-90 opacity-0' : ''" />
          <Moon :size="22" :stroke-width="1.75" class="absolute inset-0 transition-[opacity,rotate,scale] duration-500 ease-glide" :class="night ? '' : 'scale-50 rotate-90 opacity-0'" />
        </span>
        <span class="flex-1 text-left text-[15px]" :class="words">{{ t('menu.night') }}</span>
        <span ref="nightSwitch" aria-hidden="true" data-theme-live class="relative flex h-[26px] w-11 shrink-0 rounded-full p-[3px]" :class="fade">
          <span class="absolute inset-0 rounded-full transition-colors duration-300" :class="night ? 'bg-bp' : 'bg-line-strong'" />
          <span
            class="relative h-5 w-5 rounded-full bg-paper shadow-sm transition-[translate,width,background-color] duration-300 ease-glide group-active:w-6"
            :class="night ? 'translate-x-[18px] group-active:translate-x-[14px]' : 'translate-x-0'"
          />
        </span>
      </button>
      <NuxtLink v-if="canBackups" to="/settings/backups" :class="[cardRow, 'border-t border-line', onBackups && 'bg-bp-soft']" :aria-label="t('menu.backups')">
        <CloudCheck :size="22" :stroke-width="1.75" aria-hidden="true" class="shrink-0" />
        <span class="flex-1 text-[15px]" :class="words">{{ t('menu.backups') }}</span>
      </NuxtLink>
      <NuxtLink v-if="canSettings" to="/settings" :class="[cardRow, 'border-t border-line', isCurrent('/settings') && !onBackups && 'bg-bp-soft']" :aria-label="t('menu.settings')">
        <Settings :size="22" :stroke-width="1.75" aria-hidden="true" class="shrink-0" />
        <span class="flex-1 text-[15px] font-semibold" :class="words">{{ t('menu.settings') }}</span>
      </NuxtLink>
    </div>

    <!--
      You: the photo and name open your own account page (photo, name, language); the arrows
      beside them hand the station to someone else. Folded, the arrows slide under the photo.
    -->
    <div v-if="auth.user.value" class="relative shrink-0 pt-2 transition-[height]" :class="[glide, collapsed ? 'h-[128px]' : 'h-[68px]']">
      <NuxtLink
        to="/account"
        class="flex min-h-15 items-center gap-3 rounded-lg text-ink no-underline transition-[padding]"
        :class="[glide, collapsed ? 'px-[5px]' : 'pr-14 pl-2', isCurrent('/account') ? 'bg-bp-soft' : 'hover:bg-paper']"
        :aria-label="t('account.open', { name: auth.user.value.name, role: t(ROLE_LABEL[auth.user.value.role]) })"
      >
        <UiAvatar :name="auth.user.value.name" :src="auth.user.value.avatar" size="lg" />
        <span class="flex min-w-0 flex-1 flex-col" :class="fade"><span class="truncate text-base font-semibold">{{ displayName(auth.user.value.name) }}</span><span class="truncate text-sm text-muted">{{ t(ROLE_LABEL[auth.user.value.role]) }}</span></span>
      </NuxtLink>
      <button
        type="button"
        class="absolute top-4 right-1 grid size-11 place-items-center rounded-lg text-muted transition-transform hover:bg-paper hover:text-ink"
        :class="[glide, collapsed && 'translate-y-[60px]']"
        :aria-label="t('account.switchUser')"
        :title="t('account.switchUser')"
        @click="switching = true"
      >
        <ChevronsUpDown :size="20" :stroke-width="1.75" aria-hidden="true" />
      </button>
    </div>
    <AppSwitchUser v-model:open="switching" />
  </nav>
</template>
