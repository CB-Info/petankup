import { describe, expect, it } from 'vitest'
import type { Profile, Team, TeamPlayer } from '../../app/types'
import { listBouleGradientStops } from '../../app/utils/boule-gradients'
import {
  buildPodiumImageContent,
  fitTextOnOneLine,
} from '../../app/utils/podium-image'

const TIMESTAMP = '2027-06-14T10:00:00Z'

function makePlayer(displayNameSnapshot: string, userId: string | null): TeamPlayer {
  return { id: displayNameSnapshot, userId, displayNameSnapshot } as TeamPlayer
}

function makeTeam(name: string, players: TeamPlayer[]): Team {
  return { id: name, name, players } as Team
}

describe('buildPodiumImageContent', () => {
  const profile: Profile = {
    id: 'user-lea',
    displayName: 'Léa 13',
    createdAt: TIMESTAMP,
    updatedAt: TIMESTAMP,
  }
  const content = buildPodiumImageContent({
    tournament: { name: 'Tournoi du 14 juin', date: '2027-06-14' },
    podium: [
      {
        rank: 1,
        team: makeTeam('Les Bouchons', [
          makePlayer('Léa', 'user-lea'),
          makePlayer('Thomas', null),
        ]),
      },
      { rank: 2, team: makeTeam('Équipe 7', [makePlayer('Sophie', 'user-sophie')]) },
    ],
    teamCount: 12,
    profileById: { 'user-lea': profile },
  })

  it('écrit le pseudo actuel, sinon le nom enregistré', () => {
    expect(content.teams).toEqual([
      { rank: 1, teamName: 'Les Bouchons', playerNames: 'Léa 13 · Thomas' },
      { rank: 2, teamName: 'Équipe 7', playerNames: 'Sophie' },
    ])
  })

  it('résume le tournoi en bas de l\'image', () => {
    expect(content.footer).toBe('12 équipes · 14 juin 2027')
  })
})

describe('fitTextOnOneLine', () => {
  // Une lettre est aussi large que la moitié de sa taille.
  const measureWidth = (text: string, fontSize: number) =>
    (Array.from(text).length * fontSize) / 2
  const fit = (text: string) =>
    fitTextOnOneLine({
      text,
      maxWidth: 200,
      largestFontSize: 40,
      smallestFontSize: 20,
      measureWidth,
    })

  it('garde la plus grande taille quand le texte tient', () => {
    expect(fit('Bouchons')).toEqual({ text: 'Bouchons', fontSize: 40 })
  })

  it('réduit la taille avant de couper', () => {
    expect(fit('Les Bouchons 123')).toEqual({ text: 'Les Bouchons 123', fontSize: 25 })
  })

  it('coupe avec des points de suspension au plus petit', () => {
    const fitted = fit('Les Tireurs du Dimanche de Saint-Rémy')
    expect(fitted).toEqual({ text: 'Les Tireurs du Dima…', fontSize: 20 })
    expect(measureWidth(fitted.text, fitted.fontSize)).toBeLessThanOrEqual(200)
  })

  it('ne coupe pas un emoji en deux', () => {
    expect(fit('🏆'.repeat(30)).text).toBe(`${'🏆'.repeat(19)}…`)
  })
})

describe('listBouleGradientStops', () => {
  it('lit les couleurs et leurs positions', () => {
    expect(listBouleGradientStops('gold')).toEqual([
      { color: '#FBEFC0', offset: 0 },
      { color: '#E6C45C', offset: 0.3 },
      { color: '#C29A2E', offset: 0.64 },
      { color: '#806012', offset: 1 },
    ])
  })
})
