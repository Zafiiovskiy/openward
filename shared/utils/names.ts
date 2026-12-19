/** "Коваленко О." from surname and first name. */
export function shortName(lastName: string, firstName: string): string {
  return `${lastName} ${firstName.charAt(0)}.`
}

export function fullName(lastName: string, firstName: string): string {
  return `${lastName} ${firstName}`
}
