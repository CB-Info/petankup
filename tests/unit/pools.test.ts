import { describe, expect, it } from 'vitest'
import {
  computePoolSizes,
  computePoolStandings,
  countPoolTournamentMatches,
  drawPools,
  generatePoolMatches,
  listBracketSizes,
  rankTeamsAfterPools,
  selectQualifiedTeams,
} from '../../app/utils/pools'
import type { Pool, Team, TournamentMatch } from '../../app/types'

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

function makeTeamIds(teamCount: number): string[] {
  return Array.from({ length: teamCount }, (_, index) => `team-${index + 1}`)
}

function winAgainst(winner: string, loser: string, loserScore = 7): TournamentMatch {
  return {
    id: `${winner}-${loser}`,
    tournamentId: TOURNAMENT_ID,
    teamAId: winner,
    teamBId: loser,
    scoreA: 13,
    scoreB: loserScore,
    winnerId: winner,
    status: 'completed',
    roundNumber: 1,
    stage: 'round_robin',
    poolNumber: null,
    bracketPlace: null,
    createdAt: NOW,
    updatedAt: NOW,
  }
}

describe('computePoolSizes', () => {
  it.each([
    [6, [3, 3]],
    [7, [4, 3]],
    [9, [3, 3, 3]],
    [10, [4, 3, 3]],
    [12, [4, 4, 4]],
    [13, [4, 3, 3, 3]],
    [20, [4, 4, 4, 4, 4]],
  ])('répartit %i équipes', (teamCount, expectedSizes) => {
    expect(computePoolSizes(teamCount)).toEqual(expectedSizes)
  })

  it('refuse les poules en dessous de 6 équipes', () => {
    expect(computePoolSizes(5)).toEqual([])
    expect(listBracketSizes(5)).toEqual([])
  })

  it('ne crée que des poules de 3 ou 4, sans oublier d\'équipe', () => {
    for (let teamCount = 6; teamCount <= 32; teamCount++) {
      const poolSizes = computePoolSizes(teamCount)
      expect(poolSizes.every((size) => size === 3 || size === 4)).toBe(true)
      expect(poolSizes.reduce((total, size) => total + size, 0)).toBe(teamCount)
    }
  })
})

describe('listBracketSizes', () => {
  it.each([
    [6, 11, [4]],
    [12, 16, [8, 4]],
    [17, 23, [8]],
    [24, 32, [16, 8]],
  ])('de %i à %i équipes', (fewestTeams, mostTeams, expectedSizes) => {
    for (let teamCount = fewestTeams; teamCount <= mostTeams; teamCount++) {
      expect(listBracketSizes(teamCount)).toEqual(expectedSizes)
    }
  })
})

describe('countPoolTournamentMatches', () => {
  // Chiffres annoncés dans la spec, §2.3.
  it.each([
    [6, 4, 10],
    [8, 4, 16],
    [9, 4, 13],
    [10, 4, 16],
    [12, 8, 26],
    [12, 4, 22],
    [13, 8, 23],
    [16, 8, 32],
    [20, 8, 38],
    [24, 16, 52],
    [24, 8, 44],
  ])('%i équipes, tableau de %i', (teamCount, bracketSize, expectedCount) => {
    expect(countPoolTournamentMatches(teamCount, bracketSize)).toBe(expectedCount)
  })
})

describe('drawPools', () => {
  it('place chaque équipe dans une seule poule', () => {
    const teamIds = makeTeamIds(13)
    const pools = drawPools(teamIds, Math.random)

    expect(pools.map((pool) => pool.poolNumber)).toEqual([1, 2, 3, 4])
    expect(pools.map((pool) => pool.teamIds.length)).toEqual([4, 3, 3, 3])
    expect(pools.flatMap((pool) => pool.teamIds).toSorted()).toEqual(teamIds.toSorted())
  })

  it('suit le hasard fourni, sans modifier la liste reçue', () => {
    const teamIds = makeTeamIds(6)
    // 0 échange chaque position avec la première : la liste tourne d'un cran.
    const pools = drawPools(teamIds, () => 0)

    expect(pools.flatMap((pool) => pool.teamIds)).toEqual([
      'team-2', 'team-3', 'team-4', 'team-5', 'team-6', 'team-1',
    ])
    expect(teamIds).toEqual(makeTeamIds(6))
  })
})

