import { t } from '#shared/i18n'
import { handleMessage } from '../mcp/protocol'
import type { H3Event } from 'h3'
import { requestContext, type RequestContext } from '../services/context'
import { AppError } from '../services/errors'
import { getLocalization, localeInfo } from '../services/preferences'

/**
 * MCP over Streamable HTTP at /mcp. Send `Authorization: Bearer ow_…` (Settings › Ключі
 * доступу). Stateless: each POST carries JSON-RPC and gets a JSON reply; no SSE stream.
 */
export default defineEventHandler(async (event) => {
  const ctx: RequestContext = { locale: (await getLocalization(useDb())).defaultLocale }
  return requestContext.run(ctx, () => serve(event, ctx))
})

/** Answers in the language of the key's person (their own, or the ward's default). */
async function serve(event: H3Event, context: RequestContext) {
  if (event.method !== 'POST') {
    setResponseHeader(event, 'allow', 'POST')
    setResponseStatus(event, 405)
    return { error: 'OpenWard MCP: use POST with JSON-RPC (Streamable HTTP, JSON responses).' }
  }
  const db = useDb()
  let user
  try {
    user = await requestUser(event, db)
  } catch (error) {
    if (error instanceof AppError) { setResponseStatus(event, error.status); return { error: error.message } }
    throw error
  }
  if (!user) {
    setResponseStatus(event, 401)
    setResponseHeader(event, 'www-authenticate', 'Bearer realm="OpenWard"')
    return { error: t('app.errors.keyRequired') }
  }
  context.locale = (await localeInfo(db, user.id)).current
  let body: unknown
  try { body = await readBody(event) } catch { return { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } } }
  const ctx = { db, user }
  if (Array.isArray(body)) {
    const replies = (await Promise.all(body.map((m) => handleMessage(ctx, m)))).filter(Boolean)
    if (!replies.length) { setResponseStatus(event, 202); return '' }
    return replies
  }
  const reply = await handleMessage(ctx, body as never)
  if (!reply) { setResponseStatus(event, 202); return '' }
  return reply
}
