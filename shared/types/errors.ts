import type { Option } from './common'

/**
 * One problem the API reports, the same for the app, scripts and MCP: which field (null for
 * the whole form or action), a stable code, and the words to show.
 */
export interface ApiError {
  field: string | null
  code: string
  message: string
  /** For a field required by a condition: the condition in words ("Діагноз: ГЛЛ"). */
  because?: string
  /** For a value not among the options: the ones that are. */
  allowed?: Option[]
}

/** The body of every failed /api reply: `{ errors: [...] }`, with the HTTP status saying what kind. */
export interface ApiErrorBody { errors: ApiError[] }
