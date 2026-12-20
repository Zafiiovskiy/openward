import { t, type MessageKey } from '#shared/i18n'
import type { StatusTone } from '#shared/fields/types'
import type { BedState, BoardBed } from '#shared/types/board'

/** Words shown next to a bed; colour alone never carries the state. Translate with `t` where shown. */
export const BED_STATE_KEY: Record<BedState, MessageKey> = {
  occupied: 'ward.bedStates.occupied',
  isolation: 'ward.bedStates.isolation',
  leaving: 'ward.bedStates.leaving',
  free: 'ward.bedStates.free',
  closed: 'ward.bedStates.closed',
}

/** A bed's state in the reader's language: "вільне", "free". */
export const bedStateText = (state: BedState) => t(BED_STATE_KEY[state])

/** The same words by state, read when shown (each property translates as it is read). */
export const BED_STATE_LABEL: Readonly<Record<BedState, string>> = {
  get occupied() { return bedStateText('occupied') },
  get isolation() { return bedStateText('isolation') },
  get leaving() { return bedStateText('leaving') },
  get free() { return bedStateText('free') },
  get closed() { return bedStateText('closed') },
}

/** What a bed's button says to a screen reader: "Палата 5, ліжко 2, Вигаданий Т., історія 123, ізоляція". */
export function bedAriaLabel(roomName: string, bed: Pick<BoardBed, 'number' | 'state' | 'patient' | 'status'>): string {
  const who = bed.patient ? t('ward.bed.patient', { name: bed.patient.shortName, historyNo: bed.patient.historyNo }) : bedStateText(bed.state)
  const note = bed.status && !bed.status.initial ? `, ${bed.status.label.toLowerCase()}` : ''
  return `${t('ward.bed.label', { room: roomName, number: bed.number })}, ${who}${note}`
}

/** The UiBadge tone for a bed state's words; only the states that need attention get a colour. */
export const BED_STATE_TONE: Record<BedState, StatusTone> = {
  occupied: 'neutral',
  isolation: 'marigold',
  leaving: 'ballpoint',
  free: 'neutral',
  closed: 'neutral',
}

/** Text colour for a status's words, by its tone. */
export const TONE_TEXT: Record<StatusTone, string> = { neutral: 'text-muted', ballpoint: 'text-bp', marigold: 'text-mari-ink', danger: 'text-danger' }
