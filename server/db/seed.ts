import { newId, type BedId, type UserId } from '#shared/ids'
import { daysAgoAt, localDate, localMonth, pad2 } from '#shared/utils/dates'
import type { Db } from './client'
import type { RoomKind } from '#shared/types/board'
import { hashSecret } from '../services/secrets'
import { SYSTEM } from '../services/audit'
import { listStatuses } from '../services/statuses'
import { applyTemplate } from '../services/templates'
import { saveLayout, suggestLayout } from '../services/ward'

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

/** True before any ward exists: the demo seeds only fill an empty database. */
export async function isEmpty(db: Db): Promise<boolean> {
  const row = await db.selectFrom('wards').select((eb) => eb.fn.countAll<number>().as('n')).executeTakeFirstOrThrow()
  return Number(row.n) === 0
}

/** Patients who have already gone home, so the Виписані tab has someone in it. */
const DISCHARGED = [['Шевченко', 'Марта', 4], ['Бойко', 'Остап', 8], ['Ковальчук', 'Єва', 15]] as const
const PATRONYMIC: Record<string, string> = { 'Мельник Денис': 'Олегович', 'Коваленко Олена': 'Андріївна', 'Бондар Софія': 'Ігорівна' }

/**
 * Fills an empty database with the invented demo ward (`NUXT_DEMO=1`).
 * `history` adds past stays and a few doses from earlier days, for demos. Tests that count
 * journal lines turn it off.
 */
