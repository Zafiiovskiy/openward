import { handleMessage } from '../mcp/protocol'
import { AppError } from '../services/errors'

/**
 * MCP over Streamable HTTP at /mcp. Send `Authorization: Bearer ow_…` (Settings › Ключі
 * доступу). Stateless: each POST carries JSON-RPC and gets a JSON reply; no SSE stream.
 */
export default defineEventHandler(async (event) => {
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
    return { error: 'Потрібен ключ доступу: Authorization: Bearer ow_… (Налаштування › Ключі доступу).' }
  }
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
})
