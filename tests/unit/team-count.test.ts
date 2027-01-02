import { describe, expect, it } from 'vitest'
import { describeMissingTeams, describeTeamCount } from '../../app/utils/team-count'

describe('describeTeamCount', () => {
  it('accorde le nombre d’équipes', () => {
    expect(describeTeamCount(0)).toBe('0 équipe inscrite')
    expect(describeTeamCount(1)).toBe('1 équipe inscrite')
    expect(describeTeamCount(4)).toBe('4 équipes inscrites')
  })
})

describe('describeMissingTeams', () => {
  it('annonce le minimum quand aucune équipe n’est inscrite', () => {
    expect(describeMissingTeams(0, 2)).toBe('Il faut au moins 2 équipes pour lancer le tournoi.')
  })

  it('dit ce qu’il manque ensuite', () => {
    expect(describeMissingTeams(1, 2)).toBe('Encore une équipe et vous pourrez lancer le tournoi.')
    expect(describeMissingTeams(2, 6)).toBe('Encore 4 équipes et vous pourrez lancer le tournoi.')
  })

  it('se tait quand il y a assez d’équipes', () => {
    expect(describeMissingTeams(2, 2)).toBeNull()
    expect(describeMissingTeams(7, 6)).toBeNull()
  })
})
