import { t } from '#shared/i18n'
import { handleMessage } from '../mcp/protocol'
import type { H3Event } from 'h3'
import type { CurrentUser } from '#shared/types/auth'
import type { Db } from '../db/client'
import { runAs } from '../services/context'
import { AppError } from '../services/errors'

/**
 * MCP over Streamable HTTP at /mcp. Send `Authorization: Bearer ow_…` (Settings › Ключі
 * доступу). Only API keys: a browser's cookie or an app's session token is refused, so an
 * agent always works with a key's cut-down rights. Stateless: each POST carries JSON-RPC and
 * gets a JSON reply; no SSE stream.
 */
export default defineEventHandler((event) => {
  const db = useDb()
  return runAs(db, null, () => serve(event, db))
})

/** Refuses in the ward's language before the key is known; then answers as the key's person, in their language. */
async function serve(event: H3Event, db: Db) {
  if (event.method !== 'POST') {
    setResponseHeader(event, 'allow', 'POST')
    setResponseStatus(event, 405)
    return { error: 'OpenWard MCP: use POST with JSON-RPC (Streamable HTTP, JSON responses).' }
  }
  let user
  try {
    user = await keyUser(event, db)
  } catch (error) {
    if (error instanceof AppError) { setResponseStatus(event, error.status); return { error: error.message } }
    throw error
  }
  if (!user) {
    setResponseStatus(event, 401)
    setResponseHeader(event, 'www-authenticate', 'Bearer realm="OpenWard"')
    return { error: t('app.errors.keyRequired') }
  }
  const person = user
  return runAs(db, person, () => answer(event, { db, user: person }))
}

async function answer(event: H3Event, ctx: { db: Db; user: CurrentUser }) {
  let body: unknown
  try { body = await readBody(event) } catch { return { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } } }
  if (Array.isArray(body)) {
    const replies = (await Promise.all(body.map((m) => handleMessage(ctx, m)))).filter(Boolean)
    if (!replies.length) { setResponseStatus(event, 202); return '' }
    return replies
  }
  const reply = await handleMessage(ctx, body as never)
  if (!reply) { setResponseStatus(event, 202); return '' }
  return reply
}
