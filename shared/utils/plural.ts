/** Ukrainian plural form for a count: 1 ампулу, 2 ампули, 5 ампул. */
export function pluralUk(count: number, forms: readonly [one: string, few: string, many: string]): string {
  const n = Math.abs(count) % 100
  const last = n % 10
  if (n > 10 && n < 20) return forms[2]
  if (last === 1) return forms[0]
  if (last >= 2 && last <= 4) return forms[1]
  return forms[2]
}

/** Word forms for the units drugs are counted in, as written after "Списати N …". */
const UNIT_FORMS: Record<string, readonly [string, string, string]> = {
  'амп.': ['ампулу', 'ампули', 'ампул'],
  'фл.': ['флакон', 'флакони', 'флаконів'],
  'табл.': ['таблетку', 'таблетки', 'таблеток'],
  'капс.': ['капсулу', 'капсули', 'капсул'],
  'шпр.': ['шприц', 'шприци', 'шприців'],
  'пак.': ['пакет', 'пакети', 'пакетів'],
}

/** Units a drug can be counted in. */
export const UNITS = Object.keys(UNIT_FORMS)

/** "2 ампули" for unit "амп."; units without known forms stay abbreviated: "2 мл". */
export function quantityText(count: number, unit: string): string {
  const forms = UNIT_FORMS[unit]
  return `${count} ${forms ? pluralUk(count, forms) : unit}`
}
