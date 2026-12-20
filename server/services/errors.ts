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
  constructor(readonly errors: { field: string | null; code: string; message: string; because?: string }[]) {
    super(422, 'invalid_input', errors[0]?.message ?? t('common.checkInput'), errors[0]?.field ?? undefined)
  }
}
