export function describeTeamCount(teamCount: number): string {
  return teamCount > 1
    ? `${teamCount} équipes inscrites`
    : `${teamCount} équipe inscrite`
}

// Ce qu'il manque pour lancer le tournoi ; null quand il y a assez d'équipes.
export function describeMissingTeams(
  teamCount: number,
  minimumTeamCount: number,
): string | null {
  const missingTeamCount = minimumTeamCount - teamCount
  if (missingTeamCount <= 0) return null
  const missingTeamsLabel
    = missingTeamCount > 1 ? `${missingTeamCount} équipes` : 'une équipe'
  return teamCount === 0
    ? `Il faut au moins ${missingTeamsLabel} pour lancer le tournoi.`
    : `Encore ${missingTeamsLabel} et vous pourrez lancer le tournoi.`
}
