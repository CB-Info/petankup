import { describe, expect, it } from 'vitest'
import type { FreeMatchPlayer } from '../../app/types'
import { describeFreeMatchLeave, describeTournamentLeave } from '../../app/utils/leave-description'

function makePlayer(userId: string | null): FreeMatchPlayer {
  return {
    id: `player-${userId}`,
    matchId: 'match-1',
    side: 'A',
    userId,
    displayNameSnapshot: 'Bob',
    createdAt: '2027-01-01',
    updatedAt: '2027-01-01',
  }
}

describe('describeTournamentLeave', () => {
  it('announces the loss of access to a private tournament', () => {
    const description = describeTournamentLeave({ visibility: 'private', isOrganizedByMe: false })
    expect(description).toContain('vous ne pourrez plus l\'ouvrir')
    expect(description).toContain('nouvelle invitation')
  })

  it('announces neither for its organizer', () => {
    const description = describeTournamentLeave({ visibility: 'private', isOrganizedByMe: true })
    expect(description).not.toContain('ouvrir')
    expect(description).not.toContain('invitation')
  })

  it('keeps a public tournament readable', () => {
    expect(describeTournamentLeave({ visibility: 'public', isOrganizedByMe: false }))
      .not.toContain('ouvrir')
  })
})

describe('describeFreeMatchLeave', () => {
  it('warns the last linked player that the match will be deleted', () => {
    expect(describeFreeMatchLeave([makePlayer('me'), makePlayer(null)])).toContain('le match sera supprimé')
  })

  it('says the name stays when another account is linked', () => {
    const description = describeFreeMatchLeave([makePlayer('me'), makePlayer('other')])
    expect(description).toContain('Votre pseudo restera écrit')
    expect(description).not.toContain('supprimé')
  })
})
