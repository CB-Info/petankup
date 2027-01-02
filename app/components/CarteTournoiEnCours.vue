<script setup lang="ts">
// Le tournoi en cours, en grand sur l'accueil : image, nom, avancement et reprise.
// `progress` est vide tant que les matchs ne sont pas lus, ou si leur lecture a
// échoué : la carte reste utile sans lui.
import type { Tournament } from "../types";
import { describeMatchProgress } from "../utils/home-display";
import type { MatchProgress } from "../utils/home-display";

const props = defineProps<{
  tournament: Tournament;
  progress: MatchProgress | null;
  isOrganizer: boolean;
}>();

const { illustrationUrl } = useTournamentIllustration();

// Au-delà, les points ne tiennent plus sur une ligne à côté du texte.
const MAXIMUM_DOT_COUNT = 10;

const progressLabel = computed(() =>
  props.progress === null
    ? null
    : describeMatchProgress(props.tournament.format, props.progress),
);

const dotCount = computed(() => {
  const isChampionship = props.tournament.format === "round_robin";
  const matchCount = props.progress?.matchCount ?? 0;
  return isChampionship && matchCount <= MAXIMUM_DOT_COUNT ? matchCount : 0;
});

const playedMatchCount = computed(() => props.progress?.playedMatchCount ?? 0);
</script>

<template>
  <section
    class="overflow-hidden rounded-(--pk-r-panel) bg-(--pk-card) px-5 pb-5"
  >
    <img
      :src="illustrationUrl(tournament)"
      alt=""
      width="840"
      height="720"
      class="mx-auto -mt-1.5 -mb-3.5 w-full max-w-80"
    >
    <h2
      class="text-[31px] leading-[1.02] font-bold tracking-[-0.03em] text-(--pk-ink) wrap-anywhere"
    >
      {{ tournament.name }}
    </h2>
    <!-- Hauteur réservée : le bouton ne bouge pas quand les matchs arrivent. -->
    <div
      class="mt-3 mb-4.5 flex min-h-6 items-center justify-between gap-3 text-[15px] text-(--pk-subtle)"
    >
      <div v-if="dotCount > 0" aria-hidden="true" class="flex gap-1.5">
        <span
          v-for="matchNumber in dotCount"
          :key="matchNumber"
          class="size-3.5 rounded-full"
          :class="
            matchNumber <= playedMatchCount
              ? 'bg-primary-500'
              : 'bg-(--pk-track)'
          "
        />
      </div>
      <p v-if="progressLabel">{{ progressLabel }}</p>
    </div>
    <UButton
      :to="`/tournaments/${tournament.id}`"
      color="primary"
      size="xl"
      block
    >
      {{ isOrganizer ? "Continuer le tournoi" : "Suivre le tournoi" }}
    </UButton>
  </section>
</template>
