import { describe, expect, it } from 'vitest'
import type { PlayerOption } from '../../app/utils/team-player-options'
import { resolveTypedPlayer } from '../../app/utils/typed-player-name'

const BOB: PlayerOption = {
  userId: '22222222-2222-4222-8222-222222222222',
  displayName: 'Bob',
  isPending: false,
  disabled: false,
}

describe('resolveTypedPlayer', () => {
  it('garde un nom inconnu comme joueur libre, sans les espaces de bord', () => {
    expect(resolveTypedPlayer('  Lucien ', [BOB])).toEqual({ userId: null, displayName: 'Lucien' })
  })

  it('choisit l’invité qui porte exactement ce pseudo, casse ignorée', () => {
    expect(resolveTypedPlayer(' bob', [BOB])).toEqual({ userId: BOB.userId, displayName: 'Bob' })
  })

  it('ne devine pas un invité à partir d’un début de pseudo', () => {
    expect(resolveTypedPlayer('Bo', [BOB])).toEqual({ userId: null, displayName: 'Bo' })
  })

  it('ne relie pas un invité déjà pris dans une autre équipe', () => {
    const engagedBob: PlayerOption = { ...BOB, disabled: true, disabledReason: 'dans Équipe 2' }
    expect(resolveTypedPlayer('Bob', [engagedBob])).toEqual({ userId: null, displayName: 'Bob' })
  })

  it('ne choisit personne quand rien n’a été tapé', () => {
    expect(resolveTypedPlayer('   ', [BOB])).toBeNull()
  })
})
