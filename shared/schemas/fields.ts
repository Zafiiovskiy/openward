import { z } from 'zod'
import { patchOf } from './patch'
import { msg } from '../zod'
import { ROLES } from '../permissions'
import { BED_LOOKS, COMPUTE_FNS, CONDITION_OPS, FIELD_OBJECTS, FIELD_TYPES, STATUS_TONES, type Condition } from '../fields/types'
import { idList, LABEL_MAX, NAME_MAX, NOTE_MAX, optionalText } from './common'

const scalar = z.union([z.string(), z.number(), z.boolean()])
const list = z.array(scalar).optional()
const leaf = z.object({
  field: z.string().min(1),
  eq: scalar.optional(), neq: scalar.optional(), in: list, notIn: list,
  gt: scalar.optional(), gte: scalar.optional(), lt: scalar.optional(), lte: scalar.optional(),
  empty: z.literal(true).optional(), notEmpty: z.literal(true).optional(),
}).refine((c) => CONDITION_OPS.filter((op) => c[op] !== undefined).length === 1, msg('fields.validation.oneOperator'))

/** A condition as sent: all, any or not of others, or a test with exactly one operator. */
export const condition: z.ZodType<Condition> = z.lazy(() => z.union([
  z.object({ all: z.array(condition).min(1) }),
  z.object({ any: z.array(condition).min(1) }),
  z.object({ not: condition }),
  leaf as unknown as z.ZodType<Condition>,
]))

/** A field's or status's key: 2–40 lower-case Latin letters, digits and _, starting with a letter. */
export const fieldKey = z.string().regex(/^[a-z][a-z0-9_]{1,39}$/, msg('fields.validation.key'))
const label = z.string().trim().min(1, msg('fields.validation.label')).max(LABEL_MAX, msg('fields.validation.maxLength', { count: LABEL_MAX }))

/** Create a field. `key` and `type` never change afterwards. */
export const createFieldInput = z.object({
  object: z.enum(FIELD_OBJECTS),
  key: fieldKey,
  label,
  help: optionalText(NOTE_MAX),
  type: z.enum(FIELD_TYPES),
  options: z.array(z.object({ value: z.string().trim().min(1).max(NAME_MAX).optional(), label: z.string().trim().min(1).max(LABEL_MAX) })).default([]),
  rules: z.object({
    min: z.number().optional(), max: z.number().optional(), integer: z.boolean().optional(),
    unit: z.string().trim().max(12).optional(), maxLength: z.number().int().positive().optional(), notFuture: z.boolean().optional(),
    roles: z.array(z.enum(ROLES)).min(1, msg('fields.validation.role')).optional(),
  }).default({}),
  required: z.boolean().default(false),
  requiredWhen: condition.nullable().default(null),
  visibleWhen: condition.nullable().default(null),
  compute: z.object({ fn: z.enum(COMPUTE_FNS), from: z.array(fieldKey).min(1).max(2) }).nullable().default(null),
  section: z.string().trim().min(1, msg('fields.validation.section')).max(NAME_MAX),
  showInList: z.boolean().default(false),
  askOnAdmit: z.boolean().default(false),
  personal: z.boolean().default(false),
})
export type CreateFieldInput = z.input<typeof createFieldInput>

/** Everything about a field but what never changes: its object, key and type. */
export const updateFieldInput = createFieldInput.omit({ object: true, key: true, type: true })
/** A change to a field: only what changes (see `patchOf`). */
export const fieldPatch = patchOf(updateFieldInput)

/** A stay status: its words, its look on the board, whether it starts or ends a stay, and the statuses it may move to (`next`, by key). */
export const statusInput = z.object({
  key: fieldKey,
  label,
  tone: z.enum(STATUS_TONES),
  look: z.enum(BED_LOOKS),
  endsStay: z.boolean().default(false),
  initial: z.boolean().default(false),
  next: z.array(fieldKey).default([]),
})
/** A status's key never changes. */
export const updateStatusInput = statusInput.omit({ key: true })
/** The order of one object's fields, by their ids. */
export const fieldOrderInput = z.object({ object: z.enum(FIELD_OBJECTS), ids: idList() })
/** A change to a status: only what changes. */
export const statusPatch = patchOf(updateStatusInput)

/** Which fields to list: one object's, or every object's when left out. */
export const fieldsQuery = z.object({ object: z.enum(FIELD_OBJECTS).optional() })

/** Deleting configuration for good: `confirm` repeats its name when records would lose values. Sent as `?confirm=`, since many HTTP clients drop a DELETE's body. */
export const deleteQuery = z.object({ confirm: z.string().optional() })

/** Field values sent with a record; checked against the clinic's definitions on the server. */
export const fieldValuesInput = z.record(z.string(), z.unknown()).default({})
