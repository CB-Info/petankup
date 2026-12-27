<script setup lang="ts">
// Pluie de confettis du podium, purement décorative. `startDelay` la fait partir
// avec les champions.
import { buildConfettiPieces } from "../utils/podium-reveal";

defineProps<{ startDelay: number }>();

const CONFETTI_COUNT = 36;
const pieces = buildConfettiPieces(CONFETTI_COUNT);

const TONE_CLASSES = {
  gold: "bg-secondary",
  clay: "bg-primary",
  cream: "bg-(--pk-cream)",
};
</script>

<template>
  <div
    aria-hidden="true"
    class="pointer-events-none fixed inset-0 z-40 overflow-hidden"
  >
    <span
      v-for="piece in pieces"
      :key="piece.id"
      class="absolute -top-4 h-3 w-1.75 animate-confetti-fall rounded-[2px]"
      :class="TONE_CLASSES[piece.tone]"
      :style="{
        left: `${piece.leftPercent}%`,
        animationDelay: `${startDelay + piece.delay}ms`,
        animationDuration: `${piece.duration}ms`,
      }"
    />
  </div>
</template>
