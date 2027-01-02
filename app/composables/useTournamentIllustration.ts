import championshipImage from "~/assets/illustrations/championnat.webp";
import podiumImage from "~/assets/illustrations/podium.webp";
import poolsImage from "~/assets/illustrations/poules.webp";
import type { Tournament } from "../types";
import type { IllustrationName } from "../utils/home-display";

const IMAGE_BY_NAME: Record<IllustrationName, string> = {
  championship: championshipImage,
  pools: poolsImage,
  podium: podiumImage,
};

// Les illustrations sont décoratives (`alt` vide) : le nom et le statut du
// tournoi sont toujours écrits à côté.
export function useTournamentIllustration() {
  function illustrationUrl(
    tournament: Pick<Tournament, "format" | "status">,
  ): string {
    return IMAGE_BY_NAME[illustrationOfTournament(tournament)];
  }

  return { illustrationUrl };
}
