<script setup lang="ts">
// Un tournoi terminé dans le journal de bord : le rang final, le nom du tournoi
// et l'équipe.
//
// `teammateNames` : noms déjà résolus par la page, en texte simple. La carte
// entière peut être un lien, elle n'en contient donc pas.
import type { UserTournamentResult } from "../types";
import { formatDate } from "../utils/format";
import { formatPointDifference } from "../utils/ranking-display";
import { formatTeammatesLine } from "../utils/team-player-display";

const props = withDefaults(
  defineProps<{
    result: UserTournamentResult;
    teammateNames?: string[];
    interactive?: boolean;
  }>(),
  { teammateNames: () => [], interactive: false },
);

// Suffixe ordinal en exposant (1ᵉʳ, 2ᵉ, 3ᵉ…).
const rankLabel = computed(() =>
  props.result.finalRank === 1 ? "1ᵉʳ" : `${props.result.finalRank}ᵉ`,
);

const details = computed(() =>
  [
    formatDate(props.result.tournamentDate),
    props.result.teamName,
    formatTeammatesLine(props.teammateNames),
  ].filter((detail) => detail !== null),
);

const pointDifference = computed(() =>
  formatPointDifference(
    props.result.pointsScored - props.result.pointsConceded,
  ),
);
</script>

<template>
  <CarteJournal
    :badge="rankLabel"
    :badge-label="`Place : ${result.finalRank}`"
    :badge-tone="result.finalRank === 1 ? 'gold' : 'neutral'"
    :title="result.tournamentName"
    :details="details"
    :score="pointDifference"
    :interactive="interactive"
  />
</template>
