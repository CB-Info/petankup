// Déroulé du podium : la 3e place, la 2e, puis les champions après une pause
// plus longue, pour l'attente. Durées en millisecondes.
const FIRST_STEP_DELAY = 300;
const DELAY_BETWEEN_STEPS = 800;
const PAUSE_BEFORE_CHAMPIONS = 400;
const CELEBRATION_DURATION = 2200;

export type PodiumReveal = {
  delayByRank: Record<number, number>;
  totalDuration: number;
};

export function schedulePodiumReveal(podiumTeamCount: number): PodiumReveal {
  const delayByRank: Record<number, number> = {};
  let nextDelay = FIRST_STEP_DELAY;
  for (let rank = podiumTeamCount; rank > 1; rank--) {
    delayByRank[rank] = nextDelay;
    nextDelay += DELAY_BETWEEN_STEPS;
  }
  const championsAreAlone = podiumTeamCount <= 1;
  const championsDelay = championsAreAlone
    ? nextDelay
    : nextDelay + PAUSE_BEFORE_CHAMPIONS;
  delayByRank[1] = championsDelay;
  return {
    delayByRank,
    totalDuration: championsDelay + CELEBRATION_DURATION,
  };
}

const CONFETTI_TONES = ["gold", "orange", "white"] as const;

export type ConfettiPiece = {
  id: number;
  tone: (typeof CONFETTI_TONES)[number];
  leftPercent: number;
  delay: number;
  duration: number;
};

// Nombre entre 0 et 1 qui paraît tiré au hasard, mais toujours le même pour une
// même graine : la fonction reste pure. Formule classique des effets graphiques.
function scatter(seed: number): number {
  const amplified = Math.sin(seed * 12.9898) * 43758.5453;
  return amplified - Math.floor(amplified);
}

// Chaque confetti a sa place, son départ et sa vitesse. Le plus lent finit avant
// la fin de la célébration.
export function buildConfettiPieces(pieceCount: number): ConfettiPiece[] {
  return Array.from({ length: pieceCount }, (_, pieceIndex) => {
    const seed = pieceIndex * 3 + 1;
    return {
      id: pieceIndex,
      tone: CONFETTI_TONES[pieceIndex % CONFETTI_TONES.length]!,
      leftPercent: scatter(seed) * 100,
      delay: scatter(seed + 1) * 500,
      duration: 1300 + scatter(seed + 2) * 400,
    };
  });
}
