<script setup lang="ts">
// Les chiffres d'un joueur, en deux blocs. Les matchs additionnent les tournois
// et les matchs libres, ou montrent l'un des deux ; une source absente donne
// des zéros (statsForSource). Les tournois ne se combinent pas.
import podiumImage from "~/assets/illustrations/podium.webp";
import type { UserFreeMatchStats, UserStats } from "../types";
import {
  formatPointDifference,
  formatWinCount,
} from "../utils/ranking-display";
import {
  computeWinRate,
  describePlayedMatches,
  describeTournaments,
  statsForSource,
} from "../utils/user-stats";
import type { StatsSource } from "../utils/user-stats";

const props = defineProps<{
  stats: UserStats | null;
  freeMatchStats: UserFreeMatchStats | null;
}>();

const statsSource = ref<StatsSource>("combined");

const STATS_SOURCE_OPTIONS: Array<{ value: StatsSource; label: string }> = [
  { value: "combined", label: "Tout" },
  { value: "tournaments", label: "Tournois" },
  { value: "free_matches", label: "Matchs libres" },
];

const visibleStats = computed(() =>
  statsForSource(statsSource.value, props.stats, props.freeMatchStats),
);

const points = computed(() => [
  { label: "Marqués", value: `${visibleStats.value.pointsScored}` },
  { label: "Encaissés", value: `${visibleStats.value.pointsConceded}` },
  {
    label: "Écart",
    value: formatPointDifference(
      visibleStats.value.pointsScored - visibleStats.value.pointsConceded,
    ),
  },
]);

const BIG_NUMBER_CLASS =
  "text-[40px] leading-none font-bold tracking-[-0.03em] text-(--pk-ink)";
</script>

<template>
  <div class="space-y-3">
    <section class="rounded-(--pk-r-panel) bg-(--pk-card) p-5">
      <h2 class="sr-only">Matchs</h2>
      <FiltrePilules v-model="statsSource" :options="STATS_SOURCE_OPTIONS" />

      <p class="mt-5" :class="BIG_NUMBER_CLASS">
        {{ formatWinCount(visibleStats.wins) }}
      </p>
      <p class="mt-2 text-base text-(--pk-subtle)">
        {{ describePlayedMatches(visibleStats) }}
      </p>
      <UProgress
        aria-hidden="true"
        :model-value="computeWinRate(visibleStats)"
        color="neutral"
        size="lg"
        class="mt-4"
        :ui="{ base: 'bg-(--pk-page)' }"
      />

      <h3 class="mt-5 text-[15px] text-(--pk-subtle)">Points</h3>
      <dl class="mt-1 grid grid-cols-3 gap-3">
        <div v-for="{ label, value } in points" :key="label">
          <dd
            class="text-[23px] font-bold tracking-[-0.03em] text-(--pk-ink) tabular-nums"
          >
            {{ value }}
          </dd>
          <dt class="text-[15px] text-(--pk-subtle)">{{ label }}</dt>
        </div>
      </dl>
    </section>

    <section
      v-if="stats !== null"
      class="relative flex min-h-32 flex-col justify-center overflow-hidden rounded-(--pk-r-panel) bg-(--pk-card) py-5 ps-5 pe-38"
    >
      <img
        :src="podiumImage"
        alt=""
        width="840"
        height="720"
        class="pointer-events-none absolute top-1/2 -right-3 w-40 -translate-y-1/2"
      >
      <h2
        class="text-[25px] leading-[1.05] font-bold tracking-[-0.03em] text-(--pk-ink)"
      >
        {{ stats.tournamentsWon }}
        {{ stats.tournamentsWon > 1 ? "tournois gagnés" : "tournoi gagné" }}
      </h2>
      <p class="mt-2 text-base text-(--pk-subtle)">
        {{ describeTournaments(stats) }}
      </p>
    </section>
  </div>
</template>
