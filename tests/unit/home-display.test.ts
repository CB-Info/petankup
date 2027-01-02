import { describe, expect, it } from 'vitest'
import type { Tournament, TournamentMatch } from '../../app/types'
import {
  countMatchProgress,
  describeMatchProgress,
  illustrationOfTournament,
  pickTournamentInProgress,
} from '../../app/utils/home-display'

function makeTournament(overrides: Partial<Tournament>): Tournament {
  return {
    id: 'tournament',
    name: 'Tournoi',
    date: '2027-01-02',
    format: 'round_robin',
    status: 'in_progress',
    visibility: 'private',
    ownerId: 'owner',
    createdAt: '2027-01-01T00:00:00.000Z',
    updatedAt: '2027-01-01T00:00:00.000Z',
    ...overrides,
  } as Tournament
}

describe('pickTournamentInProgress', () => {
  it('prend le plus récent des tournois en cours que le joueur organise', () => {
    const older = makeTournament({ id: 'older', date: '2026-12-01' })
    const newer = makeTournament({ id: 'newer', date: '2026-12-20' })
    const draft = makeTournament({ id: 'draft', date: '2027-01-02', status: 'draft' })
    expect(pickTournamentInProgress([older, draft, newer], [])?.id).toBe('newer')
  })

  it('préfère un tournoi organisé à un tournoi partagé plus récent', () => {
    const organized = makeTournament({ id: 'organized', date: '2026-12-01' })
    const shared = makeTournament({ id: 'shared', date: '2027-01-02' })
    expect(pickTournamentInProgress([organized], [shared])?.id).toBe('organized')
  })

  it('prend un tournoi partagé à défaut, sinon rien', () => {
    const shared = makeTournament({ id: 'shared' })
    const completed = makeTournament({ status: 'completed' })
    expect(pickTournamentInProgress([completed], [shared])?.id).toBe('shared')
    expect(pickTournamentInProgress([completed], [])).toBeNull()
  })
})

describe('avancement des matchs', () => {
  it('compte les matchs terminés', () => {
    const matches = [
      { status: 'completed' },
      { status: 'pending' },
      { status: 'completed' },
    ] as TournamentMatch[]
    expect(countMatchProgress(matches)).toEqual({ playedMatchCount: 2, matchCount: 3 })
  })

  it('accorde le texte et annonce le total d’un championnat', () => {
    expect(describeMatchProgress('round_robin', { playedMatchCount: 0, matchCount: 6 }))
      .toBe('0 match joué sur 6')
    expect(describeMatchProgress('round_robin', { playedMatchCount: 3, matchCount: 6 }))
      .toBe('3 matchs joués sur 6')
  })

  it('tait le total en poules, où la phase finale ajoute des matchs', () => {
    expect(describeMatchProgress('pools', { playedMatchCount: 4, matchCount: 12 }))
      .toBe('4 matchs joués')
  })
})

describe('illustrationOfTournament', () => {
  it('montre le podium d’un tournoi terminé, sinon son type', () => {
    expect(illustrationOfTournament({ format: 'pools', status: 'completed' })).toBe('podium')
    expect(illustrationOfTournament({ format: 'pools', status: 'draft' })).toBe('pools')
    expect(illustrationOfTournament({ format: 'round_robin', status: 'draft' })).toBe('championship')
  })
})
