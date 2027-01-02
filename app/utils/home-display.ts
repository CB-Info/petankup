import type { Tournament, TournamentMatch } from '../types'

// Ce que l'accueil montre des tournois. Aucune lecture ici : tout est reçu.

export type MatchProgress = {
  playedMatchCount: number
  matchCount: number
}

export function countMatchProgress(matches: TournamentMatch[]): MatchProgress {
  return {
    playedMatchCount: matches.filter(match => match.status === 'completed').length,
    matchCount: matches.length,
  }
}

// Le tournoi à mettre en avant : celui que le joueur organise d'abord, sinon un
// tournoi où il est invité. Le plus récent l'emporte.
export function pickTournamentInProgress(
  organizedTournaments: Tournament[],
  sharedTournaments: Tournament[],
): Tournament | null {
  return (
    findMostRecentInProgress(organizedTournaments)
    ?? findMostRecentInProgress(sharedTournaments)
  )
}

function findMostRecentInProgress(tournaments: Tournament[]): Tournament | null {
  const mostRecentFirst = tournaments
    .filter(tournament => tournament.status === 'in_progress')
    .sort((first, second) => second.date.localeCompare(first.date))
  return mostRecentFirst[0] ?? null
}

// Le total n'est annoncé que pour un championnat : les matchs de la phase finale
// n'existent pas encore pendant les poules.
export function describeMatchProgress(
  format: Tournament['format'],
  { playedMatchCount, matchCount }: MatchProgress,
): string {
  const playedLabel
    = playedMatchCount > 1
      ? `${playedMatchCount} matchs joués`
      : `${playedMatchCount} match joué`
  return format === 'round_robin' ? `${playedLabel} sur ${matchCount}` : playedLabel
}

export type IllustrationName = 'championship' | 'pools' | 'podium'

// Une image par type de tournoi, le podium quand il est terminé.
export function illustrationOfTournament(
  tournament: Pick<Tournament, 'format' | 'status'>,
): IllustrationName {
  if (tournament.status === 'completed') return 'podium'
  return tournament.format === 'pools' ? 'pools' : 'championship'
}
