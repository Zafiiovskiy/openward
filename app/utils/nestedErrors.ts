import { apiErrors } from './api'

/**
 * For a form that sends its values nested in the request (the one line of `lines`): moves the
 * API's errors from that path (`lines.0.quantity`) to the form's own field names (`quantity`),
 * so each shows under its field. Use as `.catch(unnestErrors('lines.0.'))`.
 * @param prefix the path the form's values sit at in the request, with its trailing dot
 */
export function unnestErrors(prefix: string) {
  return (error: unknown): never => {
    for (const item of apiErrors(error)) if (item.field?.startsWith(prefix)) item.field = item.field.slice(prefix.length)
    throw error
  }
}
