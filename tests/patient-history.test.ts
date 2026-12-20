import { describe, expect, it } from 'vitest'
import type { FieldDef } from '#shared/fields/types'
import type { FieldDefId } from '#shared/ids'
import { describeEntry, fieldChanges, stayEvents, type HistoryStay, type HistoryTransfer, type PatientAudit } from '../server/services/patientHistory'

const patronymic: FieldDef = {
  id: 'f1' as FieldDefId, object: 'patient', key: 'patronymic', label: 'По батькові', help: null, type: 'text', options: [], rules: {},
  required: false, requiredWhen: null, visibleWhen: null, compute: null, section: 'Основне', sort: 0, showInList: false, askOnAdmit: true, personal: true, archived: false,
}
const label = (id: string) => ({ a: 'Палата 1, ліжко 1', b: 'Палата 2, ліжко 1' })[id] ?? 'ліжко'

describe('patient history', () => {
  it('keeps only the values that changed, a missing one as null', () => {
    expect(fieldChanges('fields', { weight: 27.9, height: 120 }, { weight: 27.4, height: 120, note: 'x' })).toEqual([
      { field: 'fields.weight', from: 27.9, to: 27.4 },
      { field: 'fields.note', from: null, to: 'x' },
    ])
  })

  it('words a change by the clinic’s field label, old column names included', () => {
    const lines = describeEntry({ action: 'update', data: { changes: [{ field: 'patronymic', from: null, to: 'Петрович' }, { field: 'firstName', from: 'Ян', to: 'Іван' }] } }, [patronymic])
    expect(lines).toEqual(['По батькові: — → Петрович', 'Ім’я: Ян → Іван'])
  })

  it('tells a stay from the bed it began in, with moves, a back-dated status and how it ended', () => {
    const stays: HistoryStay[] = [{ id: 's1', bed_id: 'b', status_id: 'out', admitted_at: '2026-12-01T08:00:00Z', discharged_at: '2026-12-05T10:00:00Z' }]
    const transfers: HistoryTransfer[] = [{ admission_id: 's1', moved_at: '2026-12-03T09:00:00Z', from_bed_id: 'a', to_bed_id: 'b', by: 'Коваль' }]
    const audits: PatientAudit[] = [
      { at: '2026-12-05T10:00:00Z', by: 'Шевчук', action: 'status', data: { admissionId: 's1', from: 'Лікування', to: 'Виписаний', ends: true } },
      { at: '2026-12-04T12:00:00Z', by: 'Коваль', action: 'status', data: { admissionId: 's1', from: 'Прийнятий', to: 'Ізоляція', ends: false, at: '2026-12-02T07:00:00Z' } },
      { at: '2026-12-01T08:00:00Z', by: 'Петренко', action: 'admit', data: { admissionId: 's1', bed: 'Палата 1, ліжко 1', readmitted: false } },
    ]
    expect(stayEvents(stays, transfers, audits, [{ id: 'out', label: 'Виписаний' }], label)).toEqual([
      { at: '2026-12-01T08:00:00Z', text: 'Прийнято: Палата 1, ліжко 1', by: 'Петренко' },
      { at: '2026-12-02T07:00:00Z', text: 'Ізоляція', by: 'Коваль' },
      { at: '2026-12-03T09:00:00Z', text: 'Переведено: Палата 2, ліжко 1', by: 'Коваль' },
      { at: '2026-12-05T10:00:00Z', text: 'Виписаний', by: 'Шевчук' },
    ])
  })
})
