/** A station as Settings › Пости lists it. */
export interface StationRow {
  id: string
  name: string
  createdBy: string
  createdAt: string
  lastSeenAt: string | null
  revoked: boolean
  /** The browser asking is this station. */
  current: boolean
}

/** What a browser knows about itself before anyone signs in. */
export interface ThisStation { id: string; name: string }
