import type { TournamentMatch, TournamentStatus } from "../types";

function formatCount(count: number, singular: string, plural: string): string {
  return `${count} ${count > 1 ? plural : singular}`;
}

// « 12 équipes et 18 scores saisis seront perdus. » Seuls les éléments
// présents sont cités ; null quand il n'y a rien à perdre.
function describeLosses(teamCount: number, scoreCount: number): string | null {
  const scoresText = formatCount(scoreCount, "score saisi", "scores saisis");
  const teamsText = formatCount(teamCount, "équipe", "équipes");

  if (teamCount === 0) return null;
  if (scoreCount === 0) {
    return `${teamsText} ${teamCount > 1 ? "seront perdues" : "sera perdue"}.`;
  }
  return `${teamsText} et ${scoresText} seront perdus.`;
}

// Ce que l'organisateur perd en supprimant un tournoi, selon son état.
export function describeTournamentDeletion(
  status: TournamentStatus,
  teamCount: number,
  matches: TournamentMatch[],
): string {
  const scoreCount = matches.filter(
    (match) => match.status === "completed",
  ).length;

  const sentences = [
    describeLosses(teamCount, scoreCount),
    status === "completed"
      ? "Ce tournoi disparaîtra aussi du profil et des statistiques de ses joueurs."
      : null,
    "Cette action est définitive.",
  ];
  return sentences.filter((sentence) => sentence !== null).join(" ");
}
