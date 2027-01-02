import { describe, expect, it } from 'vitest'
import type { TournamentMatch } from '../../app/types'
import { listMatchesToPlayNow } from '../../app/utils/matches-to-play'

function makeMatch(overrides: Partial<TournamentMatch>): TournamentMatch {
  return {
    id: 'match',
    tournamentId: 'tournament',
    teamAId: 'team-a',
    teamBId: 'team-b',
    scoreA: null,
    scoreB: null,
    winnerId: null,
    status: 'pending',
    roundNumber: 1,
    stage: 'round_robin',
    poolNumber: null,
    bracketPlace: null,
    createdAt: '2027-01-01T00:00:00.000Z',
    updatedAt: '2027-01-01T00:00:00.000Z',
    ...overrides,
  }
}

function summarize(matches: TournamentMatch[]) {
  return listMatchesToPlayNow(matches).map(group => ({
    title: group.title,
    matchIds: group.matches.map(({ match }) => match.id),
  }))
}

describe('listMatchesToPlayNow', () => {
  it('rend les matchs restants de la première manche inachevée', () => {
    expect(summarize([
      makeMatch({ id: 'played', status: 'completed' }),
      makeMatch({ id: 'later', roundNumber: 3 }),
      makeMatch({ id: 'now', roundNumber: 2 }),
      makeMatch({ id: 'now-too', roundNumber: 2 }),
      makeMatch({ id: 'played-too', roundNumber: 2, status: 'completed' }),
    ])).toEqual([{ title: 'Manche 2', matchIds: ['now', 'now-too'] }])
  })

  it('suit chaque poule à son rythme', () => {
    expect(summarize([
      makeMatch({ id: 'pool-b', stage: 'pool', poolNumber: 2, roundNumber: 1 }),
      makeMatch({ id: 'pool-a', stage: 'pool', poolNumber: 1, roundNumber: 2 }),
    ])).toEqual([
      { title: 'Poule A · manche 2', matchIds: ['pool-a'] },
      { title: 'Poule B · manche 1', matchIds: ['pool-b'] },
    ])
  })

  it('nomme la place de chaque match de phase finale', () => {
    const [group] = listMatchesToPlayNow([
      makeMatch({
        stage: 'final_phase',
        bracketPlace: { teamsInRound: 2, position: 1 } as TournamentMatch['bracketPlace'],
      }),
    ])
    expect(group?.title).toBe('Phase finale')
    expect(group?.matches[0]?.place).toBe('Finale')
  })

  it('ne rend rien quand tout est joué', () => {
    expect(listMatchesToPlayNow([makeMatch({ status: 'completed' })])).toEqual([])
  })
})
