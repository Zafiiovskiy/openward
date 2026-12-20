import type { Permission, Role } from '../permissions'

/** How an API key is sent: `Authorization: Bearer ow_…`. */
export const BEARER = 'Bearer '

/** The person a request acts for, signed in or through an API key, as `/api/auth/me` returns them. */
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

/** A person as Settings › Облікові записи lists them. */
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
export type StaffRow = Pick<AccountRow, 'id' | 'name' | 'login' | 'role' | 'active' | 'hasPassword' | 'hasPin'>

/** An invite link as Settings lists it; `uses` counts the people who joined through it. */
export interface InviteRow {
  id: string
  label: string | null
  role: Role
  uses: number
  maxUses: number | null
  expiresAt: string
  createdBy: string
}

/** Someone who can sign in at a station: their picture to choose, then a PIN cell per digit. */
export interface StationUser { id: string; name: string; role: Role; pinLength: number; avatar: string | null }

/** An API key as Settings lists it; the key itself is never shown again. */
export interface ApiKeyRow {
  id: string
  name: string
  /** The key's first characters, to tell keys apart. */
  prefix: string
  owner: string
  permissions: Permission[]
  patientData: boolean
  createdAt: string
  lastUsedAt: string | null
  expiresAt: string | null
  revoked: boolean
}
