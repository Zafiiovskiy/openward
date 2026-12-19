import { newId, type BedId, type UserId } from '#shared/ids'
import { localDate } from '#shared/utils/dates'
import type { Db } from './client'
import type { RoomKind } from '#shared/types/board'
import { hashSecret } from '../services/secrets'

/** Demo sign-ins, printed in the README. Only ever used with the invented demo ward. */
export const DEMO_PASSWORD = 'openward-demo'

/**
 * An invented ward for development and demos. Every name and number here is made up.
 * Never put real patient data in seeds, fixtures or tests.
 */
const ROOMS: { name: string; kind: RoomKind; beds: (string | null | 'closed')[] }[] = [
  { name: 'Палата 501', kind: 'ward_room', beds: ['Коваленко Олена', 'Шевчук Аліна', null] },
  { name: 'Палата 502', kind: 'ward_room', beds: ['Ткачук Іван', 'Лисенко Вероніка', 'Гнатюк Марко'] },
  { name: 'Бокс 503', kind: 'box', beds: ['Бондар Софія'] },
  { name: 'Палата 504', kind: 'ward_room', beds: ['Павленко Назар', null, 'Руденко Тарас'] },
  { name: 'Бокс 505', kind: 'box', beds: [null] },
  { name: 'Палата 506', kind: 'ward_room', beds: ['Мельник Денис', 'Савчук Ярина', 'Кравець Лука', 'Олійник Полина'] },
  { name: 'Палата 507', kind: 'ward_room', beds: ['Мороз Кирило', 'closed'] },
  { name: 'Палата 508', kind: 'ward_room', beds: ['Марченко Анна', 'Захарченко Юрій', 'Литвин Роман', 'Кузьменко Дарина'] },
  { name: 'Палата 509', kind: 'ward_room', beds: [null, 'Іваненко Максим'] },
]
const ISOLATION = new Set(['Бондар Софія'])
const LEAVING_TODAY = new Set(['Ткачук Іван', 'Олійник Полина'])

const DRUGS: [string, string, string, number, number, boolean?][] = [
  ['Ондансетрон', '8 мг/4 мл, ампула', 'амп.', 38, 20],
  ['Метамізол натрію', '500 мг/мл, ампула', 'амп.', 52, 30],
  ['Натрію хлорид 0,9%', '250 мл, флакон', 'фл.', 7, 20],
  ['Дексаметазон', '4 мг/мл, ампула', 'амп.', 21, 15],
  ['Морфін', '10 мг/мл, ампула', 'амп.', 8, 5, true],
  ['Гепарин', '5000 ОД/мл, флакон 5 мл', 'фл.', 12, 6],
  ['Парацетамол', '500 мг, таблетка', 'табл.', 140, 60],
  ['Фуросемід', '10 мг/мл, ампула', 'амп.', 4, 10],
]

export async function isEmpty(db: Db): Promise<boolean> {
  const row = await db.selectFrom('wards').select((eb) => eb.fn.countAll<number>().as('n')).executeTakeFirstOrThrow()
  return Number(row.n) === 0
}

export async function seedDemo(db: Db, now = new Date()): Promise<void> {
  const at = now.toISOString()
  const today = localDate(now)
  await db.transaction().execute(async (trx) => {
    const admin: UserId = newId('user')
    const password = await hashSecret(DEMO_PASSWORD)
    const user = (id: UserId, name: string, login: string, role: 'admin' | 'nurse' | 'head_nurse' | 'doctor', pin: string | null) => ({
      id, name, login, role, password_hash: password, pin_hash: pin, extra_permissions: '[]', active: 1 as const, must_change_password: 0 as const, created_at: at,
    })
    await trx.insertInto('users').values([
      user(admin, 'Мазур Віктор', 'admin', 'admin', null),
      user(newId('user'), 'Петренко Олена Василівна', 'petrenko.o', 'nurse', await hashSecret('1234')),
      user(newId('user'), 'Гуменюк Тетяна', 'humeniuk.t', 'nurse', await hashSecret('2345')),
      user(newId('user'), 'Шевчук Лідія', 'shevchuk.l', 'head_nurse', await hashSecret('3456')),
      user(newId('user'), 'Гнатишин Роман', 'hnatyshyn.r', 'doctor', await hashSecret('4567')),
    ]).execute()

    const ward = newId('ward')
    await trx.insertInto('wards').values({ id: ward, name: 'Відділення, 5 поверх', floor_plan: null, fields: '{}' }).execute()

    let history = 1480
    for (const [ri, room] of ROOMS.entries()) {
      const roomId = newId('room')
      await trx.insertInto('rooms').values({ id: roomId, ward_id: ward, name: room.name, kind: room.kind, sort: ri, shape: null, fields: '{}' }).execute()
      for (const [bi, occupant] of room.beds.entries()) {
        const bedId: BedId = newId('bed')
        await trx.insertInto('beds').values({
          id: bedId, room_id: roomId, number: bi + 1, sort: bi, in_use: occupant === 'closed' ? 0 : 1, x: null, y: null, rotation: null, fields: '{}',
        }).execute()
        if (!occupant || occupant === 'closed') continue
        const [lastName = '', firstName = ''] = occupant.split(' ')
        const patientId = newId('patient')
        history += 7
        await trx.insertInto('patients').values({
          id: patientId, history_no: String(history), last_name: lastName, first_name: firstName, patronymic: null, birth_date: null, fields: '{}', created_at: at,
        }).execute()
        await trx.insertInto('admissions').values({
          id: newId('admission'), patient_id: patientId, bed_id: bedId, admitted_at: at, discharged_at: null,
          planned_discharge_on: LEAVING_TODAY.has(occupant) ? today : null, isolation: ISOLATION.has(occupant) ? 1 : 0, fields: '{}',
        }).execute()
      }
    }

    for (const [name, detail, unit, stock, min, controlled] of DRUGS) {
      const drugId = newId('drug')
      await trx.insertInto('drugs').values({ id: drugId, name, detail, unit, min_stock: min, controlled: controlled ? 1 : 0, active: 1, fields: '{}' }).execute()
      await trx.insertInto('stock_movements').values({
        id: newId('movement'), drug_id: drugId, kind: 'receive', quantity: stock, batch: null, expires_on: null,
        source: 'hospital', document: null, administration_id: null, user_id: admin, created_at: at, fields: '{}',
      }).execute()
    }
  })
}
