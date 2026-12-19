import type { Permission } from '#shared/permissions'

export interface SettingsItem { id: string; label: string; can: Permission; ready?: boolean }
export interface SettingsGroup { id: string; label: string; items: SettingsItem[] }

/** The settings menu, as data. Items without `ready` open a placeholder until they're built. */
export const SETTINGS_GROUPS: SettingsGroup[] = [
  { id: 'organization', label: 'Організація', items: [
    { id: 'accounts', label: 'Облікові записи', can: 'accounts.manage', ready: true },
    { id: 'roles', label: 'Ролі та доступ', can: 'accounts.manage', ready: true },
    { id: 'ward', label: 'Відділення', can: 'settings.manage', ready: true },
    { id: 'security', label: 'Безпека', can: 'settings.manage', ready: true },
    { id: 'audit', label: 'Журнал дій', can: 'settings.manage', ready: true },
    { id: 'backups', label: 'Резервні копії', can: 'settings.manage', ready: true },
    { id: 'api', label: 'Ключі доступу (API, MCP)', can: 'settings.manage', ready: true },
  ] },
  { id: 'ward', label: 'Відділення', items: [
    { id: 'rooms', label: 'Палати та ліжка', can: 'settings.manage', ready: true },
    { id: 'floor-plan', label: 'План поверху', can: 'settings.manage', ready: true },
  ] },
  { id: 'data', label: 'Дані', items: [
    { id: 'fields', label: 'Поля', can: 'fields.manage', ready: true },
    { id: 'statuses', label: 'Статуси перебування', can: 'fields.manage', ready: true },
  ] },
]

export const findSettingsItem = (id: string) => SETTINGS_GROUPS.flatMap((g) => g.items).find((item) => item.id === id)
