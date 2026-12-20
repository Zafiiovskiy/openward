import type { ColumnType, Generated } from 'kysely'
import type {
  AdministrationId, AdmissionId, BedId, ApiKeyId, DraftId, DrugId, FieldDefId, InviteId, MovementId, PatientId, ReportId, RoomId, StationId, StatusId, TransferId, UserId, WardId,
} from '#shared/ids'
import type { Role } from '#shared/permissions'
import type { RoomKind } from '#shared/types/board'
import type { MovementKind } from '#shared/types/stock'

/**
 * Table types. Columns are only what code depends on (joins, constraints, totals, the journal).
 * Everything else lives in each table's `fields` JSON column and is described by field definitions.
 * Dates are ISO strings; booleans are 0/1 integers (SQLite).
 */
type Json = string
type Flag = 0 | 1

export type { Role }

export interface UsersTable {
  id: UserId
  name: string
  login: string
  password_hash: string | null
  pin_hash: string | null
  role: Role
  extra_permissions: Json
  active: Flag
  must_change_password: Flag
  created_at: string
  /** Digits in this person's PIN (null: 4, set before PIN length became a setting). */
  pin_length: ColumnType<number | null, number | null | undefined, number | null>
}

/** Signed-in browsers. `id` is the SHA-256 of the cookie token, never the token itself. */
export interface SessionsTable {
  id: string
  user_id: UserId
  created_at: string
  last_seen_at: string
  expires_at: string
  user_agent: string | null
  /** Set when the station locked itself after being left idle; only a PIN opens it. */
  locked_at: ColumnType<string | null, string | null | undefined, string | null>
  /** `web` or `app` (`SessionClient`); null for sessions from before it was kept, which are browsers. */
  client: ColumnType<string | null, string | null | undefined, string | null>
}

/** Invite links. Only the hash of the token is stored, so a link is shown once, when created. */
export interface InvitesTable {
  id: InviteId
  token_hash: string
  label: string | null
  role: Role
  extra_permissions: Json
  max_uses: number | null
  uses: number
  expires_at: string
  created_by: UserId
  created_at: string
  revoked_at: string | null
}

export interface WardsTable {
  id: WardId
  name: string
  /** FloorPlan: the floor's size in cm. */
  floor_plan: Json | null
  fields: Json
}

export interface RoomsTable {
  id: RoomId
  ward_id: WardId
  name: string
  kind: RoomKind
  sort: number
  /** RoomShape (shared/types/ward.ts) in cm, or null until placed on the plan. */
  shape: Json | null
  fields: Json
  archived_at: string | null
}

export interface BedsTable {
  id: BedId
  room_id: RoomId
  number: number
  sort: number
  in_use: Flag
  /** Position inside the room in cm (top-left of the footprint), or null until placed. */
  x: number | null
  y: number | null
  rotation: number | null
  fields: Json
  archived_at: string | null
}

/** `patronymic` and `birth_date` columns still exist (migrations only add) but are unused: they are fields now. */
export interface PatientsTable {
  id: PatientId
  history_no: string
  last_name: string
  first_name: string
  fields: Json
  created_at: string
}

/** `isolation` and `planned_discharge_on` columns are unused: statuses and fields replaced them. */
export interface AdmissionsTable {
  id: AdmissionId
  patient_id: PatientId
  bed_id: BedId
  status_id: StatusId
  admitted_at: string
  discharged_at: string | null
  fields: Json
}

/** Custom field definitions (see shared/fields). JSON columns hold options, rules and conditions. */
export interface FieldDefsTable {
  id: FieldDefId
  object: string
  key: string
  label: string
  help: string | null
  type: string
  options: Json
  rules: Json
  required: Flag
  required_when: Json | null
  visible_when: Json | null
  compute: Json | null
  section: string
  sort: number
  show_in_list: Flag
  ask_on_admit: Flag
  personal: Flag
  archived_at: string | null
  created_at: string
}

/** Stay statuses and which may follow which. */
export interface StatusesTable {
  id: StatusId
  object: string
  key: string
  label: string
  tone: string
  look: string
  ends_stay: Flag
  initial: Flag
  next: Json
  sort: number
  archived_at: string | null
}

