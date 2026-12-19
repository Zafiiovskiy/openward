# WardMap

The ward drawn as a floor plan in SVG, with every bed at its real size and place: the map view of the bed board.

## Coordinates
- One unit is one centimetre. The origin is the top-left corner of the floor.
- Rooms are polygons (rectangles for most). Walls are their outlines in `ink`, 12 cm thick.
- Doors are gaps in a wall with a thin swing arc in `line-strong`. The nurse station has an open counter instead of a door.
- Beds are 90 × 200 cm, drawn with the same plan symbol as the Bed component: frame, pillow at the head, blanket line with a turned-down corner. Their position and rotation are stored relative to the room.
- The floor and corridor are `sheet`; rooms are `raised`; the nurse station is `ballpoint-soft`, so people find "where am I" at once.

## States on the map
Same as the Bed component: ballpoint blanket for occupied, hatched blanket for discharge today, lines only for free, a marigold curtain rail for isolation. Initials sit on the blanket.

## Rules
- Labels sit inside their rooms: room name in `ink`, occupancy beside it in `ink-muted`. No legend.
- Each bed is a focusable `role="button"` group with a full `aria-label`. Enter and Space open it, like a click.
- The map is drawn at the container's width; text scales with it. Below about 700px wide, show the rooms view instead.
- The floor's evacuation plan may sit underneath as a faint image while editing, never in normal use.

The consumer provides the floor size, room polygons, doors, and bed positions with their states.
