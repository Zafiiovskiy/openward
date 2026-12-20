import type { z } from 'zod'
import { t } from '#shared/i18n'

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

/** `what` is already in the reader's language: `notFound(t('fields.nouns.field'))`. */
export const notFound = (what: string) => new AppError(404, 'not_found', t('app.errors.notFound', { what }))
export const forbidden = () => new AppError(403, 'forbidden', t('app.errors.forbidden'))
export const unauthorized = () => new AppError(401, 'unauthorized', t('app.errors.unauthorized'))

/** Several field problems at once: { errors: [{ field: 'fields.protocol', code: 'required_when', because: 'Діагноз: ГЛЛ' }] }. */
export class ValidationError extends AppError {
  constructor(readonly errors: { field: string | null; code: string; message: string; because?: string; allowed?: { value: string; label: string }[]; similar?: unknown[] }[]) {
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
