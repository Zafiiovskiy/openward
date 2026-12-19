import type { Permission, Role } from '../permissions'

export interface CurrentUser {
  id: string
  name: string
  login: string
  role: Role
  permissions: Permission[]
  mustChangePassword: boolean
  hasPin: boolean
  /** Set when the request came with an API key instead of a signed-in browser. */
  via?: { keyId: string; keyName: string; patientData: boolean }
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

export interface ApiKeyRow {
  id: string
  name: string
  prefix: string
  owner: string
  permissions: import('../permissions').Permission[]
  patientData: boolean
  createdAt: string
  lastUsedAt: string | null
  expiresAt: string | null
  revoked: boolean
}
