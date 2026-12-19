import { z } from 'zod'

const cm = (max: number) => z.number().int('Цілі сантиметри').min(0, 'Не менше 0').max(max, `Не більше ${max} см`)

export const roomKind = z.enum(['ward_room', 'box'])
export const ROOM_KIND_LABEL = { ward_room: 'Палата', box: 'Бокс (ізолятор)' } as const

/** Add a room, with its beds numbered from 1. */
export const createRoomInput = z.object({
  name: z.string().trim().min(1, 'Вкажіть назву').max(40, 'Не довше 40 символів'),
  kind: roomKind.default('ward_room'),
  beds: z.number().int().min(0, 'Не менше 0').max(12, 'Не більше 12 ліжок').default(1),
})
export const updateRoomInput = z.object({
  name: z.string().trim().min(1, 'Вкажіть назву').max(40, 'Не довше 40 символів'),
  kind: roomKind,
})
export const addBedsInput = z.object({ count: z.number().int().min(1, 'Не менше 1').max(12, 'Не більше 12').default(1) })
export const bedUseInput = z.object({ inUse: z.boolean(), reason: z.string().trim().max(200).nullish().transform((v) => v || null) })
export const archiveInput = z.object({ archived: z.boolean() })
export const orderInput = z.object({ ids: z.array(z.string()).min(1) })
/** The ward's name and the hospital's, printed on the journal and reports. */
export const wardInput = z.object({
  name: z.string().trim().min(1, 'Вкажіть назву').max(60, 'Не довше 60 символів'),
  hospital: z.string().trim().max(120, 'Не довше 120 символів').nullish().transform((v) => v || null),
})

export const opening = z.object({
  kind: z.enum(['door', 'window']),
  edge: z.enum(['n', 'e', 's', 'w']),
  offset: cm(10_000),
  width: z.number().int().min(40, 'Не менше 40 см').max(600, 'Не більше 600 см'),
  flip: z.boolean().optional(),
})
export const roomShape = z.object({
  x: cm(20_000), y: cm(20_000),
  w: z.number().int().min(150, 'Не менше 150 см').max(5000, 'Не більше 50 м'),
  h: z.number().int().min(150, 'Не менше 150 см').max(5000, 'Не більше 50 м'),
  openings: z.array(opening).max(12).default([]),
})
export const bedPlace = z.object({ x: cm(5000), y: cm(5000), rotation: z.union([z.literal(0), z.literal(90), z.literal(180), z.literal(270)]) })

/** The whole layout at once: the floor's size, each room's shape, each bed's place (null: not placed). */
export const layoutInput = z.object({
  floorPlan: z.object({ width: z.number().int().min(300).max(20_000), height: z.number().int().min(300).max(20_000) }),
  rooms: z.array(z.object({ id: z.string(), shape: roomShape.nullable() })),
  beds: z.array(z.object({ id: z.string(), place: bedPlace.nullable() })),
})
export type LayoutInput = z.infer<typeof layoutInput>
