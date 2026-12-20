import { describe, expect, it } from 'vitest'
import { FOUND, personScore } from '../shared/utils/personMatch'

const p = (name: string, historyNo = '1494', beds = ['501-2', 'Палата 501, ліжко 2']) => ({ name, historyNo, beds })

describe('finding a person', () => {
  it('finds names said in another case, in either order, half typed or with a typo', () => {
    for (const [q, name] of [
      ['Павленку Назару', 'Павленко Назар'], ['павленка', 'Павленко Назар'], ['Шевчук Аліні', 'Шевчук Аліна'], ['у Бондар Софії', 'Бондар Софія'],
      ['Назар Павленко', 'Павленко Назар'], ['павл', 'Павленко Назар'], ['Мельнику Денису', 'Мельник Денис'], ['Коваленко Олені', 'Коваленко Олена Іванівна'],
      ['Ткачуку', 'Ткачук Іван'], ['Руденку Тарасу', 'Руденко Тарас'], ['Гнатюку Маркові', 'Гнатюк Марко'], ['кравец лука', 'Кравець Лука'],
    ] as const) expect(personScore(q, p(name)), `${q} → ${name}`).toBeGreaterThanOrEqual(FOUND)
  })
  it('finds by history number and bed', () => {
    expect(personScore('1494', p('Шевчук Аліна'))).toBe(1)
    expect(personScore('501-2', p('Шевчук Аліна'))).toBe(1)
    expect(personScore('501 2', p('Шевчук Аліна'))).toBe(1)
  })
  it('does not find someone else', () => {
    for (const [q, name] of [['Павленку', 'Мельник Денис'], ['Шевчук Аліні', 'Шевченко Марта'], ['Олена', 'Коваль Ольга'], ['1501', 'Шевчук Аліна']] as const) {
      expect(personScore(q, p(name)), `${q} ✗ ${name}`).toBeLessThan(FOUND)
    }
  })
})
