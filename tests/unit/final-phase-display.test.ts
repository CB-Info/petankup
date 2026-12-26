import { describe, expect, it } from 'vitest'
import {
  buildBracketRounds,
  formatBracketPlace,
  formatMatchContext,
  formatQualification,
  formatRoundName,
  nextMatchHasScore,
} from '../../app/utils/final-phase-display'
import type { BracketPlace, PoolStanding, TournamentMatch } from '../../app/types'

const NOW = '2026-01-01T00:00:00.000Z'

function makePlace(teamsInRound: number, position: number, isThirdPlaceMatch = false): BracketPlace {
  return { teamsInRound, position, isThirdPlaceMatch }
}

function makeMatch(
  bracketPlace: BracketPlace | null,
  teamAId: string,
  teamBId: string,
  winnerId: string | null = null,
): TournamentMatch {
  return {
    id: `${teamAId}-${teamBId}`,
    tournamentId: 'tournament',
    stage: bracketPlace === null ? 'pool' : 'final_phase',
    roundNumber: 2,
    poolNumber: null,
    bracketPlace,
    teamAId,
    teamBId,
    scoreA: winnerId === null ? null : winnerId === teamAId ? 13 : 5,
    scoreB: winnerId === null ? null : winnerId === teamBId ? 13 : 5,
    winnerId,
    status: winnerId === null ? 'pending' : 'completed',
    createdAt: NOW,
    updatedAt: NOW,
  } as TournamentMatch
}

describe('noms des tours et des matchs', () => {
  it.each([
    [4, 'Demi-finales'],
    [8, 'Quarts de finale'],
    [16, 'Huitièmes de finale'],
    [32, 'Seizièmes de finale'],
    [64, 'Tour à 64 équipes'],
  ])('nomme le tour à %i équipes', (teamsInRound, expectedName) => {
    expect(formatRoundName(teamsInRound)).toBe(expectedName)
  })

  it('nomme un match par son tour et sa position', () => {
    expect([makePlace(8, 2), makePlace(4, 1), makePlace(2, 1), makePlace(2, 1, true)].map(formatBracketPlace))
      .toEqual(['Quart 2', 'Demi-finale 1', 'Finale', 'Petite finale'])
  })

  it('dit d\'où vient une équipe qualifiée', () => {
    expect(formatQualification({ poolNumber: 2, poolRank: 1 } as PoolStanding)).toBe('1re de la poule B')
    expect(formatQualification({ poolNumber: 1, poolRank: 3 } as PoolStanding)).toBe('3e de la poule A')
  })

  it('situe un match dans chaque format', () => {
    const championshipMatch = makeMatch(null, 'a', 'b')
    expect(formatMatchContext(championshipMatch)).toBe('Manche 2')
    expect(formatMatchContext({ ...championshipMatch, poolNumber: 1 })).toBe('Poule A · Manche 2')
    expect(formatMatchContext(makeMatch(makePlace(8, 3), 'a', 'b'))).toBe('Quart 3')
  })
})

describe('buildBracketRounds', () => {
  it('va du premier tour à la finale, avec les matchs encore inconnus', () => {
    const rounds = buildBracketRounds([], 8)
    expect(rounds.map(round => [round.title, round.slots.length])).toEqual([
      ['Quarts de finale', 4],
      ['Demi-finales', 2],
      ['Petite finale', 1],
      ['Finale', 1],
    ])
    expect(rounds[1]!.slots[1]).toMatchObject({
      match: null,
      sideA: { teamId: null, origin: 'Vainqueur du quart 3' },
      sideB: { teamId: null, origin: 'Vainqueur du quart 4' },
    })
    expect(rounds[2]!.slots[0]).toMatchObject({
      sideA: { origin: 'Perdant de la demi-finale 1' },
      sideB: { origin: 'Perdant de la demi-finale 2' },
    })
  })

  it('place une équipe dès que son match précédent est joué', () => {
    const firstSemiFinal = makeMatch(makePlace(4, 1), 'a', 'd', 'd')
    const secondSemiFinal = makeMatch(makePlace(4, 2), 'b', 'c')
    const rounds = buildBracketRounds([firstSemiFinal, secondSemiFinal], 4)
    expect(rounds[0]!.slots.map(slot => slot.match)).toEqual([firstSemiFinal, secondSemiFinal])
    expect(rounds[1]!.slots[0]).toMatchObject({ sideA: { teamId: 'a' }, sideB: { teamId: null } })
    expect(rounds[2]!.slots[0]).toMatchObject({ sideA: { teamId: 'd' }, sideB: { teamId: null } })
  })

  it('montre les équipes du match une fois qu\'il existe', () => {
    const final = makeMatch(makePlace(2, 1), 'a', 'b')
    const finalRound = buildBracketRounds([final], 4)[2]!
    expect(finalRound.slots[0]).toMatchObject({ match: final, sideA: { teamId: 'a' }, sideB: { teamId: 'b' } })
  })
})

describe('nextMatchHasScore', () => {
  const quarterFinal = makeMatch(makePlace(8, 4), 'a', 'b', 'a')
  const semiFinal = makeMatch(makePlace(4, 2), 'a', 'c', 'a')

  it('ne regarde que le match suivant de la même branche', () => {
    expect(nextMatchHasScore(quarterFinal, [quarterFinal, makeMatch(makePlace(4, 2), 'a', 'c')])).toBe(false)
    expect(nextMatchHasScore(quarterFinal, [quarterFinal, makeMatch(makePlace(4, 1), 'd', 'e', 'd')])).toBe(false)
    expect(nextMatchHasScore(quarterFinal, [quarterFinal, semiFinal])).toBe(true)
  })

  it('compte la finale et la petite finale après une demi-finale', () => {
    expect(nextMatchHasScore(semiFinal, [semiFinal, makeMatch(makePlace(2, 1), 'a', 'f', 'a')])).toBe(true)
    expect(nextMatchHasScore(semiFinal, [semiFinal, makeMatch(makePlace(2, 1, true), 'c', 'g', 'g')])).toBe(true)
  })

  it('laisse libres la finale et les matchs de poule', () => {
    const final = makeMatch(makePlace(2, 1), 'a', 'f', 'a')
    const thirdPlaceMatch = makeMatch(makePlace(2, 1, true), 'c', 'g', 'g')
    expect(nextMatchHasScore(final, [final, thirdPlaceMatch])).toBe(false)
    expect(nextMatchHasScore(makeMatch(null, 'a', 'b', 'a'), [final])).toBe(false)
  })
})
