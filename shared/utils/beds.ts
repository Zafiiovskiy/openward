import { t } from '../i18n'

/** "506-1": the short form nurses write, from "Палата 506" and bed 1. */
export function bedCode(roomName: string, number: number): string {
  return `${roomName.split(' ').pop() ?? roomName}-${number}`
}

/** "Палата 506, ліжко 1" ("Палата 506, bed 1" in English: the room's name is as typed). */
export function bedLabel(roomName: string, number: number): string {
  return t('ward.bed.label', { room: roomName, number })
}
