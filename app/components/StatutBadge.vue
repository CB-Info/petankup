<script setup lang="ts">
import type { TournamentStatus } from "../types";

// Statut d'un tournoi, en texte simple : pas de UBadge, dont toutes les
// variantes posent un fond ou un contour. Un point orange signale ce qui se joue
// maintenant ; le texte suffit à le dire, le point est décoratif. `live` dit
// « En direct » au lieu de « En cours ».
const props = withDefaults(
  defineProps<{
    statut: TournamentStatus;
    live?: boolean;
  }>(),
  { live: false },
);

const LABELS: Record<TournamentStatus, string> = {
  draft: "Brouillon",
  in_progress: "En cours",
  completed: "Terminé",
};

const isInProgress = computed(() => props.statut === "in_progress");

const label = computed(() =>
  isInProgress.value && props.live ? "En direct" : LABELS[props.statut],
);
</script>

<template>
  <span
    class="inline-flex items-center gap-1.5 text-[15px]"
    :class="isInProgress ? 'font-semibold text-(--pk-ink)' : 'text-(--pk-subtle)'"
  >
    <span
      v-if="isInProgress"
      aria-hidden="true"
      class="size-2.5 rounded-full bg-primary-500"
    />
    {{ label }}
  </span>
</template>
