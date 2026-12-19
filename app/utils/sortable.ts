/**
 * The reorder maths behind UiSortableList, kept apart from the DOM so it can be tested.
 */

/** A copy of `items` with the item at `from` moved to `to`; the same array when the move goes nowhere. */
export function moveItem<T>(items: readonly T[], from: number, to: number): T[] {
  if (from === to || from < 0 || to < 0 || from >= items.length || to >= items.length) return [...items]
  const next = [...items]
  const [moved] = next.splice(from, 1)
  next.splice(to, 0, moved as T)
  return next
}

/** The vertical extent of one row on screen. */
export type RowBox = { top: number; height: number }

/**
 * Where the dragged row (now at `from`) belongs while the pointer is at `y`: it passes a row
 * once the pointer crosses that row's middle, so the list reorders as the row is carried.
 * `boxes[i]` is row i's box, or null when it is not on screen.
 */
export function dropIndex(boxes: readonly (RowBox | null)[], from: number, y: number): number {
  let to = from
  boxes.forEach((box, i) => {
    if (!box || i === from) return
    const middle = box.top + box.height / 2
    if (i < from && y < middle) to = Math.min(to, i)
    else if (i > from && y > middle) to = Math.max(to, i)
  })
  return to
}
