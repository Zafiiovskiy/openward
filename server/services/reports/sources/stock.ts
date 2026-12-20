import { t } from '#shared/i18n'
import type { FieldValues } from '#shared/fields/types'
import { periodEdge } from '#shared/utils/reports'
import { readFields } from '../../fields'
import { balance, ledger, termsOf } from '../../ledger'
import { col, defineSource, fieldColumns, groupText } from '../columns'

interface StockRow { drug: string; unit: string; drugFields: FieldValues; opening: number; received: number; writtenOff: number; corrections: number; closing: number }

/** Stock movement: one row per drug that had stock or movement, from opening to closing. */
export const stock = defineSource<StockRow>({
  about: 'one row per drug, opening, received, written off, corrections, closing',
  defaultColumns: ['drug.name', 'drug.unit', 'stock.opening', 'stock.received', 'stock.writtenOff', 'stock.closing'],

  async rows(db, { start, end }) {
    const [drugs, moves] = await Promise.all([
      db.selectFrom('drugs').selectAll().orderBy('name').execute(),
      ledger(db),
    ])
    return drugs.map((d) => {
      const own = moves.filter((m) => m.drug_id === d.id)
      const opening = balance(own.filter((m) => m.created_at < start))
      const { received, writtenOff, corrections } = termsOf(own.filter((m) => m.created_at >= start && m.created_at < end))
      return { drug: d.name, unit: d.unit, drugFields: readFields(d.fields), opening, received, writtenOff, corrections, closing: opening + received - writtenOff + corrections }
    }).filter((r) => r.opening || r.received || r.writtenOff || r.corrections || r.closing)
  },

  columns: (ctx) => {
    const p = ctx.period
    // "На 01.12" once a period is chosen; "На початок" and "На кінець" in the catalog.
    const at = (edge: 'from' | 'to', before: 'opening' | 'closing') => (p ? t('reports.columns.stock.at', { date: periodEdge(p, edge) }) : t(`reports.columns.stock.${before}`))
    const n = (key: keyof StockRow, label: string) => col<StockRow>({ key: `stock.${key}`, label, group: groupText('movement'), kind: 'number', summable: key !== 'opening' && key !== 'closing', raw: (r) => r[key], cell: (r) => r[key] as number })
    return [
      col<StockRow>({ key: 'drug.name', label: t('reports.columns.drug.name'), group: groupText('drug'), kind: 'text', raw: (r) => r.drug, cell: (r) => r.drug }),
      col<StockRow>({ key: 'drug.unit', label: t('reports.columns.drug.unit'), group: groupText('drug'), kind: 'text', raw: (r) => r.unit, cell: (r) => r.unit }),
      ...fieldColumns<StockRow>(ctx, 'drug', (r) => r.drugFields),
      n('opening', at('from', 'opening')),
      n('received', t('reports.columns.stock.received')),
      n('writtenOff', t('reports.columns.stock.writtenOff')),
      n('corrections', t('reports.columns.stock.corrections')),
      n('closing', at('to', 'closing')),
    ]
  },
})
