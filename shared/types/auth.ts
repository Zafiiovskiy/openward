import type { Permission, Role } from '../permissions'

export interface CurrentUser {
  id: string
  name: string
  login: string
  role: Role
  permissions: Permission[]
  mustChangePassword: boolean
  hasPin: boolean
  /** Digits in this person's PIN (or in the PIN they will choose, while they have none). */
  pinLength: number
  /** The ward now asks for PINs of another length: this person should choose a new one. */
  pinOutdated: boolean
  /** The station locked itself after being left idle: only a PIN (theirs or another person's) opens it. */
  locked?: boolean
  /** Where this person's photo is served, or null for initials (set by `/api/auth/me`). */
  avatar?: string | null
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
  /** False for people added by API or MCP until an administrator gives them a temporary password. */
  hasPassword: boolean
  mustChangePassword: boolean
  lastSeenAt: string | null
  avatar: string | null
}

/** A person on the ward's staff as an agent sees them: no logins' secrets, no sessions. */
export interface StaffRow { id: string; name: string; login: string; role: import('../permissions').Role; active: boolean; hasPassword: boolean; hasPin: boolean }

export interface InviteRow {
  id: string
  label: string | null
  role: Role
  uses: number
  maxUses: number | null
  expiresAt: string
  createdBy: string
}

export interface StationUser { id: string; name: string; role: Role; pinLength: number; avatar: string | null }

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
