import type { Permission } from '#shared/permissions'

export interface SettingsItem { id: string; label: string; can: Permission; ready?: boolean }
export interface SettingsGroup { id: string; label: string; items: SettingsItem[] }

/** The settings menu, as data. Items without `ready` open a placeholder until they're built. */
export const SETTINGS_GROUPS: SettingsGroup[] = [
  { id: 'organization', label: 'Організація', items: [
    { id: 'accounts', label: 'Облікові записи', can: 'accounts.manage', ready: true },
    { id: 'roles', label: 'Ролі та доступ', can: 'accounts.manage' },
    { id: 'ward', label: 'Відділення', can: 'settings.manage' },
    { id: 'backups', label: 'Резервні копії', can: 'settings.manage' },
    { id: 'api', label: 'Ключі доступу (API)', can: 'settings.manage' },
  ] },
  { id: 'ward', label: 'Відділення', items: [
    { id: 'rooms', label: 'Палати та ліжка', can: 'settings.manage' },
    { id: 'floor-plan', label: 'План поверху', can: 'settings.manage' },
  ] },
  { id: 'data', label: 'Дані', items: [
    { id: 'patient-fields', label: 'Поля пацієнта', can: 'fields.manage' },
    { id: 'drug-fields', label: 'Поля препарату', can: 'fields.manage' },
    { id: 'administration-fields', label: 'Поля списання', can: 'fields.manage' },
    { id: 'menu', label: 'Меню', can: 'settings.manage' },
  ] },
]

export const findSettingsItem = (id: string) => SETTINGS_GROUPS.flatMap((g) => g.items).find((item) => item.id === id)
