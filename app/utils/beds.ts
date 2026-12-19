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

/** A patient's state: a bed state while on the ward, or gone home. */
export type PatientState = BedState | 'out'
export const PATIENT_STATE_LABEL: Record<PatientState, string> = { ...BED_STATE_LABEL, out: 'виписано' }
export const PATIENT_STATE_TONE: Record<PatientState, Tone> = { ...BED_STATE_TONE, out: 'neutral' }
