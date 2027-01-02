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
  })

  it.each([
    'TypeError: Failed to fetch',
    'TypeError: Load failed',
    'The network connection was lost.',
    'The Internet connection appears to be offline.',
    'NetworkError when attempting to fetch resource.',
  ])('explains the network failure "%s" in French', (browserMessage) => {
    expect(errorDescription(new Error(browserMessage))).toBe(
      'Connexion impossible. Vérifiez votre réseau, puis réessayez.',
    )
  })

  it('stays generic without a message or for something that is not an Error', () => {
    expect(errorDescription(new Error(''))).toBe(GENERIC_DESCRIPTION)
    expect(errorDescription(undefined)).toBe(GENERIC_DESCRIPTION)
    expect(errorDescription({ message: 'not_owner' })).toBe(GENERIC_DESCRIPTION)
  })
})
