import type {
  Pool,
  PoolStanding,
  Ranking,
  Team,
  TournamentMatch,
} from "../types";
import { computeRanking, generateRoundRobinMatches } from "./tournament";

// Règles des poules, cf. docs/spec_poules_phase_finale.md §2.1 à §2.4.

export const MIN_TEAMS_FOR_POOLS = 6;
const MAX_TEAMS_PER_POOL = 4;
export const SMALLEST_BRACKET_SIZE = 4;

// Des poules de 4, complétées par des poules de 3 : on ouvre juste assez de
// poules pour ne jamais dépasser 4, puis on répartit les équipes au plus
// égal. À partir de 6 équipes, aucune poule ne descend sous 3.
export function computePoolSizes(teamCount: number): number[] {
  if (teamCount < MIN_TEAMS_FOR_POOLS) return [];

  const poolCount = Math.ceil(teamCount / MAX_TEAMS_PER_POOL);
  const smallestPoolSize = Math.floor(teamCount / poolCount);
  const largerPoolCount = teamCount % poolCount;

  return Array.from({ length: poolCount }, (_, poolIndex) =>
    poolIndex < largerPoolCount ? smallestPoolSize + 1 : smallestPoolSize,
  );
}

// Tailles de tableau final proposées à l'organisateur, la plus grande (celle
// par défaut) en premier. Une taille convient si elle ne dépasse pas les deux
// tiers des équipes et offre au moins une place par poule.
export function listBracketSizes(teamCount: number): number[] {
  const poolCount = computePoolSizes(teamCount).length;
  if (poolCount === 0) return [];

  const bracketSizes: number[] = [];
  for (
    let bracketSize = SMALLEST_BRACKET_SIZE;
    bracketSize * 3 <= teamCount * 2;
    bracketSize *= 2
  ) {
    const everyPoolWinnerQualifies = bracketSize >= poolCount;
    if (everyPoolWinnerQualifies) bracketSizes.unshift(bracketSize);
  }
  return bracketSizes;
}

// Nombre total de matchs du tournoi, petite finale comprise. Un tableau de N
// équipes demande N - 1 matchs, plus la petite finale : N en tout.
export function countPoolTournamentMatches(
  teamCount: number,
  bracketSize: number,
): number {
  const poolMatchCount = computePoolSizes(teamCount).reduce(
    (matchCount, poolSize) => matchCount + (poolSize * (poolSize - 1)) / 2,
    0,
  );
  return poolMatchCount + bracketSize;
}

// Tirage au sort. Le hasard est fourni par l'appelant (`Math.random` en
// production) : la fonction reste pure et les tests prévisibles.
export function drawPools(
  teamIds: string[],
  randomBetweenZeroAndOne: () => number,
): Pool[] {
  const shuffledTeamIds = shuffle(teamIds, randomBetweenZeroAndOne);

  let firstTeamIndex = 0;
  return computePoolSizes(teamIds.length).map((poolSize, poolIndex) => {
    const poolTeamIds = shuffledTeamIds.slice(
      firstTeamIndex,
      firstTeamIndex + poolSize,
    );
    firstTeamIndex += poolSize;
    return { poolNumber: poolIndex + 1, teamIds: poolTeamIds };
  });
}

// Mélange de Fisher-Yates : chaque position, de la dernière à la première,
// est échangée avec une position tirée parmi celles qui restent. Tous les
// ordres sont équiprobables. Ne modifie pas le tableau reçu.
function shuffle(
  items: string[],
  randomBetweenZeroAndOne: () => number,
): string[] {
  const shuffledItems = [...items];
  for (
    let currentIndex = shuffledItems.length - 1;
    currentIndex > 0;
    currentIndex--
  ) {
    const swapIndex = Math.floor(
      randomBetweenZeroAndOne() * (currentIndex + 1),
    );
    const currentItem = shuffledItems[currentIndex]!;
    shuffledItems[currentIndex] = shuffledItems[swapIndex]!;
    shuffledItems[swapIndex] = currentItem;
  }
  return shuffledItems;
}

// Dans chaque poule, toutes les équipes se rencontrent : c'est un petit
// championnat. Les manches sont numérotées à partir de 1 dans chaque poule.
export function generatePoolMatches(
  pools: Pool[],
  teams: Team[],
  tournamentId: string,
  now: string,
): TournamentMatch[] {
  return pools.flatMap((pool) =>
    generateRoundRobinMatches(
      selectTeamsOfPool(pool, teams),
      tournamentId,
      now,
    ).map((match) => ({
      ...match,
      stage: "pool" as const,
      poolNumber: pool.poolNumber,
    })),
  );
}

function selectTeamsOfPool(pool: Pool, teams: Team[]): Team[] {
  const teamById = new Map(teams.map((team) => [team.id, team]));
  return pool.teamIds.flatMap((teamId) => teamById.get(teamId) ?? []);
}

