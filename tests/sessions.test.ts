import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { UserId } from '#shared/ids'
import type { Db } from '../server/db/client'
import { DEMO_PASSWORD, seedDemo } from '../server/db/seed'
import { login } from '../server/services/auth'
import { createKey } from '../server/services/keys'
import { userForSession } from '../server/services/sessions'
import { setSecurity } from '../server/services/settings'
import { stationUsers } from '../server/services/users'
import { BAD_JSON, call, fakeEvent, stubNitro, type FakeEvent } from './http'
import { freshDb } from './helpers'

const holder = vi.hoisted(() => ({ db: undefined as unknown as Db }))
vi.mock('../server/utils/db', () => ({ useDb: () => holder.db }))

const APP = { 'x-openward-client': 'app' }
const bearer = (token: string) => ({ authorization: `Bearer ${token}` })
type Reply = { user?: { id: string; login: string }; token?: string; expiresAt?: string; message?: string; errors?: { field: string | null; code: string }[] }
const send = async (path: string, init: Parameters<typeof fakeEvent>[0] = {}): Promise<{ reply: Reply; event: FakeEvent }> => {
  const event = fakeEvent(init)
  return { reply: (await call(path, event)) as Reply, event }
}
const signInApp = async (loginName = 'petrenko.o') => {
  const { reply } = await send('auth/login.post', { method: 'POST', headers: APP, body: { login: loginName, password: DEMO_PASSWORD } })
  return reply.token!
}

beforeAll(async () => { await stubNitro(() => holder.db) })
beforeEach(async () => {
  holder.db = await freshDb()
  await seedDemo(holder.db, new Date(), { history: false })
})

describe('an app signs in with a token instead of a cookie', () => {
  it('gives the token in the body only when the app asks for it', async () => {
    const web = await send('auth/login.post', { method: 'POST', body: { login: 'petrenko.o', password: DEMO_PASSWORD } })
    expect(web.reply.token).toBeUndefined()
    expect(web.event.setCookies['ow_session']).toMatch(/^ows_/)

    const app = await send('auth/login.post', { method: 'POST', headers: APP, body: { login: 'petrenko.o', password: DEMO_PASSWORD } })
    expect(app.reply.token).toMatch(/^ows_/)
    expect(Date.parse(app.reply.expiresAt!)).toBeGreaterThan(Date.now())
    expect(app.event.setCookies).toEqual({})
  })

  it('reads the Bearer session with the cookie’s rules: a locked one is refused until a PIN unlocks it', async () => {
    const token = await signInApp()
    expect((await send('auth/me.get', { headers: bearer(token) })).reply.user?.login).toBe('petrenko.o')
    expect((await send('account/sessions/index.get', { headers: bearer(token) })).event.status).toBeUndefined()

    await send('auth/lock.post', { method: 'POST', headers: bearer(token) })
    const locked = await send('account/sessions/index.get', { headers: bearer(token) })
    expect(locked.event.status).toBe(401)
    expect(locked.reply.errors?.[0]?.code).toBe('locked')

    const nurse = (await stationUsers(holder.db)).find((p) => p.name.startsWith('Петренко'))!
    const unlocked = await send('auth/switch.post', { method: 'POST', headers: { ...APP, ...bearer(token) }, body: { userId: nurse.id, pin: '1234' } })
    expect(unlocked.reply.token).toMatch(/^ows_/)
    expect(await userForSession(holder.db, token)).toBeNull()
    expect((await send('account/sessions/index.get', { headers: bearer(unlocked.reply.token!) })).event.status).toBeUndefined()
  })

  it('locks a Bearer session left idle like a browser’s', async () => {
    const admin = (await login(holder.db, { login: 'admin', password: DEMO_PASSWORD })).user
    await setSecurity(holder.db, admin, { lockAfterMinutes: 10, pinLength: 4 })
    const token = await signInApp()
    expect((await userForSession(holder.db, token, new Date(Date.now() + 11 * 60_000)))?.locked).toBe(true)
  })

  it('never lets an API key act as a person, nor a session reach MCP', async () => {
    const admin = (await login(holder.db, { login: 'admin', password: DEMO_PASSWORD })).user
    const { token: key } = await createKey(holder.db, admin, { name: 'Скрипт', permissions: ['stock.view'], patientData: false, expiresInDays: null })
    for (const path of ['auth/pin.post', 'account/sessions/index.get']) {
      const { reply, event } = await send(path, { method: 'POST', headers: bearer(key), body: { pin: '9999', currentPin: '1234' } })
      expect(event.status).toBe(403)
      expect(reply.errors?.[0]?.code).toBe('person_only')
    }
    const session = await signInApp()
    const { keyUser } = await import('../server/utils/api')
    await expect(keyUser(fakeEvent({ headers: bearer(session) }) as never, holder.db)).rejects.toMatchObject({ code: 'invalid_key' })
  })
})

