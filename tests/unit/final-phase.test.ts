import { describe, expect, it } from 'vitest'
import {
  buildFinalRanking,
  buildFirstRound,
  computeFinalRanking,
  listNewPairings,
  generateFirstRoundMatches,
} from '../../app/utils/final-phase'
import {
  computePoolSizes,
  countPoolTournamentMatches,
  drawPools,
  generatePoolMatches,
  listBracketSizes,
  rankTeamsAfterPools,
  selectQualifiedTeams,
} from '../../app/utils/pools'
import type {
  FinalPhaseMatch,
  FinalPhasePairing,
  Pool,
  PoolStanding,
  Team,
  TournamentMatch,
} from '../../app/types'
import {
  poolTournamentVectors,
  type PoolTournamentVector,
} from '../fixtures/pool-tournament-vectors'

const NOW = '2026-01-01T00:00:00.000Z'
const TOURNAMENT_ID = 'tournament'

function makeTeam(id: string): Team {
  return {
    id,
    tournamentId: TOURNAMENT_ID,
    name: id,
    players: [],
    createdAt: NOW,
    updatedAt: NOW,
  }
}

function playMatch(
  match: TournamentMatch,
  winnerId: string,
  loserScore: number,
): TournamentMatch {
  const teamAWins = match.teamAId === winnerId
  return {
    ...match,
    scoreA: teamAWins ? 13 : loserScore,
    scoreB: teamAWins ? loserScore : 13,
    winnerId,
    status: 'completed',
  }
}

function playPairings(
  pairings: FinalPhasePairing[],
  chooseWinner: (pairing: FinalPhasePairing) => string,
): FinalPhaseMatch[] {
  return pairings.map((pairing) => ({ ...pairing, winnerId: chooseWinner(pairing) }))
}

function standingsAfterPoolsOf(vector: PoolTournamentVector): PoolStanding[] {
  const pools: Pool[] = vector.pools.map((teamIds, poolIndex) => ({
    poolNumber: poolIndex + 1,
    teamIds,
  }))
  const teams = vector.pools.flat().map(makeTeam)
  const playedMatches = generatePoolMatches(pools, teams, TOURNAMENT_ID, NOW)
    .map((match) => {
      const [strongestTeamId] = [match.teamAId, match.teamBId].toSorted()
      const loserScore = vector.loserScoreByPool[match.poolNumber! - 1]!
      return playMatch(match, strongestTeamId!, loserScore)
    })
  return rankTeamsAfterPools(pools, teams, playedMatches)
}

describe.each(poolTournamentVectors)('tournoi complet — $name', (vector) => {
  const standings = standingsAfterPoolsOf(vector)
  const firstRound = buildFirstRound(selectQualifiedTeams(standings, vector.bracketSize))

  it('classe les équipes à l\'issue des poules', () => {
    expect(standings.map((standing) => standing.teamId))
      .toEqual(vector.expectedOrderAfterPools)
  })

  it('compose le premier tour', () => {
    expect(firstRound.map((pairing) => [pairing.teamAId, pairing.teamBId]))
      .toEqual(vector.expectedFirstRound)
  })

  it('va jusqu\'au rang final', () => {
    let matches: FinalPhaseMatch[] = []
    let pairings = firstRound
    for (const winners of vector.finalPhaseWinnersByRound) {
      expect(computeFinalRanking(standings, matches)).toEqual([])
      matches = [
        ...matches,
        ...playPairings(pairings, (pairing) =>
          pairing.isThirdPlaceMatch
            ? vector.thirdPlaceWinner
            : winners[pairing.position - 1]!),
      ]
      pairings = listNewPairings(matches)
    }

    expect(pairings).toEqual([])
    expect(computeFinalRanking(standings, matches)).toEqual(
      vector.expectedFinalOrder.map((teamId, index) => ({ teamId, rank: index + 1 })),
    )
  })
})