describe('generatePoolMatches', () => {
  it('fait se rencontrer une fois toutes les équipes de chaque poule', () => {
    const teamIds = makeTeamIds(7)
    const pools = drawPools(teamIds, Math.random)
    const poolMatches = generatePoolMatches(
      pools, teamIds.map(makeTeam), TOURNAMENT_ID, NOW,
    )

    expect(poolMatches.every((match) => match.stage === 'pool')).toBe(true)
    const matchesByPool = pools.map((pool) =>
      poolMatches.filter((match) => match.poolNumber === pool.poolNumber))
    expect(matchesByPool.map((matches) => matches.length)).toEqual([6, 3])
    matchesByPool.forEach((matches, poolIndex) => {
      const pool = pools[poolIndex]!
      const pairs = matches.map((match) => [match.teamAId, match.teamBId].toSorted().join('/'))
      expect(new Set(pairs).size).toBe(matches.length)
      for (const match of matches) {
        expect(pool.teamIds).toContain(match.teamAId)
        expect(pool.teamIds).toContain(match.teamBId)
        expect(match.roundNumber).toBeLessThanOrEqual(3)
      }
    })
  })
})

describe('computePoolStandings', () => {
  function orderOf(pool: Pool, matches: TournamentMatch[]): string[] {
    return computePoolStandings(pool, pool.teamIds.map(makeTeam), matches)
      .map((standing) => standing.teamId)
  }

  it('départage une boucle parfaite par l\'ordre du tirage', () => {
    const loop = [winAgainst('x', 'y'), winAgainst('y', 'z'), winAgainst('z', 'x')]

    for (const drawOrder of [['x', 'y', 'z'], ['z', 'y', 'x'], ['y', 'x', 'z']]) {
      expect(orderOf({ poolNumber: 1, teamIds: drawOrder }, loop)).toEqual(drawOrder)
    }
  })

  it('fait passer le résultat direct avant le tirage', () => {
    // x et y : 2 victoires, 32 points marqués, 27 encaissés. y a battu x.
    const matches = [
      winAgainst('y', 'x', 6),
      winAgainst('x', 'z', 7),
      winAgainst('x', 'w', 7),
      winAgainst('z', 'y', 6),
      winAgainst('y', 'w', 8),
      winAgainst('w', 'z', 0),
    ]
    expect(orderOf({ poolNumber: 1, teamIds: ['x', 'y', 'z', 'w'] }, matches).slice(0, 2))
      .toEqual(['y', 'x'])
  })

  it('ignore les matchs des autres poules', () => {
    const pool = { poolNumber: 1, teamIds: ['x', 'y', 'z'] }
    const [first] = computePoolStandings(
      pool,
      ['x', 'y', 'z', 'other-1', 'other-2'].map(makeTeam),
      [winAgainst('x', 'y'), winAgainst('other-1', 'other-2')],
    )
    expect(first).toMatchObject({ teamId: 'x', poolNumber: 1, poolRank: 1, wins: 1, losses: 0 })
  })
})

describe('rankTeamsAfterPools', () => {
  it('départage par le tirage deux équipes de poules différentes à égalité', () => {
    const pools: Pool[] = [
      { poolNumber: 1, teamIds: ['x1', 'x2', 'x3'] },
      { poolNumber: 2, teamIds: ['y1', 'y2', 'y3'] },
    ]
    const matches = ['x', 'y'].flatMap((prefix) => [
      winAgainst(`${prefix}1`, `${prefix}2`),
      winAgainst(`${prefix}1`, `${prefix}3`),
      winAgainst(`${prefix}2`, `${prefix}3`),
    ])
    const standings = rankTeamsAfterPools(
      pools, pools.flatMap((pool) => pool.teamIds).map(makeTeam), matches,
    )

    expect(standings.map((standing) => standing.teamId))
      .toEqual(['x1', 'y1', 'x2', 'y2', 'x3', 'y3'])
    expect(selectQualifiedTeams(standings, 4).map((standing) => standing.teamId))
      .toEqual(['x1', 'y1', 'x2', 'y2'])
  })
})
