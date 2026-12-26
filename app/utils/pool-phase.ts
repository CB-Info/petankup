import type { Pool, PoolStanding, Team, TournamentMatch } from "../types";
import { rankTeamsAfterPools, selectQualifiedTeams } from "./pools";

// Mise en forme des poules pour l'écran du tournoi : quels matchs et quel
// classement montrer sous chaque poule, et sous quels noms.

export interface RoundGroup {
  roundNumber: number;
  matches: TournamentMatch[];
}

export interface PoolSheet {
  poolNumber: number;
  matches: TournamentMatch[];
  standings: PoolStanding[];
}

export function groupMatchesByRound(matches: TournamentMatch[]): RoundGroup[] {
  const matchesByRoundNumber = new Map<number, TournamentMatch[]>();
  for (const match of matches) {
    const matchesInRound = matchesByRoundNumber.get(match.roundNumber) ?? [];
    matchesByRoundNumber.set(match.roundNumber, [...matchesInRound, match]);
  }
  return [...matchesByRoundNumber]
    .map(([roundNumber, matchesInRound]) => ({
      roundNumber,
      matches: matchesInRound,
    }))
    .toSorted((groupA, groupB) => groupA.roundNumber - groupB.roundNumber);
}

// Une fiche par poule. Les matchs de phase finale en sont exclus : deux
// équipes d'une même poule peuvent s'y retrouver.
export function buildPoolSheets(
  pools: Pool[],
  teams: Team[],
  matches: TournamentMatch[],
): PoolSheet[] {
  const poolMatches = selectPoolMatches(matches);
  const standings = rankTeamsAfterPools(pools, teams, poolMatches);
  return pools.map(({ poolNumber }) => ({
    poolNumber,
    matches: poolMatches.filter((match) => match.poolNumber === poolNumber),
    standings: standings.filter((standing) => standing.poolNumber === poolNumber),
  }));
}

// Vide tant qu'un match de poule reste à jouer : la comparaison entre poules
// n'a de sens qu'une fois toutes les poules terminées.
export function listQualifiedTeamIds(
  pools: Pool[],
  teams: Team[],
  matches: TournamentMatch[],
  bracketSize: number,
): string[] {
  const poolMatches = selectPoolMatches(matches);
  const poolsAreCompleted =
    poolMatches.length > 0 &&
    poolMatches.every((match) => match.status === "completed");
  if (!poolsAreCompleted) return [];

  const standings = rankTeamsAfterPools(pools, teams, poolMatches);
  return selectQualifiedTeams(standings, bracketSize).map(
    (standing) => standing.teamId,
  );
}

function selectPoolMatches(matches: TournamentMatch[]): TournamentMatch[] {
  return matches.filter((match) => match.stage === "pool");
}

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";

// Poule A, Poule B… ; au-delà de 26 poules, le numéro prend le relais.
export function formatPoolName(poolNumber: number): string {
  return `Poule ${ALPHABET[poolNumber - 1] ?? poolNumber}`;
}

// Nom du premier tour de la phase finale, d'après le nombre de qualifiées.
export function formatFirstFinalRound(bracketSize: number): string {
  switch (bracketSize) {
    case 4:
      return "Demi-finales";
    case 8:
      return "Quarts de finale";
    case 16:
      return "Huitièmes de finale";
    case 32:
      return "Seizièmes de finale";
    default:
      return `Tableau de ${bracketSize} équipes`;
  }
}
