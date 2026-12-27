import type { Profile, Team } from "../types";
import { formatDate } from "./format";
import { getPlayerDisplayName } from "./team-player-display";

// Ce qui est écrit sur l'image du podium. Le dessin est dans
// composables/usePodiumImage.
export type PodiumImageTeam = {
  rank: number;
  teamName: string;
  playerNames: string;
};

export type PodiumImageContent = {
  tournamentName: string;
  teams: PodiumImageTeam[];
  footer: string;
};

type PodiumImageSource = {
  tournament: { name: string; date: string };
  podium: Array<{ rank: number; team: Team }>;
  teamCount: number;
  profileById: Record<string, Profile>;
};

export function buildPodiumImageContent({
  tournament,
  podium,
  teamCount,
  profileById,
}: PodiumImageSource): PodiumImageContent {
  const teamCountLabel = `${teamCount} ${teamCount > 1 ? "équipes" : "équipe"}`;
  return {
    tournamentName: tournament.name,
    teams: podium.map(({ rank, team }) => ({
      rank,
      teamName: team.name,
      playerNames: team.players
        .map((player) => getPlayerDisplayName(player, profileById))
        .join(" · "),
    })),
    footer: `${teamCountLabel} · ${formatDate(tournament.date)}`,
  };
}

export type FittedText = { text: string; fontSize: number };

type TextFitting = {
  text: string;
  maxWidth: number;
  largestFontSize: number;
  smallestFontSize: number;
  measureWidth: (text: string, fontSize: number) => number;
};

// Fait tenir un texte sur une ligne : on réduit d'abord sa taille, puis, au plus
// petit, on le coupe avec « … ».
export function fitTextOnOneLine({
  text,
  maxWidth,
  largestFontSize,
  smallestFontSize,
  measureWidth,
}: TextFitting): FittedText {
  for (let fontSize = largestFontSize; fontSize >= smallestFontSize; fontSize--) {
    if (measureWidth(text, fontSize) <= maxWidth) return { text, fontSize };
  }
  // Par caractères affichés, pour ne pas couper un accent ou un emoji en deux.
  const characters = Array.from(text);
  let shortenedText: string;
  do {
    characters.pop();
    shortenedText = `${characters.join("").trimEnd()}…`;
  } while (
    characters.length > 0 &&
    measureWidth(shortenedText, smallestFontSize) > maxWidth
  );
  return { text: shortenedText, fontSize: smallestFontSize };
}
