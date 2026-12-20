import { z } from 'zod'
import { patchOf } from './patch'
import type { MessageKey } from '../i18n'
import { ROOM_KINDS } from '../types/board'
import { msg } from '../zod'
import { idList, NOTE_MAX, optionalText } from './common'

/** A length on the plan in whole centimetres, 0 to `max`. */
const cm = (max: number) => z.number().int(msg('plan.validation.wholeCm')).min(0, msg('plan.validation.min', { min: 0 })).max(max, msg('plan.validation.maxCm', { max }))
const name = (max: number) => z.string().trim().min(1, msg('plan.validation.nameRequired')).max(max, msg('plan.validation.maxChars', { max }))

/** The most beds one room may have. */
export const MAX_BEDS_PER_ROOM = 12

/** A ward room or an isolation box. */
export const roomKind = z.enum(ROOM_KINDS)
/** Words for each kind of room, as message keys: translate with `t` where shown. */
export const ROOM_KIND_LABEL = { ward_room: 'plan.kinds.ward_room', box: 'plan.kinds.box' } as const satisfies Record<z.infer<typeof roomKind>, MessageKey>

/** Add a room, with its beds numbered from 1. */
export const createRoomInput = z.object({
  name: name(40),
  kind: roomKind.default('ward_room'),
  beds: z.number().int().min(0, msg('plan.validation.min', { min: 0 })).max(MAX_BEDS_PER_ROOM, msg('plan.validation.maxBeds', { max: MAX_BEDS_PER_ROOM })).default(1),
})
/** A room's name and kind. */
export const updateRoomInput = z.object({
  name: name(40),
  kind: roomKind,
})
/** A change to a room: only what changes. */
export const roomPatch = patchOf(updateRoomInput)
/** Add beds to a room, numbered on from its last. */
export const addBedsInput = z.object({ count: z.number().int().min(1, msg('plan.validation.min', { min: 1 })).max(MAX_BEDS_PER_ROOM, msg('plan.validation.max', { max: MAX_BEDS_PER_ROOM })).default(1) })
/** Close a bed (out of use, with a reason) or open it again. */
export const bedUseInput = z.object({ inUse: z.boolean(), reason: optionalText(NOTE_MAX) })
/** Archive something, or bring it back. */
export const archiveInput = z.object({ archived: z.boolean() })
/** A new order, by ids, first to last. */
export const orderInput = z.object({ ids: idList() })
/** The ward's name and the hospital's, printed on the journal and reports. */
export const wardInput = z.object({
  name: name(60),
  hospital: z.string().trim().max(120, msg('plan.validation.maxChars', { max: 120 })).nullish().transform((v) => v || null),
})
/** A change to the ward's names: only what changes; `hospital: null` clears it. */
export const wardPatch = patchOf(wardInput)

/** A door or window: on which wall, how far along it and how wide, in centimetres. */
export const opening = z.object({
  kind: z.enum(['door', 'window']),
  edge: z.enum(['n', 'e', 's', 'w']),
  offset: cm(10_000),
  width: z.number().int().min(40, msg('plan.validation.minCm', { min: 40 })).max(600, msg('plan.validation.maxCm', { max: 600 })),
  flip: z.boolean().optional(),
})
/** A room on the floor: its top-left corner and size in centimetres (1.5 to 50 m a side), and its openings. */
export const roomShape = z.object({
  x: cm(20_000), y: cm(20_000),
  w: z.number().int().min(150, msg('plan.validation.minCm', { min: 150 })).max(5000, msg('plan.validation.maxM', { max: 50 })),
  h: z.number().int().min(150, msg('plan.validation.minCm', { min: 150 })).max(5000, msg('plan.validation.maxM', { max: 50 })),
  openings: z.array(opening).max(12).default([]),
})
/** A bed's top-left corner in its room, in centimetres, and which way its head points. */
export const bedPlace = z.object({ x: cm(5000), y: cm(5000), rotation: z.union([z.literal(0), z.literal(90), z.literal(180), z.literal(270)]) })

/** The whole layout at once: the floor's size, each room's shape, each bed's place (null: not placed). */
export const layoutInput = z.object({
  floorPlan: z.object({ width: z.number().int().min(300).max(20_000), height: z.number().int().min(300).max(20_000) }),
  rooms: z.array(z.object({ id: z.string(), shape: roomShape.nullable() })),
  beds: z.array(z.object({ id: z.string(), place: bedPlace.nullable() })),
})
export type LayoutInput = z.infer<typeof layoutInput>
