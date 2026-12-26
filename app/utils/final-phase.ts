import type {
  FinalPhaseMatch,
  FinalPhasePairing,
  FinalRankEntry,
  Pool,
  PoolStanding,
  Ranking,
  Team,
  TournamentMatch,
} from "../types";
import { rankTeamsAfterPools, selectPoolMatches } from "./pools";
import { computeRanking } from "./tournament";

// Règles de la phase finale, cf. docs/spec_poules_phase_finale.md §2.5 et
// §2.7. Les équipes qualifiées arrivent classées, de la meilleure à la moins
// bonne (cf. rankTeamsAfterPools).

const TEAMS_IN_SEMI_FINALS = 4;
const TEAMS_IN_FINAL = 2;

type QualifiedPair = { betterTeam: PoolStanding; opponent: PoolStanding };

// Premier tour : la mieux classée rencontre la moins bien classée, et ainsi
// de suite, sans opposer deux équipes d'une même poule.
export function buildFirstRound(
  qualifiedTeams: PoolStanding[],
): FinalPhasePairing[] {
  const matchCount = qualifiedTeams.length / 2;
  const betterTeams = qualifiedTeams.slice(0, matchCount);
  const otherTeams = qualifiedTeams.slice(matchCount);

  const pairs = pairWithoutSamePool(betterTeams, otherTeams);
  if (pairs === null) {
    throw new Error(
      "Aucun premier tour possible sans opposer deux équipes d'une même poule",
    );
  }

  return listBetterTeamRanksByPosition(matchCount).map(
    (betterTeamRank, positionIndex) => {
      const { betterTeam, opponent } = pairs[betterTeamRank - 1]!;
      return {
        teamsInRound: qualifiedTeams.length,
        position: positionIndex + 1,
        isThirdPlaceMatch: false,
        teamAId: betterTeam.teamId,
        teamBId: opponent.teamId,
      };
    },
  );
}

// Les matchs du premier tour, prêts à être enregistrés. La base crée elle-même
// les tours suivants.
export function generateFirstRoundMatches(
  qualifiedTeams: PoolStanding[],
  tournamentId: string,
  now: string,
): TournamentMatch[] {
  return buildFirstRound(qualifiedTeams).map(
    ({ teamAId, teamBId, ...bracketPlace }) => ({
      id: crypto.randomUUID(),
      tournamentId,
      teamAId,
      teamBId,
      scoreA: null,
      scoreB: null,
      winnerId: null,
      status: "pending",
      roundNumber: 1,
      stage: "final_phase",
      poolNumber: null,
      bracketPlace,
      createdAt: now,
      updatedAt: now,
    }),
  );
}

// Donne à la meilleure équipe l'adversaire le moins bien classé possible,
// puis recommence avec les équipes restantes. Si la suite se retrouve
// bloquée (il ne reste que des adversaires de sa poule), on revient en
// arrière et on essaie l'adversaire précédent. `null` : aucune solution.
function pairWithoutSamePool(
  betterTeams: PoolStanding[],
  availableOpponents: PoolStanding[],
): QualifiedPair[] | null {
  const [betterTeam, ...remainingBetterTeams] = betterTeams;
  if (betterTeam === undefined) return [];

  for (const opponent of availableOpponents.toReversed()) {
    if (opponent.poolNumber === betterTeam.poolNumber) continue;

    const remainingPairs = pairWithoutSamePool(
      remainingBetterTeams,
      availableOpponents.filter((team) => team !== opponent),
    );
    if (remainingPairs !== null) {
      return [{ betterTeam, opponent }, ...remainingPairs];
    }
  }
  return null;
}

// Place les mieux classées dans le tableau pour qu'elles se croisent le plus
// tard possible : la 1re et la 2e ne peuvent se rencontrer qu'en finale. À
// chaque doublement, chaque équipe reçoit pour voisine celle dont le rang
// complète le sien : [1] → [1, 2] → [1, 4, 2, 3] → …
function listBetterTeamRanksByPosition(matchCount: number): number[] {
  let ranksByPosition = [1];
  while (ranksByPosition.length < matchCount) {
    const sumOfNeighbourRanks = ranksByPosition.length * 2 + 1;
    ranksByPosition = ranksByPosition.flatMap((rank) => [
      rank,
      sumOfNeighbourRanks - rank,
    ]);
  }
  return ranksByPosition;
}

// Affiches devenues possibles et pas encore créées : dès que deux matchs
// voisins ont un vainqueur, ces vainqueurs se rencontrent au tour suivant.
// Les demies donnent aussi la petite finale, entre leurs perdantes.
export function listNewPairings(matches: FinalPhaseMatch[]): FinalPhasePairing[] {
  return matches
    .filter((match) => match.position % 2 === 1)
    .flatMap((firstMatch) => {
      const secondMatch = findNeighbourMatch(firstMatch, matches);
      return secondMatch === undefined
        ? []
        : buildPairingsAfter(firstMatch, secondMatch);
    })
    .filter((pairing) => !pairingAlreadyExists(pairing, matches));
}

function findNeighbourMatch(
  firstMatch: FinalPhaseMatch,
  matches: FinalPhaseMatch[],
): FinalPhaseMatch | undefined {
  return matches.find(
    (match) =>
      match.teamsInRound === firstMatch.teamsInRound &&
      match.isThirdPlaceMatch === firstMatch.isThirdPlaceMatch &&
      match.position === firstMatch.position + 1,
  );
}

