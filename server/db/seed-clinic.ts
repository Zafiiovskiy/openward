import { newId, type DrugId, type UserId } from '#shared/ids'
import type { Role } from '#shared/permissions'
import type { RoomKind } from '#shared/types/board'
import { daysAgoAt, MINUTE_MS } from '#shared/utils/dates'
import type { Db } from './client'
import { recordWriteOff } from '../services/administrations'
import { SYSTEM } from '../services/audit'
import { toCurrentUser } from '../services/users'
import { admit, changeStatus } from '../services/patients'
import { hashSecret } from '../services/secrets'
import { createDrug } from '../services/stock'
import { applyTemplate } from '../services/templates'
import { createRoom, saveLayout, suggestLayout, updateWard } from '../services/ward'

/**
 * A lean demo for a children's oncology ward in Ukraine, to show a clinic how OpenWard would
 * work for them before it is installed on their own server: six rooms, seven patients, the
 * supportive-care drugs nurses write off every day, a few days of journal, and three people: the
 * head of the ward (the attending doctor), a head nurse and an administrator. Every name here is
 * made up; the clinic's own head of the ward can be named through the environment, like the
 * passwords, so no real person's name is in the code. This one runs on the internet.
 */
const ROOMS: { name: string; kind: RoomKind; beds: number }[] = [
  { name: 'Палата 501', kind: 'ward_room', beds: 3 },
  { name: 'Палата 502', kind: 'ward_room', beds: 3 },
  { name: 'Бокс 503', kind: 'box', beds: 1 },
  { name: 'Палата 504', kind: 'ward_room', beds: 3 },
  { name: 'Бокс 505', kind: 'box', beds: 1 },
  { name: 'Палата 506', kind: 'ward_room', beds: 4 },
]

/** name, form, unit, minimum, opening batches [quantity, expiry YYYY-MM, batch] */
const DRUGS: [string, string, string, number, [number, string, string][]][] = [
  ['Ондансетрон', '8 мг/4 мл, ампула', 'амп.', 20, [[30, '2027-09', 'ON2207'], [10, '2027-03', 'ON2111']]],
  ['Дексаметазон', '4 мг/мл, ампула', 'амп.', 15, [[40, '2027-11', 'DX554']]],
  ['Метамізол натрію', '500 мг/мл, ампула', 'амп.', 20, [[50, '2028-01', 'MT0921']]],
  ['Метоклопрамід', '5 мг/мл, ампула', 'амп.', 10, [[20, '2027-06', 'MC118']]],
  ['Натрію хлорид 0,9%', '250 мл, флакон', 'фл.', 20, [[40, '2028-03', 'NC77']]],
  ['Глюкоза 5%', '250 мл, флакон', 'фл.', 10, [[20, '2027-12', 'GL502']]],
  ['Гепарин', '5000 ОД/мл, флакон 5 мл', 'фл.', 5, [[8, '2028-04', 'HP310']]],
  ['Цефтріаксон', '1 г, флакон', 'фл.', 10, [[18, '2027-10', 'CF4410']]],
  ['Флуконазол', '2 мг/мл, флакон 100 мл', 'фл.', 5, [[6, '2027-08', 'FL88']]],
  ['Парацетамол', '500 мг, таблетка', 'табл.', 50, [[120, '2028-06', 'PC11']]],
]

/** surname, first name, patronymic, birth date, days on the ward, room index, bed, diagnosis, weight, height */
const PATIENTS: [string, string, string, string, number, number, number, string, number, number][] = [
  ['Кравченко', 'Софія', 'Андріївна', '2016-03-14', 17, 0, 1, 'all', 24, 128],
  ['Олійник', 'Марко', 'Сергійович', '2019-07-30', 10, 0, 2, 'all', 17, 104],
  ['Захарченко', 'Вікторія', 'Олегівна', '2012-11-02', 24, 1, 1, 'aml', 41, 152],
  ['Петрук', 'Даниїл', 'Романович', '2021-01-19', 4, 2, 1, 'all', 13, 91],
  ['Бойко', 'Аліна', 'Максимівна', '2014-05-08', 14, 3, 2, 'hodgkin', 33, 141],
  ['Мельничук', 'Тимофій', 'Іванович', '2018-09-21', 7, 5, 1, 'nbl', 19, 112],
  ['Гнатюк', 'Ярослава', 'Петрівна', '2010-02-11', 2, 5, 3, 'other', 46, 158],
]

/**
 * Fills an empty database with the clinic demo (`NUXT_DEMO=clinic`), through the same services as the app.
 * @param passwords the people's shared password and the administrator's, from the environment
 * @param headOfWard the head of the ward's name, from the environment; an invented one otherwise
 */
