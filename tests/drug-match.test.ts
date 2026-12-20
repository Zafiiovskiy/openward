import { describe, expect, it } from 'vitest'
import { matchDrugs, readDrug } from '../shared/utils/drugMatch'

const ward = [
  { id: 'hep', name: 'Гепарин', detail: '5000 МО/мл, фл. 5 мл' },
  { id: 'cef', name: 'Цефтріаксон', detail: '1 г, порошок для розчину' },
  { id: 'ond4', name: 'Ондансетрон', detail: '4 мг/2 мл, амп.' },
  { id: 'ond8', name: 'Ондансетрон', detail: '8 мг/4 мл, амп.' },
  { id: 'nacl', name: 'Натрію хлорид 0,9%', detail: '250 мл' },
  { id: 'dex', name: 'Дексаметазон', detail: '4 мг/мл, амп.' },
  { id: 'meto', name: 'Метоклопрамід', detail: '5 мг/мл' },
]
const best = (name: string, detail?: string) => matchDrugs({ name, detail }, ward)[0]

describe('drug matching', () => {
  it('reads strengths the way packs and people write them', () => {
    expect(readDrug({ name: 'Гепарин', detail: '5 000 МО/мл, фл. 5 мл' }).strengths).toEqual(['5000iu/ml', '5ml'])
    expect(readDrug({ name: 'Натрію хлорид 0,9%' })).toEqual({ words: ['natriu', 'glorid'], strengths: ['0.9%'], numbers: [] })
  })

  it('finds the drug however it is written: typos, Latin, units, extra words', () => {
    for (const [name, detail] of [['Гепарин'], ['гепарин'], ['Геприн', '100мл'], ['Гепарин 100ml'], ['Heparin'], ['гепарин натрію'], ['Гепарин', '5000 ОД/мл']] as const) {
      expect(best(name, detail), `${name} ${detail ?? ''}`).toMatchObject({ drug: { id: 'hep' } })
    }
    expect(best('Ceftriaxone 1g')).toMatchObject({ drug: { id: 'cef' }, kind: 'same' })
    expect(best('цефтриаксон')).toMatchObject({ drug: { id: 'cef' }, kind: 'same' })
    expect(best('Физраствор натрия хлорид 0.9%')).toMatchObject({ drug: { id: 'nacl' } })
  })

  it('tells another strength from the same drug', () => {
    expect(best('Ондансетрон', '8 мг/4 мл')).toMatchObject({ drug: { id: 'ond8' }, kind: 'same' })
    expect(matchDrugs({ name: 'Ондансетрон', detail: '2 мг/мл' }, ward).map((m) => m.kind)).toEqual(['other_strength', 'other_strength'])
    expect(best('Ондансетрон')).toMatchObject({ kind: 'same' })
    // A number said without its unit picks the strength that holds it.
    expect(matchDrugs({ name: 'ондансетрон 8' }, ward).map((m) => [m.drug.id, m.kind])).toEqual([['ond8', 'same'], ['ond4', 'other_strength']])
    expect(matchDrugs({ name: 'ондансетрон 4' }, ward).map((m) => [m.drug.id, m.kind])).toEqual([['ond4', 'same'], ['ond8', 'other_strength']])
    expect(best('Гепарин', '25000 МО/мл')).toMatchObject({ drug: { id: 'hep' }, kind: 'other_strength' })
  })

  it('leaves different drugs out', () => {
    expect(matchDrugs({ name: 'Парацетамол' }, ward)).toEqual([])
    expect(matchDrugs({ name: 'Дексаметазон' }, ward).map((m) => m.drug.id)).toEqual(['dex'])
    expect(matchDrugs({ name: 'Метронідазол' }, ward).every((m) => m.kind === 'similar')).toBe(true)
  })
})

describe('drug matching across languages', () => {
  it('meets the Latin and English names of a drug', () => {
    const list = [
      { id: 'dex', name: 'Дексаметазон', detail: '4 мг/мл, ампула' },
      { id: 'mor', name: 'Морфін', detail: '10 мг/мл, ампула' },
      { id: 'nacl', name: 'Натрію хлорид 0,9%', detail: '250 мл, флакон' },
      { id: 'fur', name: 'Фуросемід', detail: '10 мг/мл, ампула' },
    ]
    for (const [name, id] of [['Dexamethasone 4 mg/ml', 'dex'], ['Morphine', 'mor'], ['Natrii chloridum 0.9%', 'nacl'], ['Furosemide', 'fur']] as const) {
      expect(matchDrugs({ name }, list)[0], name).toMatchObject({ drug: { id }, kind: 'same' })
    }
  })
})
