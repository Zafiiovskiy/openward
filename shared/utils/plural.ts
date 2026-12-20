import { t } from '../i18n'

/** The units drugs are counted in, as stored (the Ukrainian abbreviation), and their messages. */
const UNIT_KEYS = {
  'амп.': 'ampoule',
  'фл.': 'vial',
  'табл.': 'tablet',
  'капс.': 'capsule',
  'шпр.': 'syringe',
  'пак.': 'bag',
} as const
type UnitKey = (typeof UNIT_KEYS)[keyof typeof UNIT_KEYS]
const unitKey = (unit: string): UnitKey | undefined => UNIT_KEYS[unit as keyof typeof UNIT_KEYS]

/** Units a drug can be counted in (stored values). */
export const UNITS = Object.keys(UNIT_KEYS)

/** A stored unit in the reader's language: "амп." or "amp."; unknown units ("мл") stay as written. */
export function unitText(unit: string): string {
  const key = unitKey(unit)
  return key ? t(`common.units.${key}.short`) : unit
}

/**
 * "2 амп." ("2 amp."): a count with its unit abbreviated, for tables, totals and what is left.
 * @param unit the stored unit
 */
export const shortQuantity = (count: number, unit: string): string => `${count} ${unitText(unit)}`

/** "2 ампули" (or "2 ampoules") for unit "амп."; units without known forms stay abbreviated: "2 мл". */
export function quantityText(count: number, unit: string): string {
  const key = unitKey(unit)
  return key ? t(`common.units.${key}.count`, { count }) : `${count} ${unit}`
}
