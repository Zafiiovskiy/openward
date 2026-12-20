import { z } from 'zod'
import { t } from '#shared/i18n'
import type { CurrentUser } from '#shared/types/auth'
import type { Db } from '../db/client'
import { currentContext, requestContext } from '../services/context'
import { AppError, ValidationError } from '../services/errors'
import { version } from '../../package.json'
import { TOOLS, type Tool } from './tools'

/*
 * A small, stateless MCP server (Streamable HTTP, JSON responses): initialize, ping,
 * tools/list and tools/call over JSON-RPC 2.0. Every call runs with the key's person and
 * permissions, through the same services as the app.
 */

/** MCP versions this server speaks, newest first; a client asking for another gets the newest. */
export const PROTOCOL_VERSIONS = ['2025-06-18', '2025-03-26', '2024-11-05']
const INSTRUCTIONS = [
  'OpenWard: a hospital ward\'s bed board, patients, drug write-off journal, stock and reports.',
  'Names people typed (rooms, fields, statuses, drugs, patients) are in the ward\'s language, as written; messages follow the language of the key\'s person (get_preferences). Ids are prefixed: pat_ patient, adm_ stay, bed_, rom_ room, drg_ drug, fld_ field, sts_ status, rpt_ report.',
  'To set a ward up: create_room / add_beds (rooms with 0 beds for posts, treatment rooms and the like), then save_layout (from a drawing: measure it; suggest_layout for a first guess); fields via list_templates / apply_template or create_field; statuses via list_statuses.',
  'Reports (report_catalog, run_report) answer most questions in one call: a month of write-offs, stock per drug, stays with their fields, grouped with counts and sums. Save recurring ones (create_report) and run them by id.',
  'Doses given to patients are signed with the PIN of the nurse who gave them, in the app; an agent may prepare them from a list (prepare_writeoffs) for that nurse to sign in «На підпис». Deliveries and counts (receive_delivery, recount_stock) can be sent by a key allowed to: match every drug name with find_drugs first, so one drug is never added twice under another spelling.',
].join(' ')

type Json = string | number | boolean | null | Json[] | { [k: string]: Json }
interface Request { jsonrpc: '2.0'; id?: string | number | null; method: string; params?: Record<string, unknown> }
interface Ctx { db: Db; user: CurrentUser }

const ok = (id: Request['id'], result: unknown) => ({ jsonrpc: '2.0', id: id ?? null, result })
const fail = (id: Request['id'], code: number, message: string, data?: unknown) => ({ jsonrpc: '2.0', id: id ?? null, error: { code, message, ...(data ? { data } : {}) } })

/** The tools this person's key may call: only those its permissions allow are listed or run. */
export const allowed = (user: CurrentUser) => TOOLS.filter((tool) => !tool.can || user.permissions.includes(tool.can))

function describe(tool: Tool) {
  const schema = z.toJSONSchema(tool.input, { io: 'input', unrepresentable: 'any' }) as Record<string, Json>
  delete schema['$schema']
  return {
    name: tool.name, title: tool.title, description: tool.description, inputSchema: { type: 'object', ...schema },
    annotations: { title: tool.title, readOnlyHint: Boolean(tool.readOnly), destructiveHint: false, idempotentHint: Boolean(tool.readOnly), openWorldHint: false },
  }
}

async function call(ctx: Ctx, name: string, args: unknown) {
  const tool = allowed(ctx.user).find((x) => x.name === name)
  if (!tool) return { isError: true, content: [{ type: 'text', text: t('app.errors.noTool', { name }) }] }
  const parsed = tool.input.safeParse(args ?? {})
  if (!parsed.success) {
    const errors = parsed.error.issues.map((i) => ({ field: i.path.join('.') || null, code: i.code, message: i.message }))
    return { isError: true, content: [{ type: 'text', text: JSON.stringify({ errors }, null, 2) }], structuredContent: { errors } }
  }
  try {
    const via = ctx.user.via
    const result = await requestContext.run({ ...currentContext(), ...(via ? { keyId: via.keyId, keyName: via.keyName } : {}) }, () => tool.run(ctx, parsed.data as never))
    // A change that returns nothing still answers, so an agent never mistakes success for a failure.
    const value = result === undefined || result === null ? { ok: true, message: t('common.done') } : result
    const structured = typeof value === 'object' && !Array.isArray(value) ? value : { items: value }
    return { content: [{ type: 'text', text: JSON.stringify(value, null, 2) }], structuredContent: structured }
  } catch (error) {
    if (error instanceof AppError) {
      const errors = error instanceof ValidationError ? error.errors : [{ field: error.field ?? null, code: error.code, message: error.message }]
      return { isError: true, content: [{ type: 'text', text: JSON.stringify({ errors }, null, 2) }], structuredContent: { errors } }
    }
    throw error
  }
}

/**
 * Handle one JSON-RPC message; null for notifications, which get no reply. A tool's own failure
 * (bad input, a refusal) is a result with `isError`, not a JSON-RPC error, so the agent reads why.
 */
export async function handleMessage(ctx: Ctx, msg: Request): Promise<object | null> {
  if (msg?.jsonrpc !== '2.0' || typeof msg.method !== 'string') return fail(msg?.id, -32600, 'Invalid Request')
  const isNotification = msg.id === undefined
  try {
    switch (msg.method) {
      case 'initialize': {
        const asked = String(msg.params?.['protocolVersion'] ?? '')
        return ok(msg.id, {
          protocolVersion: PROTOCOL_VERSIONS.includes(asked) ? asked : PROTOCOL_VERSIONS[0],
          capabilities: { tools: { listChanged: false } },
          serverInfo: { name: 'openward', title: 'OpenWard', version },
          instructions: INSTRUCTIONS,
        })
      }
      case 'ping': return ok(msg.id, {})
      case 'tools/list': return ok(msg.id, { tools: allowed(ctx.user).map(describe) })
      case 'tools/call': return ok(msg.id, await call(ctx, String(msg.params?.['name'] ?? ''), msg.params?.['arguments']))
      default:
        if (isNotification) return null
        return fail(msg.id, -32601, `Method not found: ${msg.method}`)
    }
  } catch (error) {
    console.error('[mcp]', error)
    return fail(msg.id, -32603, t('app.errors.internal'))
  }
}
