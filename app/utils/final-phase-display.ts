import type { BracketPlace, PoolStanding, TournamentMatch } from "../types";
import { formatPoolName } from "./pool-phase";

// Mise en forme de la phase finale pour l'écran : tous les tours, y compris
// ceux dont les équipes ne sont pas encore connues, et leurs noms.

// Un côté d'une affiche : une équipe connue, ou l'endroit d'où elle viendra.
export interface BracketSide {
  teamId: string | null;
  // « Vainqueur du quart 1 », utile tant que l'équipe n'est pas connue.
  origin: string;
}

export interface BracketSlot {
  place: BracketPlace;
  name: string;
  // null tant que la base n'a pas créé le match.
  match: TournamentMatch | null;
  sideA: BracketSide;
  sideB: BracketSide;
}

export interface BracketRound {
  key: string;
  title: string;
  slots: BracketSlot[];
}

interface RoundNames {
  round: string;
  match: string;
  // Avec son article, pour « Vainqueur du quart 1 ».
  matchWithArticle: string;
}

const ROUND_NAMES_BY_TEAM_COUNT: Record<number, RoundNames> = {
  32: {
    round: "Seizièmes de finale",
    match: "Seizième",
    matchWithArticle: "du seizième",
  },
  16: {
    round: "Huitièmes de finale",
    match: "Huitième",
    matchWithArticle: "du huitième",
  },
  8: {
    round: "Quarts de finale",
    match: "Quart",
    matchWithArticle: "du quart",
  },
  4: {
    round: "Demi-finales",
    match: "Demi-finale",
    matchWithArticle: "de la demi-finale",
  },
};

function findRoundNames(teamsInRound: number): RoundNames {
  return (
    ROUND_NAMES_BY_TEAM_COUNT[teamsInRound] ?? {
      round: `Tour à ${teamsInRound} équipes`,
      match: "Match",
      matchWithArticle: "du match",
    }
  );
}

export function formatRoundName(teamsInRound: number): string {
  return findRoundNames(teamsInRound).round;
}

// « Quart 2 », « Petite finale »… Le numéro situe le match dans son tour.
export function formatBracketPlace(place: BracketPlace): string {
  if (place.isThirdPlaceMatch) return "Petite finale";
  if (place.teamsInRound === 2) return "Finale";
  return `${findRoundNames(place.teamsInRound).match} ${place.position}`;
}

// « 1re de la poule B » : ce qui a valu sa place à une équipe qualifiée.
export function formatQualification(standing: PoolStanding): string {
  const rank = standing.poolRank === 1 ? "1re" : `${standing.poolRank}e`;
  const poolName = formatPoolName(standing.poolNumber).replace("Poule", "poule");
  return `${rank} de la ${poolName}`;
}

// Où se situe un match, quel que soit le format du tournoi.
export function formatMatchContext(match: TournamentMatch): string {
  if (match.bracketPlace !== null) return formatBracketPlace(match.bracketPlace);
  const round = `Manche ${match.roundNumber}`;
  return match.poolNumber === null
    ? round
    : `${formatPoolName(match.poolNumber)} · ${round}`;
}

// Tous les tours, du premier à la finale. La petite finale se joue avant.
export function buildBracketRounds(
  matches: TournamentMatch[],
  bracketSize: number,
): BracketRound[] {
  const rounds: BracketRound[] = [];
  for (let teamsInRound = bracketSize; teamsInRound > 2; teamsInRound /= 2) {
    const matchCount = teamsInRound / 2;
    const places = Array.from({ length: matchCount }, (_, matchIndex) => ({
      teamsInRound,
      position: matchIndex + 1,
      isThirdPlaceMatch: false,
    }));
    rounds.push(buildRound(formatRoundName(teamsInRound), places, matches));
  }
  const final = { teamsInRound: 2, position: 1, isThirdPlaceMatch: false };
  const thirdPlaceMatch = { ...final, isThirdPlaceMatch: true };
  return [
    ...rounds,
    buildRound("Petite finale", [thirdPlaceMatch], matches),
    buildRound("Finale", [final], matches),
  ];
}

function buildRound(
  title: string,
  places: BracketPlace[],
  matches: TournamentMatch[],
): BracketRound {
  return {
    key: title,
    title,
    slots: places.map((place) => buildSlot(place, matches)),
  };
}

function buildSlot(
  place: BracketPlace,
  matches: TournamentMatch[],
): BracketSlot {
  const match = findMatchAt(place, matches);
  // Le match de la position 2 réunit les matchs 3 et 4 du tour précédent.
  const sideAFeeder = findFeederPlace(place, place.position * 2 - 1);
  const sideBFeeder = findFeederPlace(place, place.position * 2);
  return {
    place,
    name: formatBracketPlace(place),
    match,
    sideA: buildSide(match?.teamAId ?? null, place, sideAFeeder, matches),
    sideB: buildSide(match?.teamBId ?? null, place, sideBFeeder, matches),
  };
}

function findFeederPlace(place: BracketPlace, position: number): BracketPlace {
  return {
    teamsInRound: place.teamsInRound * 2,
    position,
    isThirdPlaceMatch: false,
  };
}

function buildSide(
  knownTeamId: string | null,
  place: BracketPlace,
  feederPlace: BracketPlace,
  matches: TournamentMatch[],
): BracketSide {
  const feederMatch = findMatchAt(feederPlace, matches);
  const teamIdFromFeeder = place.isThirdPlaceMatch
    ? findLoserId(feederMatch)
    : (feederMatch?.winnerId ?? null);
  const outcome = place.isThirdPlaceMatch ? "Perdant" : "Vainqueur";
  const feederName = findRoundNames(feederPlace.teamsInRound).matchWithArticle;
  return {
    teamId: knownTeamId ?? teamIdFromFeeder,
    origin: `${outcome} ${feederName} ${feederPlace.position}`,
  };
}

function findLoserId(match: TournamentMatch | null): string | null {
  if (match === null || match.winnerId === null) return null;
  return match.winnerId === match.teamAId ? match.teamBId : match.teamAId;
}

function findMatchAt(
  place: BracketPlace,
  matches: TournamentMatch[],
): TournamentMatch | null {
  const matchAtPlace = matches.find(
    ({ bracketPlace }) =>
      bracketPlace !== null &&
      bracketPlace.teamsInRound === place.teamsInRound &&
      bracketPlace.position === place.position &&
      bracketPlace.isThirdPlaceMatch === place.isThirdPlaceMatch,
  );
  return matchAtPlace ?? null;
}

// Un score de phase finale ne se corrige plus dès que le match suivant en a
// un. Après une demi-finale, la finale et la petite finale comptent toutes les
// deux. La base applique la même règle.
export function nextMatchHasScore(
  match: TournamentMatch,
  matches: TournamentMatch[],
): boolean {
  const place = match.bracketPlace;
  if (place === null) return false;
  return matches.some(
    ({ bracketPlace, status }) =>
      status === "completed" &&
      bracketPlace !== null &&
      bracketPlace.teamsInRound === place.teamsInRound / 2 &&
      bracketPlace.position === Math.ceil(place.position / 2),
  );
}