describe('listNewPairings', () => {
  const quarterFinals: FinalPhaseMatch[] = [1, 2, 3, 4].map((position) => ({
    teamsInRound: 8,
    position,
    isThirdPlaceMatch: false,
    teamAId: `a${position}`,
    teamBId: `b${position}`,
    winnerId: null,
  }))

  function withWinners(...winnerIds: (string | null)[]): FinalPhaseMatch[] {
    return quarterFinals.map((match, index) => ({ ...match, winnerId: winnerIds[index]! }))
  }

  it('attend les deux vainqueurs voisins', () => {
    expect(listNewPairings(withWinners('a1', null, null, 'b4'))).toEqual([])
  })

  it('crée une demie sans attendre l\'autre moitié du tableau', () => {
    expect(listNewPairings(withWinners(null, null, 'a3', 'b4'))).toEqual([
      { teamsInRound: 4, position: 2, isThirdPlaceMatch: false, teamAId: 'a3', teamBId: 'b4' },
    ])
  })

  it('ne recrée pas une affiche existante', () => {
    const matches = withWinners('a1', 'b2', null, null)
    const semiFinal = playPairings(listNewPairings(matches), () => 'a1')
    expect(listNewPairings([...matches, ...semiFinal])).toEqual([])
  })
})

describe('computeFinalRanking', () => {
  it('attend la petite finale', () => {
    const final: FinalPhaseMatch = {
      teamsInRound: 2,
      position: 1,
      isThirdPlaceMatch: false,
      teamAId: 'x',
      teamBId: 'y',
      winnerId: 'x',
    }
    const thirdPlaceMatch = {
      ...final, isThirdPlaceMatch: true, teamAId: 'z', teamBId: 'w', winnerId: null,
    }
    expect(computeFinalRanking([], [final, thirdPlaceMatch])).toEqual([])
  })
})

// Générateur pseudo-aléatoire à graine : des tournois variés, mais les mêmes
// à chaque exécution.
function createSeededRandom(seed: number): () => number {
  let state = seed
  return () => {
    state = (state * 48271) % 2147483647
    return state / 2147483647
  }
}

const EVERY_FORMULA = Array.from({ length: 27 }, (_, index) => index + 6)
  .flatMap((teamCount) =>
    listBracketSizes(teamCount).map((bracketSize) => ({ teamCount, bracketSize })))

describe('tournois au hasard, de 6 à 32 équipes', () => {
  it.each(EVERY_FORMULA)(
    '$teamCount équipes, tableau de $bracketSize',
    ({ teamCount, bracketSize }) => {
      for (let seed = 1; seed <= 20; seed++) {
        const random = createSeededRandom(seed * 1000 + teamCount)
        const teams = Array.from({ length: teamCount }, (_, index) => makeTeam(`team-${index}`))
        const pools = drawPools(teams.map((team) => team.id), random)
        const poolMatches = generatePoolMatches(pools, teams, TOURNAMENT_ID, NOW)
          .map((match) =>
            playMatch(
              match,
              random() < 0.5 ? match.teamAId : match.teamBId,
              Math.floor(random() * 13),
            ))
        const standings = rankTeamsAfterPools(pools, teams, poolMatches)
        const qualifiedTeams = selectQualifiedTeams(standings, bracketSize)

        const poolWinners = standings.filter((standing) => standing.poolRank === 1)
        expect(poolWinners).toHaveLength(computePoolSizes(teamCount).length)
        expect(poolWinners.every((winner) => qualifiedTeams.includes(winner))).toBe(true)

        const poolNumberByTeamId = new Map(
          standings.map((standing) => [standing.teamId, standing.poolNumber]),
        )
        let pairings = buildFirstRound(qualifiedTeams)
        expect(new Set(pairings.flatMap(({ teamAId, teamBId }) => [teamAId, teamBId])).size)
          .toBe(bracketSize)
        for (const { teamAId, teamBId } of pairings) {
          expect(poolNumberByTeamId.get(teamAId)).not.toBe(poolNumberByTeamId.get(teamBId))
        }

        let matches: FinalPhaseMatch[] = []
        while (pairings.length > 0) {
          matches = [
            ...matches,
            ...playPairings(pairings, ({ teamAId, teamBId }) =>
              random() < 0.5 ? teamAId : teamBId),
          ]
          pairings = listNewPairings(matches)
        }

        expect(poolMatches.length + matches.length)
          .toBe(countPoolTournamentMatches(teamCount, bracketSize))
        const finalRanking = computeFinalRanking(standings, matches)
        expect(new Set(finalRanking.map((entry) => entry.teamId)).size).toBe(teamCount)
        expect(finalRanking.map((entry) => entry.rank))
          .toEqual(teams.map((_, index) => index + 1))
      }
    },
  )
})

