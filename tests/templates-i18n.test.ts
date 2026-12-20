import { afterEach, describe, expect, it } from 'vitest'
import { describeCondition, formatValue, validateFields } from '#shared/fields/engine'
import { DEFAULT_LOCALE, setLocaleSource } from '#shared/i18n'
import { SYSTEM } from '../server/services/audit'
import { listFieldDefs } from '../server/services/fields'
import { listStatuses } from '../server/services/statuses'
import { applyTemplate, templateDetail, templateSummaries } from '../server/services/templates'
import { freshDb } from './helpers'

describe('ward templates in the reader’s language', () => {
  afterEach(() => setLocaleSource(() => DEFAULT_LOCALE))

  it('creates a template’s fields and statuses in English for a ward set up in English, keys unchanged', async () => {
    const db = await freshDb()
    setLocaleSource(() => 'en')
    expect(templateSummaries().find((x) => x.key === 'peds_onco')?.name).toBe('Paediatric oncology and haematology')
    const result = await applyTemplate(db, SYSTEM, 'peds_onco')
    expect(result.message).toMatch(/^Template applied: added \d+ fields and 1 status$/)

    const defs = await listFieldDefs(db, 'admission')
    const diagnosis = defs.find((d) => d.key === 'diagnosis')!
    expect(diagnosis.label).toBe('Diagnosis')
    expect(diagnosis.section).toBe('Treatment')
    expect(diagnosis.options.find((o) => o.value === 'all')?.label).toBe('ALL, acute lymphoblastic leukaemia')
    const weight = defs.find((d) => d.key === 'weight')!
    expect(weight.rules.unit).toBe('kg')
    expect(formatValue(weight, { weight: 27.4 })).toBe('27.4 kg')
    expect((await listStatuses(db)).find((s) => s.key === 'transferred_out')?.label).toBe('Transferred to another hospital')

    // The engine speaks English too, in the fields' own (now English) words.
    expect(describeCondition({ field: 'diagnosis', in: ['all', 'aml'] }, defs)).toBe('Diagnosis: ALL, acute lymphoblastic leukaemia or AML, acute myeloid leukaemia')
    expect(validateFields(defs, { diagnosis: 'all' }).errors.find((e) => e.field === 'fields.protocol')).toMatchObject({ code: 'required_when', message: 'Choose protocol' })
  })

  it('keeps today’s Ukrainian words for a Ukrainian ward', () => {
    const detail = templateDetail('peds_onco')
    expect(detail.name).toBe('Дитяча онкогематологія')
    expect(detail.fields.find((f) => f.key === 'central_line')?.label).toBe('Центральний катетер')
    expect(detail.fields.find((f) => f.key === 'diagnosis')?.section).toBe('Лікування')
  })
})
