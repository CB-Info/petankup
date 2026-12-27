import { describe, expect, it } from 'vitest'
import { confirmsDisplayName, sortOrganizedTournaments } from '../../app/utils/account-deletion'
import type { Tournament, TournamentStatus } from '../../app/types'

function makeTournament(name: string, status: TournamentStatus, ownerId: string | null): Tournament {
  return { name, status, ownerId } as Tournament
}

describe('sortOrganizedTournaments', () => {
  it('separates what is deleted from what is completed', () => {
    const tournaments = [
      makeTournament('Brouillon', 'draft', 'me'),
      makeTournament('Coupe', 'completed', 'me'),
      makeTournament('Concours', 'in_progress', 'me'),
    ]
    expect(sortOrganizedTournaments(tournaments, 'me')).toEqual({
      deletedNames: ['Brouillon', 'Concours'],
      completedNames: ['Coupe'],
    })
  })

  it('ignores the tournaments of others and those without an organizer', () => {
    const tournaments = [
      makeTournament('Chez Marc', 'in_progress', 'marc'),
      makeTournament('Ancien', 'completed', null),
    ]
    expect(sortOrganizedTournaments(tournaments, 'me')).toEqual({
      deletedNames: [],
      completedNames: [],
    })
  })
})

describe('confirmsDisplayName', () => {
  it('ignores case and surrounding spaces', () => {
    expect(confirmsDisplayName(' la pointeuse ', 'La Pointeuse')).toBe(true)
  })

  it('refuses an empty or different name', () => {
    expect(confirmsDisplayName('', 'Alice')).toBe(false)
    expect(confirmsDisplayName('Alic', 'Alice')).toBe(false)
  })
})
