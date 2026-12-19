import type { Permission, Role } from '../permissions'

export interface CurrentUser {
  id: string
  name: string
  login: string
  role: Role
  permissions: Permission[]
  mustChangePassword: boolean
  hasPin: boolean
}

export interface AccountRow {
  id: string
  name: string
  login: string
  role: Role
  extraPermissions: Permission[]
  active: boolean
  hasPin: boolean
  mustChangePassword: boolean
  lastSeenAt: string | null
}

export interface InviteRow {
  id: string
  label: string | null
  role: Role
  uses: number
  maxUses: number | null
  expiresAt: string
  createdBy: string
}

export interface StationUser { id: string; name: string; role: Role }
