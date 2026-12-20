/** A drug the write-off dialog offers, with what is left of it. */
export interface WriteOffDrug {
  id: string
  name: string
  /** The drug's list fields (e.g. dosage and form), joined. */
  detail: string
  unit: string
  stock: number
}

/** What the write-off dialog offers for one stay. */
export interface WriteOffOptions {
  drugs: WriteOffDrug[]
  /** Drug ids most recently written off for this stay, newest first. */
  recent: string[]
}

/** A line of the journal of administrations, as the page and its print show it. */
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
  quantity: number
  unit: string
  signedBy: string
  /** Who gave the dose. */
  givenById: string
  correctsId: string | null
  reason: string | null
  /** For a correction: the line it corrects (its recorded time and quantity). */
  original: { recordedAt: string; quantity: number } | null
  /** For a line that was corrected: when. Such a line is shown struck through. */
  correctedAt: string | null
  /** Whether the reader may correct this line now (their own within a day, or anyone's with administrations.correct); a corrected line is final. */
  canCorrect: boolean
}

/** A write-off prepared for signing, as «На підпис» and agents read it. */
export interface WriteOffDraft {
  id: string
  admissionId: string
  drugId: string
  quantity: number
  givenAt: string
  note: string | null
  patient: string
  historyNo: string
  bed: string
  drug: string
  detail: string
  unit: string
  /** The nurse who gave it, when the list said; only they can sign it. */
  givenBy: string | null
  givenByName: string | null
  preparedBy: string
  /** The key's name when an agent prepared it. */
  preparedVia: string | null
  preparedAt: string
  /** Past 72 hours, or the stay has ended: it can only be discarded. */
  stale: boolean
}
