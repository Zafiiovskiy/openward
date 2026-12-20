import { t } from '../i18n'

/** Ukrainian plural form for a count: 1 ампулу, 2 ампули, 5 ампул. Prefer `t` with a `plural` message. */
export function pluralUk(count: number, forms: readonly [one: string, few: string, many: string]): string {
  const n = Math.abs(count) % 100
  const last = n % 10
  if (n > 10 && n < 20) return forms[2]
  if (last === 1) return forms[0]
  if (last >= 2 && last <= 4) return forms[1]
  return forms[2]
}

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

/** "2 ампули" (or "2 ampoules") for unit "амп."; units without known forms stay abbreviated: "2 мл". */
export function quantityText(count: number, unit: string): string {
  const key = unitKey(unit)
  return key ? t(`common.units.${key}.count`, { count }) : `${count} ${unit}`
}
