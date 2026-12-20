import { t } from '#shared/i18n'

/** One validation or business error from the API: which field, what code, the words to show. */
export interface ApiErrorItem { field: string | null; code: string; message: string }

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null

/** Pulls `{ errors: [...] }` out of a failed $fetch, whatever shape the failure took. */
export function apiErrors(error: unknown): ApiErrorItem[] {
  // No answer at all (not an error from the server): the connection dropped, so nothing was saved.
  if (isRecord(error) && error['name'] === 'FetchError' && !error['response']) return [{ field: null, code: 'offline', message: t('connection.failed') }]
  const body = isRecord(error) && isRecord(error['data']) ? error['data'] : null
  const data = body && isRecord(body['data']) ? body['data'] : null
  const errors = data?.['errors']
  return Array.isArray(errors) ? errors.filter((e): e is ApiErrorItem => isRecord(e) && typeof e['message'] === 'string') : []
}

/** When a request failed without saying why: "Щось пішло не так…" in the reader's language. */
export const genericError = () => t('app.errors.generic')

