<script setup lang="ts">
// Ligne d'un classement : rang, équipe, victoires, écart. La première place se
// lit en blanc sur noir. Le composant met en forme, il ne calcule rien.
const props = defineProps<{
  rank: number;
  teamName: string;
  wins: number;
  diff: number;
  /** Équipe qualifiée pour la phase finale (classement de poule). */
  isQualified?: boolean;
}>();

const isLeader = computed(() => props.rank === 1);

const secondaryTextClass = computed(() =>
  isLeader.value ? "text-(--pk-on-night-subtle)" : "text-(--pk-subtle)",
);
</script>

<template>
  <li
    class="flex items-center gap-3 rounded-(--pk-r-md) px-4 py-2"
    :class="
      isLeader
        ? 'min-h-16.5 bg-(--pk-ink) text-white'
        : 'min-h-13.5 text-(--pk-ink)'
    "
  >
    <span
      class="min-w-5.5 shrink-0 font-bold tracking-[-0.03em] tabular-nums"
      :class="isLeader ? 'text-[28px]' : 'text-[19px]'"
    >
      {{ rank }}
    </span>
    <span class="min-w-0 flex-1">
      <span
        class="block leading-tight font-semibold wrap-anywhere"
        :class="isLeader ? 'text-[19px]' : 'text-[17px]'"
      >
        {{ teamName }}
      </span>
      <span v-if="isQualified" class="text-sm" :class="secondaryTextClass">
        Qualifiée
      </span>
    </span>
    <span class="shrink-0 text-[15px]" :class="secondaryTextClass">
      {{ formatWinCount(wins) }}
    </span>
    <span class="min-w-8.5 shrink-0 text-right text-[17px] font-bold tabular-nums">
      {{ formatPointDifference(diff) }}
    </span>
  </li>
</template>
