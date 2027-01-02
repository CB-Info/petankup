<script setup lang="ts">
import type { ScoreSide } from "../utils/score";

// Un match dans une liste : les deux équipes l'une sous l'autre, leur score à
// droite. Le gagnant et le droit de saisir sont reçus, jamais déduits. Avec ce
// droit, un match joué se touche pour être corrigé.
const props = withDefaults(
  defineProps<{
    teamAName: string;
    teamBName: string;
    scoreA: number | null;
    scoreB: number | null;
    winnerSide?: ScoreSide | null;
    canScore?: boolean;
  }>(),
  { winnerSide: null, canScore: true },
);

const emit = defineEmits<{ score: [] }>();

const sides = computed(() => [
  {
    side: "A",
    name: props.teamAName,
    score: props.scoreA,
    isWinner: props.winnerSide === "A",
  },
  {
    side: "B",
    name: props.teamBName,
    score: props.scoreB,
    isWinner: props.winnerSide === "B",
  },
]);

const isPlayed = computed(() => props.scoreA !== null && props.scoreB !== null);

const canCorrect = computed(() => isPlayed.value && props.canScore);

function askCorrection() {
  if (canCorrect.value) emit("score");
}
</script>

<template>
  <component
    :is="canCorrect ? 'button' : 'div'"
    :type="canCorrect ? 'button' : undefined"
    :aria-label="
      canCorrect
        ? `Modifier le score : ${teamAName} ${scoreA}, ${teamBName} ${scoreB}`
        : undefined
    "
    class="flex w-full items-center gap-3 rounded-(--pk-r-card) bg-(--pk-card) px-4.5 py-3.5 text-left"
    @click="askCorrection"
  >
    <span class="min-w-0 flex-1 space-y-1">
      <span
        v-for="entry in sides"
        :key="entry.side"
        class="flex items-baseline justify-between gap-3 text-lg leading-tight"
        :class="
          isPlayed && !entry.isWinner
            ? 'font-medium text-(--pk-subtle)'
            : 'font-semibold text-(--pk-ink)'
        "
      >
        <span class="min-w-0 wrap-anywhere">{{ entry.name }}</span>
        <span
          v-if="isPlayed"
          class="shrink-0 text-2xl leading-none font-bold tabular-nums"
        >
          {{ entry.score }}
        </span>
      </span>
    </span>

    <template v-if="!isPlayed">
      <UButton
        v-if="canScore"
        color="primary"
        size="lg"
        class="shrink-0"
        :aria-label="`Saisir le score : ${teamAName} contre ${teamBName}`"
        @click="emit('score')"
      >
        Score
      </UButton>
      <span v-else class="shrink-0 text-[15px] text-(--pk-subtle)">
        À jouer
      </span>
    </template>
  </component>
</template>
