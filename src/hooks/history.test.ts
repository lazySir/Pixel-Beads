import { describe, expect, it } from 'vitest'
import { appendHistory } from './history'

describe('editor history', () => {
  it('discards the redo branch after a new edit', () => {
    expect(appendHistory(['a', 'b', 'c'], 1, 'd')).toEqual({ items: ['a', 'b', 'd'], index: 2 })
  })
  it('caps memory while retaining the most recent edits', () => {
    expect(appendHistory([1, 2, 3], 2, 4, 3)).toEqual({ items: [2, 3, 4], index: 2 })
  })
})
