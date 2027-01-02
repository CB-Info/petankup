import { describe, expect, it } from 'vitest'
import { trimmedOrUndefined } from '../../app/utils/optional-text'

describe('trimmedOrUndefined', () => {
  it('trims a text and turns a blank one into undefined', () => {
    expect(trimmedOrUndefined('  Parc Bordelais ')).toBe('Parc Bordelais')
    expect(trimmedOrUndefined('   ')).toBeUndefined()
  })
})
