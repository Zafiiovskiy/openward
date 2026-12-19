/** "506-1": the short form nurses write, from "Палата 506" and bed 1. */
export function bedCode(roomName: string, number: number): string {
  return `${roomName.split(' ').pop() ?? roomName}-${number}`
}

/** "Палата 506, ліжко 1". */
export function bedLabel(roomName: string, number: number): string {
  return `${roomName}, ліжко ${number}`
}
