import { describe, expect, it } from 'vitest'
import { errorDescription } from '../../app/utils/error-description'

const GENERIC_DESCRIPTION = 'Réessayez dans un instant.'

describe('errorDescription', () => {
  it.each(['not_owner', 'not_authenticated', 'tournament_started', 'unknown', ' not_owner '])(
    'never shows the technical code "%s"',
    (code) => {
      expect(errorDescription(new Error(code))).toBe(GENERIC_DESCRIPTION)
    },
  )

  it('keeps a real sentence as it is', () => {
    expect(errorDescription(new Error('Profil introuvable.'))).toBe('Profil introuvable.')
    expect(errorDescription(new Error('Failed to fetch'))).toBe('Failed to fetch')
  })

  it('stays generic without a message or for something that is not an Error', () => {
    expect(errorDescription(new Error(''))).toBe(GENERIC_DESCRIPTION)
    expect(errorDescription(undefined)).toBe(GENERIC_DESCRIPTION)
    expect(errorDescription({ message: 'not_owner' })).toBe(GENERIC_DESCRIPTION)
  })
})
