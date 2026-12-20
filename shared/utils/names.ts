/** "Коваленко О." from surname and first name. */
export function shortName(lastName: string, firstName: string): string {
  return `${lastName} ${firstName.charAt(0)}.`
}

/** "Коваленко Олена" from surname and first name: how the board, the journal and reports name a patient. */
export function fullName(lastName: string, firstName: string): string {
  return `${lastName} ${firstName}`
}

/** Surname and first name, as people appear on cards, lists, the sidebar and reports. */
export const displayName = (name: string) => name.split(/\s+/).slice(0, 2).join(' ')

/** "ОП" from "Петренко Олена", for a picture-less avatar. */
export const initials = (name: string) => name.split(/\s+/).slice(0, 2).map((part) => part.charAt(0)).join('').toUpperCase()
