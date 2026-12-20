import { z } from 'zod'
import { patchOf } from './patch'
import type { MessageKey } from '../i18n'
import { msg } from '../zod'

const cm = (max: number) => z.number().int(msg('plan.validation.wholeCm')).min(0, msg('plan.validation.min', { min: 0 })).max(max, msg('plan.validation.maxCm', { max }))
const name = (max: number) => z.string().trim().min(1, msg('plan.validation.nameRequired')).max(max, msg('plan.validation.maxChars', { max }))

export const roomKind = z.enum(['ward_room', 'box'])
/** Words for each kind of room, as message keys: translate with `t` where shown. */
export const ROOM_KIND_LABEL = { ward_room: 'plan.kinds.ward_room', box: 'plan.kinds.box' } as const satisfies Record<z.infer<typeof roomKind>, MessageKey>

/** Add a room, with its beds numbered from 1. */
export const createRoomInput = z.object({
  name: name(40),
  kind: roomKind.default('ward_room'),
  beds: z.number().int().min(0, msg('plan.validation.min', { min: 0 })).max(12, msg('plan.validation.maxBeds', { max: 12 })).default(1),
})
export const updateRoomInput = z.object({
  name: name(40),
  kind: roomKind,
})
/** A change to a room: only what changes. */
export const roomPatch = patchOf(updateRoomInput)
export const addBedsInput = z.object({ count: z.number().int().min(1, msg('plan.validation.min', { min: 1 })).max(12, msg('plan.validation.max', { max: 12 })).default(1) })
export const bedUseInput = z.object({ inUse: z.boolean(), reason: z.string().trim().max(200).nullish().transform((v) => v || null) })
export const archiveInput = z.object({ archived: z.boolean() })
export const orderInput = z.object({ ids: z.array(z.string()).min(1) })
/** The ward's name and the hospital's, printed on the journal and reports. */
export const wardInput = z.object({
  name: name(60),
  hospital: z.string().trim().max(120, msg('plan.validation.maxChars', { max: 120 })).nullish().transform((v) => v || null),
})

export const opening = z.object({
  kind: z.enum(['door', 'window']),
  edge: z.enum(['n', 'e', 's', 'w']),
  offset: cm(10_000),
  width: z.number().int().min(40, msg('plan.validation.minCm', { min: 40 })).max(600, msg('plan.validation.maxCm', { max: 600 })),
  flip: z.boolean().optional(),
})
export const roomShape = z.object({
  x: cm(20_000), y: cm(20_000),
  w: z.number().int().min(150, msg('plan.validation.minCm', { min: 150 })).max(5000, msg('plan.validation.maxM', { max: 50 })),
  h: z.number().int().min(150, msg('plan.validation.minCm', { min: 150 })).max(5000, msg('plan.validation.maxM', { max: 50 })),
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
