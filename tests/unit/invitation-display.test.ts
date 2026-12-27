import { describe, expect, it } from 'vitest'
import type { ReceivedFreeMatchInvitation, ReceivedTournamentInvitation } from '../../app/types'
import { formatDate } from '../../app/utils/format'
import {
  describeFreeMatchInvitation,
  describeTournamentInvitation,
} from '../../app/utils/invitation-display'

const TOURNAMENT_INVITATION: ReceivedTournamentInvitation = {
  id: 'invitation-1',
  tournamentId: 'tournament-1',
  tournamentName: 'Concours du dimanche',
  date: '2027-04-11',
  location: 'Lyon',
  status: 'draft',
  visibility: 'private',
  organizerName: 'Marc',
  teamName: 'Les Boulistes',
}

const FREE_MATCH_INVITATION: ReceivedFreeMatchInvitation = {
  id: 'invitation-2',
  matchId: 'match-1',
  playedOn: '2027-04-10',
  scoreA: 13,
  scoreB: 7,
  visibility: 'private',
  creatorName: 'Marc',
  players: [
    { side: 'A', displayName: 'Marc' },
    { side: 'B', displayName: 'Bob' },
    { side: 'A', displayName: 'Ana' },
  ],
}

describe('describeTournamentInvitation', () => {
  it('says who invites, to what, when, where and in which team', () => {
    expect(describeTournamentInvitation(TOURNAMENT_INVITATION)).toEqual({
      kicker: 'Marc vous invite à un tournoi',
      title: 'Concours du dimanche',
      details: [`${formatDate('2027-04-11')} · Lyon`, 'Dans l\'équipe « Les Boulistes »'],
    })
  })

  it('warns that a public tournament shows the name without an account', () => {
    const { details } = describeTournamentInvitation({
      ...TOURNAMENT_INVITATION,
      visibility: 'public',
    })
    expect(details.at(-1)).toContain('même sans compte')
  })

  it('leaves out what is missing', () => {
    expect(describeTournamentInvitation({
      ...TOURNAMENT_INVITATION,
      location: undefined,
      organizerName: null,
      teamName: null,
    })).toMatchObject({
      kicker: 'Un organisateur vous invite à un tournoi',
      details: [formatDate('2027-04-11')],
    })
  })
})

describe('describeFreeMatchInvitation', () => {
  it('shows the score and both sides', () => {
    expect(describeFreeMatchInvitation(FREE_MATCH_INVITATION)).toEqual({
      kicker: 'Marc a noté un match avec vous',
      title: `${formatDate('2027-04-10')} · 13 à 7`,
      details: ['Marc, Ana contre Bob'],
    })
  })

  it('warns about a public match', () => {
    const { details } = describeFreeMatchInvitation({
      ...FREE_MATCH_INVITATION,
      visibility: 'public',
    })
    expect(details.at(-1)).toContain('Match public')
  })
})
