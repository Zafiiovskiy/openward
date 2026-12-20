import type { FieldDefId, StatusId } from '../ids'
import type { MessageKey } from '../i18n'
import type { Role } from '../permissions'
import type { Option } from '../types/common'
import type { ApiError } from '../types/errors'
import type { CellKind } from '../types/reports'

/**
 * Custom fields: what a clinic records about patients, stays and drugs, configured
 * per clinic (Settings › Поля, templates, or the API) rather than written into the code.
 * Only ids, foreign keys and identifiers are columns; everything else is a field.
 */
export const FIELD_OBJECTS = ['patient', 'admission', 'drug'] as const
export type FieldObject = (typeof FIELD_OBJECTS)[number]
/** Words for each object (message keys, translated where shown). */
export const FIELD_OBJECT_LABEL: Record<FieldObject, MessageKey> = { patient: 'fields.objects.patient', admission: 'fields.objects.admission', drug: 'fields.objects.drug' }

/** Kinds of field. `staff` is a choice from the ward's people; `computed` is worked out from other fields and never stored. */
export const FIELD_TYPES = ['text', 'longtext', 'number', 'boolean', 'date', 'select', 'multiselect', 'staff', 'computed'] as const
export type FieldType = (typeof FIELD_TYPES)[number]
/** Words for each type (message keys). */
export const FIELD_TYPE_LABEL: Record<FieldType, MessageKey> = {
  text: 'fields.types.text', longtext: 'fields.types.longtext', number: 'fields.types.number', boolean: 'fields.types.boolean', date: 'fields.types.date',
  select: 'fields.types.select', multiselect: 'fields.types.multiselect', staff: 'fields.types.staff', computed: 'fields.types.computed',
}

/** What can be stored in a field. Dates are YYYY-MM-DD. */
export type FieldValue = string | number | boolean | string[] | null
export type FieldValues = Record<string, FieldValue>

/** An option of a choice field; an archived one is no longer offered, but values that hold it still read. */
export interface FieldOption extends Option { archived?: boolean }

/** Checks on a value, by type. Text without `maxLength` takes up to `FIELD_TYPE_TRAITS[type].maxLength` characters. */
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
/** A choice from options the field keeps itself (select, multiselect), typed in its editor; staff's come from the accounts. */
export const hasOwnOptions = (type: FieldType) => type === 'select' || type === 'multiselect'
/** A choice of one value: a select, or one of the ward's people (staff). */
export const isSingleChoice = (type: FieldType) => type === 'select' || type === 'staff'

/** How a computed field is worked out: age in whole years from a date, body surface area (m²), days since a date. */
export const COMPUTE_FNS = ['age_years', 'bsa_m2', 'days_since'] as const
export type ComputeFn = (typeof COMPUTE_FNS)[number]
/** Words for each (message keys). */
export const COMPUTE_LABEL: Record<ComputeFn, MessageKey> = {
  age_years: 'fields.compute.age_years',
  bsa_m2: 'fields.compute.bsa_m2',
  days_since: 'fields.compute.days_since',
}
/** `from`: the keys of the fields it is worked out from; for bsa_m2, height in cm and weight in kg. */
export interface Compute { fn: ComputeFn; from: string[] }

/** Operators of the condition language. A leaf has a field and exactly one operator. */
export const CONDITION_OPS = ['eq', 'neq', 'in', 'notIn', 'gt', 'gte', 'lt', 'lte', 'empty', 'notEmpty'] as const
export type ConditionOp = (typeof CONDITION_OPS)[number]
/** The operators the condition editor writes: a part of CONDITION_OPS. */
export const EDITOR_OPS = ['in', 'notIn', 'eq', 'gt', 'lt', 'notEmpty', 'empty'] as const satisfies readonly ConditionOp[]
export type EditorOp = (typeof EDITOR_OPS)[number]
/** An operator as the condition editor offers it, with its words (message key). */
export interface EditorOpChoice { value: EditorOp; label: MessageKey }

