import type { FieldDefId, StatusId } from '../ids'
import type { MessageKey } from '../i18n'
import type { Role } from '../permissions'

/**
 * Custom fields: what a clinic records about patients, stays and drugs, configured
 * per clinic (Settings › Поля, templates, or the API) rather than written into the code.
 * Only ids, foreign keys and identifiers are columns; everything else is a field.
 */
export const FIELD_OBJECTS = ['patient', 'admission', 'drug'] as const
export type FieldObject = (typeof FIELD_OBJECTS)[number]
/** Words for each object (message keys, translated where shown). */
export const FIELD_OBJECT_LABEL: Record<FieldObject, MessageKey> = { patient: 'fields.objects.patient', admission: 'fields.objects.admission', drug: 'fields.objects.drug' }

export const FIELD_TYPES = ['text', 'longtext', 'number', 'boolean', 'date', 'select', 'multiselect', 'staff', 'computed'] as const
export type FieldType = (typeof FIELD_TYPES)[number]
export const FIELD_TYPE_LABEL: Record<FieldType, MessageKey> = {
  text: 'fields.types.text', longtext: 'fields.types.longtext', number: 'fields.types.number', boolean: 'fields.types.boolean', date: 'fields.types.date',
  select: 'fields.types.select', multiselect: 'fields.types.multiselect', staff: 'fields.types.staff', computed: 'fields.types.computed',
}

/** What can be stored in a field. Dates are YYYY-MM-DD. */
export type FieldValue = string | number | boolean | string[] | null
export type FieldValues = Record<string, FieldValue>

export interface FieldOption { value: string; label: string; archived?: boolean }

export interface FieldRules {
  min?: number
  max?: number
  integer?: boolean
  /** Shown after a number: "кг", "см". */
  unit?: string
  maxLength?: number
  /** For dates: not later than today. */
  notFuture?: boolean
  /** For a staff field: whose names to offer (e.g. doctors only). All roles when not set. */
  roles?: Role[]
}

/**
 * A field chosen from a list: its own options (select, multiselect) or the ward's people (staff,
 * whose options the server fills in from the accounts: value is the person's id, label their name,
 * people who left or changed role are archived options, so stored values still read).
 */
export const isChoice = (type: FieldType) => type === 'select' || type === 'multiselect' || type === 'staff'

export const COMPUTE_FNS = ['age_years', 'bsa_m2', 'days_since'] as const
export type ComputeFn = (typeof COMPUTE_FNS)[number]
export const COMPUTE_LABEL: Record<ComputeFn, MessageKey> = {
  age_years: 'fields.compute.age_years',
  bsa_m2: 'fields.compute.bsa_m2',
  days_since: 'fields.compute.days_since',
}
export interface Compute { fn: ComputeFn; from: string[] }

/** Operators of the condition language. A leaf has a field and exactly one operator. */
export const CONDITION_OPS = ['eq', 'neq', 'in', 'notIn', 'gt', 'gte', 'lt', 'lte', 'empty', 'notEmpty'] as const
export type ConditionOp = (typeof CONDITION_OPS)[number]
export type ConditionLeaf = { field: string } & { [K in ConditionOp]?: K extends 'empty' | 'notEmpty' ? true : K extends 'in' | 'notIn' ? (string | number | boolean)[] : string | number | boolean }
export type Condition = ConditionLeaf | { all: Condition[] } | { any: Condition[] } | { not: Condition }

export interface FieldDef {
  id: FieldDefId
  object: FieldObject
  key: string
  label: string
  help: string | null
  type: FieldType
  options: FieldOption[]
  rules: FieldRules
  required: boolean
  requiredWhen: Condition | null
  visibleWhen: Condition | null
  compute: Compute | null
  /** The block it belongs to on the record's page, e.g. "Лікування". */
  section: string
  sort: number
  showInList: boolean
  askOnAdmit: boolean
  /** Personal data: never sent to tokens used with AI tools, never written to logs. */
  personal: boolean
  archived: boolean
}

/** A field problem, for people and agents: which field, what code, why. */
/** A problem with one field. `because`: the condition that made it required; `allowed`: the options to choose from. */
export interface FieldError { field: string; code: string; message: string; because?: string; allowed?: { value: string; label: string }[] }
/** A value sent but not stored, and why: the field is hidden by its condition, archived, or computed; next steps on a status that ends the stay. */
export interface IgnoredValue { field: string; code: 'hidden' | 'archived' | 'computed' | 'ends_stay'; message: string }

/* ---------- stay statuses ---------- */

/** How a bed looks on the board while its stay has this status. */
export const BED_LOOKS = ['occupied', 'isolation', 'leaving'] as const
export type BedLook = (typeof BED_LOOKS)[number]
export const BED_LOOK_LABEL: Record<BedLook, MessageKey> = { occupied: 'fields.looks.occupied', isolation: 'fields.looks.isolation', leaving: 'fields.looks.leaving' }

export const STATUS_TONES = ['neutral', 'ballpoint', 'marigold', 'danger'] as const
export type StatusTone = (typeof STATUS_TONES)[number]
export const STATUS_TONE_LABEL: Record<StatusTone, MessageKey> = { neutral: 'fields.tones.neutral', ballpoint: 'fields.tones.ballpoint', marigold: 'fields.tones.marigold', danger: 'fields.tones.danger' }

/** A stay's status with the statuses it may move to next, like a booking's. */
export interface StayStatus {
  id: StatusId
  key: string
  label: string
  tone: StatusTone
  look: BedLook
  /** Moving here ends the stay (discharge, transfer to another hospital…) and frees the bed. */
  endsStay: boolean
  /** The status a new stay starts in. Exactly one. */
  initial: boolean
  next: string[]
  sort: number
  archived: boolean
}

export type StatusBrief = Pick<StayStatus, 'key' | 'label' | 'tone' | 'look' | 'endsStay' | 'initial'>

/** How much a field or status is in use: shown before archiving, checked before deleting. */
export interface Usage {
  /** Records holding a value (fields) or stays that ever had it (statuses). */
  records: number
  /** For statuses: stays in it right now. */
  open?: number
  /** Other fields or statuses that depend on it, in words ("Протокол: умова показу"). */
  dependents: string[]
}
