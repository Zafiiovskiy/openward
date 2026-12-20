import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Db } from '../server/db/client'
import { DEMO_PASSWORD, seedDemo } from '../server/db/seed'
import { login } from '../server/services/auth'
import { createKey, userForKey } from '../server/services/keys'
import { handleMessage } from '../server/mcp/protocol'
import { TOOLS } from '../server/mcp/tools'
import { NOTE_MAX } from '../shared/schemas/common'
import { freeBeds } from '../server/services/beds'
import { listTemplates, templateDetail } from '../server/services/templates'
import { wardInfo } from '../server/services/ward'
import { freshDb } from './helpers'

type Reply = { result?: Record<string, unknown>; error?: { code: number } }

describe('MCP', () => {
  let db: Db
  let admin: Awaited<ReturnType<typeof login>>['user']
  beforeEach(async () => {
    db = await freshDb()
    await seedDemo(db)
    admin = (await login(db, { login: 'admin', password: DEMO_PASSWORD }, null)).user
  })
  const asKey = async (permissions: Parameters<typeof createKey>[2]['permissions'], patientData = false) =>
    (await userForKey(db, (await createKey(db, admin, { name: 'test', permissions, patientData, expiresInDays: 30 })).token))!
  const rpc = async (user: Awaited<ReturnType<typeof asKey>>, method: string, params?: Record<string, unknown>) =>
    (await handleMessage({ db, user }, { jsonrpc: '2.0', id: 1, method, params })) as Reply

  it('describes every tool with a JSON schema of type object', async () => {
    const user = await asKey(['settings.manage', 'fields.manage', 'beds.view', 'patients.view', 'patients.move', 'patients.edit', 'journal.view', 'administrations.prepare', 'stock.view', 'stock.receive', 'stock.recount', 'drugs.manage', 'reports.run'], true)
    const { result } = await rpc(user, 'tools/list')
    const tools = result!['tools'] as { name: string; inputSchema: { type: string } }[]
    expect(tools.map((t) => t.name).sort()).toEqual(TOOLS.map((t) => t.name).sort())
    expect(tools.every((t) => t.inputSchema.type === 'object')).toBe(true)
  })

  it('negotiates the protocol, answers ping, ignores notifications', async () => {
    const user = await asKey(['settings.manage'])
    expect((await rpc(user, 'initialize', { protocolVersion: '2025-03-26' })).result).toMatchObject({ protocolVersion: '2025-03-26', serverInfo: { name: 'openward' } })
    expect((await rpc(user, 'ping')).result).toEqual({})
    expect(await handleMessage({ db, user }, { jsonrpc: '2.0', method: 'notifications/initialized' })).toBeNull()
    expect((await rpc(user, 'nope')).error?.code).toBe(-32601)
  })

  it('lists only what the key may do; no patient tools without patient data, never PIN-signed actions', async () => {
    const user = await asKey(['settings.manage', 'fields.manage', 'stock.view'])
    const names = ((await rpc(user, 'tools/list')).result!['tools'] as { name: string }[]).map((t) => t.name)
    expect(names).toContain('create_room')
    expect(names).toContain('create_field')
    expect(names).not.toContain('list_patients')
    expect(names.some((n) => /write_off|receive|correct|account|key/.test(n))).toBe(false)
  })

  it('sets a ward up through tools, with structured errors', async () => {
    const user = await asKey(['settings.manage'])
    const made = await rpc(user, 'tools/call', { name: 'create_room', arguments: { name: 'Палата 530', kind: 'ward_room', beds: 2 } })
    expect(made.result).toMatchObject({ structuredContent: { message: 'Палату додано: Палата 530' } })
    const dup = await rpc(user, 'tools/call', { name: 'create_room', arguments: { name: 'Палата 530', beds: 1 } })
    expect(dup.result).toMatchObject({ isError: true, structuredContent: { errors: [{ code: 'name_taken', field: 'name' }] } })
    const bad = await rpc(user, 'tools/call', { name: 'create_room', arguments: { beds: 99 } })
    expect(bad.result).toMatchObject({ isError: true })
    const ward = await rpc(user, 'tools/call', { name: 'get_ward', arguments: {} })
    expect(JSON.stringify(ward.result)).toContain('Палата 530')
    const denied = await rpc(user, 'tools/call', { name: 'list_patients', arguments: {} })
    expect(denied.result).toMatchObject({ isError: true })
  })

  it('changes only what an agent sends, and always answers', async () => {
    const user = await asKey(['fields.manage'])
    const call = async (name: string, args: Record<string, unknown>) => (await rpc(user, 'tools/call', { name, arguments: args })).result!
    const fields = JSON.parse(((await call('list_fields', { object: 'admission' }))['content'] as { text: string }[])[0]!.text) as { id: string; key: string; required: boolean; options: { archived?: boolean }[] }[]
    const pick = fields.find((f) => f.options.length > 1)!
    const before = { required: pick.required, options: pick.options.filter((o) => !o.archived).length }
    const changed = await call('update_field', { id: pick.id, label: 'Нова назва' })
    expect(changed['isError']).toBeUndefined()
    const after = JSON.parse(((await call('list_fields', { object: 'admission' }))['content'] as { text: string }[])[0]!.text) as typeof fields
    const now = after.find((f) => f.id === pick.id)!
    expect({ required: now.required, options: now.options.filter((o) => !o.archived).length }).toEqual(before)
    const archived = await call('archive_field', { id: pick.id, archived: true })
    expect(((archived['content'] as { text?: string }[])[0]!.text ?? '').length).toBeGreaterThan(0)
  })

  it('takes the same input and gives the same reply as the REST route', async () => {
    const user = await asKey(['settings.manage', 'patients.move', 'fields.manage'], true)
    const call = async (name: string, args: Record<string, unknown>) => (await rpc(user, 'tools/call', { name, arguments: args })).result!
    const bed = (await freeBeds(db))[0]!
    expect(await call('set_bed_in_use', { id: bed.id, inUse: false, reason: 'x'.repeat(NOTE_MAX + 1) })).toMatchObject({ isError: true, structuredContent: { errors: [{ field: 'reason' }] } })
    expect(await call('list_templates', {})).toMatchObject({ structuredContent: { items: listTemplates({ full: false }) } })
    expect(await call('list_templates', { full: true })).toMatchObject({ structuredContent: { items: listTemplates({ full: true }) } })
    expect(await call('get_template', { key: 'base' })).toMatchObject({ structuredContent: templateDetail('base') })
    expect(await call('apply_template', { template: '' })).toMatchObject({ isError: true })
    expect(await call('get_ward_info', {})).toMatchObject({ structuredContent: await wardInfo(db) })
    vi.stubGlobal('useRuntimeConfig', () => ({ dataDir: '/nonexistent' }))
    expect(await call('get_backup_status', {})).toMatchObject({ structuredContent: { configured: false, counts: { patients: expect.any(Number) } } })
    vi.unstubAllGlobals()
  })

  it('gives patients’ field values as people read them, next to the raw ones', async () => {
    const user = await asKey(['patients.view'], true)
    const r = (await rpc(user, 'tools/call', { name: 'list_patients', arguments: {} })).result!
    const rows = JSON.parse((r['content'] as { text: string }[])[0]!.text) as { stayFields: Record<string, unknown>; stayFieldsText: Record<string, string>; fieldsText: Record<string, string> }[]
    const withDiagnosis = rows.find((p) => typeof p.stayFields['diagnosis'] === 'string')!
    expect(withDiagnosis.stayFieldsText['diagnosis']).not.toBe(withDiagnosis.stayFields['diagnosis'])
    expect(rows.some((p) => /рок|рік/.test(p.fieldsText['age'] ?? ''))).toBe(true)
  })
})

describe('MCP docs', () => {
  it('lists every tool in docs/MCP.md', async () => {
    const { readFileSync } = await import('node:fs')
    const doc = readFileSync(new URL('../docs/MCP.md', import.meta.url), 'utf8')
    for (const t of TOOLS) expect(doc, t.name).toContain(`\`${t.name}\``)
  })
})
