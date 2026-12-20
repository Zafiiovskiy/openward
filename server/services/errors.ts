import type { z } from 'zod'
import { t } from '#shared/i18n'
import type { ApiError } from '#shared/types/errors'

/**
 * An expected failure with words for the person in front of the screen.
 * `defineApi` turns it into a structured response: { errors: [{ field, code, message }] }.
 */
export class AppError extends Error {
  constructor(
    readonly status: 400 | 401 | 403 | 404 | 409 | 422 | 429,
    readonly code: string,
    message: string,
    readonly field?: string,
  ) {
    super(message)
  }
}

/** A sentence of its own instead of the usual one, and the field it is about. */
interface Wording { message: string; field?: string | undefined }

/**
 * 404 `not_found`.
 * @param what the missing thing in the reader's language, `notFound(t('fields.nouns.field'))`, or `{ message, field }` for a sentence of its own
 */
export const notFound = (what: string | Wording) => typeof what === 'string'
  ? new AppError(404, 'not_found', t('app.errors.notFound', { what }))
  : new AppError(404, 'not_found', what.message, what.field)
/**
 * 403 `forbidden`.
 * @param wording a sentence saying why, and the field it is about; the general "not allowed" without it
 */
export const forbidden = (wording?: Wording) => new AppError(403, 'forbidden', wording?.message ?? t('app.errors.forbidden'), wording?.field)
/** 401 `unauthorized`: nobody is signed in. */
export const unauthorized = () => new AppError(401, 'unauthorized', t('app.errors.unauthorized'))
/** 401 `invalid_pin` on the `pin` field, whoever's PIN it was. */
export const wrongPin = () => new AppError(401, 'invalid_pin', t('app.errors.wrongPin'), 'pin')
/**
 * 429 `too_many_attempts`.
 * @param waitSeconds how long until the next try is allowed (said in whole minutes)
 * @param key the words: wrong passwords and PINs, or wrong API keys
 */
export const tooManyAttempts = (waitSeconds: number, key: 'app.errors.tooManyAttempts' | 'app.errors.tooManyKeyAttempts' = 'app.errors.tooManyAttempts') =>
  new TooManyAttempts(waitSeconds, t(key, { minutes: Math.ceil(waitSeconds / 60) }))

/** 429 `too_many_attempts`, with the seconds to wait: the reply's `Retry-After`. */
export class TooManyAttempts extends AppError {
  constructor(readonly retryAfter: number, message: string) {
    super(429, 'too_many_attempts', message)
  }
}
/**
 * 409 `bed_taken` on the `bedId` field.
 * @param label the bed in words ("Палата 506, ліжко 1")
 * @param message a sentence of its own (who is in it); "the bed is taken" without it
 */
export const bedTaken = (label: string, message?: string) => new AppError(409, 'bed_taken', message ?? t('ward.bed.taken', { bed: label }), 'bedId')
/**
 * 409 `bed_closed` on the `bedId` field: the bed is closed for a while or archived.
 * @param label the bed in words ("Палата 506, ліжко 1")
 */
export const bedClosed = (label: string) => new AppError(409, 'bed_closed', t('ward.bed.closedError', { bed: label }), 'bedId')

/** Whether a database error is a broken unique index, such as a second open stay in one bed. */
export const isUniqueViolation = (error: unknown): boolean => String(error).includes('UNIQUE')

/** Several field problems at once: { errors: [{ field: 'fields.protocol', code: 'required_when', because: 'Діагноз: ГЛЛ' }] }. */
export class ValidationError extends AppError {
  constructor(readonly errors: (ApiError & { similar?: unknown[] })[]) {
    super(422, 'invalid_input', errors[0]?.message ?? t('common.checkInput'), errors[0]?.field ?? undefined)
  }
}

/** Check input against a schema; problems come back as one ValidationError, the same for the app, the API and MCP. */
export function parseInput<S extends z.ZodType>(schema: S, input: unknown): z.output<S> {
  const result = schema.safeParse(input)
  if (result.success) return result.data
  throw new ValidationError(result.error.issues.map((issue) => ({ field: issue.path.join('.') || null, code: issue.code, message: issue.message })))
}

/** A change (`patchOf`) laid over the record as it is, then checked by the record's full schema. */
export function applyPatch<S extends z.ZodObject>(full: S, current: Record<string, unknown>, patch: Record<string, unknown>): z.output<S> {
  const base = Object.fromEntries(Object.keys(full.shape).map((k) => [k, current[k]]))
  const changes = Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined))
  return parseInput(full, { ...base, ...changes })
}

/**
 * The whole order after a reorder, the same for rooms, fields and statuses: the ids sent, in that
 * order, then every other one in its old order, so sending some never leaves two in one place.
 * An id that isn't one of them is refused.
 */
export function fullOrder(current: string[], sent: string[]): string[] {
  const unknown = sent.filter((id) => !current.includes(id))
  if (unknown.length) throw new ValidationError(unknown.map((id) => ({ field: 'ids', code: 'unknown_id', message: t('app.errors.unknownId', { id }) })))
  const first = [...new Set(sent)]
  return [...first, ...current.filter((id) => !first.includes(id))]
}
