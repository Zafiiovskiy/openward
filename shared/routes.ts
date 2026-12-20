/** The app's pages that code links to or redirects to. */

/** Where a signed-in person lands: the beds. */
export const HOME_PATH = '/beds'
/** The sign-in page; `?next=` says where to go after (see `safeNext`). */
export const LOGIN_PATH = '/login'
/** The first sign-in with a password someone else set: choose your own. */
export const WELCOME_PATH = '/welcome'
/** First run: the administrator and the clinic's template. */
export const SETUP_PATH = '/setup'

/** A patient's page. */
export const patientPath = (id: string): string => `/patients/${id}`
/** A drug's page: its stock, batches and movements. */
export const drugPath = (id: string): string => `/stock/${id}`
/** The reports page with a saved report open (`readReportQuery` reads `report`). */
export const reportPath = (id: string): string => `/reports?report=${encodeURIComponent(id)}`
/** Settings › Пости: the ward's stations. */
export const STATIONS_PATH = '/settings/stations'

/**
 * Where to go after signing in: the `next` the sign-in page was sent with, when it is a path in
 * this app ("/journal"), and home otherwise (nothing, or another site, "//evil.example").
 * @param next the `next` query value as it came
 */
export function safeNext(next: unknown): string {
  return typeof next === 'string' && next.startsWith('/') && !next.startsWith('//') ? next : HOME_PATH
}
