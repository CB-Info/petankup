import { describe, expect, it } from 'vitest'
import { describeTournamentDeletion } from '../../app/utils/tournament-deletion'
import type { MatchStatus, TournamentMatch } from '../../app/types'

function makeMatches(count: number, status: MatchStatus): TournamentMatch[] {
  return Array.from({ length: count }, () => ({ status }) as TournamentMatch)
}

describe('describeTournamentDeletion', () => {
  it('only says it is final for an empty draft', () => {
    expect(describeTournamentDeletion('draft', 0, [])).toBe('Cette action est définitive.')
  })

  it('names the teams of a draft', () => {
    expect(describeTournamentDeletion('draft', 1, [])).toBe(
      '1 équipe sera perdue. Cette action est définitive.',
    )
    expect(describeTournamentDeletion('draft', 4, [])).toBe(
      '4 équipes seront perdues. Cette action est définitive.',
    )
  })

  it('counts only the matches that have a score', () => {
    const matches = [...makeMatches(18, 'completed'), ...makeMatches(3, 'pending')]
    expect(describeTournamentDeletion('in_progress', 12, matches)).toBe(
      '12 équipes et 18 scores saisis seront perdus. Cette action est définitive.',
    )
  })

  it('keeps a single score in the singular', () => {
    expect(describeTournamentDeletion('in_progress', 2, makeMatches(1, 'completed'))).toBe(
      '2 équipes et 1 score saisi seront perdus. Cette action est définitive.',
    )
  })

  it('warns about players statistics once completed', () => {
    expect(describeTournamentDeletion('completed', 2, makeMatches(1, 'completed'))).toBe(
      '2 équipes et 1 score saisi seront perdus. '
      + 'Ce tournoi disparaîtra aussi du profil et des statistiques de ses joueurs. '
      + 'Cette action est définitive.',
    )
  })
})