/** Every move of a stay from one bed to another. Append-only: the stay's path through the ward. */
export interface TransfersTable {
  id: TransferId
  admission_id: AdmissionId
  from_bed_id: BedId
  to_bed_id: BedId
  moved_at: string
  user_id: UserId
}

/** The `detail` column is unused: drug details are fields now. */
export interface DrugsTable {
  id: DrugId
  name: string
  unit: string
  min_stock: number
  /** Unused: a ward that needs to mark drugs adds a drug field. */
  controlled: Flag
  active: Flag
  fields: Json
}

/** The ledger. Never updated or deleted: a mistake gets a correction row. */
export interface StockMovementsTable {
  id: MovementId
  drug_id: DrugId
  kind: MovementKind
  quantity: number
  batch: string | null
  expires_on: string | null
  source: string | null
  document: string | null
  administration_id: AdministrationId | null
  user_id: UserId
  created_at: string
  fields: Json
}

/** One line of the journal: who gave what to whom, when. Append-only like the ledger. */
export interface AdministrationsTable {
  id: AdministrationId
  admission_id: AdmissionId
  bed_id: BedId
  drug_id: DrugId
  quantity: number
  given_at: string
  recorded_at: string
  given_by: UserId
  recorded_by: UserId
  witness_id: UserId | null
  corrects_id: AdministrationId | null
  reason: string | null
  fields: Json
}

/** Saved report definitions. The period is chosen at run time and not stored. */
export interface ReportsTable {
  id: ReportId
  name: string
  definition: Json
  created_by: UserId
  created_at: string
  updated_at: string
  archived_at: string | null
}

/** API keys for scripts and MCP. Only the SHA-256 of the key is stored; it is shown once. */
export interface ApiKeysTable {
  id: ApiKeyId
  name: string
  token_hash: string
  prefix: string
  owner_id: UserId
  permissions: Json
  patient_data: Flag
  created_at: string
  last_used_at: string | null
  expires_at: string | null
  revoked_at: string | null
}

/** Write-offs prepared for signing (by an agent or a person); signed ones point at their journal line. */
export interface WriteoffDraftsTable {
  id: DraftId
  admission_id: AdmissionId
  drug_id: DrugId
  quantity: number
  given_at: string
  given_by: UserId | null
  note: string | null
  created_by: UserId
  created_via: string | null
  created_at: string
  administration_id: AdministrationId | null
  signed_at: string | null
  discarded_at: string | null
  discarded_by: UserId | null
}

/** A ward computer that opens straight to "Хто працює?". Only the hash of its browser's key is stored. */
export interface StationsTable {
  id: StationId
  name: string
  token_hash: string
  created_by: UserId
  created_at: string
  last_seen_at: string | null
  revoked_at: string | null
}

/** Ward-wide settings, one JSON value per key (e.g. `security`). */
export interface SettingsTable {
  key: string
  value: Json
}

/** A person's own preferences, one JSON value per key (e.g. `locale`). */
export interface UserPreferencesTable {
  user_id: UserId
  key: string
  value: Json
}

/** A person's photo: a small circle, cropped and compressed in the browser (see shared/schemas/account.ts). */
export interface UserAvatarsTable {
  user_id: UserId
  image: Buffer
  mime: string
  updated_at: string
}

export interface AuditLogTable {
  id: Generated<number>
  at: string
  user_id: UserId | null
  action: string
  object: string
  object_id: string
  data: Json
}

export interface DB {
  users: UsersTable
  sessions: SessionsTable
  invites: InvitesTable
  wards: WardsTable
  rooms: RoomsTable
  beds: BedsTable
  patients: PatientsTable
  admissions: AdmissionsTable
  transfers: TransfersTable
  field_defs: FieldDefsTable
  statuses: StatusesTable
  reports: ReportsTable
  api_keys: ApiKeysTable
  drugs: DrugsTable
  stock_movements: StockMovementsTable
  administrations: AdministrationsTable
  audit_log: AuditLogTable
  settings: SettingsTable
  stations: StationsTable
  writeoff_drafts: WriteoffDraftsTable
  user_preferences: UserPreferencesTable
  user_avatars: UserAvatarsTable
}
