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

export const notFound = (what: string) => new AppError(404, 'not_found', `${what} не знайдено.`)
export const forbidden = () => new AppError(403, 'forbidden', 'У вас немає доступу до цієї дії.')
export const unauthorized = () => new AppError(401, 'unauthorized', 'Увійдіть, щоб продовжити.')
