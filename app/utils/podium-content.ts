import type { Profile, Ranking, Team } from "../types";
import { formatDate } from "./format";
import { formatWinCount } from "./ranking-display";
import { formatPlayerNames, getPlayerDisplayName } from "./team-player-display";

// Ce qui est écrit sur le podium, le même texte à l'écran et sur l'image
// partagée.
export type PodiumTeam = {
  rank: number;
  teamName: string;
  playerNames: string;
  victorySentence: string;
  winCount: string;
};

export type PodiumContent = {
  tournamentName: string;
  champions: PodiumTeam;
  runnersUp: PodiumTeam[];
  footer: string;
};

// Les trois premières places, ou moins si le tournoi a moins d'équipes.
const PODIUM_SIZE = 3;

type PodiumSource = {
  tournament: { name: string; date: string };
  teams: Team[];
  ranking: Ranking[];
  profileById: Record<string, Profile>;
};

// Renvoie null tant que le classement n'a pas de premier.
export function buildPodiumContent({
  tournament,
  teams,
  ranking,
  profileById,
}: PodiumSource): PodiumContent | null {
  const teamById = new Map(teams.map((team) => [team.id, team]));
  const podiumTeams = ranking.slice(0, PODIUM_SIZE).flatMap((rankingEntry) => {
    const team = teamById.get(rankingEntry.teamId);
    return team ? [describePodiumTeam(team, rankingEntry, profileById)] : [];
  });

  const [champions, ...runnersUp] = podiumTeams;
  if (champions === undefined) return null;

  const teamCount = `${teams.length} ${teams.length > 1 ? "équipes" : "équipe"}`;
  return {
    tournamentName: tournament.name,
    champions,
    runnersUp,
    footer: `${teamCount} · ${formatDate(tournament.date)}`,
  };
}

function describePodiumTeam(
  team: Team,
  rankingEntry: Ranking,
  profileById: Record<string, Profile>,
): PodiumTeam {
  const playerNames = team.players.map((player) =>
    getPlayerDisplayName(player, profileById),
  );
  return {
    rank: rankingEntry.rank,
    teamName: team.name,
    playerNames: formatPlayerNames(playerNames),
    victorySentence: describeVictory(playerNames),
    winCount: formatWinCount(rankingEntry.wins),
  };
}

// « Lucien et Jeanne remportent le tournoi »
function describeVictory(playerNames: string[]): string {
  const verb = playerNames.length > 1 ? "remportent" : "remporte";
  return `${formatPlayerNames(playerNames)} ${verb} le tournoi`;
}