// Classement d'une poule : l'ordre du championnat (victoires, différence,
// points marqués, résultat direct), puis l'ordre du tirage. Le résultat
// direct compte les victoires contre TOUTES les équipes à égalité : trois
// équipes qui se sont battues en boucle restent à égalité, et le tirage
// tranche. `poolMatches` ne doit contenir que des matchs de poule : deux
// équipes d'une même poule peuvent se retrouver en phase finale.
export function computePoolStandings(
  pool: Pool,
  teams: Team[],
  poolMatches: TournamentMatch[],
): PoolStanding[] {
  const teamsOfPool = selectTeamsOfPool(pool, teams);
  const teamIdsOfPool = new Set(pool.teamIds);
  const matchesOfPool = poolMatches.filter(
    (match) =>
      teamIdsOfPool.has(match.teamAId) && teamIdsOfPool.has(match.teamBId),
  );
  const rankings = computeRanking(teamsOfPool, matchesOfPool);

  return rankings
    .toSorted(
      (rankingA, rankingB) =>
        compareScalarResults(rankingA, rankingB) ||
        countWinsAgainstTiedTeams(rankingB, rankings, matchesOfPool) -
          countWinsAgainstTiedTeams(rankingA, rankings, matchesOfPool) ||
        pool.teamIds.indexOf(rankingA.teamId) -
          pool.teamIds.indexOf(rankingB.teamId),
    )
    .map((ranking, sortedIndex) =>
      buildPoolStanding(ranking, pool.poolNumber, sortedIndex + 1),
    );
}

function compareScalarResults(rankingA: Ranking, rankingB: Ranking): number {
  return (
    rankingB.wins - rankingA.wins ||
    rankingB.pointDifference - rankingA.pointDifference ||
    rankingB.pointsFor - rankingA.pointsFor
  );
}

function countWinsAgainstTiedTeams(
  ranking: Ranking,
  rankings: Ranking[],
  matches: TournamentMatch[],
): number {
  const tiedTeamIds = new Set(
    rankings
      .filter((otherRanking) => compareScalarResults(ranking, otherRanking) === 0)
      .map((tiedRanking) => tiedRanking.teamId),
  );
  return matches.filter(
    (match) =>
      match.status === "completed" &&
      match.winnerId === ranking.teamId &&
      tiedTeamIds.has(match.teamAId) &&
      tiedTeamIds.has(match.teamBId),
  ).length;
}

function buildPoolStanding(
  ranking: Ranking,
  poolNumber: number,
  poolRank: number,
): PoolStanding {
  return {
    teamId: ranking.teamId,
    poolNumber,
    poolRank,
    wins: ranking.wins,
    losses: ranking.losses,
    pointsFor: ranking.pointsFor,
    pointsAgainst: ranking.pointsAgainst,
    pointDifference: ranking.pointDifference,
  };
}

// Classement de toutes les équipes à l'issue des poules : les premières de
// poule d'abord, puis les deuxièmes, etc. À place égale, on compare des
// moyennes par match, car une poule de 3 joue un match de moins. Les
// premières équipes de cette liste sont les qualifiées (cf.
// selectQualifiedTeams).
export function rankTeamsAfterPools(
  pools: Pool[],
  teams: Team[],
  poolMatches: TournamentMatch[],
): PoolStanding[] {
  const teamIdsInDrawOrder = pools.flatMap((pool) => pool.teamIds);

  return pools
    .flatMap((pool) => computePoolStandings(pool, teams, poolMatches))
    .toSorted(
      (standingA, standingB) =>
        standingA.poolRank - standingB.poolRank ||
        compareAverages(standingA, standingB) ||
        teamIdsInDrawOrder.indexOf(standingA.teamId) -
          teamIdsInDrawOrder.indexOf(standingB.teamId),
    );
}

function compareAverages(
  standingA: PoolStanding,
  standingB: PoolStanding,
): number {
  const matchesPlayedByA = countMatchesPlayed(standingA);
  const matchesPlayedByB = countMatchesPlayed(standingB);

  // Comparer x/a et y/b revient à comparer x*b et y*a : on reste en nombres
  // entiers, sans arrondi, et la base peut refaire exactement le même calcul.
  const compareAverage = (totalOfA: number, totalOfB: number): number =>
    totalOfB * matchesPlayedByA - totalOfA * matchesPlayedByB;

  return (
    compareAverage(standingA.wins, standingB.wins) ||
    compareAverage(standingA.pointDifference, standingB.pointDifference) ||
    compareAverage(standingA.pointsFor, standingB.pointsFor)
  );
}

// Au moins 1 : une équipe qui n'a pas encore joué a des moyennes nulles.
function countMatchesPlayed(standing: PoolStanding): number {
  return Math.max(1, standing.wins + standing.losses);
}

// Deux équipes d'une même poule peuvent se retrouver en phase finale : ses
// matchs ne comptent jamais dans un classement de poule.
export function selectPoolMatches(matches: TournamentMatch[]): TournamentMatch[] {
  return matches.filter((match) => match.stage === "pool");
}

export function selectQualifiedTeams(
  standingsAfterPools: PoolStanding[],
  bracketSize: number,
): PoolStanding[] {
  return standingsAfterPools.slice(0, bracketSize);
}
