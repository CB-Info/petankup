<script setup lang="ts">
import { describeScoreEntry, findWinningSide } from "../utils/score";
import type { ScoreSide } from "../utils/score";

// Saisie d'un score, partagée par le match de tournoi et le match libre : les
// deux équipes l'une sous l'autre, puis ce qu'il manque pour finir. Le bouton de
// validation appartient à l'écran.
const props = defineProps<{
  teamAName: string;
  teamBName: string;
  scoreA: number | null;
  scoreB: number | null;
  /** Blocs bas, pour un écran qui montre aussi autre chose. */
  isCompact?: boolean;
}>();

const emit = defineEmits<{ "set-score": [side: ScoreSide, value: string] }>();

const winningSide = computed(() =>
  findWinningSide(props.scoreA ?? 0, props.scoreB ?? 0),
);

const message = computed(() =>
  describeScoreEntry(
    props.scoreA ?? 0,
    props.scoreB ?? 0,
    props.teamAName,
    props.teamBName,
  ),
);
</script>

<template>
  <div class="flex flex-col gap-2.5">
    <BlocScore
      class="flex-1"
      :is-compact="isCompact"
      :name="teamAName"
      :score="scoreA"
      :is-winner="winningSide === 'A'"
      @set-score="(value) => emit('set-score', 'A', value)"
    />
    <BlocScore
      class="flex-1"
      :is-compact="isCompact"
      :name="teamBName"
      :score="scoreB"
      :is-winner="winningSide === 'B'"
      @set-score="(value) => emit('set-score', 'B', value)"
    />
    <p
      aria-live="polite"
      :class="
        isCompact
          ? 'sr-only'
          : 'px-2 py-1 text-center text-base text-(--pk-subtle) wrap-anywhere'
      "
    >
      {{ message }}
    </p>
  </div>
</template>
