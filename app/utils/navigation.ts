import type { Component } from 'vue'
import type { MessageKey } from '#shared/i18n'
import { BedSingle, ChartColumn, NotebookText, Package, Signature, Users } from 'lucide-vue-next'
import type { Permission } from '#shared/permissions'

/**
 * One entry of the main menu. `label` is a message key, translated where the menu is drawn (`t(item.label)`);
 * `can` shows it only to people with that permission; `count` is a number the sidebar shows beside it (drafts to sign).
 */
export interface NavItem { id: string; label: MessageKey; to: string; icon: Component; can?: Permission; count?: 'drafts' }
export interface NavGroup { id: string; label: MessageKey; items: NavItem[] }

/**
 * The main menu. Kept as data so it can later be reordered and hidden per role
 * or per person (Settings › Меню) without touching the sidebar component.
 */
export const NAV_GROUPS: NavGroup[] = [
  { id: 'ward', label: 'menu.groups.ward', items: [
    { id: 'beds', label: 'menu.items.beds', to: '/beds', icon: BedSingle },
    { id: 'patients', label: 'menu.items.patients', to: '/patients', icon: Users },
  ] },
  { id: 'drugs', label: 'menu.groups.drugs', items: [
    { id: 'journal', label: 'menu.items.journal', to: '/journal', icon: NotebookText },
    { id: 'sign', label: 'menu.items.sign', to: '/sign', icon: Signature, can: 'administrations.write', count: 'drafts' },
    { id: 'stock', label: 'menu.items.stock', to: '/stock', icon: Package },
  ] },
  { id: 'reports', label: 'menu.groups.reports', items: [
    { id: 'reports', label: 'menu.items.reports', to: '/reports', icon: ChartColumn, can: 'reports.run' },
  ] },
]
