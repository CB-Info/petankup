// Tournois en poules complets, joués à la main : le classement à l'issue des
// poules, le premier tour et le rang final attendus sont écrits ici, jamais
// recalculés. Le classement sera aussi calculé par la base (statistiques des
// joueurs) : ces mêmes tournois serviront alors à vérifier que l'application
// et la base donnent le même résultat.
//
// Une équipe s'appelle par sa poule et sa force : A1 est la meilleure de la
// poule A. L'ordre des équipes dans une poule est celui du tirage.

export interface PoolTournamentVector {
  name: string;
  pools: string[][];
  // Dans chaque poule, l'équipe de plus petit numéro gagne toujours, et la
  // perdante marque ce nombre de points.
  loserScoreByPool: number[];
  bracketSize: number;
  expectedOrderAfterPools: string[];
  expectedFirstRound: [string, string][];
  finalPhaseWinnersByRound: string[][];
  thirdPlaceWinner: string;
  expectedFinalOrder: string[];
}

const THREE_POOLS_OF_FOUR = {
  // Tirage volontairement dans le désordre : il ne doit rien changer ici.
  pools: [
    ["A3", "A1", "A4", "A2"],
    ["B2", "B4", "B1", "B3"],
    ["C4", "C3", "C2", "C1"],
  ],
  loserScoreByPool: [5, 7, 9],
  // Les gagnantes de la poule A ont le meilleur écart (13-5), ses perdantes
  // le pire : l'ordre des poules s'inverse à partir des troisièmes.
  expectedOrderAfterPools: [
    "A1", "B1", "C1",
    "A2", "B2", "C2",
    "C3", "B3", "A3",
    "C4", "B4", "A4",
  ],
};

export const poolTournamentVectors: PoolTournamentVector[] = [
  {
    ...THREE_POOLS_OF_FOUR,
    name: "12 équipes, quarts de finale",
    bracketSize: 8,
    // C1 (3e) devrait rencontrer C2 (6e), de sa poule : elle prend B2.
    expectedFirstRound: [
      ["A1", "B3"],
      ["A2", "C2"],
      ["B1", "C3"],
      ["C1", "B2"],
    ],
    // A1 et A2, de la même poule, se retrouvent en demie ; A2 gagne le
    // tournoi alors que A1 avait gagné leur match de poule.
    finalPhaseWinnersByRound: [["A1", "A2", "C3", "C1"], ["A2", "C1"], ["A2"]],
    thirdPlaceWinner: "A1",
    expectedFinalOrder: [
      "A2", "C1", "A1", "C3",
      "B1", "B2", "C2", "B3",
      "A3", "C4", "B4", "A4",
    ],
  },
  {
    ...THREE_POOLS_OF_FOUR,
    name: "12 équipes, demi-finales",
    bracketSize: 4,
    expectedFirstRound: [
      ["A1", "C1"],
      ["B1", "A2"],
    ],
    finalPhaseWinnersByRound: [["A1", "A2"], ["A1"]],
    thirdPlaceWinner: "C1",
    expectedFinalOrder: [
      "A1", "A2", "C1", "B1",
      "B2", "C2", "C3", "B3",
      "A3", "C4", "B4", "A4",
    ],
  },
  {
    // B1 n'a que 2 victoires contre 3 pour A1, mais une meilleure moyenne
    // d'écart (8 contre 7). A2 passe devant B2 : 2 victoires sur 3 contre
    // 1 sur 2.
    name: "7 équipes, poules de tailles différentes",
    pools: [
      ["A1", "A2", "A3", "A4"],
      ["B1", "B2", "B3"],
    ],
    loserScoreByPool: [6, 5],
    bracketSize: 4,
    expectedOrderAfterPools: ["B1", "A1", "A2", "B2", "A3", "B3", "A4"],
    expectedFirstRound: [
      ["B1", "A2"],
      ["A1", "B2"],
    ],
    finalPhaseWinnersByRound: [["B1", "A1"], ["A1"]],
    thirdPlaceWinner: "A2",
    expectedFinalOrder: ["A1", "B1", "A2", "B2", "A3", "B3", "A4"],
  },
];
