export interface WriteOffDrug {
  id: string
  name: string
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
  correctsId: string | null
  reason: string | null
}
