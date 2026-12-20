import type { MessageKey } from '#shared/i18n'
import type { Permission } from '#shared/permissions'

/** Labels are message keys (`menu.settingsMenu.items.<id>`), translated where shown. */
export interface SettingsItem { id: string; label: MessageKey; can: Permission; ready?: boolean }
export interface SettingsGroup { id: string; label: MessageKey; items: SettingsItem[] }

/** The settings menu, as data. Items without `ready` open a placeholder until they're built. */
export const SETTINGS_GROUPS: SettingsGroup[] = [
  { id: 'organization', label: 'menu.settingsMenu.groups.organization', items: [
    { id: 'accounts', label: 'menu.settingsMenu.items.accounts', can: 'accounts.manage', ready: true },
    { id: 'roles', label: 'menu.settingsMenu.items.roles', can: 'accounts.manage', ready: true },
    { id: 'ward', label: 'menu.settingsMenu.items.ward', can: 'settings.manage', ready: true },
    { id: 'localization', label: 'menu.settingsMenu.items.localization', can: 'settings.manage', ready: true },
    { id: 'security', label: 'menu.settingsMenu.items.security', can: 'settings.manage', ready: true },
    { id: 'stations', label: 'menu.settingsMenu.items.stations', can: 'settings.manage', ready: true },
    { id: 'audit', label: 'menu.settingsMenu.items.audit', can: 'settings.manage', ready: true },
    { id: 'backups', label: 'menu.settingsMenu.items.backups', can: 'settings.manage', ready: true },
    { id: 'api', label: 'menu.settingsMenu.items.api', can: 'settings.manage', ready: true },
  ] },
  { id: 'ward', label: 'menu.settingsMenu.groups.ward', items: [
    { id: 'rooms', label: 'menu.settingsMenu.items.rooms', can: 'settings.manage', ready: true },
    { id: 'floor-plan', label: 'menu.settingsMenu.items.floor-plan', can: 'settings.manage', ready: true },
  ] },
  { id: 'data', label: 'menu.settingsMenu.groups.data', items: [
    { id: 'fields', label: 'menu.settingsMenu.items.fields', can: 'fields.manage', ready: true },
    { id: 'statuses', label: 'menu.settingsMenu.items.statuses', can: 'fields.manage', ready: true },
  ] },
]

/** The settings item for a page id (`/settings/<id>`), or undefined for an unknown one. */
export const findSettingsItem = (id: string) => SETTINGS_GROUPS.flatMap((g) => g.items).find((item) => item.id === id)
