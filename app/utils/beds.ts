import type { BedState } from '#shared/types/board'

/** Words shown next to a bed; colour alone never carries the state. */
export const BED_STATE_LABEL: Record<BedState, string> = {
  occupied: 'на лікуванні',
  isolation: 'ізоляція',
  leaving: 'виписка сьогодні',
  free: 'вільне',
  closed: 'не використовується',
}

export type Tone = 'neutral' | 'ballpoint' | 'marigold' | 'danger'

export const BED_STATE_TONE: Record<BedState, Tone> = {
  occupied: 'neutral',
  isolation: 'marigold',
  leaving: 'ballpoint',
  free: 'neutral',
  closed: 'neutral',
}

/** Text colour for a status's words, by its tone. */
export const TONE_TEXT: Record<Tone, string> = { neutral: 'text-muted', ballpoint: 'text-bp', marigold: 'text-mari-ink', danger: 'text-danger' }
