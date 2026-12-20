import type { Permission, Role } from '../permissions'

/** How an API key (`ow_…`) or an app's session (`ows_…`) is sent: `Authorization: Bearer …`. */
export const BEARER = 'Bearer '

/**
 * Sent by a native app (`X-OpenWard-Client: app`): signing in then answers with the session's
 * token in the body (`SessionGrant`) instead of setting a cookie.
 */
export const CLIENT_HEADER = 'x-openward-client'
/** A shared ward tablet's station key, sent instead of the `ow_station` cookie. */
export const STATION_HEADER = 'x-openward-station'

/** Where a session was opened: a browser (cookie) or a native app (Bearer token). */
export const SESSION_CLIENTS = ['web', 'app'] as const
export type SessionClient = (typeof SESSION_CLIENTS)[number]

/** What signing in adds to its reply for an app: send `Authorization: Bearer <token>` from then on. */
export interface SessionGrant {
  token: string
  /** When the session ends if it isn't used; every request moves it on (12 hours without activity). */
  expiresAt: string
}

/** One of a person's open sessions, as «Мої пристрої» lists them. */
export interface DeviceRow {
  id: string
  client: SessionClient
  /** The browser's or app's own description of itself, cut to 200 characters. */
  userAgent: string | null
  createdAt: string
  lastSeenAt: string
  /** The session this request came with. */
  current: boolean
}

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

/** A person on the ward as `GET /api/accounts` lists them to anyone who manages settings or accounts. */
export interface StaffRow {
  id: string
  name: string
  login: string
  role: Role
  active: boolean
  hasPin: boolean
  /** False for people added by API or MCP until an administrator gives them a temporary password. */
  hasPassword: boolean
  avatar: string | null
}

/** What only someone with `accounts.manage` sees about each person as well. */
export interface AccountDetails {
  extraPermissions: Permission[]
  mustChangePassword: boolean
  lastSeenAt: string | null
}

/** A row of `GET /api/accounts`: the account details are there only for `accounts.manage`. */
export type AccountRow = StaffRow & Partial<AccountDetails>

/** A person `POST /api/accounts` added; the temporary password only for a person with `accounts.manage`, never for a key. */
export interface AddedPerson { id: string; name: string; login: string; role: Role; temporaryPassword?: string }

/** A permission as `GET /api/permissions` describes it, in the reader's language. */
export interface PermissionInfo {
  id: Permission
  label: string
  /** Shows or changes patients' data: a key needs "may see patient data" for it. */
  patientData: boolean
  /** Comes only with a role, never as an extra. */
  roleOnly: boolean
  /** An API key can never have it. */
  notForKeys: boolean
  /** A key may have it (neither role-only nor kept from keys). */
  forKeys: boolean
  /** A stock change a key may sign by itself when its person ticks it. */
  signedByKey: boolean
}

/** A role as `GET /api/permissions` describes it: what it may do and what can be given on top. */
export interface RoleInfo {
  id: Role
  label: string
  summary: string
  permissions: Permission[]
  /** Extras a person with this role can be given. */
  extras: Permission[]
}

/** `GET /api/permissions`: every role and permission, in the order the app shows them. */
export interface PermissionsCatalog { roles: RoleInfo[]; permissions: PermissionInfo[] }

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