export async function seedClinicDemo(db: Db, passwords: { people: string; admin: string }, now = new Date(), headOfWard = 'Гончар Віра Степанівна'): Promise<void> {
  const daysAgo = (days: number, hour = 9, minute = 0) => daysAgoAt(now, days, hour, minute)
  const at = now.toISOString()

  const shared = await hashSecret(passwords.people)
  const person = async (name: string, login: string, role: Role, pin: string | null, password = shared) => {
    const id: UserId = newId('user')
    await db.insertInto('users').values({
      id, name, login, role, password_hash: password, pin_hash: pin ? await hashSecret(pin) : null, pin_length: pin ? pin.length : null,
      extra_permissions: '[]', active: 1, must_change_password: 0, created_at: at,
    }).execute()
    return toCurrentUser(await db.selectFrom('users').selectAll().where('id', '=', id).executeTakeFirstOrThrow())
  }
  // The administrator signs too (receiving stock, recounts), so it has a PIN like everyone else.
  const admin = await person('Адміністратор демо', 'admin', 'admin', '1111', await hashSecret(passwords.admin))
  const head = await person('Коваль Наталія Іванівна', 'starsha', 'head_nurse', '1111')
  const doctor = await person(headOfWard, 'zaviduvach', 'head_of_ward', '2222')

  await db.insertInto('wards').values({ id: newId('ward'), name: 'Відділення', floor_plan: null, fields: '{}' }).execute()
  await updateWard(db, admin, { name: 'Відділення дитячої онкогематології, 5 поверх', hospital: null })
  await applyTemplate(db, SYSTEM, { template: 'peds_onco' })
  const beds: string[][] = []
  for (const room of ROOMS) {
    await createRoom(db, admin, room)
    const created = await db.selectFrom('rooms').innerJoin('beds', 'beds.room_id', 'rooms.id').select(['beds.id', 'beds.number'])
      .where('rooms.name', '=', room.name).orderBy('beds.number').execute()
    beds.push(created.map((b) => b.id))
  }
  await saveLayout(db, admin, await suggestLayout(db))

  // Drugs with what was on the shelf ten days ago.
  const drugIds: DrugId[] = []
  for (const [name, detail, unit, minStock, batches] of DRUGS) {
    const { id } = await createDrug(db, admin, { name, unit, minStock, fields: { detail } })
    drugIds.push(id as DrugId)
    for (const [quantity, expiresOn, batch] of batches) {
      await db.insertInto('stock_movements').values({
        id: newId('movement'), drug_id: id as DrugId, kind: 'opening', quantity, batch, expires_on: expiresOn, source: null,
        document: null, administration_id: null, user_id: head.id as UserId, created_at: daysAgo(10, 8).toISOString(), fields: '{}',
      }).execute()
    }
  }

  const stays: string[] = []
  for (const [i, [lastName, firstName, patronymic, birthDate, days, room, bed, diagnosis, weight, height]] of PATIENTS.entries()) {
    const leukemia = diagnosis === 'all' || diagnosis === 'aml'
    const { admissionId } = await admit(db, head, {
      bedId: beds[room]![bed - 1]!, historyNo: String(2290 + i * 7), lastName, firstName,
      fields: { patronymic, birth_date: birthDate, allergies: i === 2 ? 'цефтріаксон' : 'немає' },
      stayFields: {
        diagnosis, ...(leukemia ? { protocol: diagnosis === 'all' ? 'all_ic_bfm_2009' : 'aml_bfm_2019' } : {}),
        attending_doctor: doctor.id, block: ['Індукція', 'Консолідація', 'Підтримувальна терапія'][i % 3], weight, height,
      },
      admittedAt: daysAgo(days, 10, 15).toISOString(),
    }, now)
    stays.push(admissionId)
  }
  await changeStatus(db, head, stays[3]!, 'isolation', daysAgo(2, 14).toISOString(), now)
  await changeStatus(db, head, stays[6]!, 'leaving', daysAgo(0, 8, 30).toISOString(), now)

  // Three days of write-offs, signed by the head nurse: what the journal and reports start from.
  const doses: [number, number, number, number, number][] = [ // days ago, hour, patient, drug, quantity
    [2, 8, 0, 0, 1], [2, 9, 2, 1, 2], [2, 13, 4, 2, 1], [2, 20, 1, 0, 1],
    [1, 8, 0, 0, 1], [1, 9, 3, 4, 2], [1, 11, 2, 7, 1], [1, 16, 5, 3, 1], [1, 21, 4, 9, 2],
    [0, 7, 0, 0, 1], [0, 8, 3, 6, 1], [0, 9, 2, 1, 2],
  ]
  for (const [days, hour, patient, drug, quantity] of doses) {
    const given = daysAgo(days, hour, 10 + patient * 3)
    if (given > now) continue
    await recordWriteOff(db, head, { admissionId: stays[patient]!, drugId: drugIds[drug]!, quantity, givenAt: given.toISOString(), pin: '1111' }, new Date(given.getTime() + 5 * MINUTE_MS))
  }
}
