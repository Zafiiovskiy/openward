# Room

A room drawn as a small floor plan holding its beds: the rooms view, which works before anyone has drawn the whole ward map.

- **Walls** are a 10px `ink` border. A **window** sits on the outer wall as two thin lines; the **door** is a gap in the corridor wall with its swing arc in `line-strong`.
- Beds stand in a row with their heads to the window wall, in their real order, using the Bed component.
- The header above the plan gives the room name (`heading` style) and how many beds are taken, as "2 з 3 зайняті", never as a percentage. A `marigold` tag marks a room that is special as a whole, such as an isolation box.
- Rooms wrap in a grid in their sort order. The plan has no shadow and no rounded corners: walls are square.

The consumer provides the room name, its beds in order and any room tag.
