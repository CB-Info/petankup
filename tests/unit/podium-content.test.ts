import { describe, expect, it } from 'vitest'
import type { Profile, Ranking, Team, TeamPlayer } from '../../app/types'
import { buildPodiumContent } from '../../app/utils/podium-content'

const TIMESTAMP = '2027-06-14T10:00:00Z'

function makePlayer(displayNameSnapshot: string, userId: string | null): TeamPlayer {
  return { id: displayNameSnapshot, userId, displayNameSnapshot } as TeamPlayer
}

function makeTeam(name: string, players: TeamPlayer[]): Team {
  return { id: name, name, players } as Team
}

function makeRankingEntry(rank: number, teamId: string, wins: number): Ranking {
  return { rank, teamId, wins } as Ranking
}

const LEA_PROFILE: Profile = {
  id: 'user-lea',
  displayName: 'Léa 13',
  createdAt: TIMESTAMP,
  updatedAt: TIMESTAMP,
}

const BOUCHONS = makeTeam('Les Bouchons', [
  makePlayer('Léa', 'user-lea'),
  makePlayer('Thomas', null),
])
const TEAM_SEVEN = makeTeam('Équipe 7', [makePlayer('Sophie', 'user-sophie')])
const TIREURS = makeTeam('Les Tireurs', [
  makePlayer('Ali', null),
  makePlayer('Rose', null),
  makePlayer('Nina', null),
])
const LAST_TEAM = makeTeam('Les Derniers', [makePlayer('Paul', null)])

function buildContent(teams: Team[], ranking: Ranking[]) {
  return buildPodiumContent({
    tournament: { name: 'Tournoi du 14 juin', date: '2027-06-14' },
    teams,
    ranking,
    profileById: { 'user-lea': LEA_PROFILE },
  })
}

describe('buildPodiumContent', () => {
  const content = buildContent(
    [LAST_TEAM, TEAM_SEVEN, BOUCHONS, TIREURS],
    [
      makeRankingEntry(1, BOUCHONS.id, 3),
      makeRankingEntry(2, TEAM_SEVEN.id, 1),
      makeRankingEntry(3, TIREURS.id, 1),
      makeRankingEntry(4, LAST_TEAM.id, 0),
    ],
  )

  it('écrit le pseudo actuel, sinon le nom enregistré', () => {
    expect(content?.champions.playerNames).toBe('Léa 13 et Thomas')
    expect(content?.runnersUp.map((team) => team.playerNames)).toEqual([
      'Sophie',
      'Ali, Rose et Nina',
    ])
  })

  it('s\'arrête à la troisième place', () => {
    expect(content?.runnersUp.map((team) => [team.rank, team.winCount])).toEqual([
      [2, '1 victoire'],
      [3, '1 victoire'],
    ])
  })

  it('accorde la phrase de victoire au nombre de joueurs', () => {
    expect(content?.champions.victorySentence).toBe(
      'Léa 13 et Thomas remportent le tournoi',
    )
    const soloContent = buildContent([TEAM_SEVEN], [makeRankingEntry(1, TEAM_SEVEN.id, 1)])
    expect(soloContent?.champions.victorySentence).toBe('Sophie remporte le tournoi')
    expect(soloContent?.runnersUp).toEqual([])
  })

  it('résume le tournoi en bas de l\'image', () => {
    expect(content?.footer).toBe('4 équipes · 14 juin 2027')
  })

  it('n\'a rien à montrer sans classement', () => {
    expect(buildContent([BOUCHONS], [])).toBeNull()
  })
})