const CHOICE_OPS: readonly EditorOpChoice[] = [
  { value: 'in', label: 'fields.conditionEditor.ops.in' }, { value: 'notIn', label: 'fields.conditionEditor.ops.notIn' },
  { value: 'notEmpty', label: 'fields.conditionEditor.ops.notEmpty' }, { value: 'empty', label: 'fields.conditionEditor.ops.empty' },
]
const ORDERED_OPS: readonly EditorOpChoice[] = [
  { value: 'eq', label: 'fields.conditionEditor.ops.equals' }, { value: 'gt', label: 'fields.conditionEditor.ops.gt' }, { value: 'lt', label: 'fields.conditionEditor.ops.lt' },
  { value: 'notEmpty', label: 'fields.conditionEditor.ops.notEmpty' }, { value: 'empty', label: 'fields.conditionEditor.ops.empty' },
]
const TEXT_OPS: readonly EditorOpChoice[] = [
  { value: 'eq', label: 'fields.conditionEditor.ops.eq' }, { value: 'notEmpty', label: 'fields.conditionEditor.ops.notEmpty' }, { value: 'empty', label: 'fields.conditionEditor.ops.empty' },
]
const BOOLEAN_OPS: readonly EditorOpChoice[] = [{ value: 'eq', label: 'fields.conditionEditor.ops.eq' }]

/** What each kind of field is like wherever it appears; a new type has to say so here. */
export interface FieldTypeTraits {
  /** How a report shows its values. */
  cell: CellKind
  /** The operators the condition editor offers for it, the first one by default. */
  conditionOps: readonly EditorOpChoice[]
  /** Takes a whole row of a two-column form. */
  wide: boolean
  /** The longest text it takes when its rules don't say. */
  maxLength?: number
}

export const FIELD_TYPE_TRAITS: Record<FieldType, FieldTypeTraits> = {
  text: { cell: 'text', conditionOps: TEXT_OPS, wide: false, maxLength: 200 },
  longtext: { cell: 'text', conditionOps: TEXT_OPS, wide: true, maxLength: 4000 },
  number: { cell: 'number', conditionOps: ORDERED_OPS, wide: false },
  boolean: { cell: 'text', conditionOps: BOOLEAN_OPS, wide: false },
  date: { cell: 'date', conditionOps: ORDERED_OPS, wide: false },
  select: { cell: 'text', conditionOps: CHOICE_OPS, wide: false },
  multiselect: { cell: 'text', conditionOps: CHOICE_OPS, wide: true },
  staff: { cell: 'text', conditionOps: CHOICE_OPS, wide: false },
  computed: { cell: 'number', conditionOps: TEXT_OPS, wide: false },
}
/** One test on one field: `{ field: 'diagnosis', in: ['all'] }`; `empty` and `notEmpty` take `true`. */
export type ConditionLeaf = { field: string } & { [K in ConditionOp]?: K extends 'empty' | 'notEmpty' ? true : K extends 'in' | 'notIn' ? (string | number | boolean)[] : string | number | boolean }
/** When a field is shown or required: a test, or all, any or not of other conditions. */
export type Condition = ConditionLeaf | { all: Condition[] } | { any: Condition[] } | { not: Condition }

/** One custom field: what it records, how it is checked, and where it appears. */
export interface FieldDef {
  id: FieldDefId
  object: FieldObject
  /** Values are stored under it; never changes after the field is made. */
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
  /** Asked for in the admission form. */
  askOnAdmit: boolean
  /** Personal data: never sent to tokens used with AI tools, never written to logs. */
  personal: boolean
  archived: boolean
}

/** A problem with one field. `because`: the condition that made it required; `allowed`: the options to choose from. */
export interface FieldError extends ApiError { field: string }
/** A value sent but not stored, and why: the field is hidden by its condition, archived, or computed; next steps on a status that ends the stay. */
export interface IgnoredValue extends Pick<ApiError, 'message'> { field: string; code: 'hidden' | 'archived' | 'computed' | 'ends_stay' }

/** How a bed looks on the board while its stay has this status. */
export const BED_LOOKS = ['occupied', 'isolation', 'leaving'] as const
export type BedLook = (typeof BED_LOOKS)[number]
/** Words for each look (message keys). */
export const BED_LOOK_LABEL: Record<BedLook, MessageKey> = { occupied: 'fields.looks.occupied', isolation: 'fields.looks.isolation', leaving: 'fields.looks.leaving' }

/** The colour of a status's badge, by design token: ballpoint is the nurse's blue pen, marigold is attention without error. */
export const STATUS_TONES = ['neutral', 'ballpoint', 'marigold', 'danger'] as const
export type StatusTone = (typeof STATUS_TONES)[number]
/** Words for each tone (message keys). */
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
  /** Keys of the statuses a stay may move to from this one. */
  next: string[]
  sort: number
  archived: boolean
}

/** What beds, lists and pages show of a stay's status. */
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
