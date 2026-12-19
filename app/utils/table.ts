/** A column of <UiDataTable>. `value` gives plain text; a `#cell-<key>` slot overrides it. */
export interface Column<Row> {
  key: string
  label: string
  value?: (row: Row) => string | number | null | undefined
  align?: 'left' | 'right'
  /** CSS width of the column, e.g. '88px' or '30%'. */
  width?: string
  class?: string
  /** Header text for screen readers only (e.g. an actions column). */
  srOnly?: boolean
}

/** Typed helper so a page declares its columns once against its row type. */
export const defineColumns = <Row>(columns: Column<Row>[]): Column<Row>[] => columns
