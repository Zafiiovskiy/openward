import { sql } from 'kysely'
import { newId, type AdministrationId, type DrugId, type UserId } from '#shared/ids'
import type { CurrentUser } from '#shared/types/auth'
import { MOVEMENT_KIND, type Batch, type MovementKind, type MovementTerm } from '#shared/types/stock'
import type { Db } from '../db/client'

/*
 * The stock ledger (stock_movements): append-only, so stock is always a sum over it. Every read
 * of stock and every new movement goes through here.
 */

/** A movement as the ledger reads it, oldest first. */
export type LedgerRow = { id: string; drug_id: DrugId; kind: MovementKind; quantity: number; batch: string | null; expires_on: string | null; created_at: string }

/**
 * Every movement in the order it happened (rowid orders those of one transaction).
 * @param drugId one drug's only; every drug's when left out
 */
export async function ledger(db: Db, drugId?: string): Promise<LedgerRow[]> {
  let q = db.selectFrom('stock_movements').select(['id', 'drug_id', 'kind', 'quantity', 'batch', 'expires_on', 'created_at'])
  if (drugId) q = q.where('drug_id', '=', drugId as DrugId)
  return q.orderBy('created_at').orderBy(sql`rowid`).execute()
}

/**
 * Current stock of every drug that has moved: the sum of its ledger.
 * @param drugIds only these drugs
 */
export async function stockByDrug(db: Db, drugIds?: string[]): Promise<Map<string, number>> {
  let q = db.selectFrom('stock_movements').select(['drug_id', (eb) => eb.fn.sum<number>('quantity').as('stock')])
  if (drugIds) q = q.where('drug_id', 'in', drugIds as DrugId[])
  const rows = await q.groupBy('drug_id').execute()
  return new Map(rows.map((r) => [r.drug_id, Number(r.stock)]))
}

/** One drug's current stock; 0 for a drug that never moved. */
export async function stockOf(db: Db, drugId: string): Promise<number> {
  return (await stockByDrug(db, [drugId])).get(drugId) ?? 0
}

/** The sum of some movements: the stock they leave from nothing. */
export const balance = (moves: { quantity: number }[]): number => moves.reduce((sum, m) => sum + m.quantity, 0)

/**
 * Some movements as the month-end equation counts them (MOVEMENT_KIND): received and written off
 * as positive amounts, corrections signed, so opening + received − writtenOff + corrections = closing.
 */
export function termsOf(moves: { kind: MovementKind; quantity: number }[]): Record<MovementTerm, number> {
  const sums: Record<MovementTerm, number> = { received: 0, writtenOff: 0, corrections: 0 }
  for (const m of moves) sums[MOVEMENT_KIND[m.kind].term] += m.quantity
  return { ...sums, writtenOff: -sums.writtenOff }
}

type Move = { kind: MovementKind; quantity: number; batch: string | null; expiresOn: string | null }

/**
 * What is left of each delivery: the movements are replayed in order, and every pack taken
 * comes from the earliest-expiring batch on the shelf at that moment. Returns and recounts
 * that add packs go to the earliest-expiring batch (or "без серії" when there is none).
 */
export function batchesLeft(moves: Move[]): Batch[] {
  const shelf: Batch[] = []
  const byExpiry = () => shelf.sort((a, b) => (a.expiresOn ?? '9999').localeCompare(b.expiresOn ?? '9999'))
  for (const m of moves) {
    if (MOVEMENT_KIND[m.kind].incoming) {
      const same = shelf.find((b) => b.batch === m.batch && b.expiresOn === m.expiresOn)
      if (same) same.left += m.quantity
      else shelf.push({ batch: m.batch, expiresOn: m.expiresOn, left: m.quantity })
      byExpiry()
    } else if (m.quantity < 0) {
      let need = -m.quantity
      for (const b of byExpiry()) {
        const take = Math.min(b.left, need)
        b.left -= take
        need -= take
        if (!need) break
      }
    } else if (m.quantity > 0) {
      const target = byExpiry().find((b) => b.left > 0) ?? shelf[0]
      if (target) target.left += m.quantity
      else shelf.push({ batch: null, expiresOn: null, left: m.quantity })
    }
  }
  return byExpiry().filter((b) => b.left > 0)
}

/** The batches left of a drug's ledger rows. */
export const batchesOf = (rows: Pick<LedgerRow, 'kind' | 'quantity' | 'batch' | 'expires_on'>[]): Batch[] =>
  batchesLeft(rows.map((r) => ({ kind: r.kind, quantity: r.quantity, batch: r.batch, expiresOn: r.expires_on })))

/** A new movement; what it leaves out is empty. */
export interface NewMovement {
  drugId: string
  kind: MovementKind
  quantity: number
  batch?: string | null
  expiresOn?: string | null
  source?: string | null
  document?: string | null
  administrationId?: AdministrationId | null
  fields?: Record<string, unknown>
}

/**
 * Writes movements in the actor's name, all stamped `now`, in one statement (all or none). Pass
 * the transaction when they belong with other rows (a journal line).
 */
export async function insertMovements(trx: Db, actor: Pick<CurrentUser, 'id'>, rows: NewMovement[], now: Date): Promise<void> {
  if (!rows.length) return
  const at = now.toISOString()
  await trx.insertInto('stock_movements').values(rows.map((r) => ({
    id: newId('movement'), drug_id: r.drugId as DrugId, kind: r.kind, quantity: r.quantity, batch: r.batch ?? null, expires_on: r.expiresOn ?? null,
    source: r.source ?? null, document: r.document ?? null, administration_id: r.administrationId ?? null, user_id: actor.id as UserId,
    created_at: at, fields: JSON.stringify(r.fields ?? {}),
  }))).execute()
}
