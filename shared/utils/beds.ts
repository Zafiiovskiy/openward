import { t } from '../i18n'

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
