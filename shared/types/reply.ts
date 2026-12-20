/** What every write replies: a sentence in the reader's language saying what was done. */
export interface Reply { message: string }

/** A write's reply with what was saved: `Saved<{ id: string }>`. */
export type Saved<T> = Reply & T
