import { describe, expect, it } from 'vitest'
import type { UserFreeMatchStats, UserStats } from '../../app/types'
import {
  combineUserStats,
  computeWinRate,
  describePlayedMatches,
  describeTournaments,
  statsForSource,
} from '../../app/utils/user-stats'

const TOURNAMENT_STATS: UserStats = {
  matchesPlayed: 4,
  wins: 3,
  losses: 1,
  pointsScored: 50,
  pointsConceded: 30,
  tournamentsPlayed: 2,
  tournamentsWon: 1,
  podiums: 2,
  lastTournamentAt: '2026-05-10T00:00:00.000+00:00',
}

const FREE_MATCH_STATS: UserFreeMatchStats = {
  matchesPlayed: 3,
  wins: 2,
  losses: 1,
  pointsScored: 31,
  pointsConceded: 29,
}

describe('combineUserStats', () => {
  it('sums the five shared counters of both sources (tournament-only counters excluded)', () => {
    expect(combineUserStats(TOURNAMENT_STATS, FREE_MATCH_STATS)).toEqual({
      matchesPlayed: 7,
      wins: 5,
      losses: 2,
      pointsScored: 81,
      pointsConceded: 59,
    })
  })

  it('equals the single source when the other is null', () => {
    expect(combineUserStats(TOURNAMENT_STATS, null)).toEqual({
      matchesPlayed: 4,
      wins: 3,
      losses: 1,
      pointsScored: 50,
      pointsConceded: 30,
    })
    expect(combineUserStats(null, FREE_MATCH_STATS)).toEqual(FREE_MATCH_STATS)
  })

  it('returns null when neither source exists (empty state, not zeros)', () => {
    expect(combineUserStats(null, null)).toBeNull()
  })
})

describe('statsForSource', () => {
  it('returns the combined total for the default position', () => {
    expect(statsForSource('combined', TOURNAMENT_STATS, FREE_MATCH_STATS)).toEqual(
      combineUserStats(TOURNAMENT_STATS, FREE_MATCH_STATS),
    )
  })

  it('returns each source alone for its position', () => {
    expect(statsForSource('tournaments', TOURNAMENT_STATS, FREE_MATCH_STATS).matchesPlayed).toBe(4)
    expect(statsForSource('free_matches', TOURNAMENT_STATS, FREE_MATCH_STATS).matchesPlayed).toBe(3)
  })

  it('shows truthful zeros for a position whose source is null', () => {
    expect(statsForSource('free_matches', TOURNAMENT_STATS, null)).toEqual({
      matchesPlayed: 0,
      wins: 0,
      losses: 0,
      pointsScored: 0,
      pointsConceded: 0,
    })
    expect(statsForSource('combined', null, null).matchesPlayed).toBe(0)
  })
})

describe('phrases du profil', () => {
  it('arrondit la part de victoires, et vaut 0 sans match', () => {
    expect(computeWinRate({ wins: 2, matchesPlayed: 3 })).toBe(67)
    expect(computeWinRate({ wins: 0, matchesPlayed: 0 })).toBe(0)
  })

  it('accorde les matchs joués', () => {
    expect(describePlayedMatches({ wins: 3, matchesPlayed: 4 })).toBe(
      'sur 4 matchs joués, soit 75\u00A0%',
    )
    expect(describePlayedMatches({ wins: 1, matchesPlayed: 1 })).toBe(
      'sur 1 match joué, soit 100\u00A0%',
    )
    expect(describePlayedMatches({ wins: 0, matchesPlayed: 0 })).toBe('Aucun match joué')
  })

  it('accorde les tournois et les podiums', () => {
    expect(describeTournaments({ tournamentsPlayed: 3, podiums: 1 })).toBe('3 joués, 1 podium')
    expect(describeTournaments({ tournamentsPlayed: 1, podiums: 2 })).toBe('1 joué, 2 podiums')
  })
})
