import type { BedId, RoomId, WardId } from '../ids'
import type { RoomKind } from './board'

/**
 * The ward's layout, in centimetres from the floor's top-left corner (borrowing IMDF's ideas
 * without its geography). Rooms are rectangles with doors and windows on their walls; beds
 * sit inside their room, so moving a room carries its beds.
 */
export type Edge = 'n' | 'e' | 's' | 'w'
/** Degrees clockwise; 0 has a bed's head to the north (top) wall. */
export type Rotation = 0 | 90 | 180 | 270
/**
 * A door or window on a wall: `offset` from the wall's left or top end, and `width`.
 * `flip` hangs a door on the other side of its opening, so it swings the other way.
 */
export interface Opening { kind: 'door' | 'window'; edge: Edge; offset: number; width: number; flip?: boolean }
/** A room on the floor: its top-left corner, its size, and its doors and windows. */
export interface RoomShape { x: number; y: number; w: number; h: number; openings: Opening[] }
export interface FloorPlan { width: number; height: number }
/** A bed's top-left corner, from its room's top-left corner, and which way its head points. */
export interface BedPlace { x: number; y: number; rotation: Rotation }

/** A bed is 90 × 200 cm; rotation 0 has its head (pillow) towards the north wall. */
export const BED_W = 90
export const BED_H = 200
/** Rooms, beds and openings snap to this many centimetres. */
export const GRID = 10
/** A room is never narrower or shallower than this. */
export const MIN_ROOM = 150
/** A bed keeps this far from the walls, and an opening from the corners. */
export const WALL_GAP = 10
/** Beds in a row stand this far apart, and from the side walls, in centimetres. */
export const BED_GAP = 70

/** The bed's footprint inside its room, after rotation. */
export const footprint = (p: BedPlace) => (p.rotation % 180 === 0 ? { x: p.x, y: p.y, w: BED_W, h: BED_H } : { x: p.x, y: p.y, w: BED_H, h: BED_W })

/** A bed as the ward's settings edit it. */
export interface WardBedSetup { id: BedId; number: number; inUse: boolean; archived: boolean; occupied: boolean; place: BedPlace | null }
/** A room as the ward's settings edit it, archived ones included. */
export interface WardRoomSetup { id: RoomId; name: string; kind: RoomKind; sort: number; archived: boolean; shape: RoomShape | null; beds: WardBedSetup[] }
/** `hospital`: the hospital's name, printed on the journal (null until set). */
export interface WardSetup { id: WardId; name: string; floorPlan: FloorPlan | null; rooms: WardRoomSetup[]; hospital: string | null }
/** The ward's name and its hospital's, for headers of printed journals and reports. */
export interface WardInfo { name: string; hospital: string | null }
/** Something to look at on a layout that is still saved: a bed in a doorway, a room without a door. */
export interface LayoutWarning { message: string }
/** The part of the layout the plan editor changes: shapes and places by id. */
export interface PlanLayout { floorPlan: FloorPlan; rooms: Record<string, RoomShape | null>; beds: Record<string, BedPlace | null> }
/** Which beds are in which room (ids), so layout rules need nothing else from the ward. */
export type BedsOf = Record<string, string[]>
