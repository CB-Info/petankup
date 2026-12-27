// Adresse à partager pour suivre un tournoi. Elle s'ouvre sans compte tant que
// le tournoi est public.
export function buildTournamentShareLink(
  siteOrigin: string,
  tournamentId: string,
): string {
  return new URL(`/tournaments/${tournamentId}`, siteOrigin).href;
}
