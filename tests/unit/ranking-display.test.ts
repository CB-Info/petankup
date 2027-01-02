import { describe, expect, it } from 'vitest'
import { formatPointDifference, formatWinCount } from '../../app/utils/ranking-display'

describe('formatWinCount', () => {
  it('accorde le nombre de victoires', () => {
    expect(formatWinCount(0)).toBe('0 victoire')
    expect(formatWinCount(1)).toBe('1 victoire')
    expect(formatWinCount(2)).toBe('2 victoires')
  })
})

describe('formatPointDifference', () => {
  it('écrit toujours le signe, sauf pour zéro', () => {
    expect(formatPointDifference(10)).toBe('+10')
    expect(formatPointDifference(-2)).toBe('−2')
    expect(formatPointDifference(0)).toBe('0')
  })
})
