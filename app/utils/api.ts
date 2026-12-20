import { t } from '#shared/i18n'
import type { ApiError } from '#shared/types/errors'

/** One validation or business error from the API: which field, what code, the words to show. */
export type ApiErrorItem = ApiError

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null

/**
 * Pulls `{ errors: [...] }` out of a failed $fetch, whatever shape the failure took: the API's
 * body (`error.data.errors`), or the shape before it (`error.data.data.errors`) from a server
 * not yet updated.
 */
export function apiErrors(error: unknown): ApiErrorItem[] {
  // No answer at all (not an error from the server): the connection dropped, so nothing was saved.
  if (isRecord(error) && error['name'] === 'FetchError' && !error['response']) return [{ field: null, code: 'offline', message: t('connection.failed') }]
  const body = isRecord(error) && isRecord(error['data']) ? error['data'] : null
  const errors = body?.['errors'] ?? (body && isRecord(body['data']) ? body['data']['errors'] : undefined)
  return Array.isArray(errors) ? errors.filter((e): e is ApiErrorItem => isRecord(e) && typeof e['message'] === 'string') : []
}

/** When a request failed without saying why: "Щось пішло не так…" in the reader's language. */
export const genericError = () => t('app.errors.generic')

/**
 * The words to show for a failed call: the first error the API gave, or the generic one.
 * @param error what $fetch threw
 */
export const firstError = (error: unknown): string => apiErrors(error)[0]?.message ?? genericError()

/**
 * Sends an editor's record: PATCH `base/id` when it edits one, POST `base` when it adds one.
 * @param base the collection's address, like `/api/rooms`
 * @param id the record being edited; empty for a new one
 * @param body the fields to save
 * @returns the reply, at least its `message` for the toast
 */
export function saveRecord<R extends { message: string } = { message: string }>(base: string, id: string | null | undefined, body: Record<string, unknown>): Promise<R> {
  return $fetch<R>(id ? `${base}/${id}` : base, { method: id ? 'PATCH' : 'POST', body })
}