function buildPairingsAfter(
  firstMatch: FinalPhaseMatch,
  secondMatch: FinalPhaseMatch,
): FinalPhasePairing[] {
  if (firstMatch.winnerId === null || secondMatch.winnerId === null) return [];

  const winnersPairing: FinalPhasePairing = {
    teamsInRound: firstMatch.teamsInRound / 2,
    position: secondMatch.position / 2,
    isThirdPlaceMatch: false,
    teamAId: firstMatch.winnerId,
    teamBId: secondMatch.winnerId,
  };
  if (firstMatch.teamsInRound !== TEAMS_IN_SEMI_FINALS) return [winnersPairing];

  const thirdPlacePairing: FinalPhasePairing = {
    ...winnersPairing,
    isThirdPlaceMatch: true,
    teamAId: findLoserId(firstMatch, firstMatch.winnerId),
    teamBId: findLoserId(secondMatch, secondMatch.winnerId),
  };
  return [winnersPairing, thirdPlacePairing];
}

function findLoserId(match: FinalPhaseMatch, winnerId: string): string {
  return match.teamAId === winnerId ? match.teamBId : match.teamAId;
}

function pairingAlreadyExists(
  pairing: FinalPhasePairing,
  matches: FinalPhaseMatch[],
): boolean {
  return matches.some(
    (match) =>
      match.teamsInRound === pairing.teamsInRound &&
      match.position === pairing.position &&
      match.isThirdPlaceMatch === pairing.isThirdPlaceMatch,
  );
}

// Rang final de toutes les équipes : la finale donne les rangs 1 et 2, la
// petite finale les rangs 3 et 4. Les autres suivent, d'abord celles qui sont
// allées le plus loin, puis selon leur classement à l'issue des poules.
// Liste vide tant que la finale ou la petite finale n'a pas de vainqueur.
export function computeFinalRanking(
  standingsAfterPools: PoolStanding[],
  matches: FinalPhaseMatch[],
): FinalRankEntry[] {
  const topFourTeamIds = listTopFourTeamIds(matches);
  if (topFourTeamIds.length === 0) return [];

  const otherTeamIds = standingsAfterPools
    .map((standing) => standing.teamId)
    .filter((teamId) => !topFourTeamIds.includes(teamId))
    .toSorted(
      (teamIdA, teamIdB) =>
        findLastRoundReached(teamIdA, matches) -
        findLastRoundReached(teamIdB, matches),
    );

  return [...topFourTeamIds, ...otherTeamIds].map((teamId, sortedIndex) => ({
    teamId,
    rank: sortedIndex + 1,
  }));
}

function listTopFourTeamIds(matches: FinalPhaseMatch[]): string[] {
  const lastRoundMatches = matches.filter(
    (match) => match.teamsInRound === TEAMS_IN_FINAL,
  );
  const final = lastRoundMatches.find((match) => !match.isThirdPlaceMatch);
  const thirdPlaceMatch = lastRoundMatches.find(
    (match) => match.isThirdPlaceMatch,
  );
  if (!final?.winnerId || !thirdPlaceMatch?.winnerId) return [];

  return [
    final.winnerId,
    findLoserId(final, final.winnerId),
    thirdPlaceMatch.winnerId,
    findLoserId(thirdPlaceMatch, thirdPlaceMatch.winnerId),
  ];
}

// Plus le nombre est petit, plus l'équipe est allée loin. Une équipe non
// qualifiée n'a joué aucun tour : elle passe après toutes les autres. À
// valeur égale, le tri est stable et garde l'ordre à l'issue des poules.
function findLastRoundReached(
  teamId: string,
  matches: FinalPhaseMatch[],
): number {
  const roundsPlayed = matches
    .filter((match) => match.teamAId === teamId || match.teamBId === teamId)
    .map((match) => match.teamsInRound);
  const NOT_QUALIFIED = Number.MAX_SAFE_INTEGER;
  return Math.min(NOT_QUALIFIED, ...roundsPlayed);
}

// Le classement final prêt à afficher : les rangs viennent de la phase finale,
// les victoires et les points comptent tous les matchs du tournoi. Vide tant
// que la finale ou la petite finale n'a pas de vainqueur.
export function buildFinalRanking(
  pools: Pool[],
  teams: Team[],
  matches: TournamentMatch[],
): Ranking[] {
  const standingsAfterPools = rankTeamsAfterPools(
    pools,
    teams,
    selectPoolMatches(matches),
  );
  const resultByTeamId = new Map(
    computeRanking(teams, matches).map((result) => [result.teamId, result]),
  );
  return computeFinalRanking(
    standingsAfterPools,
    listFinalPhaseMatches(matches),
  ).flatMap(({ teamId, rank }) => {
    const result = resultByTeamId.get(teamId);
    return result === undefined ? [] : [{ ...result, rank }];
  });
}

function listFinalPhaseMatches(matches: TournamentMatch[]): FinalPhaseMatch[] {
  return matches.flatMap(({ bracketPlace, teamAId, teamBId, winnerId }) =>
    bracketPlace === null
      ? []
      : [{ ...bracketPlace, teamAId, teamBId, winnerId }],
  );
}