describe('generateFirstRoundMatches', () => {
  it('transforme les affiches en matchs à jouer, avec leur place dans le tableau', () => {
    const vector = poolTournamentVectors[0]!
    const qualifiedTeams = selectQualifiedTeams(standingsAfterPoolsOf(vector), vector.bracketSize)

    const matches = generateFirstRoundMatches(qualifiedTeams, TOURNAMENT_ID, NOW)

    expect(matches.map((match) => [match.teamAId, match.teamBId]))
      .toEqual(vector.expectedFirstRound)
    expect(matches.map((match) => match.bracketPlace)).toEqual([1, 2, 3, 4].map((position) => ({
      teamsInRound: 8, position, isThirdPlaceMatch: false,
    })))
    for (const match of matches) {
      expect(match).toMatchObject({
        tournamentId: TOURNAMENT_ID, stage: 'final_phase', poolNumber: null,
        status: 'pending', scoreA: null, scoreB: null, winnerId: null,
      })
    }
    expect(new Set(matches.map((match) => match.id)).size).toBe(4)
  })
})

describe('buildFinalRanking', () => {
  const pools: Pool[] = [
    { poolNumber: 1, teamIds: ['a1', 'a2', 'a3'] },
    { poolNumber: 2, teamIds: ['b1', 'b2', 'b3'] },
  ]
  const teams = pools.flatMap((pool) => pool.teamIds).map(makeTeam)
  // Dans chaque poule, l'ordre du tirage est l'ordre des forces.
  const poolMatches = generatePoolMatches(pools, teams, TOURNAMENT_ID, NOW)
    .map((match) => playMatch(match, [match.teamAId, match.teamBId].toSorted()[0]!, 7))

  function playedFinalMatch(
    winnerId: string, loserId: string, teamsInRound: number, position: number, isThirdPlaceMatch = false,
  ): TournamentMatch {
    return {
      ...poolMatches[0]!,
      id: `${winnerId}-${loserId}-${teamsInRound}`,
      teamAId: winnerId,
      teamBId: loserId,
      scoreA: 13,
      scoreB: 10,
      winnerId,
      stage: 'final_phase',
      poolNumber: null,
      bracketPlace: { teamsInRound, position, isThirdPlaceMatch },
    }
  }
  const semiFinals = [playedFinalMatch('b2', 'a1', 4, 1), playedFinalMatch('b1', 'a2', 4, 2)]
  const final = playedFinalMatch('b2', 'b1', 2, 1)
  const thirdPlaceMatch = playedFinalMatch('a1', 'a2', 2, 1, true)

  it('classe par la phase finale et compte tous les matchs', () => {
    const ranking = buildFinalRanking(pools, teams, [...poolMatches, ...semiFinals, final, thirdPlaceMatch])

    expect(ranking.map(({ teamId, rank, wins, losses }) => [teamId, rank, wins, losses])).toEqual([
      ['b2', 1, 3, 1],
      ['b1', 2, 3, 1],
      ['a1', 3, 3, 1],
      ['a2', 4, 1, 3],
      ['a3', 5, 0, 2],
      ['b3', 6, 0, 2],
    ])
    // b2 : 13-7 et 7-13 en poule, puis 13-10 deux fois.
    expect(ranking[0]!.pointDifference).toBe(6)
  })

  it('reste vide tant que la petite finale n\'est pas jouée', () => {
    expect(buildFinalRanking(pools, teams, [...poolMatches, ...semiFinals, final])).toEqual([])
  })
})
