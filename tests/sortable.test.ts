import { describe, expect, it } from 'vitest'

import { dropIndex, moveItem } from '../app/utils/sortable'

describe('moveItem', () => {
  it('moves an item down and up without touching the original', () => {
    const items = ['a', 'b', 'c', 'd']
    expect(moveItem(items, 0, 2)).toEqual(['b', 'c', 'a', 'd'])
    expect(moveItem(items, 3, 1)).toEqual(['a', 'd', 'b', 'c'])
    expect(items).toEqual(['a', 'b', 'c', 'd'])
  })

  it('leaves the order alone for a move off either end', () => {
    expect(moveItem(['a', 'b'], 0, -1)).toEqual(['a', 'b'])
    expect(moveItem(['a', 'b'], 1, 2)).toEqual(['a', 'b'])
  })
})

describe('dropIndex', () => {
  // Four rows, 48px tall, from y = 0.
  const boxes = [0, 48, 96, 144].map((top) => ({ top, height: 48 }))

  it('stays put until the pointer crosses the next row’s middle', () => {
    expect(dropIndex(boxes, 1, 60)).toBe(1)
    expect(dropIndex(boxes, 1, 119)).toBe(1)
    expect(dropIndex(boxes, 1, 121)).toBe(2)
  })

  it('jumps several rows at once when the pointer moves fast', () => {
    expect(dropIndex(boxes, 0, 180)).toBe(3)
    expect(dropIndex(boxes, 3, 10)).toBe(0)
  })

  it('skips rows that are not on screen', () => {
    expect(dropIndex([boxes[0]!, null, boxes[2]!, boxes[3]!], 0, 125)).toBe(2)
  })
})
