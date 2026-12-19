import { beforeEach, describe, expect, it } from 'vitest'
import { localDate } from '#shared/utils/dates'
import { migrate, openDb, type Db } from '../server/db/client'
import { seedDemo } from '../server/db/seed'
import { bedState, getBoard } from '../server/services/board'

let db: Db
beforeEach(async () => {
  db = openDb(':memory:')
  await migrate(db)
})

describe('bedState', () => {
  const today = '2026-12-19'
  const base = { inUse: true, hasAdmission: true, isolation: false, plannedDischargeOn: null }
  it('reads each state from the bed and its stay', () => {
    expect(bedState({ ...base, inUse: false }, today)).toBe('closed')
    expect(bedState({ ...base, hasAdmission: false }, today)).toBe('free')
    expect(bedState({ ...base, isolation: true }, today)).toBe('isolation')
    expect(bedState({ ...base, plannedDischargeOn: today }, today)).toBe('leaving')
    expect(bedState(base, today)).toBe('occupied')
  })
})

describe('getBoard', () => {
  it('returns rooms, beds and occupancy for the demo ward', async () => {
    const now = new Date()
    await seedDemo(db, now)
    const board = await getBoard(db, localDate(now))
    expect(board.rooms).toHaveLength(9)
    expect(board.rooms.flatMap((r) => r.beds)).toHaveLength(23)
    expect(board.taken).toBe(18)
    expect(board.open).toBe(22)
    const states = board.rooms.flatMap((r) => r.beds.map((b) => b.state))
    expect(states.filter((s) => s === 'leaving')).toHaveLength(2)
    expect(states.filter((s) => s === 'isolation')).toHaveLength(1)
    expect(states.filter((s) => s === 'closed')).toHaveLength(1)
  })
})

describe('journal', () => {
  it('refuses to edit or delete stock movements', async () => {
    await seedDemo(db)
    await expect(db.updateTable('stock_movements').set({ quantity: 0 }).execute()).rejects.toThrow(/append-only/)
    await expect(db.deleteFrom('stock_movements').execute()).rejects.toThrow(/append-only/)
  })
})
