import { describe, expect, it } from 'vitest'
import type { Pool, Team, TournamentMatch } from '../../app/types'
import {
  buildPoolSheets,
  formatFirstFinalRound,
  formatPoolName,
  groupMatchesByRound,
  listQualifiedTeams,
} from '../../app/utils/pool-phase'
import { generatePoolMatches } from '../../app/utils/pools'

const NOW = '2026-01-01T00:00:00.000Z'
const POOLS: Pool[] = [
  { poolNumber: 1, teamIds: ['a', 'b', 'c'] },
  { poolNumber: 2, teamIds: ['d', 'e', 'f'] },
]
const TEAMS: Team[] = ['a', 'b', 'c', 'd', 'e', 'f'].map(id => ({
  id, tournamentId: 't', name: id, players: [], createdAt: NOW, updatedAt: NOW,
}))

// La première équipe par ordre alphabétique gagne 13 à 7.
function play(match: TournamentMatch): TournamentMatch {
  const teamAWins = match.teamAId < match.teamBId
  return {
    ...match,
    scoreA: teamAWins ? 13 : 7,
    scoreB: teamAWins ? 7 : 13,
    winnerId: teamAWins ? match.teamAId : match.teamBId,
    status: 'completed',
  }
}

const pendingMatches = generatePoolMatches(POOLS, TEAMS, 't', NOW)
const playedMatches = pendingMatches.map(play)

describe('groupMatchesByRound', () => {
  it('range les matchs par manche croissante', () => {
    const groups = groupMatchesByRound(pendingMatches.toReversed())

    expect(groups.map(group => group.roundNumber)).toEqual([1, 2, 3])
    expect(groups.flatMap(group => group.matches)).toHaveLength(pendingMatches.length)
    for (const { roundNumber, matches } of groups) {
      expect(matches.every(match => match.roundNumber === roundNumber)).toBe(true)
    }
  })
})

describe('buildPoolSheets', () => {
  it('donne à chaque poule ses matchs et son classement', () => {
    const sheets = buildPoolSheets(POOLS, TEAMS, playedMatches)

    expect(sheets.map(sheet => sheet.poolNumber)).toEqual([1, 2])
    expect(sheets.map(sheet => sheet.matches.length)).toEqual([3, 3])
    expect(sheets.map(sheet => sheet.standings.map(standing => standing.teamId)))
      .toEqual([['a', 'b', 'c'], ['d', 'e', 'f']])
    expect(sheets[0]!.standings.map(standing => standing.poolRank)).toEqual([1, 2, 3])
  })

  it('ignore un match de phase finale entre deux équipes de la même poule', () => {
    const rematch: TournamentMatch = {
      ...playedMatches[0]!, id: 'finale', stage: 'final_phase', poolNumber: null,
    }

    expect(buildPoolSheets(POOLS, TEAMS, [...playedMatches, rematch]))
      .toEqual(buildPoolSheets(POOLS, TEAMS, playedMatches))
  })
})

describe('listQualifiedTeams', () => {
  it('prend les premières, puis les deuxièmes, une fois les poules terminées', () => {
    expect(listQualifiedTeams(POOLS, TEAMS, playedMatches, 4).map(standing => standing.teamId))
      .toEqual(['a', 'd', 'b', 'e'])
  })

  it('reste vide tant qu\'un match de poule manque, ou sans aucun match', () => {
    const oneMatchLeft = [pendingMatches[0]!, ...playedMatches.slice(1)]
    expect(listQualifiedTeams(POOLS, TEAMS, oneMatchLeft, 4)).toEqual([])
    expect(listQualifiedTeams([], TEAMS, [], 4)).toEqual([])
  })
})

describe('noms affichés', () => {
  it('nomme les poules par une lettre, puis par leur numéro', () => {
    expect([1, 3, 26, 27].map(formatPoolName))
      .toEqual(['Poule A', 'Poule C', 'Poule Z', 'Poule 27'])
  })

  it.each([
    [4, 'Demi-finales'],
    [8, 'Quarts de finale'],
    [16, 'Huitièmes de finale'],
    [32, 'Seizièmes de finale'],
    [64, 'Tableau de 64 équipes'],
  ])('nomme le premier tour à %i équipes', (bracketSize, expectedName) => {
    expect(formatFirstFinalRound(bracketSize)).toBe(expectedName)
  })
})
