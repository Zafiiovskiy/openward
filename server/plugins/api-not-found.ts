import { t } from '#shared/i18n'
import { runAs } from '../services/context'
import { AppError } from '../services/errors'

/**
 * Any /api path that isn't a route answers 404 `not_found` as JSON, in the ward's language,
 * never the app's page. Added here rather than as `server/api/[...].ts` so typed `$fetch`
 * calls on real routes keep their reply types.
 */
export default defineNitroPlugin((nitroApp) => {
  nitroApp.router.use('/api/**', defineEventHandler((event) => runAs(useDb(), null, () => failure(event, new AppError(404, 'not_found', t('app.errors.noRoute'))))))
})