describe('my devices', () => {
  it('lists this person’s sessions and ends one without touching the others', async () => {
    const phone = await signInApp()
    const laptop = await signInApp()
    const other = await signInApp('humeniuk.t')
    const { reply } = await send('account/sessions/index.get', { headers: bearer(laptop) })
    const devices = reply as unknown as { id: string; current: boolean; client: string }[]
    expect(devices).toHaveLength(2)
    expect(devices.filter((d) => d.current)).toHaveLength(1)
    expect(devices.every((d) => d.client === 'app')).toBe(true)

    const phoneId = devices.find((d) => !d.current)!.id
    const someoneElses = await send('account/sessions/[id].delete', { method: 'DELETE', headers: bearer(other), params: { id: phoneId } })
    expect(someoneElses.event.status).toBe(404)

    expect((await send('account/sessions/[id].delete', { method: 'DELETE', headers: bearer(laptop), params: { id: phoneId } })).reply.message).toBeTruthy()
    expect(await userForSession(holder.db, phone)).toBeNull()
    expect(await userForSession(holder.db, laptop)).not.toBeNull()
  })
})

describe('changing a PIN', () => {
  it('asks for the current PIN, and wrong ones count like any other', async () => {
    const token = await signInApp()
    const wrong = await send('auth/pin.post', { method: 'POST', headers: bearer(token), body: { pin: '9876', currentPin: '0000' } })
    expect(wrong.event.status).toBe(401)
    expect(wrong.reply.errors?.[0]).toMatchObject({ field: 'currentPin', code: 'invalid_pin' })
    expect((await send('auth/pin.post', { method: 'POST', headers: bearer(token), body: { pin: '9876' } })).reply.errors?.[0]?.field).toBe('currentPin')
    expect((await send('auth/pin.post', { method: 'POST', headers: bearer(token), body: { pin: '9876', currentPin: '1234' } })).reply.message).toBeTruthy()
  })

  it('sets a first PIN without one', async () => {
    const id = (await holder.db.selectFrom('users').select('id').where('login', '=', 'petrenko.o').executeTakeFirstOrThrow()).id as UserId
    await holder.db.updateTable('users').set({ pin_hash: null }).where('id', '=', id).execute()
    const token = await signInApp()
    expect((await send('auth/pin.post', { method: 'POST', headers: bearer(token), body: { pin: '9876' } })).reply.message).toBeTruthy()
  })
})

describe('one error body for every failure', () => {
  it('answers a body that isn’t JSON with 400 bad_json', async () => {
    const { reply, event } = await send('auth/login.post', { method: 'POST', body: BAD_JSON })
    expect(event.status).toBe(400)
    expect(reply).toEqual({ errors: [{ field: null, code: 'bad_json', message: expect.any(String) }] })
  })

  it('answers an unknown /api path with 404 not_found', async () => {
    const plugin = (await import('../server/plugins/api-not-found')).default as unknown as (app: { router: { use: (path: string, handler: (e: FakeEvent) => Promise<unknown>) => void } }) => void
    let handler: ((e: FakeEvent) => Promise<unknown>) | undefined
    plugin({ router: { use: (path, h) => { expect(path).toBe('/api/**'); handler = h } } })
    const event = fakeEvent()
    expect(await handler!(event)).toMatchObject({ errors: [{ field: null, code: 'not_found' }] })
    expect(event.status).toBe(404)
  })

  it('says when to try again after too many wrong passwords', async () => {
    for (let i = 0; i < 5; i++) await send('auth/login.post', { method: 'POST', body: { login: 'shevchuk.l', password: 'wrong-one' } })
    const { reply, event } = await send('auth/login.post', { method: 'POST', body: { login: 'shevchuk.l', password: DEMO_PASSWORD } })
    expect(event.status).toBe(429)
    expect(reply.errors?.[0]?.code).toBe('too_many_attempts')
    expect(event.responseHeaders['retry-after']).toBeGreaterThan(0)
  })

  it('limits wrong passwords from one address whatever the login', async () => {
    for (let i = 0; i < 20; i++) await login(holder.db, { login: `nobody${i}`, password: 'x' }, { ip: '10.9.9.9' }).catch(() => {})
    await expect(login(holder.db, { login: 'hnatyshyn.r', password: DEMO_PASSWORD }, { ip: '10.9.9.9' })).rejects.toMatchObject({ code: 'too_many_attempts' })
    expect((await login(holder.db, { login: 'hnatyshyn.r', password: DEMO_PASSWORD }, { ip: '10.9.9.10' })).user.login).toBe('hnatyshyn.r')
  })
})
