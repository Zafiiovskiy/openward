import { beforeEach, describe, expect, it } from 'vitest'
import { migrate, openDb, type Db } from '../server/db/client'
import { seedDemo } from '../server/db/seed'
import { getBoard } from '../server/services/board'
import { getPatient } from '../server/services/patients'
import { bedState } from '../shared/utils/beds'

let db: Db
beforeEach(async () => {
  db = openDb(':memory:')
  await migrate(db)
})

describe('bedState', () => {
  it('draws closed and free from the bed, the rest from the stay status', () => {
    expect(bedState({ inUse: false, look: 'occupied' })).toBe('closed')
    expect(bedState({ inUse: true, look: null })).toBe('free')
    expect(bedState({ inUse: true, look: 'isolation' })).toBe('isolation')
    expect(bedState({ inUse: true, occupied: true, look: null })).toBe('occupied')
    expect(bedState({ inUse: true, look: 'leaving' })).toBe('leaving')
  })
})

describe('getBoard', () => {
  it('returns rooms, beds and occupancy for the demo ward', async () => {
    const now = new Date()
    await seedDemo(db, now)
    const board = await getBoard(db)
    expect(board.rooms).toHaveLength(9)
    expect(board.rooms.flatMap((r) => r.beds)).toHaveLength(23)
    expect(board.taken).toBe(18)
    expect(board.open).toBe(22)
    const states = board.rooms.flatMap((r) => r.beds.map((b) => b.state))
    expect(states.filter((s) => s === 'leaving')).toHaveLength(2)
    expect(states.filter((s) => s === 'isolation')).toHaveLength(1)
    expect(states.filter((s) => s === 'closed')).toHaveLength(1)
    const isolated = board.rooms.flatMap((r) => r.beds).find((b) => b.state === 'isolation')
    expect(isolated?.status).toMatchObject({ key: 'isolation', label: 'Ізоляція' })
  })

  it('gives each stay the same next statuses as the patient\'s page, and none to an empty bed', async () => {
    await seedDemo(db, new Date())
    const beds = (await getBoard(db)).rooms.flatMap((r) => r.beds)
    for (const bed of beds.filter((b) => b.patient)) expect(bed.next).toEqual((await getPatient(db, bed.patient!.id)).stay?.next)
    expect(beds.find((b) => b.patient)?.next.length).toBeGreaterThan(0)
    expect(beds.filter((b) => !b.patient).every((b) => b.next.length === 0)).toBe(true)
  })
})

describe('journal', () => {
  it('refuses to edit or delete stock movements', async () => {
    await seedDemo(db)
    await expect(db.updateTable('stock_movements').set({ quantity: 0 }).execute()).rejects.toThrow(/append-only/)
    await expect(db.deleteFrom('stock_movements').execute()).rejects.toThrow(/append-only/)
  })
})
