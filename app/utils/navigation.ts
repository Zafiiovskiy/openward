import type { Component } from 'vue'
import { BedSingle, ChartColumn, NotebookText, Package, Users } from 'lucide-vue-next'

export interface NavItem { id: string; label: string; to: string; icon: Component }
export interface NavGroup { id: string; label: string; items: NavItem[] }

/**
 * The main menu. Kept as data so it can later be reordered and hidden per role
 * or per person (Settings › Меню) without touching the sidebar component.
 */
export const NAV_GROUPS: NavGroup[] = [
  { id: 'ward', label: 'Відділення', items: [
    { id: 'beds', label: 'Ліжка', to: '/beds', icon: BedSingle },
    { id: 'patients', label: 'Пацієнти', to: '/patients', icon: Users },
  ] },
  { id: 'drugs', label: 'Препарати', items: [
    { id: 'journal', label: 'Журнал списань', to: '/journal', icon: NotebookText },
    { id: 'stock', label: 'Склад', to: '/stock', icon: Package },
  ] },
  { id: 'reports', label: 'Звіти', items: [
    { id: 'reports', label: 'Звіти', to: '/reports', icon: ChartColumn },
  ] },
]
