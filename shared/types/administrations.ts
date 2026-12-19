export interface WriteOffDrug {
  id: string
  name: string
  /** The drug's list fields (e.g. dosage and form), joined. */
  detail: string
  unit: string
  stock: number
  controlled: boolean
}

export interface WriteOffOptions {
  drugs: WriteOffDrug[]
  /** Drug ids most recently written off for this stay, newest first. */
  recent: string[]
}

export interface JournalRow {
  id: string
  givenAt: string
  recordedAt: string
  patientName: string
  patientShort: string
  historyNo: string
  bed: string
  drug: string
  drugDetail: string
  controlled: boolean
  quantity: number
  unit: string
  signedBy: string
  /** Who gave the dose: one may correct one's own lines for a day. */
  givenById: string
  correctsId: string | null
  reason: string | null
  /** For a correction: the line it corrects (its recorded time and quantity). */
  original: { recordedAt: string; quantity: number } | null
  /** For a line that was corrected: when. Such a line is shown struck through. */
  correctedAt: string | null
  /** Who witnessed a controlled drug. */
  witness: string | null
}
