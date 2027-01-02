<script setup lang="ts">
// Une simple partie dans le journal de bord, du point de vue du joueur : gagnée
// ou perdue, et ses points d'abord.
//
// `teammateNames` / `opponentNames` : noms déjà résolus par la page. Une partie
// que le visiteur ne peut pas ouvrir arrive avec des listes vides : ni noms, ni
// format.
import type { UserFreeMatchResult } from "../types";
import { formatDate } from "../utils/format";
import {
  FREE_MATCH_FORMAT_LABELS,
  freeMatchFormatForSideCount,
  freeMatchOutcomeOf,
} from "../utils/free-match";
import {
  formatOpponentsLine,
  formatTeammatesLine,
} from "../utils/team-player-display";

const props = withDefaults(
  defineProps<{
    freeMatch: UserFreeMatchResult;
    teammateNames?: string[];
    opponentNames?: string[];
    interactive?: boolean;
  }>(),
  { teammateNames: () => [], opponentNames: () => [], interactive: false },
);

const outcome = computed(() => freeMatchOutcomeOf(props.freeMatch));

const title = computed(() => {
  const format = freeMatchFormatForSideCount(props.freeMatch.opponents.length);
  return format === null ? "Simple partie" : FREE_MATCH_FORMAT_LABELS[format];
});

const details = computed(() =>
  [
    formatDate(props.freeMatch.playedOn),
    formatTeammatesLine(props.teammateNames),
    formatOpponentsLine(props.opponentNames),
  ].filter((detail) => detail !== null),
);
</script>

<template>
  <CarteJournal
    :badge="outcome.won ? 'V' : 'D'"
    :badge-label="outcome.won ? 'Victoire' : 'Défaite'"
    :badge-tone="outcome.won ? 'ink' : 'neutral'"
    :title="title"
    :details="details"
    :score="`${outcome.pointsScored} – ${outcome.pointsConceded}`"
    :interactive="interactive"
  />
</template>
