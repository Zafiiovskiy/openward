import { beforeEach, describe, expect, it } from 'vitest'
import type { Db } from '../server/db/client'
import { DEMO_PASSWORD, seedDemo } from '../server/db/seed'
import { login } from '../server/services/auth'
import { onChange, publish, type Change } from '../server/services/events'
import { listStations, registerStation, requireStation, revokeStation, stationForToken } from '../server/services/stations'
import { freshDb } from './helpers'

describe('station computers', () => {
  let db: Db
  let admin: Awaited<ReturnType<typeof login>>['user']
  beforeEach(async () => {
    db = await freshDb()
    await seedDemo(db)
    admin = (await login(db, { login: 'admin', password: DEMO_PASSWORD }, null)).user
  })

  it('knows a station by its browser’s key until it is revoked', async () => {
    const { id, token } = await registerStation(db, admin, 'Пост медсестри')
    expect(await stationForToken(db, token)).toEqual({ id, name: 'Пост медсестри' })
    expect(await stationForToken(db, 'not-a-key')).toBeNull()
    expect((await listStations(db, id))[0]).toMatchObject({ name: 'Пост медсестри', current: true, revoked: false, createdBy: admin.name })
    expect((await listStations(db, id))[0]?.lastSeenAt).not.toBeNull()
    await revokeStation(db, admin, id)
    expect(await stationForToken(db, token)).toBeNull()
    await expect(requireStation(db, token)).rejects.toMatchObject({ code: 'not_station', status: 403 })
  })

  it('stores only the hash of the key', async () => {
    const { token } = await registerStation(db, admin, 'Пост')
    const row = await db.selectFrom('stations').select('token_hash').executeTakeFirstOrThrow()
    expect(row.token_hash).not.toContain(token)
    expect(row.token_hash).toMatch(/^[0-9a-f]{64}$/)
  })
})

describe('live updates', () => {
  it('passes changes on, but not sign-ins', () => {
    const seen: Change[] = []
    const off = onChange((c) => seen.push(c))
    publish({ object: 'patient', action: 'admit' })
    publish({ object: 'user', action: 'login' })
    off()
    publish({ object: 'drug', action: 'receive' })
    expect(seen).toEqual([{ object: 'patient', action: 'admit' }])
  })
})
