import { describe, expect, it } from 'vitest'
import { keepDisplayedOrder } from '../../app/utils/displayed-order'

describe('keepDisplayedOrder', () => {
  it('keeps the displayed order and takes the reread content', () => {
    const displayedItems = [{ id: 'b', score: 0 }, { id: 'a', score: 0 }]
    const rereadItems = [{ id: 'a', score: 13 }, { id: 'b', score: 0 }]

    expect(keepDisplayedOrder(displayedItems, rereadItems)).toEqual([
      { id: 'b', score: 0 },
      { id: 'a', score: 13 },
    ])
  })

  it('appends new items in their reading order and drops missing ones', () => {
    const displayedItems = [{ id: 'gone' }, { id: 'kept' }]
    const rereadItems = [{ id: 'first-new' }, { id: 'kept' }, { id: 'second-new' }]

    expect(keepDisplayedOrder(displayedItems, rereadItems)).toEqual([
      { id: 'kept' },
      { id: 'first-new' },
      { id: 'second-new' },
    ])
  })

  it('returns the reread items when nothing was displayed', () => {
    expect(keepDisplayedOrder([], [{ id: 'a' }, { id: 'b' }])).toEqual([
      { id: 'a' },
      { id: 'b' },
    ])
  })
})