export async function seedDemo(db: Db, now = new Date(), { history: withHistory = true } = {}): Promise<void> {
  const at = now.toISOString()
  const today = localDate(now)
  const daysAgo = (days: number, hour = 10) => daysAgoAt(now, days, hour, (days * 7) % 60).toISOString()
  const birthDate = (n: number) => `${now.getFullYear() - 2 - (n % 15)}-${pad2(1 + (n % 12))}-${pad2(1 + (n % 27))}`
  const stays: { id: ReturnType<typeof newId<'admission'>>; bedId: BedId; n: number }[] = []

  // The demo ward is a children's oncology ward: its fields and statuses come from that template.
  await applyTemplate(db, SYSTEM, { template: 'peds_onco' })
  const status = new Map((await listStatuses(db)).map((s) => [s.key, s.id]))
  const statusId = (key: string) => status.get(key)!
  const DIAGNOSES = ['all', 'aml', 'all', 'nbl', 'hodgkin', 'all'] as const
  const stayFields = (n: number, occupant: string) => {
    const diagnosis = DIAGNOSES[n % DIAGNOSES.length]!
    const leukemia = diagnosis === 'all' || diagnosis === 'aml'
    return JSON.stringify({
      diagnosis,
      ...(leukemia ? { protocol: diagnosis === 'all' ? 'all_ic_bfm_2009' : 'aml_bfm_2019' } : {}),
      block: ['Індукція', 'Консолідація', 'Підтримувальна терапія'][n % 3],
      block_day: 1 + (n % 28),
      risk_group: ['standard', 'medium', 'high'][n % 3],
      weight: Math.round((12 + (n % 40)) * 10 + (n % 10)) / 10,
      height: 85 + (n % 80),
      central_line: n % 2 === 1,
      ...(n % 2 === 1 ? { line_date: daysAgo(5 + (n % 9)).slice(0, 10) } : {}),
      ...(LEAVING_TODAY.has(occupant) ? { planned_discharge: today } : {}),
    })
  }
  await db.transaction().execute(async (trx) => {
    const admin: UserId = newId('user')
    const password = await hashSecret(DEMO_PASSWORD)
    const user = (id: UserId, name: string, login: string, role: 'admin' | 'nurse' | 'head_nurse' | 'doctor', pin: string | null) => ({
      id, name, login, role, password_hash: password, pin_hash: pin, extra_permissions: '[]', active: 1 as const, must_change_password: 0 as const, created_at: at,
    })
    const nurses: UserId[] = [newId('user'), newId('user')]
    await trx.insertInto('users').values([
      user(admin, 'Мазур Віктор', 'admin', 'admin', await hashSecret('1234')),
      user(nurses[0]!, 'Петренко Олена Василівна', 'petrenko.o', 'nurse', await hashSecret('1234')),
      user(nurses[1]!, 'Гуменюк Тетяна', 'humeniuk.t', 'nurse', await hashSecret('2345')),
      user(newId('user'), 'Шевчук Лідія', 'shevchuk.l', 'head_nurse', await hashSecret('3456')),
      user(newId('user'), 'Гнатишин Роман', 'hnatyshyn.r', 'doctor', await hashSecret('4567')),
    ]).execute()

    const ward = newId('ward')
    await trx.insertInto('wards').values({ id: ward, name: 'Відділення, 5 поверх', floor_plan: null, fields: '{}' }).execute()

    let history = 1480
    for (const [ri, room] of ROOMS.entries()) {
      const roomId = newId('room')
      await trx.insertInto('rooms').values({ id: roomId, ward_id: ward, name: room.name, kind: room.kind, sort: ri, shape: null, fields: '{}', archived_at: null }).execute()
      for (const [bi, occupant] of room.beds.entries()) {
        const bedId: BedId = newId('bed')
        await trx.insertInto('beds').values({
          id: bedId, room_id: roomId, number: bi + 1, sort: bi, in_use: occupant === 'closed' ? 0 : 1, x: null, y: null, rotation: null, fields: '{}', archived_at: null,
        }).execute()
        if (!occupant || occupant === 'closed') continue
        const [lastName = '', firstName = ''] = occupant.split(' ')
        const patientId = newId('patient')
        history += 7
        await trx.insertInto('patients').values({
          id: patientId, history_no: String(history), last_name: lastName, first_name: firstName, created_at: at,
          fields: JSON.stringify({ ...(PATRONYMIC[occupant] ? { patronymic: PATRONYMIC[occupant] } : {}), birth_date: birthDate(history), allergies: history % 4 ? 'немає' : 'пеніцилін' }),
        }).execute()
        const admissionId = newId('admission')
        stays.push({ id: admissionId, bedId, n: history })
        await trx.insertInto('admissions').values({
          id: admissionId, patient_id: patientId, bed_id: bedId, admitted_at: withHistory ? daysAgo(1 + (history % 17), 9) : at, discharged_at: null,
          status_id: statusId(ISOLATION.has(occupant) ? 'isolation' : LEAVING_TODAY.has(occupant) ? 'leaving' : 'treatment'), fields: stayFields(history, occupant),
        }).execute()
      }
    }

    for (const [i, [name, detail, unit, stock, min, controlled]] of DRUGS.entries()) {
      const drugId = newId('drug')
      // Expiry months: one drug runs out of date within weeks, the rest within a year or two.
      const expiry = new Date(now.getFullYear(), now.getMonth() + (i === 3 ? 1 : 6 + i * 2), 1)
      await trx.insertInto('drugs').values({ id: drugId, name, unit, min_stock: min, controlled: controlled ? 1 : 0, active: 1, fields: JSON.stringify({ detail }) }).execute()
      await trx.insertInto('stock_movements').values({
        id: newId('movement'), drug_id: drugId, kind: 'receive', quantity: stock, batch: `S-${2406 + i * 7}`,
        expires_on: localMonth(expiry),
        source: i % 4 === 3 ? 'foundation' : 'hospital', document: `${4400 + i}`, administration_id: null, user_id: admin, created_at: withHistory ? daysAgo(20, 8) : at, fields: '{}',
      }).execute()
    }
    if (!withHistory) return

    for (const [i, [lastName, firstName, ago]] of DISCHARGED.entries()) {
      const patientId = newId('patient')
      await trx.insertInto('patients').values({
        id: patientId, history_no: String(1300 + i * 23), last_name: lastName, first_name: firstName,
        fields: JSON.stringify({ birth_date: birthDate(1300 + i * 23) }), created_at: daysAgo(ago + 14),
      }).execute()
      await trx.insertInto('admissions').values({
        id: newId('admission'), patient_id: patientId, bed_id: stays[i]!.bedId, admitted_at: daysAgo(ago + 14, 9), discharged_at: daysAgo(ago, 12),
        status_id: statusId('discharged'), fields: stayFields(1300 + i * 23, ''),
      }).execute()
    }

    // A few doses from the last two days (none today, so today's journal starts empty).
    const drugs = await trx.selectFrom('drugs').select(['id', 'controlled']).where('controlled', '=', 0).orderBy('name').execute()
    for (const [i, stay] of stays.entries()) {
      for (const day of i % 3 === 0 ? [1, 2] : [1]) {
        const drug = drugs[(i * 2 + day) % drugs.length]!
        const id = newId('administration')
        const givenAt = daysAgo(day, 8 + ((stay.n + day) % 12))
        const by = nurses[(i + day) % 2]!
        await trx.insertInto('administrations').values({
          id, admission_id: stay.id, bed_id: stay.bedId, drug_id: drug.id, quantity: 1 + (stay.n % 2), given_at: givenAt, recorded_at: givenAt,
          given_by: by, recorded_by: by, witness_id: null, corrects_id: null, reason: null, fields: '{}',
        }).execute()
        await trx.insertInto('stock_movements').values({
          id: newId('movement'), drug_id: drug.id, kind: 'administer', quantity: -(1 + (stay.n % 2)), batch: null, expires_on: null,
          source: null, document: null, administration_id: id, user_id: by, created_at: givenAt, fields: '{}',
        }).execute()
      }
    }
  })
  // A first floor plan, so the plan view works on the demo ward straight away.
  await saveLayout(db, SYSTEM, await suggestLayout(db))
}
