import type { BedId, RoomId, WardId } from '../ids'
import type { RoomKind } from './board'

/**
 * The ward's layout, in centimetres from the floor's top-left corner (borrowing IMDF's ideas
 * without its geography). Rooms are rectangles with doors and windows on their walls; beds
 * sit inside their room, so moving a room carries its beds.
 */
export type Edge = 'n' | 'e' | 's' | 'w'
export type Rotation = 0 | 90 | 180 | 270
/** `flip` hangs a door on the other side of its opening, so it swings the other way. */
export interface Opening { kind: 'door' | 'window'; edge: Edge; offset: number; width: number; flip?: boolean }
export interface RoomShape { x: number; y: number; w: number; h: number; openings: Opening[] }
export interface FloorPlan { width: number; height: number }
export interface BedPlace { x: number; y: number; rotation: Rotation }

/** A bed is 90 × 200 cm; rotation 0 has its head (pillow) towards the north wall. */
export const BED_W = 90
export const BED_H = 200
export const GRID = 10
/** A room is never narrower than this; a bed keeps `WALL_GAP` from walls and an opening from corners. */
export const MIN_ROOM = 150
export const WALL_GAP = 10

/** The bed's footprint inside its room, after rotation. */
export const footprint = (p: BedPlace) => (p.rotation % 180 === 0 ? { x: p.x, y: p.y, w: BED_W, h: BED_H } : { x: p.x, y: p.y, w: BED_H, h: BED_W })

export interface WardBedSetup { id: BedId; number: number; inUse: boolean; archived: boolean; occupied: boolean; place: BedPlace | null }
export interface WardRoomSetup { id: RoomId; name: string; kind: RoomKind; sort: number; archived: boolean; shape: RoomShape | null; beds: WardBedSetup[] }
export interface WardSetup { id: WardId; name: string; floorPlan: FloorPlan | null; rooms: WardRoomSetup[] }
export interface LayoutWarning { message: string }
/** The part of the layout the plan editor changes: shapes and places by id. */
export interface PlanLayout { floorPlan: FloorPlan; rooms: Record<string, RoomShape | null>; beds: Record<string, BedPlace | null> }
/** Which beds are in which room (ids), so layout rules need nothing else from the ward. */
export type BedsOf = Record<string, string[]>
