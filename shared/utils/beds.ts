import type { BedLook } from '../fields/types'
import { t } from '../i18n'
import type { BedState } from '../types/board'

/**
 * "506-1": the short form nurses write, from "Палата 506" and bed 1. The room's number is the
 * first word with a digit in it ("Палата 505 (мама+дитина)" → 505, "Бокс 3А" → 3А); a name
 * without one gives its last word ("Денний стаціонар" → стаціонар).
 */
export function bedCode(roomName: string, number: number): string {
  const words = roomName.trim().split(/\s+/)
  const room = words.find((w) => /\d/.test(w)) ?? words.at(-1) ?? roomName
  return `${room.replace(/^[(«"]+|[)»",.:;]+$/g, '')}-${number}`
}

/** "Палата 506, ліжко 1" ("Палата 506, bed 1" in English: the room's name is as typed). */
export function bedLabel(roomName: string, number: number): string {
  return t('ward.bed.label', { room: roomName, number })
}

/**
 * One place decides how a bed is drawn, so the board, the list, the map and the patient's page agree.
 * @param bed whether the bed is in use, whether a stay is on it, and the look of that stay's status
 * @returns closed, free, or the status's look (plain occupied when the status has none)
 */
export function bedState(bed: { inUse: boolean; occupied?: boolean; look?: BedLook | null }): BedState {
  if (!bed.inUse) return 'closed'
  return bed.look ?? (bed.occupied ? 'occupied' : 'free')
}
