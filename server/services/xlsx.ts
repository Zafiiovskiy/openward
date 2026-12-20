import { strToU8, zipSync } from 'fflate'
import type { ReportResult } from '#shared/types/reports'
import { intlLocale, t } from '#shared/i18n'
import { formatDay, formatPeriod } from '#shared/utils/dates'

/**
 * A minimal .xlsx (Office Open XML) with one sheet: title, period, a bold header and the rows.
 * Numbers stay numbers so sums work in Excel; dates are written as text in the reader's order
 * (19.12.2026 in Ukrainian, 19/12/2026 in English), and every word is in the reader's language.
 */
const esc = (s: string) => s.replace(/[<>&"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' })[c]!)
const colName = (i: number) => { let n = i + 1, s = ''; while (n) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26) } return s }
const pad = (n: number) => String(n).padStart(2, '0')
const sep = () => (intlLocale() === 'en-GB' ? '/' : '.')
const when = (iso: string) => { const d = new Date(iso); return `${pad(d.getDate())}${sep()}${pad(d.getMonth() + 1)}${sep()}${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}` }

export function reportToXlsx(r: ReportResult): Uint8Array {
  const text = (ref: string, v: string, style = 0) => `<c r="${ref}" t="inlineStr"${style ? ` s="${style}"` : ''}><is><t xml:space="preserve">${esc(v)}</t></is></c>`
  const num = (ref: string, v: number, style = 0) => `<c r="${ref}"${style ? ` s="${style}"` : ''}><v>${v}</v></c>`
  const lines: string[] = []
  lines.push(`<row r="1">${text('A1', r.name, 1)}</row>`)
  lines.push(`<row r="2">${text('A2', t('reports.excel.info', { period: formatPeriod(r.from, r.to, r.fromTime, r.toTime), rows: t('reports.rows', { count: r.rows.length }), when: when(r.generatedAt) }))}</row>`)
  lines.push(`<row r="4">${r.columns.map((c, i) => text(`${colName(i)}4`, c.label, 1)).join('')}</row>`)
  r.rows.forEach((row, ri) => {
    const n = ri + 5
    lines.push(`<row r="${n}">${r.columns.map((c, i) => {
      const v = row[c.key]
      const ref = `${colName(i)}${n}`
      if (v === null || v === undefined) return ''
      if (typeof v === 'number') return num(ref, v)
      if (c.kind === 'datetime') return text(ref, when(v))
      if (c.kind === 'date') return text(ref, formatDay(v))
      return text(ref, v)
    }).join('')}</row>`)
  })
  if (Object.keys(r.totals).length) {
    const n = r.rows.length + 5
    lines.push(`<row r="${n}">${r.columns.map((c, i) => (i === 0 ? text(`A${n}`, t('reports.excel.total'), 1) : c.key in r.totals ? num(`${colName(i)}${n}`, r.totals[c.key]!, 1) : '')).join('')}</row>`)
  }
  const widths = r.columns.map((c, i) => `<col min="${i + 1}" max="${i + 1}" width="${c.kind === 'number' ? 12 : c.kind === 'datetime' ? 18 : 28}" customWidth="1"/>`).join('')
  const sheet = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><cols>${widths}</cols><sheetData>${lines.join('')}</sheetData></worksheet>`
  const files = {
    '[Content_Types].xml': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`,
    '_rels/.rels': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    'xl/workbook.xml': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="${esc(t('reports.excel.sheet'))}" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`,
    'xl/styles.xml': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="2"><xf fontId="0" xfId="0"/><xf fontId="1" xfId="0" applyFont="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`,
    'xl/worksheets/sheet1.xml': sheet,
  }
  return zipSync(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, strToU8(v)])))
}
